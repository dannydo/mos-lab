import type { FastifyInstance } from 'fastify';
import { happyCallService } from './happy-call.service.js';

export function registerHappyCallCron(fastify: FastifyInstance): void {
  let running = false;
  const run = async (phase: string) => {
    if (running) return;
    running = true;
    try {
      await happyCallService.generateDailyTasks(fastify);
    } catch (err) {
      fastify.log.error(err, `[HappyCallCron] Failed ${phase} task generation`);
    } finally {
      running = false;
    }
  };

  // Initial run on startup (after 10s delay to allow server boot)
  const initialTimer = setTimeout(() => void run('initial'), 10_000);
  initialTimer.unref();

  // Run every 2 hours
  const INTERVAL_MS = 2 * 60 * 60 * 1000;
  const intervalTimer = setInterval(() => void run('scheduled'), INTERVAL_MS);
  intervalTimer.unref();

  fastify.addHook('onClose', async () => {
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  });

  fastify.log.info('[HappyCallCron] Registered Happy Call automated task generation cronjob');
}
