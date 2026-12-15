import type { FastifyInstance } from 'fastify';
import { startBugReportCleanup } from '../modules/bug-reports/bug-report.service.js';
import { RequestClassificationService } from '../modules/bug-reports/request-classification.service.js';
import { RequestConversationService } from '../modules/bug-reports/request-conversation.service.js';
import { startRequestClassifierWorkerHealthMonitor } from '../modules/bug-reports/request-classifier-worker-health.service.js';
import { startPancakeAcademySync } from '../modules/academy-sales/pancake-sync.service.js';
import { startRecordingAnalyzer } from '../modules/omicall/analyzer.js';
import { startProjectionWorker } from '../modules/projections/projection-worker.service.js';
import { ExperienceJournalService } from '../modules/experience-journal/experience-journal.service.js';
import { registerHappyCallCron } from '../modules/cs/services/happy-call-cron.service.js';
import { registerCustomerCare24hCron } from '../modules/customer-care-24h/customer-care-24h-automation.service.js';
import { startBkReviewScheduler } from '../modules/kpi/services/bk-review/bk-review-scheduler.service.js';

/**
 * Registers background jobs that have zero dependency on API-process HTTP/SSE/in-memory
 * state and can run cleanly in either the standalone `mos-lab-worker` process or inline
 * when `ENABLE_BACKGROUND_WORKERS !== 'false'`.
 */
export function registerStandaloneBackgroundWorkers(fastify: FastifyInstance): void {
  startPancakeAcademySync(fastify);
  startRecordingAnalyzer(fastify);
  startProjectionWorker(fastify);
  startBugReportCleanup(fastify);
  startRequestClassifierWorkerHealthMonitor(fastify);
  registerHappyCallCron(fastify);
  registerCustomerCare24hCron(fastify);
  startBkReviewScheduler(fastify);

  const cleanupExperienceJournal = () =>
    ExperienceJournalService.cleanupExpired(fastify).catch((error) =>
      fastify.log.warn({ error }, 'Experience Journal retention cleanup failed')
    );
  const experienceJournalCleanupInitial = setTimeout(cleanupExperienceJournal, 60_000);
  experienceJournalCleanupInitial.unref();
  const experienceJournalCleanupInterval = setInterval(cleanupExperienceJournal, 24 * 60 * 60 * 1000);
  experienceJournalCleanupInterval.unref();

  const cleanupClassifications = () =>
    RequestClassificationService.cleanupExpired(fastify).catch((error) =>
      fastify.log.warn({ error }, 'Request classification cleanup failed')
    );
  const classificationCleanupInitial = setTimeout(cleanupClassifications, 45_000);
  classificationCleanupInitial.unref();
  const classificationCleanupInterval = setInterval(cleanupClassifications, 10 * 60 * 1000);
  classificationCleanupInterval.unref();

  const cleanupConversations = () =>
    RequestConversationService.cleanupExpired(fastify).catch((error) =>
      fastify.log.warn({ error }, 'Request conversation retention cleanup failed')
    );
  const conversationCleanupInitial = setTimeout(cleanupConversations, 50_000);
  conversationCleanupInitial.unref();
  const conversationCleanupInterval = setInterval(cleanupConversations, 10 * 60 * 1000);
  conversationCleanupInterval.unref();

  fastify.addHook('onClose', async () => {
    clearTimeout(experienceJournalCleanupInitial);
    clearInterval(experienceJournalCleanupInterval);
    clearTimeout(classificationCleanupInitial);
    clearInterval(classificationCleanupInterval);
    clearTimeout(conversationCleanupInitial);
    clearInterval(conversationCleanupInterval);
  });
}
