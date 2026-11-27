import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { closeStreams } from './lib/events.js';
import { logger } from './lib/logger.js';
import { startOutboxWorker } from './services/notifications.js';

const server = createApp().listen(config.PORT, (error) => {
  if (error) throw error;
  logger.info(`Dara API listening on port ${config.PORT}`);
});
const stopWorker = startOutboxWorker();

function shutdown() {
  stopWorker();
  closeStreams();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
