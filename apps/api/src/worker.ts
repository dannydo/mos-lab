process.env.TZ = 'Asia/Ho_Chi_Minh';

import Fastify from 'fastify';
import dotenv from 'dotenv';
import prismaPlugin from './plugins/prisma.js';
import cachePlugin from './plugins/cache.js';
import { assertSafeDevConfiguration, isSafeDev } from './safe-dev/runtime.js';
import { registerStandaloneBackgroundWorkers } from './workers/register-background-workers.js';

dotenv.config();
assertSafeDevConfiguration();

const workerApp = Fastify({
  logger: {
    level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'warn' : 'info'),
  },
});

async function startWorker() {
  if (isSafeDev()) {
    workerApp.log.info('Safe Dev enabled: standalone background worker exiting cleanly.');
    process.exit(0);
  }

  await workerApp.register(cachePlugin);
  await workerApp.register(prismaPlugin);
  registerStandaloneBackgroundWorkers(workerApp);
  await workerApp.ready();

  workerApp.log.warn('mos-lab standalone background worker is running.');

  // Keep the Node.js event loop alive even when individual cron/worker timers call .unref().
  const keepAliveTimer = setInterval(() => {}, 60 * 60 * 1000);

  const shutdown = async (signal: string) => {
    workerApp.log.warn({ signal }, 'Shutting down mos-lab background worker...');
    clearInterval(keepAliveTimer);
    try {
      await workerApp.close();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startWorker().catch((err) => {
  workerApp.log.error(err, 'Failed to start mos-lab background worker');
  process.exit(1);
});
