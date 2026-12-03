import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../../middlewares/auth.js';
import { SafeAny } from '@mos-lab/shared';
import { CustomerAccessService } from '../../services/customer-access.service.js';
import { cachedOrCompute } from '../../../../plugins/cache.js';
import { buildSearchCondition } from '../helpers.js';
import { CampaignStatsResult, DEFAULT_NYC_TOUCHPOINTS_CONFIG } from './customer-stats.types.js';
import { buildTouchpointSelects, extractTouchpointCounts, resolveSimpleStaffScope } from './customer-stats-helpers.js';

function createEmptyNycStats(): CampaignStatsResult {
  return {
    tabs: {
      NYC_30: 0,
      NYC_60: 0,
      NYC_90: 0,
      NYC_180: 0,
      NYC_365: 0,
      NYC_365plus: 0,
    },
    touchpoints: {},
  };
}

async function computeNycStats(
  fastify: FastifyInstance,
  adminUser: SafeAny,
  search: string | undefined,
  effectiveAssignedStaffId: string | undefined
): Promise<CampaignStatsResult> {
  const { isEmpty, allowedUserIds, excludedUserIds } = await resolveSimpleStaffScope(
    fastify,
    adminUser,
    effectiveAssignedStaffId
  );

  if (isEmpty) {
    return createEmptyNycStats();
  }

  // Run active combo exclusion prequery and NYC touchpoints config fetch in parallel
  const [liveComboRows, config] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<Array<{ user_id: number }>>(`
      SELECT DISTINCT user_id 
      FROM user_service_balance 
      WHERE (normal_count > 0 OR retain_count > 0) 
        AND (service_group IS NULL OR service_group != 'LashesUnder') 
        AND (date_expired IS NULL OR date_expired > NOW())
    `),
    fastify.prisma.crm.crmConfig.findUnique({
      where: { key: 'NYC_TOUCHPOINTS_CONFIG' },
    }),
  ]);
  const liveComboUserIds = liveComboRows.map((r) => r.user_id);

  const innerWhereClauses: string[] = [
    '(up.is_deleted IS NULL OR up.is_deleted = 0)',
    '(up.is_disabled IS NULL OR up.is_disabled = 0)',
    'up.last_order_booking IS NOT NULL',
    `EXISTS (
      SELECT 1 FROM user_contact uc
      WHERE uc.user_id = u.id AND uc.is_disabled = 0 AND uc.phone_number IS NOT NULL AND TRIM(uc.phone_number) != ''
    )`,
  ];

  if (liveComboUserIds.length > 0) {
    innerWhereClauses.push(`u.id NOT IN (${liveComboUserIds.join(',')})`);
  }
  const innerParams: SafeAny[] = [];

  if (allowedUserIds !== null) {
    innerWhereClauses.push(`u.id IN (${allowedUserIds.join(',')})`);
  }
  if (excludedUserIds !== null && excludedUserIds.length > 0) {
    innerWhereClauses.push(`u.id NOT IN (${excludedUserIds.join(',')})`);
  }

  if (search && search.trim() !== '') {
    const { sql, params } = buildSearchCondition(search);
    innerWhereClauses.push(sql);
    innerParams.push(...params);
  }

  const innerWhereString = innerWhereClauses.length > 0 ? `WHERE ${innerWhereClauses.join(' AND ')}` : '';

  const activeConfigs: Record<string, SafeAny[]> = config
    ? JSON.parse(config.value)
    : (DEFAULT_NYC_TOUCHPOINTS_CONFIG as unknown as Record<string, SafeAny[]>);

  // Extract all touchpoints across all NYC tabs
  const allTouchpoints: SafeAny[] = [];
  Object.values(activeConfigs).forEach((tps) => {
    if (Array.isArray(tps)) {
      allTouchpoints.push(...tps);
    }
  });

  const { sql: tpSelects, aliasEntries: tpAliasEntries } = buildTouchpointSelects(allTouchpoints);

  const batchSql = `
    SELECT
      SUM(CASE WHEN daysSinceLastVisit BETWEEN 0 AND 30 THEN 1 ELSE 0 END) as count_NYC_30,
      SUM(CASE WHEN daysSinceLastVisit BETWEEN 31 AND 60 THEN 1 ELSE 0 END) as count_NYC_60,
      SUM(CASE WHEN daysSinceLastVisit BETWEEN 61 AND 90 THEN 1 ELSE 0 END) as count_NYC_90,
      SUM(CASE WHEN daysSinceLastVisit BETWEEN 91 AND 180 THEN 1 ELSE 0 END) as count_NYC_180,
      SUM(CASE WHEN daysSinceLastVisit BETWEEN 181 AND 365 THEN 1 ELSE 0 END) as count_NYC_365,
      SUM(CASE WHEN daysSinceLastVisit > 365 THEN 1 ELSE 0 END) as count_NYC_365plus,
      ${tpSelects ? tpSelects : '1 as dummy'}
    FROM (
      SELECT
        u.id,
        DATEDIFF(CURDATE(), up.last_order_booking) as daysSinceLastVisit
      FROM user u
      LEFT JOIN user_profile up ON u.id = up.user_id
      ${innerWhereString}
    ) as nyc_base
  `;

  const result = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(batchSql, ...innerParams);

  const row = result && result[0] ? result[0] : {};

  const tabs: Record<string, number> = {
    NYC_30: Number(row.count_NYC_30 || 0),
    NYC_60: Number(row.count_NYC_60 || 0),
    NYC_90: Number(row.count_NYC_90 || 0),
    NYC_180: Number(row.count_NYC_180 || 0),
    NYC_365: Number(row.count_NYC_365 || 0),
    NYC_365plus: Number(row.count_NYC_365plus || 0),
  };

  const touchpoints: Record<string, number> = extractTouchpointCounts(row, tpAliasEntries);

  return { tabs, touchpoints };
}

export async function registerCustomerNycStatsRoutes(fastify: FastifyInstance) {
  // GET /api/customers/nyc-stats
  // Batch stats endpoint for NYC campaign: returns all 6 NYC tab counts and all touchpoint counts in 1 SQL query
  fastify.get('/customers/nyc-stats', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const { search, assignedStaffId } = request.query as SafeAny;

      const adminUser = request.user;
      let effectiveAssignedStaffId = assignedStaffId;

      if (CustomerAccessService.isTelesales(adminUser)) {
        effectiveAssignedStaffId = 'me';
      }

      const effectiveScope =
        effectiveAssignedStaffId === 'me' ? `staff:${adminUser?.id || 0}` : effectiveAssignedStaffId || 'all';
      const isRefresh =
        request.query && ((request.query as SafeAny).refresh === 'true' || (request.query as SafeAny).refresh === true);
      const cacheKey = `nyc_stats:${effectiveScope}:${JSON.stringify(request.query)}`;

      if (isRefresh) {
        const stats = await computeNycStats(fastify, adminUser, search, effectiveAssignedStaffId);
        fastify.cache?.set(cacheKey, stats, 120_000, 480_000);
        return stats;
      }

      return await cachedOrCompute(
        fastify,
        cacheKey,
        120_000,
        () => computeNycStats(fastify, adminUser, search, effectiveAssignedStaffId),
        { swrMs: 480_000 }
      );
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get NYC stats error:');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to retrieve NYC stats',
      });
    }
  });
}
