import { prisma } from '../db.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { bus } from '../lib/events.js';
import { etaMinutes, roadDistanceKm } from '../lib/geo.js';
import { announce, notifyCustomer, notifyMerchant } from './notifications.js';

export const ACTIVE = ['ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED'];
const MOVING = ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED'];
const MAX_CODE_ATTEMPTS = 5;

// Allowed rider status changes: target -> statuses it can come from.
const FROM = {
  PICKED_UP: ['ASSIGNED'],
  IN_TRANSIT: ['PICKED_UP'],
  ARRIVED: ['IN_TRANSIT'],
  DELIVERED: ['IN_TRANSIT', 'ARRIVED'],
  FAILED: ACTIVE,
};

// Every change to a delivery locks its order first, so rider and store actions cannot interleave.
const lockOrder = (db, deliveryId) =>
  db.$queryRaw`SELECT o.id FROM "Order" o JOIN "Delivery" d ON d."orderId" = o.id WHERE d.id = ${deliveryId} FOR UPDATE OF o`;

const include = { order: true, rider: true, events: { orderBy: { createdAt: 'asc' } } };

/** What anyone holding the tracking code may see. */
export function trackingView(delivery) {
  const { order, rider } = delivery;
  const active = ACTIVE.includes(delivery.status);
  // The rider's position is only shared once they are carrying this order.
  const location =
    MOVING.includes(delivery.status) && rider?.lat != null
      ? { lat: rider.lat, lng: rider.lng, updatedAt: rider.lastSeenAt }
      : null;
  const distanceKm = location ? roadDistanceKm(location, order) : null;
  return {
    trackingCode: delivery.trackingCode,
    orderNumber: order.number,
    status: delivery.status,
    destination: { address: order.address, lat: order.lat, lng: order.lng },
    rider: active && rider ? { name: rider.name, phone: rider.phone, location } : null,
    remainingDistanceKm: distanceKm,
    etaMinutes: distanceKm === null ? null : etaMinutes(distanceKm),
    timeline: delivery.events.map((e) => ({ status: e.status, at: e.createdAt })),
  };
}

export async function findByTrackingCode(trackingCode) {
  const delivery = await prisma.delivery.findUnique({ where: { trackingCode }, include });
  if (!delivery) throw notFound('Tracking code not found');
  return delivery;
}

export async function publish(deliveryId) {
  const delivery = await prisma.delivery.findUnique({ where: { id: deliveryId }, include });
  const view = trackingView(delivery);
  bus.emit(`track:${delivery.trackingCode}`, { event: 'tracking', data: view });
  bus.emit('admin', { event: 'delivery', data: { deliveryId, ...view } });
  return delivery;
}

export async function assignRider(deliveryId, riderId) {
  const rider = await prisma.rider.findUnique({ where: { id: riderId } });
  if (!rider?.active) throw badRequest('Rider not found or inactive');

  await prisma.$transaction(async (db) => {
    await lockOrder(db, deliveryId);
    // Reassignment is allowed until the order has been picked up, or after a failed attempt.
    const changed = await db.delivery.updateMany({
      where: {
        id: deliveryId,
        status: { in: ['UNASSIGNED', 'ASSIGNED', 'FAILED'] },
        order: { status: { not: 'CANCELLED' } },
      },
      data: {
        riderId,
        status: 'ASSIGNED',
        assignedAt: new Date(),
        pickedUpAt: null,
        codeAttempts: 0,
      },
    });
    if (!changed.count) {
      const exists = await db.delivery.findUnique({ where: { id: deliveryId } });
      throw exists ? conflict('This delivery cannot be assigned now') : notFound('Delivery not found');
    }
    await db.deliveryEvent.create({
      data: { deliveryId, status: 'ASSIGNED', note: `Assigned to ${rider.name}` },
    });
  });
  return publish(deliveryId);
}

export async function updateStatus({ deliveryId, rider, status, note, deliveryCode }) {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, riderId: rider.id },
    include: { order: true },
  });
  if (!delivery) throw notFound('Delivery not found');
  if (!FROM[status].includes(delivery.status)) {
    throw conflict(`Cannot change status from ${delivery.status} to ${status}`);
  }

  if (status === 'DELIVERED') {
    // Count the attempt atomically so parallel guesses cannot exceed the limit.
    const attempt = await prisma.delivery.updateMany({
      where: { id: deliveryId, codeAttempts: { lt: MAX_CODE_ATTEMPTS } },
      data: { codeAttempts: { increment: 1 } },
    });
    if (!attempt.count) throw conflict('Too many wrong codes. Ask the store to confirm delivery.');
    if (deliveryCode !== delivery.deliveryCode) throw badRequest('Incorrect delivery code');
  }

  const alerts = [];
  await prisma.$transaction(async (db) => {
    await lockOrder(db, deliveryId);
    const now = new Date();
    const changed = await db.delivery.updateMany({
      where: { id: deliveryId, riderId: rider.id, status: delivery.status },
      data: {
        status,
        pickedUpAt: status === 'PICKED_UP' ? now : undefined,
        deliveredAt: status === 'DELIVERED' ? now : undefined,
      },
    });
    if (!changed.count) throw conflict('Delivery changed. Refresh and try again.');
    await db.deliveryEvent.create({ data: { deliveryId, status, note } });

    const { order } = delivery;
    if (status === 'PICKED_UP') {
      await db.order.update({ where: { id: order.id }, data: { status: 'OUT_FOR_DELIVERY' } });
      await notifyCustomer(db, {
        email: order.customerEmail,
        type: 'delivery.picked_up',
        title: `Order #${order.number} is on the way`,
        body: `${rider.name} (${rider.phone}) has picked up your order.`,
        orderId: order.id,
      });
    }
    if (status === 'DELIVERED') {
      await db.order.update({ where: { id: order.id }, data: { status: 'DELIVERED' } });
    }
    if (status === 'DELIVERED' || status === 'FAILED') {
      alerts.push(
        await notifyMerchant(db, {
          type: `delivery.${status.toLowerCase()}`,
          title: `Order #${order.number} ${status === 'DELIVERED' ? 'delivered' : 'delivery FAILED'}`,
          body: `Rider: ${rider.name}${note ? `\nNote: ${note}` : ''}`,
          orderId: order.id,
        }),
      );
    }
  });
  announce(...alerts);
  return publish(deliveryId);
}

export async function updateRiderLocation(riderId, { lat, lng }) {
  await prisma.rider.update({
    where: { id: riderId },
    data: { lat, lng, lastSeenAt: new Date() },
  });
  const active = await prisma.delivery.findMany({
    where: { riderId, status: { in: MOVING } },
    select: { id: true },
  });
  await Promise.all(active.map((d) => publish(d.id)));
}
