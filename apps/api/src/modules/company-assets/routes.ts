import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  canManageCompanyAssets,
  type CreateAssetHandoverInput,
  type CreateCompanyAssetInput,
  type CreateFleetAccessRuleInput,
  type CreateFleetJobInput,
  type UpdateCompanyAssetInput,
} from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import { companyAssetsBridgeRoutes } from './bridge.routes.js';
import {
  CompanyAssetsServiceError,
  createAsset,
  createHandover,
  getAssetDetail,
  getAssetsSummary,
  listAssets,
  updateAsset,
} from './company-assets.service.js';
import {
  cancelFleetJob,
  createAccessRule,
  createFleetJob,
  deleteAccessRule,
  getBridgeStatus,
  listAccessRules,
  listFleetJobs,
} from './fleet-ops.service.js';

function ensureAssetManager(request: FastifyRequest, reply: FastifyReply): boolean {
  if (!canManageCompanyAssets(request.user?.role)) {
    void reply.status(403).send({
      error: 'Forbidden',
      message: 'Chỉ Admin hoặc Nhân sự (HR) mới có quyền truy cập Quản lý Tài sản Công ty.',
    });
    return false;
  }
  return true;
}

function handleServiceError(reply: FastifyReply, err: unknown) {
  if (err instanceof CompanyAssetsServiceError) {
    return reply.status(err.statusCode).send({ error: 'Error', message: err.message });
  }
  const code = (err as { code?: string })?.code;
  if (code === 'P2002') {
    return reply.status(409).send({
      error: 'Conflict',
      message: 'Mã tài sản, số serial hoặc hostname đã tồn tại.',
    });
  }
  throw err;
}

export async function companyAssetsRoutes(fastify: FastifyInstance) {
  // Zorin AG pull-based bridge endpoints (Bearer FLEET_BRIDGE_TOKEN)
  await fastify.register(companyAssetsBridgeRoutes);

  fastify.get('/company-assets/summary', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    return getAssetsSummary(fastify);
  });

  fastify.get('/company-assets/bridge-status', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const agents = await getBridgeStatus(fastify);
    return { agents };
  });

  fastify.get('/company-assets/access-rules', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { assetId } = request.query as { assetId?: string };
    const parsedId = assetId ? parseInt(assetId, 10) : undefined;
    const rules = await listAccessRules(fastify, Number.isNaN(parsedId) ? undefined : parsedId);
    return { rules };
  });

  fastify.post('/company-assets/access-rules', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    try {
      const rule = await createAccessRule(fastify, request.body as CreateFleetAccessRuleInput, request.user.id);
      return reply.status(201).send({ rule });
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.delete('/company-assets/access-rules/:ruleId', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { ruleId } = request.params as { ruleId: string };
    const numericId = parseInt(ruleId, 10);
    if (Number.isNaN(numericId))
      return reply.status(400).send({ error: 'Bad Request', message: 'ruleId không hợp lệ.' });
    try {
      await deleteAccessRule(fastify, numericId);
      return { success: true };
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.get('/company-assets/jobs', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { assetId } = request.query as { assetId?: string };
    const parsedId = assetId ? parseInt(assetId, 10) : undefined;
    const jobs = await listFleetJobs(fastify, Number.isNaN(parsedId) ? undefined : parsedId);
    return { jobs };
  });

  fastify.post('/company-assets/jobs', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    try {
      const job = await createFleetJob(fastify, request.body as CreateFleetJobInput, {
        id: request.user.id,
        role: request.user.role,
      });
      return reply.status(201).send({ job });
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.post('/company-assets/jobs/:jobId/cancel', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { jobId } = request.params as { jobId: string };
    const numericId = parseInt(jobId, 10);
    if (Number.isNaN(numericId))
      return reply.status(400).send({ error: 'Bad Request', message: 'jobId không hợp lệ.' });
    try {
      const job = await cancelFleetJob(fastify, numericId, { id: request.user.id, role: request.user.role });
      return { job };
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.get('/company-assets', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const q = request.query as {
      category?: string;
      status?: string;
      isFleetManaged?: string;
      fleetOnline?: string;
      custodianStaffId?: string;
      keyword?: string;
    };
    const assets = await listAssets(fastify, {
      category: q.category || undefined,
      status: q.status || undefined,
      isFleetManaged: q.isFleetManaged === 'true' ? true : q.isFleetManaged === 'false' ? false : undefined,
      fleetOnline: q.fleetOnline === 'true' ? true : q.fleetOnline === 'false' ? false : undefined,
      custodianStaffId: q.custodianStaffId ? parseInt(q.custodianStaffId, 10) : undefined,
      keyword: q.keyword || undefined,
    });
    return { assets };
  });

  fastify.get('/company-assets/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { id } = request.params as { id: string };
    const numericId = parseInt(id, 10);
    if (Number.isNaN(numericId)) return reply.status(400).send({ error: 'Bad Request', message: 'ID không hợp lệ.' });
    try {
      return await getAssetDetail(fastify, numericId);
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.post('/company-assets', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    try {
      const asset = await createAsset(fastify, request.body as CreateCompanyAssetInput, request.user.id);
      return reply.status(201).send({ asset });
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.patch('/company-assets/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { id } = request.params as { id: string };
    const numericId = parseInt(id, 10);
    if (Number.isNaN(numericId)) return reply.status(400).send({ error: 'Bad Request', message: 'ID không hợp lệ.' });
    try {
      const asset = await updateAsset(fastify, numericId, request.body as UpdateCompanyAssetInput);
      return { asset };
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });

  fastify.post('/company-assets/:id/handovers', { preHandler: [requireAuth] }, async (request, reply) => {
    if (!ensureAssetManager(request, reply)) return;
    const { id } = request.params as { id: string };
    const numericId = parseInt(id, 10);
    if (Number.isNaN(numericId)) return reply.status(400).send({ error: 'Bad Request', message: 'ID không hợp lệ.' });
    try {
      const result = await createHandover(
        fastify,
        numericId,
        request.body as CreateAssetHandoverInput,
        request.user.id
      );
      return reply.status(201).send(result);
    } catch (err) {
      return handleServiceError(reply, err);
    }
  });
}
