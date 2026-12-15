import type { FastifyInstance } from 'fastify';
import type { FleetBridgeHeartbeatPayload } from '@mos-lab/shared';
import { requireBridgeToken } from './bridge-auth.js';
import { buildDesiredFleetStaff } from './desired-staff.service.js';
import { CompanyAssetsServiceError } from './company-assets.service.js';
import { claimNextFleetJob, completeFleetJob, processBridgeHeartbeat } from './fleet-ops.service.js';

export async function companyAssetsBridgeRoutes(fastify: FastifyInstance) {
  fastify.post('/company-assets/bridge/heartbeat', { preHandler: [requireBridgeToken] }, async (request, reply) => {
    const payload = (request.body || {}) as FleetBridgeHeartbeatPayload;
    if (!payload.agentName) {
      return reply.status(400).send({ error: 'Bad Request', message: 'agentName is required' });
    }
    const result = await processBridgeHeartbeat(fastify, payload);
    return { success: true, ...result };
  });

  fastify.get('/company-assets/bridge/desired-staff', { preHandler: [requireBridgeToken] }, async () => {
    return buildDesiredFleetStaff(fastify);
  });

  fastify.post('/company-assets/bridge/jobs/claim', { preHandler: [requireBridgeToken] }, async (request) => {
    const body = (request.body || {}) as { agentName?: string };
    const job = await claimNextFleetJob(fastify, body.agentName || 'zorin-ag');
    return { job };
  });

  fastify.post(
    '/company-assets/bridge/jobs/:jobId/complete',
    { preHandler: [requireBridgeToken] },
    async (request, reply) => {
      const { jobId } = request.params as { jobId: string };
      const numericId = parseInt(jobId, 10);
      if (Number.isNaN(numericId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'jobId không hợp lệ.' });
      }
      const body = (request.body || {}) as {
        status?: 'SUCCEEDED' | 'FAILED';
        resultSummary?: string;
        outputLog?: string;
      };
      if (body.status !== 'SUCCEEDED' && body.status !== 'FAILED') {
        return reply.status(400).send({ error: 'Bad Request', message: 'status phải là SUCCEEDED hoặc FAILED.' });
      }
      try {
        const job = await completeFleetJob(fastify, numericId, {
          status: body.status,
          resultSummary: body.resultSummary,
          outputLog: body.outputLog,
        });
        return { job };
      } catch (err) {
        if (err instanceof CompanyAssetsServiceError) {
          return reply.status(err.statusCode).send({ error: 'Error', message: err.message });
        }
        throw err;
      }
    }
  );
}
