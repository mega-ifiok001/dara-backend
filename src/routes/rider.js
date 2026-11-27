import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { latitude, longitude, parse } from '../lib/validate.js';
import { ACTIVE, updateRiderLocation, updateStatus } from '../services/delivery.js';

export const riderRouter = Router();

// This is a public test service. Use one dedicated test rider identity so rider
// routes can be exercised without exposing or selecting a real rider account.
riderRouter.use(async (req, _res, next) => {
  req.rider = await prisma.rider.upsert({
    where: { phone: 'PUBLIC-TEST-RIDER' },
    create: {
      name: 'Public Test Rider',
      phone: 'PUBLIC-TEST-RIDER',
      tokenHash: 'public-test-rider-token-hash',
    },
    update: { active: true },
  });
  next();
});

// Riders never receive the delivery code: the customer has to give it to them.
const view = ({ id, status, trackingCode, order }) => ({
  id,
  status,
  trackingCode,
  order: {
    number: order.number,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    addressNote: order.addressNote,
    lat: order.lat,
    lng: order.lng,
    items: order.items.map(({ name, quantity }) => ({ name, quantity })),
  },
});

riderRouter.get('/deliveries', async (req, res) => {
  const deliveries = await prisma.delivery.findMany({
    where: { riderId: req.rider.id, status: { in: ACTIVE } },
    include: { order: { include: { items: true } } },
    orderBy: { assignedAt: 'asc' },
  });
  res.json({ deliveries: deliveries.map(view) });
});

riderRouter.patch('/deliveries/:id/status', async (req, res) => {
  const body = parse(
    z.object({
      status: z.enum(['PICKED_UP', 'IN_TRANSIT', 'ARRIVED', 'DELIVERED', 'FAILED']),
      note: z.string().trim().max(300).optional(),
      deliveryCode: z.string().optional(),
    }),
    req.body,
  );
  const delivery = await updateStatus({ deliveryId: req.params.id, rider: req.rider, ...body });
  res.json({ delivery: { id: delivery.id, status: delivery.status } });
});

riderRouter.post('/location', async (req, res) => {
  const location = parse(
    z.object({ lat: z.number().pipe(latitude), lng: z.number().pipe(longitude) }),
    req.body,
  );
  await updateRiderLocation(req.rider.id, location);
  res.status(204).end();
});
