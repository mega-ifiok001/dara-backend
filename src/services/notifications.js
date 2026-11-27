import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { bus } from '../lib/events.js';
import { logger } from '../lib/logger.js';

const MAX_ATTEMPTS = 5;
const emailEnabled = () => Boolean(config.SMTP_HOST && config.EMAIL_FROM);
const telegramEnabled = () => Boolean(config.TELEGRAM_BOT_TOKEN && config.TELEGRAM_CHAT_ID);

let transport;
const mailer = () =>
  (transport ??= nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  }));

export const naira = (kobo) =>
  `NGN ${(kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;

/**
 * Saves merchant notifications. Pass a transaction client so they are only
 * stored if the change that caused them commits. Call announce() afterwards.
 */
export async function notifyMerchant(db, { type, title, body, orderId }) {
  const base = { type, title, body, orderId };
  const dashboard = await db.notification.create({
    data: { ...base, channel: 'dashboard', status: 'SENT' },
  });
  if (emailEnabled() && config.MERCHANT_EMAIL) {
    await db.notification.create({
      data: { ...base, channel: 'email', recipient: config.MERCHANT_EMAIL },
    });
  }
  if (telegramEnabled()) {
    await db.notification.create({
      data: { ...base, channel: 'telegram', recipient: config.TELEGRAM_CHAT_ID },
    });
  }
  return dashboard;
}

export async function notifyCustomer(db, { email, type, title, body, orderId }) {
  if (!emailEnabled()) return;
  await db.notification.create({
    data: { type, title, body, orderId, channel: 'email', recipient: email },
  });
}

/** Pushes saved notifications to live dashboards and starts sending the rest. */
export function announce(...notifications) {
  for (const n of notifications.filter(Boolean)) {
    bus.emit('admin', { event: 'notification', data: n });
  }
  flushOutbox().catch((err) => logger.error({ err }, 'Outbox flush failed'));
}

async function deliver(n) {
  if (n.channel === 'email') {
    await mailer().sendMail({
      from: config.EMAIL_FROM,
      to: n.recipient,
      subject: n.title,
      text: n.body,
    });
    return;
  }
  const response = await fetch(
    `https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: n.recipient, text: `${n.title}\n\n${n.body}` }),
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) throw new Error(`Telegram responded ${response.status}`);
}

let flushing = false;

export async function flushOutbox() {
  if (flushing) return;
  flushing = true;
  try {
    // SENDING rows past their lease belong to a process that died mid-send.
    const due = {
      status: { in: ['PENDING', 'SENDING'] },
      nextAttemptAt: { lte: new Date() },
    };
    const batch = await prisma.notification.findMany({
      where: due,
      take: 20,
      orderBy: { createdAt: 'asc' },
    });
    for (const n of batch) {
      const claim = await prisma.notification.updateMany({
        where: { id: n.id, ...due },
        data: { status: 'SENDING', nextAttemptAt: new Date(Date.now() + 120_000) },
      });
      if (!claim.count) continue;
      try {
        await deliver(n);
        await prisma.notification.update({
          where: { id: n.id },
          data: { status: 'SENT', attempts: n.attempts + 1, lastError: null },
        });
      } catch (error) {
        const attempts = n.attempts + 1;
        await prisma.notification.update({
          where: { id: n.id },
          data: {
            attempts,
            status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
            lastError: String(error.message).slice(0, 500),
            nextAttemptAt: new Date(Date.now() + 2 ** attempts * 30_000),
          },
        });
        logger.warn({ id: n.id, channel: n.channel, err: error.message }, 'Notification failed');
      }
    }
  } finally {
    flushing = false;
  }
}

export function startOutboxWorker(intervalMs = 15_000) {
  const timer = setInterval(
    () => flushOutbox().catch((err) => logger.error({ err }, 'Outbox flush failed')),
    intervalMs,
  );
  return () => clearInterval(timer);
}
