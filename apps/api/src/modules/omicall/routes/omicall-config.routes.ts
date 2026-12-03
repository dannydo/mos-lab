import type { FastifyInstance } from 'fastify';
import { OMICALL_TEAM_CALL_HOTLINES } from '@mos-lab/shared';
import { requireAuth, requireRole, type JwtUserPayload } from '../../../middlewares/auth.js';
import { decrypt } from '../../../utils/crypto.js';
import {
  listMergedOmicallConfigs,
  resolveSipConfigForUser,
  updateOmicallStaffAccess,
  upsertOmicallStaffConfig,
} from '../omicall-config.service.js';
import { countActiveSharedSlotsInGroup } from '../omicall-sip-pool.service.js';

export function registerOmicallConfigRoutes(fastify: FastifyInstance): void {
  // GET /api/omicall/config
  fastify.get('/omicall/config', { preHandler: [requireAuth, requireRole(['admin'])] }, async (_request, reply) => {
    try {
      return await listMergedOmicallConfigs(fastify);
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get OmiCall configs error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // POST /api/omicall/config
  fastify.post('/omicall/config', { preHandler: [requireAuth, requireRole(['admin'])] }, async (request, reply) => {
    const body = (request.body || {}) as {
      staffId: number;
      extension?: string | null;
      phoneNumber?: string | null;
      sipPassword?: string;
      isEnabled?: boolean;
      outboundHotlineMode?: string;
      accessMode?: string;
      poolGroup?: string | null;
    };

    if (!body.staffId) {
      return reply.status(400).send({ error: 'Bad Request', message: 'staffId is required' });
    }

    try {
      const res = await upsertOmicallStaffConfig(fastify, body);
      if (res.kind === 'bad_request') {
        return reply.status(400).send({ error: 'Bad Request', message: res.message });
      }
      if (res.kind === 'conflict') {
        return reply.status(409).send({ error: 'Conflict', message: res.message });
      }
      return res.data;
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Upsert OmiCall config error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // PATCH /api/omicall/config/:staffId/access
  fastify.patch(
    '/omicall/config/:staffId/access',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { staffId } = request.params as { staffId: string };
      const parsedStaffId = parseInt(staffId, 10);
      if (isNaN(parsedStaffId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid staffId' });
      }

      const body = (request.body || {}) as {
        isEnabled?: boolean;
        outboundHotlineMode?: string;
        accessMode?: string;
        poolGroup?: string | null;
      };

      try {
        const res = await updateOmicallStaffAccess(fastify, parsedStaffId, body);
        if (res.kind === 'bad_request') {
          return reply.status(400).send({ error: 'Bad Request', message: res.message });
        }
        if (res.kind === 'conflict') {
          return reply.status(409).send({ error: 'Conflict', message: res.message });
        }
        return res.data;
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Update OmiCall access error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // GET /api/omicall/sip-config
  fastify.get('/omicall/sip-config', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    try {
      const resolved = await resolveSipConfigForUser(fastify, user);
      if (resolved.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: resolved.message });
      }
      if (resolved.kind === 'not_found') {
        return reply.status(404).send({ error: 'Not Found', message: resolved.message });
      }

      if (resolved.kind === 'shared_pool') {
        return {
          accessMode: 'SHARED_POOL',
          poolGroup: resolved.poolGroup,
          sipRealm: resolved.sipRealm,
          sipUser: null,
          sipPassword: null,
          phoneNumber: '',
          outboundHotlineMode: resolved.outboundHotlineMode,
          teamCallHotlines: OMICALL_TEAM_CALL_HOTLINES,
        };
      }

      let decryptedPassword = '';
      if (resolved.encryptedSipPassword) {
        try {
          decryptedPassword = decrypt(resolved.encryptedSipPassword);
        } catch (err: SafeAny) {
          fastify.log.warn(
            err,
            `Failed to decrypt SIP password for staffId ${user.id}. Invalid key or corrupted data.`
          );
        }
      }

      return {
        accessMode: 'DEDICATED',
        poolGroup: null,
        sipRealm: resolved.sipRealm,
        sipUser: resolved.extension,
        sipPassword: decryptedPassword,
        phoneNumber: resolved.phoneNumber,
        outboundHotlineMode: resolved.outboundHotlineMode,
        teamCallHotlines: OMICALL_TEAM_CALL_HOTLINES,
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get SIP config error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });

  // DELETE /api/omicall/config/:staffId
  fastify.delete(
    '/omicall/config/:staffId',
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async (request, reply) => {
      const { staffId } = request.params as { staffId: string };
      const parsedStaffId = parseInt(staffId, 10);

      if (isNaN(parsedStaffId)) {
        return reply.status(400).send({ error: 'Bad Request', message: 'Invalid staffId' });
      }

      try {
        await fastify.prisma.crm.crmOmicallConfig.delete({
          where: { staffId: parsedStaffId },
        });
        return { success: true };
      } catch (error: SafeAny) {
        fastify.log.error(error as Error, 'Delete OmiCall config error:');
        return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
      }
    }
  );

  // GET /api/omicall/diagnostic
  fastify.get('/omicall/diagnostic', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = request.user as JwtUserPayload;
    try {
      const resolved = await resolveSipConfigForUser(fastify, user);
      if (resolved.kind === 'forbidden') {
        return reply.status(403).send({ error: 'Forbidden', message: resolved.message });
      }

      let hasSipCredentials = false;
      if (resolved.kind === 'shared_pool') {
        hasSipCredentials = (await countActiveSharedSlotsInGroup(fastify, resolved.poolGroup)) > 0;
      } else if (resolved.kind === 'ok' && resolved.extension && resolved.encryptedSipPassword) {
        try {
          hasSipCredentials = Boolean(decrypt(resolved.encryptedSipPassword));
        } catch {
          hasSipCredentials = false;
        }
      }

      let gatewayReachable = false;
      let gatewayHttpStatus: number | null = null;
      try {
        const gatewayRes = await fetch('https://sig.omicrm.com', {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        gatewayHttpStatus = gatewayRes.status;
        gatewayReachable = gatewayRes.status > 0 && gatewayRes.status < 500;
      } catch (err) {
        fastify.log.warn(err, 'OmiCall SIP gateway reachability check failed');
      }

      const apiKey = (process.env.OMICALL_API_KEY || '').trim();
      const apiKeyConfigured = Boolean(apiKey && apiKey !== 'mock_omicall_api_key_for_dev');
      const status = gatewayReachable && hasSipCredentials ? 'ok' : !hasSipCredentials ? 'not_configured' : 'degraded';

      return {
        status,
        accessMode: resolved.kind === 'shared_pool' ? 'SHARED_POOL' : 'DEDICATED',
        poolGroup: resolved.kind === 'shared_pool' ? resolved.poolGroup : null,
        gatewayReachable,
        gatewayHttpStatus,
        hasSipCredentials,
        sipRealm:
          resolved.kind === 'ok' || resolved.kind === 'shared_pool'
            ? resolved.sipRealm
            : process.env.OMICALL_SIP_DOMAIN || 'quangnguyen2',
        sipUser: resolved.kind === 'ok' ? resolved.extension : null,
        configuredHotline: resolved.kind === 'ok' ? resolved.phoneNumber || null : null,
        apiKeyConfigured,
        endpoint: 'wss://sig.omicrm.com',
        checkedAt: new Date().toISOString(),
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'OmiCall SIP diagnostic error:');
      return reply.status(500).send({ error: 'Internal Server Error', message: (error as SafeAny).message });
    }
  });
}
