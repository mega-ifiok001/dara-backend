import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAdmin } from '../lib/auth.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { badRequest, conflict, notFound, unauthorized } from '../lib/errors.js';
import { sse } from '../lib/events.js';
import { parse, phone } from '../lib/validate.js';
import { assignRider, publish } from '../services/delivery.js';

export const adminRouter = Router();

// Browsers' EventSource cannot send headers, so the dashboard swaps its API key
// for a one-time ticket and opens the stream with that.
const tickets = new Map();

adminRouter.get('/stream', (req, res) => {
  const ticket = String(req.query.ticket ?? '');
  const expires = tickets.get(ticket);
  tickets.delete(ticket);
  if (!expires || expires < Date.now()) throw unauthorized('Invalid or expired ticket');
  sse(req, res, 'admin');
});

adminRouter.use(requireAdmin);

adminRouter.post('/stream-ticket', (_req, res) => {
  for (const [key, expires] of tickets) if (expires < Date.now()) tickets.delete(key);
  const ticket = randomToken();
  tickets.set(ticket, Date.now() + 60_000);
  res.status(201).json({ ticket, expiresInSeconds: 60 });
});

const page = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const paging = ({ page: n, pageSize }) => ({ skip: (n - 1) * pageSize, take: pageSize });

// ---------- Products ----------

const product = z.object({
  name: z.string().trim().min(1).max(150),
  description: z.string().max(1000).nullable().optional(),
  priceKobo: z.number().int().min(100).max(1_000_000_000),
  imageUrl: z.url().nullable().optional(),
  available: z.boolean().optional(),
});

adminRouter.get('/products', async (_req, res) => {
  res.json({ products: await prisma.product.findMany({ orderBy: { name: 'asc' } }) });
});

adminRouter.post('/products', async (req, res) => {
  const data = parse(product, req.body);
  res.status(201).json({ product: await prisma.product.create({ data }) });
});

adminRouter.patch('/products/:id', async (req, res) => {
  const data = parse(product.partial(), req.body);
  res.json({ product: await prisma.product.update({ where: { id: req.params.id }, data }) });
});

// ---------- Orders ----------

const orderInclude = {
  items: true,
  payments: { orderBy: { createdAt: 'desc' } },
  delivery: {
    include: { rider: { select: { id: true, name: true, phone: true } }, events: true },
  },
};
const adminOrder = ({ accessTokenHash, ...order }) => order;

adminRouter.get('/orders', async (req, res) => {
  const filter = parse(
    page.extend({
      status: z
        .enum([
          'PENDING_PAYMENT',
          'PAID',
          'PREPARING',
          'READY',
          'OUT_FOR_DELIVERY',
          'DELIVERED',
          'CANCELLED',
        ])
        .optional(),
    }),
    req.query,
  );
  const where = { status: filter.status };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      ...paging(filter),
    }),
    prisma.order.count({ where }),
  ]);
  res.json({ orders: orders.map(adminOrder), total, page: filter.page });
});

adminRouter.get('/orders/:id', async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: orderInclude,
  });
  if (!order) throw notFound('Order not found');
  res.json({ order: adminOrder(order) });
});

const ORDER_FROM = {
  PREPARING: ['PAID'],
  READY: ['PAID', 'PREPARING'],
  // Manual confirmation, e.g. when a rider is locked out of the delivery code.
  DELIVERED: ['OUT_FOR_DELIVERY'],
  CANCELLED: ['PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'],
};

