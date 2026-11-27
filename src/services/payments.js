import { config } from '../config.js';
import { prisma } from '../db.js';
import { randomDigits, randomToken } from '../lib/crypto.js';
import { conflict, notFound } from '../lib/errors.js';
import { announce, naira, notifyCustomer, notifyMerchant } from './notifications.js';
import { initializeTransaction, verifyTransaction } from './paystack.js';

export async function startPayment(order) {
  if (order.status !== 'PENDING_PAYMENT') {
    throw conflict('This order is not awaiting payment');
  }
  const reference = `dara_${order.number}_${randomToken(12).replaceAll('_', '-')}`;
  await prisma.payment.create({
    data: { orderId: order.id, reference, amountKobo: order.totalKobo },
  });
  try {
    const data = await initializeTransaction({
      email: order.customerEmail,
      amountKobo: order.totalKobo,
      reference,
      metadata: { orderId: order.id, orderNumber: order.number },
    });
    await prisma.payment.update({
      where: { reference },
      data: { authorizationUrl: data.authorization_url, accessCode: data.access_code },
    });
    return {
      reference,
      amountKobo: order.totalKobo,
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
      publicKey: config.PAYSTACK_PUBLIC_KEY || undefined,
    };
  } catch (error) {
    await prisma.payment.update({
      where: { reference },
      data: { status: 'FAILED', note: 'Initialization failed' },
    });
    throw error;
  }
}

/**
 * Confirms a payment with Paystack and updates the order. Safe to call any
 * number of times, from both the webhook and the verify endpoint at once.
 * The webhook payload is never trusted for amounts or status.
 */
export async function settlePayment(reference) {
  const payment = await prisma.payment.findUnique({ where: { reference } });
  if (!payment) throw notFound('Unknown payment reference');
  if (payment.status === 'SUCCESS' || payment.status === 'FLAGGED') return payment;

  const tx = await verifyTransaction(reference);

  if (tx.status !== 'success') {
    // "abandoned", "ongoing", "pending" etc. can still succeed later.
    if (tx.status === 'failed' || tx.status === 'reversed') {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: 'FAILED', note: tx.gateway_response ?? tx.status },
      });
    }
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  const alerts = [];
  await prisma.$transaction(async (db) => {
    // Lock the order so concurrent settlements for it run one at a time.
    await db.$queryRaw`SELECT id FROM "Order" WHERE id = ${payment.orderId} FOR UPDATE`;
    const current = await db.payment.findUnique({ where: { id: payment.id } });
    if (current.status === 'SUCCESS' || current.status === 'FLAGGED') return;

    const order = await db.order.findUnique({
      where: { id: payment.orderId },
      include: { items: true },
    });
    const paidAt = tx.paid_at ? new Date(tx.paid_at) : new Date();

    let problem;
    // When fees are passed to the customer, "amount" includes them and
    // "requested_amount" is what we asked for.
    const requested = tx.requested_amount ?? tx.amount;
    if (requested !== payment.amountKobo || tx.amount < payment.amountKobo || tx.currency !== 'NGN') {
      problem = `Expected ${naira(payment.amountKobo)} but received ${tx.currency} ${tx.amount / 100}`;
    } else if (order.status === 'CANCELLED') {
      problem = 'Payment received for a cancelled order';
    } else if (order.status !== 'PENDING_PAYMENT') {
      problem = 'Duplicate payment: the order was already paid';
    }

    await db.payment.update({
      where: { id: payment.id },
      data: {
        status: problem ? 'FLAGGED' : 'SUCCESS',
        note: problem ?? null,
        channel: tx.channel,
        paidAt,
      },
    });

    if (problem) {
      alerts.push(
        await notifyMerchant(db, {
          type: 'payment.flagged',
          title: `Check payment for order #${order.number}`,
          body: `${problem}.\nReference: ${reference}\nReview it in your Paystack dashboard; you may need to refund.`,
          orderId: order.id,
        }),
      );
      return;
    }

    await db.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt } });
    const delivery = await db.delivery.create({
      data: {
        orderId: order.id,
        trackingCode: randomToken(12),
        deliveryCode: randomDigits(4),
        events: { create: { status: 'UNASSIGNED', note: 'Order received' } },
      },
    });

    const lines = order.items.map((i) => `${i.quantity} x ${i.name}`).join('\n');
    alerts.push(
      await notifyMerchant(db, {
        type: 'order.paid',
        title: `New paid order #${order.number} - ${naira(order.totalKobo)}`,
        body: `${lines}\n\nCustomer: ${order.customerName} (${order.customerPhone})\nDeliver to: ${order.address}${order.addressNote ? `\nNote: ${order.addressNote}` : ''}`,
        orderId: order.id,
      }),
    );
    await notifyCustomer(db, {
      email: order.customerEmail,
      type: 'order.paid',
      title: `${config.STORE_NAME}: order #${order.number} confirmed`,
      body: `Hi ${order.customerName},\n\nWe received ${naira(order.totalKobo)} for:\n${lines}\n\nTrack your delivery: ${new URL(`/track/${delivery.trackingCode}`, config.FRONTEND_URL)}\nDelivery code: ${delivery.deliveryCode}\nGive this code to the rider only when you have your order.`,
      orderId: order.id,
    });
  });

  announce(...alerts);
  return prisma.payment.findUnique({ where: { id: payment.id } });
}
