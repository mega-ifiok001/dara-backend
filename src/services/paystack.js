import crypto from 'node:crypto';
import { config } from '../config.js';
import { safeEqual } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

async function call(path, options = {}) {
  let response;
  let body;
  try {
    response = await fetch(`${config.PAYSTACK_BASE_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${config.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(15_000),
    });
    body = await response.json();
  } catch (error) {
    logger.error({ err: error, path }, 'Paystack request failed');
    throw new HttpError(502, 'Could not reach the payment provider. Please try again.');
  }
  if (!response.ok || !body.status) {
    logger.warn({ path, status: response.status, message: body.message }, 'Paystack rejected request');
    throw new HttpError(502, body.message || 'Payment provider error');
  }
  return body.data;
}

export const initializeTransaction = ({ email, amountKobo, reference, metadata }) =>
  call('/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email,
      amount: amountKobo,
      currency: 'NGN',
      reference,
      callback_url: config.PAYSTACK_CALLBACK_URL || undefined,
      metadata,
    }),
  });

export const verifyTransaction = (reference) =>
  call(`/transaction/verify/${encodeURIComponent(reference)}`);

const hmac = (key, ...parts) => {
  const digest = crypto.createHmac('sha512', key);
  for (const part of parts) digest.update(part);
  return digest.digest('hex');
};

/**
 * Supports both Paystack signature schemes:
 *  - Paystack-Signature: t=<unix seconds>,v1=...  (signing secret, whsec_...)
 *  - x-paystack-signature: HMAC of the raw body with the secret key (legacy)
 */
export function isValidWebhook(rawBody, headers, now = Date.now()) {
  if (!Buffer.isBuffer(rawBody)) return false;

  const signed = headers['paystack-signature'];
  if (signed && config.PAYSTACK_WEBHOOK_SECRET) {
    const parts = signed.split(',').map((p) => p.trim());
    const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2);
    if (!timestamp || !(Math.abs(now / 1000 - Number(timestamp)) <= 300)) return false;
    const expected = hmac(config.PAYSTACK_WEBHOOK_SECRET, `${timestamp}.`, rawBody);
    // Each v1 value may be prefixed with a key id; the hex digest is the final 128 chars.
    return parts
      .filter((p) => p.startsWith('v1='))
      .some((p) => safeEqual(p.slice(-128), expected));
  }

  const legacy = headers['x-paystack-signature'];
  return Boolean(legacy) && safeEqual(legacy, hmac(config.PAYSTACK_SECRET_KEY, rawBody));
}
