import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config.js';
import { prisma } from './db.js';
import { logger } from './lib/logger.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { riderRouter } from './routes/rider.js';
import { webhookRouter } from './routes/webhooks.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  app.use(
    cors({
      origin: config.CORS_ORIGINS.split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    }),
  );
  app.use(
    pinoHttp({
      logger,
      // Query strings can hold addresses and stream tickets, so they are not logged.
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
      },
    }),
  );

  app.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });

  app.use('/api/webhooks', webhookRouter);
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/admin', adminRouter);
  app.use('/api/rider', riderRouter);
  app.use('/api', publicRouter);

  app.use((_req, res) => res.status(404).json({ error: 'Route not found' }));

  app.use((error, req, res, _next) => {
    let status = error.status ?? 500;
    let message = error.message;
    if (error.code === 'P2002') [status, message] = [409, 'That record already exists'];
    if (error.code === 'P2025') [status, message] = [404, 'Record not found'];
    if (error.type === 'entity.parse.failed') message = 'Invalid JSON';
    if (status >= 500) {
      logger.error({ err: error }, 'Request failed');
      if (status === 500) message = 'Something went wrong';
    }
    if (res.headersSent) return res.end();
    res.status(status).json({ error: message, details: error.details });
  });

  return app;
}
