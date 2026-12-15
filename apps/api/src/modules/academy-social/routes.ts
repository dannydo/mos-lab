import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  canAccessAcademySocialRadar,
  type BulkCreateSocialSourcesRequest,
  type CreateSocialCrawlSourceRequest,
  type DiscoverSocialSourcesRequest,
  type ListSocialQuestionsParams,
  type PromoteSocialQuestionRequest,
  type SocialWorkerDiscoveryResultRequest,
  type SocialWorkerHeartbeatRequest,
  type SocialWorkerIngestRequest,
  type SubmitSocialReplyRequest,
  type UpdateSocialCrawlSourceRequest,
  type UpdateSocialEngagementRequest,
  type UpsertSocialKnowledgeItemRequest,
} from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import {
  createSocialSource,
  deleteSocialKnowledgeItem,
  deleteSocialSource,
  getSocialRadarKpiSummary,
  listSocialKnowledgeItems,
  listSocialSources,
  listWorkerNodes,
  recordWorkerHeartbeat,
  seedStarterSocialRadarData,
  updateSocialSource,
  upsertSocialKnowledgeItem,
} from './academy-social-admin.service.js';
import { bulkCreateSocialSources, discoverSocialCrawlSources } from './academy-social-discovery.service.js';
import { claimPendingDiscoveryJob, completeDiscoveryJob } from './academy-social-discovery-broker.js';
import { ingestSocialWorkerBatch, listSocialQuestions } from './academy-social-ingest.service.js';
import {
  AcademySocialError,
  claimSocialQuestion,
  dismissSocialQuestion,
  promoteQuestionToAcademyLead,
  reclaimExpiredSocialLocksAndSla,
  regenerateSocialDrafts,
  releaseSocialQuestion,
  submitSocialReply,
  updateSalesPresence,
  updateSocialEngagement,
  type SocialActor,
} from './academy-social-queue.service.js';
import { academySocialRealtimeHub } from './academy-social-realtime.hub.js';
import { requireSocialCrawlerWorkerAuth } from './academy-social-worker.auth.js';

function actorFrom(request: FastifyRequest): SocialActor {
  return {
    id: request.user.id,
    role: request.user.role,
    displayName: request.user.displayName,
    email: request.user.email,
  };
}

async function requireSocialRadarAccess(request: FastifyRequest, reply: FastifyReply) {
  await requireAuth(request, reply);
  if (reply.sent) return;
  if (!canAccessAcademySocialRadar(request.user)) {
    return reply.status(403).send({
      error: 'Forbidden',
      message: 'Academy Social Radar mặc định chỉ dành cho Admin (Zero-Trust UI-010).',
    });
  }
}

function parsePositiveId(value: string, label: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new AcademySocialError(`${label} không hợp lệ.`);
  return id;
}

function handleRouteError(fastify: FastifyInstance, reply: FastifyReply, err: unknown, context: string) {
  if (err instanceof AcademySocialError) {
    return reply.status(err.statusCode).send({ error: err.name, message: err.message });
  }
  fastify.log.error(err, context);
  return reply.status(500).send({ error: 'Internal Server Error', message: 'Không thể xử lý yêu cầu Social Radar.' });
}

export function startSocialRadarSlaScheduler(fastify: FastifyInstance): () => void {
  const timer = setInterval(() => {
    reclaimExpiredSocialLocksAndSla(fastify).catch((err) => {
      fastify.log.warn({ err }, 'Social Radar SLA reclaim sweep failed');
    });
  }, 60_000);
  timer.unref();
  return () => clearInterval(timer);
}

