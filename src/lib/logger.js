import pino from 'pino';
import { config } from '../config.js';

export const logger = pino({
  level: config.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: [
    'req.headers.authorization',
    'req.headers["x-api-key"]',
    'req.headers["x-order-token"]',
    'req.headers.cookie',
  ],
});
