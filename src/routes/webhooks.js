import express, { Router } from 'express';
import { HttpError, unauthorized } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { settlePayment } from '../services/payments.js';
import { isValidWebhook } from '../services/paystack.js';

export const webhookRouter = Router();

// The raw bytes are needed to check the signature, so this runs before express.json().
webhookRouter.post(
  '/paystack',
  express.raw({ type: '*/*', limit: '1mb' }),
  async (req, res) => {
    if (!isValidWebhook(req.body, req.headers)) throw unauthorized('Invalid signature');

    let payload;
    try {
      payload = JSON.parse(req.body.toString('utf8'));
    } catch {
      throw new HttpError(400, 'Invalid JSON');
    }

    if (payload.event === 'charge.success' && payload.data?.reference) {
      try {
        await settlePayment(payload.data.reference);
      } catch (error) {
        // A reference we do not know (e.g. another app on the same Paystack account)
        // is acknowledged. Anything else returns an error so Paystack retries.
        if (error.status !== 404) throw error;
        logger.warn({ reference: payload.data.reference }, 'Webhook for unknown reference');
      }
    }
    res.sendStatus(200);
  },
);
