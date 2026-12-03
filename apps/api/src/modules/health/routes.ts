import { FastifyInstance } from 'fastify';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth.js';
import { isSafeDev } from '../../safe-dev/runtime.js';

export async function healthRoutes(fastify: FastifyInstance) {
  // Deliberately avoids database checks: the sidebar polls this lightweight release marker.
  fastify.get('/release', async () => ({
    deployedAt: process.env.DEPLOYED_AT || null,
    commitSha: process.env.DEPLOY_COMMIT || null,
  }));

  fastify.get('/health/memory', { preHandler: [requireAuth, requireSuperAdmin] }, async () => {
    const mem = process.memoryUsage();
    const toMb = (bytes: number) => Number((bytes / 1048576).toFixed(1));
    return {
      pid: process.pid,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: {
        rss: toMb(mem.rss),
        heapUsed: toMb(mem.heapUsed),
        heapTotal: toMb(mem.heapTotal),
        external: toMb(mem.external),
        arrayBuffers: toMb(mem.arrayBuffers),
      },
      cache: fastify.cache?.getStats?.() ?? null,
    };
  });

  fastify.get('/health', async (request, reply) => {
    try {
      if (isSafeDev()) {
        await Promise.all([fastify.prisma.legacy.$queryRaw`SELECT 1`, fastify.prisma.crm.$queryRaw`SELECT 1`]);
        return {
          status: 'ok',
          timestamp: new Date().toISOString(),
          mode: 'safe-dev',
          databases: {
            legacy: 'connected',
            crm: 'connected',
          },
        };
      }

      // Test legacy DB connection with simple query count
      // Using queryRaw to bypass client generation issues before db pull is complete
      const legacyResult = await fastify.prisma.legacy.$queryRawUnsafe<
        Array<{ count: bigint } | { 'COUNT(*)': bigint }>
      >('SELECT COUNT(*) as count FROM user');

      const countValue = legacyResult[0];
      const count = countValue ? ('count' in countValue ? countValue.count : (countValue as SafeAny)['COUNT(*)']) : 0n;

      // Test CRM DB connection
      await fastify.prisma.crm.$queryRaw`SELECT 1`;

      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        databases: {
          legacy: 'connected',
          crm: 'connected',
        },
        legacy_users: Number(count),
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Health check failed:');
      reply.status(500).send({
        status: 'error',
        timestamp: new Date().toISOString(),
        error: (error as SafeAny).message || 'Database connection error',
      });
    }
  });
}
