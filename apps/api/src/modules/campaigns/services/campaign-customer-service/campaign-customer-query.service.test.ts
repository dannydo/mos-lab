import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { CustomerVisitProjectionService } from '../../../projections/customer-visit-projection.service.js';
import { getCampaignCustomers } from './campaign-customer-query.service.js';

test('campaign visit filters and order apply before pagination, including profile fallback and scoped searches', async (t) => {
  const days = [null, 90, 0, 120, 90, null];
  const now = new Date();
  const rows = days.map((_, i) => ({ id: i + 1, legacyUserId: i + 1, addedAt: now, touchpointLogs: [] }));
  const visits = rows.map(({ legacyUserId }) => ({
    legacyUserId,
    daysSinceLastVisit: days[legacyUserId - 1],
    lastVisitAt: null,
    computedAt: null,
    freshness: 'FALLBACK' as const,
  }));
  t.mock.method(CustomerVisitProjectionService, 'readCanonicalForCustomers', async () => visits);
  t.mock.method(CustomerVisitProjectionService, 'readForCustomers', async () => visits);
  const profiles = rows.map(({ legacyUserId }) => ({
    user_id: legacyUserId,
    full_name: 'Khách ' + legacyUserId,
    last_order_booking: legacyUserId === 6 ? new Date(now.getTime() - 30 * 86_400_000) : null,
  }));
  const hydrated: number[][] = [];
  const empty = async () => [];
  const app = {
    prisma: {
      crm: {
        crmCustomCampaign: { findUnique: async () => ({ operationMode: 'STANDARD', createdAt: now, touchpoints: [] }) },
        crmCampaignCustomer: {
          count: async () => rows.length,
          findMany: async ({
            where,
            skip = 0,
            take = rows.length,
          }: {
            where: { id?: { in: number[] } };
            skip?: number;
            take?: number;
          }) => rows.filter((row) => !where.id || where.id.in.includes(row.id)).slice(skip, skip + take),
        },
        crmCustomerAssignment: {
          findMany: async () => [2, 3, 6].map((legacyUserId) => ({ legacyUserId, staff: { id: 7 } })),
        },
        crmAllocationBatchItem: { findMany: empty },
        $queryRawUnsafe: empty,
      },
      legacy: {
        user_profile: { findMany: async () => profiles },
        user_contact: {
          findMany: async ({ where }: { where: { user_id: { in: number[] } } }) => {
            hydrated.push(where.user_id.in);
            return [];
          },
        },
        $queryRawUnsafe: empty,
      },
    },
  } as unknown as FastifyInstance;

  const descending = { daysSinceLastVisitOrder: 'desc' as const, pageSize: 2 };
  const first = await getCampaignCustomers(app, 1, descending);
  assert.deepEqual(
    first.items.map((row) => row.id),
    [4, 2]
  );
  assert.deepEqual(hydrated, [[2, 4]]);
  assert.equal(first.total, 6);
  const second = await getCampaignCustomers(app, 1, { ...descending, page: 2 });
  assert.deepEqual(
    second.items.map((row) => row.id),
    [5, 6]
  );
  const last = await getCampaignCustomers(app, 1, { ...descending, page: 3 });
  assert.deepEqual(
    last.items.map((row) => row.daysSinceLastVisit),
    [0, null]
  );

  const range = await getCampaignCustomers(app, 1, {
    daysSinceLastVisitMin: 30,
    daysSinceLastVisitMax: 90,
    daysSinceLastVisitOrder: 'asc',
  });
  assert.deepEqual(
    range.items.map((row) => row.id),
    [6, 2, 5]
  );
  assert.equal(range.total, 3);
  const today = await getCampaignCustomers(app, 1, { daysSinceLastVisitMax: 0 });
  assert.deepEqual(
    today.items.map((row) => row.id),
    [3]
  );
  const never = await getCampaignCustomers(app, 1, { neverVisited: true });
  assert.deepEqual(
    never.items.map((row) => row.id),
    [1]
  );

  const scoped = await getCampaignCustomers(app, 1, {
    ...descending,
    restrictToAssignedStaffId: 7,
    search: 'Khách',
    daysSinceLastVisitMin: 30,
    pageSize: 1,
  });
  assert.equal(scoped.total, 2);
  assert.deepEqual(
    scoped.items.map((row) => row.id),
    [2]
  );
});
