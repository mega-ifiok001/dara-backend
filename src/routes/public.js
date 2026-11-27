import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { safeEqual, sha256, randomToken } from '../lib/crypto.js';
import { badRequest, notFound, unauthorized } from '../lib/errors.js';
import { sse } from '../lib/events.js';
import { latitude, longitude, parse, phone } from '../lib/validate.js';
import { findByTrackingCode, trackingView } from '../services/delivery.js';
import * as maps from '../services/maps.js';
import { announce, naira, notifyMerchant } from '../services/notifications.js';
import { settlePayment, startPayment } from '../services/payments.js';
import { deliveryQuote } from '../services/pricing.js';

export const publicRouter = Router();

const limit = (max) =>
  rateLimit({
    windowMs: 60_000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });

// ---------- Catalogue ----------

publicRouter.get('/products', async (_req, res) => {
  res.json({
    products: await prisma.product.findMany({
      where: { available: true },
      orderBy: { name: 'asc' },
    }),
  });
});

// ---------- Maps ----------

const query = z.object({ q: z.string().trim().min(3).max(200) });
const session = z.string().max(100).optional();

publicRouter.get('/maps/search', limit(30), async (req, res) => {
  const { q } = parse(query, req.query);
  res.json({ provider: maps.provider(), results: await maps.searchAddress(q) });
});

publicRouter.get('/maps/autocomplete', limit(120), async (req, res) => {
  const { q, sessionToken } = parse(query.extend({ sessionToken: session }), req.query);
  res.json({ suggestions: await maps.autocomplete(q, sessionToken) });
});

publicRouter.get('/maps/places/:placeId', limit(30), async (req, res) => {
  const { sessionToken } = parse(z.object({ sessionToken: session }), req.query);
  res.json({ place: await maps.placeDetails(req.params.placeId, sessionToken) });
});

publicRouter.get('/maps/reverse', limit(30), async (req, res) => {
  const { lat, lng } = parse(z.object({ lat: latitude, lng: longitude }), req.query);
  res.json({ result: await maps.reverseGeocode(lat, lng) });
});

publicRouter.post('/maps/delivery-quote', limit(60), (req, res) => {
  const destination = parse(z.object({ lat: latitude, lng: longitude }), req.body);
  res.json(deliveryQuote(destination));
});

// ---------- Orders ----------

const orderBody = z.object({
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.email(),
    phone,
  }),
  delivery: z.object({
    address: z.string().trim().min(5).max(300),
    note: z.string().trim().max(300).optional(),
    // Real numbers only: coercion would silently turn null or "" into 0.
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  items: z
    .array(
      z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(100) }),
    )
    .min(1)
    .max(50),
});

function customerOrderView({ accessTokenHash, payments, delivery, ...order }) {
  return {
    ...order,
    payments: payments?.map(({ reference, status, amountKobo, paidAt }) => ({
      reference,
      status,
      amountKobo,
      paidAt,
    })),
    delivery: delivery && {
      status: delivery.status,
      trackingCode: delivery.trackingCode,
      deliveryCode: delivery.deliveryCode,
    },
  };
}

publicRouter.post('/orders', limit(15), async (req, res) => {
  const body = parse(orderBody, req.body);

  const quantities = new Map();
  for (const { productId, quantity } of body.items) {
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }
  const products = await prisma.product.findMany({
    where: { id: { in: [...quantities.keys()] }, available: true },
  });
  if (products.length !== quantities.size) {
    throw badRequest('One or more products are unavailable');
  }

  // Prices always come from the database, never from the client.
  const items = products.map((p) => ({
    productId: p.id,
    name: p.name,
    unitPriceKobo: p.priceKobo,
    quantity: quantities.get(p.id),
  }));
  const subtotalKobo = items.reduce((sum, i) => sum + i.unitPriceKobo * i.quantity, 0);
  const quote = deliveryQuote(body.delivery);
  const totalKobo = subtotalKobo + quote.deliveryFeeKobo;
  if (totalKobo > 2_000_000_000) throw badRequest('Order total is too large');

  const accessToken = randomToken();
  let alert;
  const order = await prisma.$transaction(async (db) => {
    const created = await db.order.create({
      data: {
        accessTokenHash: sha256(accessToken),
        customerName: body.customer.name,
        customerEmail: body.customer.email,
        customerPhone: body.customer.phone,
        address: body.delivery.address,
        addressNote: body.delivery.note,
        lat: body.delivery.lat,
        lng: body.delivery.lng,
        distanceKm: quote.distanceKm,
        subtotalKobo,
        deliveryFeeKobo: quote.deliveryFeeKobo,
        totalKobo,
        items: { create: items },
      },
      include: { items: true },
    });
    // Unpaid orders only show on the dashboard; email/Telegram fire once paid.
    alert = await db.notification.create({
      data: {
        channel: 'dashboard',
        status: 'SENT',
        type: 'order.created',
        title: `Order #${created.number} awaiting payment - ${naira(totalKobo)}`,
        body: `${created.customerName} (${created.customerPhone})`,
        orderId: created.id,
      },
    });
    return created;
  });
  announce(alert);

  res.status(201).json({ order: customerOrderView(order), accessToken });
});

async function authorizedOrder(req) {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { items: true, payments: { orderBy: { createdAt: 'desc' } }, delivery: true },
  });
  const token = req.get('x-order-token');
  if (!order || !token || !safeEqual(sha256(token), order.accessTokenHash)) {
    throw unauthorized('Invalid order or access token');
  }
  return order;
}

publicRouter.get('/orders/:id', limit(60), async (req, res) => {
  res.json({ order: customerOrderView(await authorizedOrder(req)) });
});

// ---------- Payments ----------

publicRouter.post('/orders/:id/pay', limit(10), async (req, res) => {
  const order = await authorizedOrder(req);
  // Settle earlier attempts first so a customer who already paid is not charged again.
  for (const p of order.payments.filter((p) => p.status === 'PENDING').slice(0, 3)) {
    await settlePayment(p.reference).catch(() => {});
  }
  const fresh = await prisma.order.findUnique({ where: { id: order.id } });
  res.status(201).json({ payment: await startPayment(fresh) });
});

publicRouter.get('/payments/verify/:reference', limit(30), async (req, res) => {
  const payment = await settlePayment(req.params.reference);
  const order = await prisma.order.findUnique({ where: { id: payment.orderId } });
  if (!order) throw notFound();
  res.json({
    reference: payment.reference,
    paymentStatus: payment.status,
    orderId: order.id,
    orderNumber: order.number,
    orderStatus: order.status,
  });
});

// ---------- Tracking ----------

publicRouter.get('/tracking/:code', limit(60), async (req, res) => {
  res.json({ tracking: trackingView(await findByTrackingCode(req.params.code)) });
});

publicRouter.get('/tracking/:code/stream', limit(20), async (req, res) => {
  const delivery = await findByTrackingCode(req.params.code);
  sse(req, res, `track:${delivery.trackingCode}`, {
    event: 'tracking',
    data: trackingView(delivery),
  });
});