adminRouter.patch('/orders/:id/status', async (req, res) => {
  const { status } = parse(
    z.object({ status: z.enum(['PREPARING', 'READY', 'DELIVERED', 'CANCELLED']) }),
    req.body,
  );
  const id = req.params.id;

  const deliveryId = await prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
    const order = await db.order.findUnique({ where: { id }, include: { delivery: true } });
    if (!order) throw notFound('Order not found');
    if (!ORDER_FROM[status].includes(order.status)) {
      throw conflict(`Cannot change order from ${order.status} to ${status}`);
    }
    const { delivery } = order;
    if (status === 'CANCELLED' && order.status === 'OUT_FOR_DELIVERY' && delivery?.status !== 'FAILED') {
      throw conflict('The rider has this order. Mark the delivery as failed before cancelling.');
    }
    if (status === 'DELIVERED' && delivery?.status === 'FAILED') {
      throw conflict('This delivery failed. Assign a rider again or cancel the order.');
    }
    await db.order.update({ where: { id }, data: { status } });
    if (delivery && (status === 'CANCELLED' || status === 'DELIVERED')) {
      await db.delivery.update({
        where: { id: delivery.id },
        data: {
          status,
          deliveredAt: status === 'DELIVERED' ? new Date() : undefined,
          events: { create: { status, note: 'Updated by store' } },
        },
      });
      return delivery.id;
    }
  });
  if (deliveryId) await publish(deliveryId);

  const order = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  res.json({
    order: adminOrder(order),
    // Refunds are not automatic: issue them from the Paystack dashboard.
    refundRequired: status === 'CANCELLED' && Boolean(order.paidAt),
  });
});

// ---------- Riders & deliveries ----------

const riderFields = { id: true, name: true, phone: true, active: true, lat: true, lng: true, lastSeenAt: true };

adminRouter.get('/riders', async (_req, res) => {
  res.json({ riders: await prisma.rider.findMany({ select: riderFields, orderBy: { name: 'asc' } }) });
});

adminRouter.post('/riders', async (req, res) => {
  const data = parse(z.object({ name: z.string().trim().min(2).max(100), phone }), req.body);
  const token = randomToken(32);
  const rider = await prisma.rider.create({
    data: { ...data, tokenHash: sha256(token) },
    select: riderFields,
  });
  // The token is shown once. Only its hash is stored.
  res.status(201).json({ rider, token });
});

adminRouter.patch('/riders/:id', async (req, res) => {
  const data = parse(
    z.object({ name: z.string().trim().min(2).optional(), active: z.boolean().optional() }),
    req.body,
  );
  res.json({
    rider: await prisma.rider.update({ where: { id: req.params.id }, data, select: riderFields }),
  });
});

adminRouter.post('/riders/:id/reset-token', async (req, res) => {
  const token = randomToken(32);
  await prisma.rider.update({ where: { id: req.params.id }, data: { tokenHash: sha256(token) } });
  res.json({ token });
});

adminRouter.get('/deliveries', async (req, res) => {
  const filter = parse(
    page.extend({
      status: z
        .enum(['UNASSIGNED', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'FAILED', 'CANCELLED'])
        .optional(),
    }),
    req.query,
  );
  const deliveries = await prisma.delivery.findMany({
    where: { status: filter.status },
    include: {
      order: { select: { id: true, number: true, address: true, status: true } },
      rider: { select: riderFields },
    },
    orderBy: { createdAt: 'desc' },
    ...paging(filter),
  });
  res.json({ deliveries });
});

adminRouter.post('/deliveries/:id/assign', async (req, res) => {
  const { riderId } = parse(z.object({ riderId: z.string().min(1) }), req.body);
  const delivery = await assignRider(req.params.id, riderId);
  res.json({ delivery: { id: delivery.id, status: delivery.status, riderId: delivery.riderId } });
});

// ---------- Notifications ----------

adminRouter.get('/notifications', async (req, res) => {
  const filter = parse(page.extend({ unread: z.enum(['true', 'false']).optional() }), req.query);
  const where = { channel: 'dashboard', readAt: filter.unread === 'true' ? null : undefined };
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...paging(filter) }),
    prisma.notification.count({ where: { channel: 'dashboard', readAt: null } }),
  ]);
  res.json({ notifications, unreadCount });
});

adminRouter.post('/notifications/read', async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string()).max(100).optional() }), req.body);
  if (ids && !ids.length) throw badRequest('ids cannot be empty; omit it to mark all as read');
  const { count } = await prisma.notification.updateMany({
    where: { channel: 'dashboard', readAt: null, id: ids ? { in: ids } : undefined },
    data: { readAt: new Date() },
  });
  res.json({ updated: count });
});

// Email/Telegram messages that gave up after repeated failures.
adminRouter.get('/notifications/failed', async (_req, res) => {
  res.json({
    notifications: await prisma.notification.findMany({
      where: { status: 'FAILED' },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  });
});
