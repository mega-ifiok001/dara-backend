import { config } from '../config.js';
import { prisma } from '../db.js';
import { safeEqual, sha256 } from './crypto.js';
import { unauthorized } from './errors.js';

export function requireAdmin(req, _res, next) {
  if (!safeEqual(req.get('x-api-key'), config.ADMIN_API_KEY)) throw unauthorized();
  next();
}

export async function requireRider(req, _res, next) {
  const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw unauthorized();
  const rider = await prisma.rider.findUnique({ where: { tokenHash: sha256(token) } });
  if (!rider || !rider.active) throw unauthorized();
  req.rider = rider;
  next();
}