export async function academySocialRoutes(fastify: FastifyInstance) {
  // ── Zorin AG Worker Endpoints (Signed Worker Token, NOT JWT) ───────────────────
  fastify.get(
    '/academy-social/worker/config',
    { preHandler: [requireSocialCrawlerWorkerAuth] },
    async (request, reply) => {
      try {
        const sources = await listSocialSources(fastify);
        return {
          sources: sources.filter((s) => s.isActive),
          serverTime: new Date().toISOString(),
        };
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'GET /academy-social/worker/config');
      }
    }
  );

  fastify.post(
    '/academy-social/worker/ingest',
    { preHandler: [requireSocialCrawlerWorkerAuth] },
    async (request, reply) => {
      try {
        const body = request.body as SocialWorkerIngestRequest;
        if (!body?.workerKey || !Array.isArray(body.items)) {
          throw new AcademySocialError('Payload ingest không hợp lệ (thiếu workerKey hoặc items).');
        }
        return await ingestSocialWorkerBatch(fastify, body);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/worker/ingest');
      }
    }
  );

  fastify.post(
    '/academy-social/worker/heartbeat',
    { preHandler: [requireSocialCrawlerWorkerAuth] },
    async (request, reply) => {
      try {
        const body = request.body as SocialWorkerHeartbeatRequest;
        if (!body?.workerKey || !Array.isArray(body.profiles)) {
          throw new AcademySocialError('Payload heartbeat không hợp lệ.');
        }
        const node = await recordWorkerHeartbeat(fastify, body);
        return { ok: true, node };
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/worker/heartbeat');
      }
    }
  );

  fastify.get(
    '/academy-social/worker/discovery-jobs/next',
    { preHandler: [requireSocialCrawlerWorkerAuth] },
    async (_request, reply) => {
      try {
        return { job: claimPendingDiscoveryJob() };
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'GET /academy-social/worker/discovery-jobs/next');
      }
    }
  );

  fastify.post(
    '/academy-social/worker/discovery-jobs/:jobId/result',
    { preHandler: [requireSocialCrawlerWorkerAuth] },
    async (request, reply) => {
      try {
        const { jobId } = request.params as { jobId: string };
        const body = request.body as SocialWorkerDiscoveryResultRequest;
        if (!jobId || !body?.workerKey || !Array.isArray(body.candidates)) {
          throw new AcademySocialError('Payload discovery result không hợp lệ.');
        }
        const matched = completeDiscoveryJob(jobId, body);
        return { ok: true, matched };
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/worker/discovery-jobs/:jobId/result');
      }
    }
  );

  // ── Staff / Admin Workbench Endpoints (Admin-only Zero-Trust UI-010) ──────────
  fastify.get('/academy-social/stream', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    academySocialRealtimeHub.registerSseClient(reply, request.user.id);
    return reply;
  });

  fastify.post('/academy-social/presence', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      const body = (request.body || {}) as { isOnline?: boolean; acceptsHotAutoAssign?: boolean };
      return await updateSalesPresence(fastify, actorFrom(request), {
        isOnline: body.isOnline !== false,
        acceptsHotAutoAssign: body.acceptsHotAutoAssign,
      });
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'POST /academy-social/presence');
    }
  });

  fastify.get('/academy-social/questions', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      const query = (request.query || {}) as ListSocialQuestionsParams;
      return await listSocialQuestions(fastify, actorFrom(request), query);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'GET /academy-social/questions');
    }
  });

  fastify.post(
    '/academy-social/questions/:id/claim',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await claimSocialQuestion(fastify, actorFrom(request), id);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/claim');
      }
    }
  );

  fastify.post(
    '/academy-social/questions/:id/release',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await releaseSocialQuestion(fastify, actorFrom(request), id);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/release');
      }
    }
  );

  fastify.post(
    '/academy-social/questions/:id/regenerate-drafts',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await regenerateSocialDrafts(fastify, id);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/regenerate-drafts');
      }
    }
  );

  fastify.post(
    '/academy-social/questions/:id/reply',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await submitSocialReply(fastify, actorFrom(request), id, request.body as SubmitSocialReplyRequest);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/reply');
      }
    }
  );

  fastify.patch(
    '/academy-social/questions/:id/engagement',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await updateSocialEngagement(
          fastify,
          actorFrom(request),
          id,
          request.body as UpdateSocialEngagementRequest
        );
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'PATCH /academy-social/questions/:id/engagement');
      }
    }
  );

  fastify.post(
    '/academy-social/questions/:id/promote',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await promoteQuestionToAcademyLead(
          fastify,
          actorFrom(request),
          id,
          request.body as PromoteSocialQuestionRequest
        );
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/promote');
      }
    }
  );

  fastify.post(
    '/academy-social/questions/:id/dismiss',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Question ID');
        return await dismissSocialQuestion(fastify, actorFrom(request), id);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/questions/:id/dismiss');
      }
    }
  );

  fastify.post('/academy-social/demo-seed', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      return await seedStarterSocialRadarData(fastify, request.user.id);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'POST /academy-social/demo-seed');
    }
  });

  fastify.get('/academy-social/sources', { preHandler: [requireSocialRadarAccess] }, async (_request, reply) => {
    try {
      return { items: await listSocialSources(fastify) };
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'GET /academy-social/sources');
    }
  });

  fastify.post('/academy-social/sources', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      return await createSocialSource(fastify, request.user.id, request.body as CreateSocialCrawlSourceRequest);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'POST /academy-social/sources');
    }
  });

  fastify.post(
    '/academy-social/sources/discover',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        return await discoverSocialCrawlSources(fastify, request.body as DiscoverSocialSourcesRequest);
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'POST /academy-social/sources/discover');
      }
    }
  );

  fastify.post('/academy-social/sources/bulk', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      return await bulkCreateSocialSources(fastify, request.user.id, request.body as BulkCreateSocialSourcesRequest);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'POST /academy-social/sources/bulk');
    }
  });

  fastify.patch('/academy-social/sources/:id', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      const id = parsePositiveId((request.params as { id: string }).id, 'Source ID');
      return await updateSocialSource(fastify, id, request.body as UpdateSocialCrawlSourceRequest);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'PATCH /academy-social/sources/:id');
    }
  });

  fastify.delete('/academy-social/sources/:id', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      const id = parsePositiveId((request.params as { id: string }).id, 'Source ID');
      await deleteSocialSource(fastify, id);
      return { ok: true };
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'DELETE /academy-social/sources/:id');
    }
  });

  fastify.get('/academy-social/knowledge', { preHandler: [requireSocialRadarAccess] }, async (_request, reply) => {
    try {
      return { items: await listSocialKnowledgeItems(fastify) };
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'GET /academy-social/knowledge');
    }
  });

  fastify.post('/academy-social/knowledge', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      return await upsertSocialKnowledgeItem(
        fastify,
        request.user.id,
        request.body as UpsertSocialKnowledgeItemRequest
      );
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'POST /academy-social/knowledge');
    }
  });

  fastify.patch('/academy-social/knowledge/:id', { preHandler: [requireSocialRadarAccess] }, async (request, reply) => {
    try {
      const id = parsePositiveId((request.params as { id: string }).id, 'Knowledge ID');
      return await upsertSocialKnowledgeItem(
        fastify,
        request.user.id,
        request.body as UpsertSocialKnowledgeItemRequest,
        id
      );
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'PATCH /academy-social/knowledge/:id');
    }
  });

  fastify.delete(
    '/academy-social/knowledge/:id',
    { preHandler: [requireSocialRadarAccess] },
    async (request, reply) => {
      try {
        const id = parsePositiveId((request.params as { id: string }).id, 'Knowledge ID');
        await deleteSocialKnowledgeItem(fastify, id);
        return { ok: true };
      } catch (err) {
        return handleRouteError(fastify, reply, err, 'DELETE /academy-social/knowledge/:id');
      }
    }
  );

  fastify.get('/academy-social/workers', { preHandler: [requireSocialRadarAccess] }, async (_request, reply) => {
    try {
      return { items: await listWorkerNodes(fastify) };
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'GET /academy-social/workers');
    }
  });

  fastify.get('/academy-social/analytics', { preHandler: [requireSocialRadarAccess] }, async (_request, reply) => {
    try {
      return await getSocialRadarKpiSummary(fastify);
    } catch (err) {
      return handleRouteError(fastify, reply, err, 'GET /academy-social/analytics');
    }
  });
}
