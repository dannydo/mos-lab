import { FastifyInstance } from 'fastify';
import { isCvRole, OnlineStaffPresenceItem, SafeAny } from '@mos-lab/shared';
import { requireAuth } from '../../middlewares/auth.js';
import { cachedOrCompute } from '../../plugins/cache.js';
import { AllocationService } from '../allocation/allocation.service.js';
import { CustomerAccessService } from '../customers/services/customer-access.service.js';

function resolveTodayIctDateStr(): string {
  const nowICT = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowICT.toISOString().split('T')[0];
}

async function fetchOnlineStaffList(fastify: FastifyInstance): Promise<OnlineStaffPresenceItem[]> {
  return cachedOrCompute<OnlineStaffPresenceItem[]>(
    fastify,
    'staff:online-presence',
    15_000,
    async () => {
      const cutoff = new Date(Date.now() - 5 * 60 * 1000);
      const rows = await fastify.prisma.crm.crmStaff.findMany({
        where: {
          isActive: true,
          lastActiveAt: { gte: cutoff },
        },
        orderBy: { lastActiveAt: 'desc' },
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarUrl: true,
          lastActiveAt: true,
        },
      });
      return rows.map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        lastActiveAt: row.lastActiveAt ? row.lastActiveAt.toISOString() : null,
      }));
    },
    { swrMs: 15_000 }
  );
}

async function fetchWorkingCvCount(fastify: FastifyInstance, authorizationHeader?: string): Promise<number> {
  const todayStr = resolveTodayIctDateStr();
  const countCacheKey = `customers:cv-realtime-status:countOnly:${todayStr}`;
  const cached = fastify.cache?.get<SafeAny>(countCacheKey);
  if (cached?.workingCvCount !== undefined) {
    return Number(cached.workingCvCount) || 0;
  }

  try {
    const res = await fastify.inject({
      method: 'GET',
      url: '/api/customers/cv-realtime-status?countOnly=true',
      headers: authorizationHeader ? { authorization: authorizationHeader } : {},
    });
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const parsed = JSON.parse(res.body) as { workingCvCount?: number; staffStatuses?: unknown[] };
      if (parsed.workingCvCount !== undefined) return Number(parsed.workingCvCount) || 0;
      if (Array.isArray(parsed.staffStatuses)) return parsed.staffStatuses.length;
    }
  } catch {
    // Non-fatal fallback
  }
  return 0;
}

async function fetchDailyCallsCountForUser(
  fastify: FastifyInstance,
  user: { id: number; role: string },
  todayStr: string
): Promise<number> {
  const start = new Date(`${todayStr}T00:00:00.000Z`);
  const end = new Date(`${todayStr}T23:59:59.999Z`);

  if (!CustomerAccessService.isTelesales(user)) {
    return fastify.prisma.crm.crmCallLog.count({
      where: {
        staffId: user.id,
        createdAt: { gte: start, lte: end },
      },
    });
  }

  const logs = await fastify.prisma.crm.crmCallLog.findMany({
    where: {
      staffId: user.id,
      createdAt: { gte: start, lte: end },
    },
    select: { legacyUserId: true },
  });
  if (logs.length === 0) return 0;

  const assignments = await fastify.prisma.crm.crmCustomerAssignment.findMany({
    where: {
      staffId: user.id,
      legacyUserId: { in: logs.map((log) => log.legacyUserId) },
    },
    select: { legacyUserId: true },
  });
  const allowedCustomerIds = new Set(assignments.map((assignment) => assignment.legacyUserId));
  let count = 0;
  for (const log of logs) {
    if (allowedCustomerIds.has(log.legacyUserId)) count += 1;
  }
  return count;
}

export async function dashboardShellRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * Consolidated dashboard header polling endpoint.
   * Replaces 5 independent shell polling requests with 1 parallelized call.
   */
  fastify.get('/dashboard/shell-summary', { preHandler: [requireAuth] }, async (request) => {
    const user = request.user as { id: number; role: string };
    const deployedAt = process.env.DEPLOYED_AT || null;
    const commitSha = process.env.DEPLOY_COMMIT || null;

    if (isCvRole(user?.role)) {
      return {
        workingCvCount: 0,
        pendingAllocationCount: 0,
        dailyCallsCount: 0,
        onlineStaff: [] as OnlineStaffPresenceItem[],
        deployedAt,
        commitSha,
      };
    }

    const todayStr = resolveTodayIctDateStr();
    const authHeader = typeof request.headers.authorization === 'string' ? request.headers.authorization : undefined;

    const [workingCvCount, pendingBatches, dailyCallsCount, allOnlineStaff] = await Promise.all([
      fetchWorkingCvCount(fastify, authHeader),
      AllocationService.getPendingBatchesForBooker(fastify, user.id).catch(() => []),
      fetchDailyCallsCountForUser(fastify, user, todayStr).catch(() => 0),
      fetchOnlineStaffList(fastify).catch(() => [] as OnlineStaffPresenceItem[]),
    ]);

    return {
      workingCvCount,
      pendingAllocationCount: pendingBatches.length,
      dailyCallsCount,
      onlineStaff: allOnlineStaff.filter((member) => member.id !== user.id),
      deployedAt,
      commitSha,
    };
  });
}
