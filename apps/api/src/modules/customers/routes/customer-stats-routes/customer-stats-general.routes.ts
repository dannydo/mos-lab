import { FastifyInstance } from 'fastify';
import { guardShampooFilter } from '../dark-shampoo-filter.js';
import { requireAuth } from '../../../../middlewares/auth.js';
import { cachedOrCompute } from '../../../../plugins/cache.js';
import { SafeAny, isCvRole } from '@mos-lab/shared';
import { CustomerAccessService } from '../../services/customer-access.service.js';
import { CustomerPotentialBasketService } from '../../services/customer-potential-basket.service.js';
import { BookingReschedulePermissionService } from '../../services/booking-reschedule-permission.service.js';
import { parseServiceFilterIds, resolveEffectiveAssignedStaffId, createRouteHelpers } from '../helpers.js';
import { CustomerStatsQuery, CustomerStatsUser, createEmptyCustomerStats } from './customer-stats.types.js';
import { createStatsDbVersionGetter } from './customer-stats-helpers.js';
import { computeDefaultViewStats, isDefaultCustomerStatsView } from './customer-stats-default-view.helper.js';
import { resolveCustomerStatsScope } from './customer-stats-scope.helper.js';
import { aggregateCustomerBucketStats, queryMatchingCustomerIds } from './customer-stats-query.helper.js';

export async function registerCustomerGeneralStatsRoutes(fastify: FastifyInstance) {
  const { getNewLocaUserIds } = createRouteHelpers(fastify);
  const getStatsDbVersion = createStatsDbVersionGetter();

  // GET /api/customers/stats
  // Return count per bucket (COMBO_LIVE, COMBO_DEAD, SINGLE)
  fastify.get('/customers/stats', { preHandler: [requireAuth, guardShampooFilter] }, async (request, reply) => {
    const query = request.query as CustomerStatsQuery;
    const {
      bucket,
      totalSpentMin,
      totalSpentMax,
      totalVisitsMin,
      totalVisitsMax,
      serviceIds,
      serviceVisitCountMin,
      serviceVisitCountMax,
      promoUsed,
      promoCountMin,
      promoCountMax,
      referralUsed,
      referralCountMin,
      referralCountMax,
      assignedStaffId,
      trash,
      hsd30,
      lsd1,
      potentialOnly,
      potentialBasketId,
    } = query;

    const adminUser = request.user as CustomerStatsUser;

    if (isCvRole(adminUser?.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Tài khoản Chuyên Viên không có quyền truy cập thống kê khách hàng CRM.',
      });
    }

    const [hasGlobalRescheduleAccess, dbVersion] = await Promise.all([
      BookingReschedulePermissionService.hasGlobalRescheduleAccess(fastify, adminUser),
      getStatsDbVersion(fastify),
    ]);

    const effectiveAssignedStaffId = CustomerAccessService.isTelesales(adminUser)
      ? 'me'
      : hasGlobalRescheduleAccess
        ? assignedStaffId
        : resolveEffectiveAssignedStaffId(adminUser, bucket, assignedStaffId);

    const isPersonalScope = effectiveAssignedStaffId === 'me';
    const hasPotentialFilter = potentialOnly === 'true' || Boolean(potentialBasketId && potentialBasketId.trim() !== '');
    const sortedQueryKey = Object.keys(query)
      .filter(
        (k) => (query as Record<string, unknown>)[k] !== undefined && (query as Record<string, unknown>)[k] !== ''
      )
      .sort()
      .map((k) => `${k}=${String((query as Record<string, unknown>)[k])}`)
      .join('&');
    const actorCacheSegment =
      isPersonalScope || hasPotentialFilter
        ? `staff-${adminUser?.id || 0}`
        : hasGlobalRescheduleAccess
          ? 'global'
          : adminUser?.role || '';
    const cacheKey = `cust_stats:${actorCacheSegment}:${dbVersion}:sched-${hasGlobalRescheduleAccess}:${sortedQueryKey}`;

    try {
      const [statsResult, potentialBasket] = await Promise.all([
        cachedOrCompute(
          query.shampooMinutes ? undefined : fastify,
          cacheKey,
          60_000,
          async () => {
          // Determine what joins and select fields we need in the inner query to optimize performance
          const needSpent =
            (totalSpentMin !== undefined && totalSpentMin !== '') ||
            (totalSpentMax !== undefined && totalSpentMax !== '');

          const needVisits =
            (totalVisitsMin !== undefined && totalVisitsMin !== '') ||
            (totalVisitsMax !== undefined && totalVisitsMax !== '');

          const selectedServiceIds = parseServiceFilterIds(serviceIds);
          const needServiceUsage =
            selectedServiceIds.length > 0 ||
            (serviceVisitCountMin !== undefined && serviceVisitCountMin !== '') ||
            (serviceVisitCountMax !== undefined && serviceVisitCountMax !== '');

          const needPromo =
            (promoUsed !== undefined && promoUsed !== 'all') ||
            (promoCountMin !== undefined && promoCountMin !== '') ||
            (promoCountMax !== undefined && promoCountMax !== '');

          const needReferrals =
            (referralUsed !== undefined && referralUsed !== 'all') ||
            (referralCountMin !== undefined && referralCountMin !== '') ||
            (referralCountMax !== undefined && referralCountMax !== '');

          const needOrderCounts = needSpent || needVisits;

          if (
            !query.shampooMinutes && isDefaultCustomerStatsView({
              query,
              effectiveAssignedStaffId,
              needSpent,
              needVisits,
              needServiceUsage,
              needPromo,
              needReferrals,
            })
          ) {
            return computeDefaultViewStats(fastify, trash);
          }

          const scope = await resolveCustomerStatsScope({
            fastify,
            adminUser,
            query,
            effectiveAssignedStaffId,
            needOrderCounts,
          });

          if (scope.isEmpty) {
            return createEmptyCustomerStats();
          }

          const matchingRows = await queryMatchingCustomerIds({
            fastify,
            query,
            allowedUserIds: scope.allowedUserIds,
            excludedUserIds: scope.excludedUserIds,
            selectedServiceIds,
            needServiceUsage,
            needPromo,
            needReferrals,
            getNewLocaUserIds,
          });

          return aggregateCustomerBucketStats({
            matchingRows,
            elsaSet: scope.elsaSet,
            liveUsbMap: scope.liveUsbMap,
            anyUsbSet: scope.anyUsbSet,
            bucket,
            hsd30,
            lsd1,
          });
        },
        { swrMs: 120_000 }
      ),
      CustomerPotentialBasketService.countUniqueCustomersForUser(fastify, adminUser),
    ]);
      return {
        ...statsResult,
        potentialBasket,
      };
    } catch (error: SafeAny) {
      fastify.log.error(error as Error, 'Get customers stats error:');
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Failed to retrieve stats',
      });
    }
  });
}
