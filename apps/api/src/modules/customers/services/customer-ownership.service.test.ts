import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { SafeAny } from '@mos-lab/shared';
import { CustomerOwnershipService } from './customer-ownership.service.js';
import { registerCustomerOwnershipLookupRoutes } from '../routes/list/customer-ownership-lookup.routes.js';

const NOW = new Date('2026-12-10T10:00:00.000Z');

test('resolveOwnershipMap applies strict precedence across all 5 ownership states', async () => {
  const fastify = {
    prisma: {
      crm: {
        crmCustomerAssignment: {
          findMany: async () => [
            {
              legacyUserId: 101,
              staffId: 11,
              assignedAt: new Date('2026-12-01T08:00:00.000Z'),
              staff: { id: 11, displayName: 'Minh Thư', username: 'minhthu' },
            },
          ],
        },
        crmAllocationBatchItem: {
          findMany: async () => [
            // 101 also has pending batch item, but ASSIGNED wins
            {
              customerId: 101,
              status: 'PENDING_ACCEPT',
              createdAt: new Date('2026-12-09T08:00:00.000Z'),
              batch: {
                status: 'PENDING_ACCEPT',
                booker: { id: 12, displayName: 'Lan Anh', username: 'lananh' },
              },
            },
            {
              customerId: 102,
              status: 'PENDING_ACCEPT',
              createdAt: new Date('2026-12-09T09:00:00.000Z'),
              batch: {
                status: 'PENDING_ACCEPT',
                booker: { id: 12, displayName: 'Lan Anh', username: 'lananh' },
              },
            },
          ],
        },
        crmCampaignCustomer: {
          findMany: async () => [
            // Active claimed
            {
              legacyUserId: 103,
              campaignId: 7,
              batchNumber: 1,
              poolStatus: 'CLAIMED',
              claimedByStaffId: 13,
              claimedByStaffName: 'Ngọc Hân',
              claimExpiresAt: new Date('2026-12-10T12:00:00.000Z'),
              campaign: {
                id: 7,
                name: 'NYC Tháng 12',
                slug: 'nyc-t12',
                currentBatchNumber: 2,
                assignedStaffIds: '[]',
              },
            },
            // Expired claim falls back to SHARED_POOL_AVAILABLE
            {
              legacyUserId: 104,
              campaignId: 7,
              batchNumber: 2,
              poolStatus: 'CLAIMED',
              claimedByStaffId: 13,
              claimedByStaffName: 'Ngọc Hân',
              claimExpiresAt: new Date('2026-12-10T09:00:00.000Z'),
              campaign: {
                id: 7,
                name: 'NYC Tháng 12',
                slug: 'nyc-t12',
                currentBatchNumber: 2,
                assignedStaffIds: '[]',
              },
            },
            // Inactive batch (> currentBatchNumber) -> UNASSIGNED
            {
              legacyUserId: 105,
              campaignId: 7,
              batchNumber: 3,
              poolStatus: 'AVAILABLE',
              claimedByStaffId: null,
              claimedByStaffName: null,
              claimExpiresAt: null,
              campaign: {
                id: 7,
                name: 'NYC Tháng 12',
                slug: 'nyc-t12',
                currentBatchNumber: 2,
                assignedStaffIds: '[]',
              },
            },
          ],
        },
      },
    },
  };

  const map = await CustomerOwnershipService.resolveOwnershipMap(fastify as never, [101, 102, 103, 104, 105, 106], NOW);

  assert.deepEqual(map.get(101), {
    status: 'ASSIGNED',
    staffId: 11,
    staffName: 'Minh Thư',
    staffUsername: 'minhthu',
    assignedAt: '2026-12-01T08:00:00.000Z',
  });
  assert.deepEqual(map.get(102), {
    status: 'PENDING_ACCEPT',
    staffId: 12,
    staffName: 'Lan Anh',
    staffUsername: 'lananh',
    assignedAt: '2026-12-09T09:00:00.000Z',
  });
  assert.deepEqual(map.get(103), {
    status: 'SHARED_POOL_CLAIMED',
    staffId: 13,
    staffName: 'Ngọc Hân',
    campaignId: 7,
    campaignName: 'NYC Tháng 12',
    campaignSlug: 'nyc-t12',
    claimExpiresAt: '2026-12-10T12:00:00.000Z',
  });
  assert.deepEqual(map.get(104), {
    status: 'SHARED_POOL_AVAILABLE',
    campaignId: 7,
    campaignName: 'NYC Tháng 12',
    campaignSlug: 'nyc-t12',
  });
  assert.deepEqual(map.get(105), { status: 'UNASSIGNED' });
  assert.deepEqual(map.get(106), { status: 'UNASSIGNED' });
});

test('formatOwnershipForbiddenMessage names the current owner or pool status clearly', () => {
  assert.match(
    CustomerOwnershipService.formatOwnershipForbiddenMessage({
      status: 'ASSIGNED',
      staffName: 'Minh Thư',
      assignedAt: '2026-12-01T08:00:00.000Z',
    }),
    /BK Minh Thư/
  );
  assert.match(
    CustomerOwnershipService.formatOwnershipForbiddenMessage({
      status: 'PENDING_ACCEPT',
      staffName: 'Lan Anh',
    }),
    /chờ BK Lan Anh xác nhận/
  );
  assert.match(
    CustomerOwnershipService.formatOwnershipForbiddenMessage({
      status: 'SHARED_POOL_CLAIMED',
      staffName: 'Ngọc Hân',
      campaignName: 'NYC T12',
    }),
    /BK Ngọc Hân Claim.*NYC T12/
  );
  assert.match(
    CustomerOwnershipService.formatOwnershipForbiddenMessage({
      status: 'SHARED_POOL_AVAILABLE',
      campaignName: 'NYC T12',
    }),
    /Shared Pool \(NYC T12\)/
  );
  assert.match(CustomerOwnershipService.formatOwnershipForbiddenMessage({ status: 'UNASSIGNED' }), /Chưa phân bổ/);
});

function buildLookupApp(options: {
  role: string;
  userId?: number;
  legacyQueryMock?: (sql: string, params: SafeAny[]) => SafeAny[];
  assignments?: SafeAny[];
  pendingItems?: SafeAny[];
  campaignCustomers?: SafeAny[];
}) {
  const app = Fastify();
  const userId = options.userId ?? 50;

  app.decorateRequest('user', null as SafeAny);
  app.decorateRequest('jwtVerify', async function () {
    (this as SafeAny).user = {
      id: userId,
      username: `user_${userId}`,
      role: options.role,
      displayName: `Staff ${userId}`,
    };
  });

  app.decorate('prisma', {
    crm: {
      crmConfig: { findUnique: async () => null },
      crmStaff: {
        findUnique: async () => ({ id: userId, role: options.role, isActive: true }),
        findMany: async () => [],
        update: async () => ({}),
      },
      crmTeamMember: { findFirst: async () => null },
      crmCustomerAssignment: {
        findMany: async () => options.assignments || [],
        findFirst: async ({ where }: { where: { legacyUserId: number; staffId: number } }) => {
          const found = (options.assignments || []).find(
            (a) => a.legacyUserId === where.legacyUserId && a.staffId === where.staffId
          );
          return found ? { id: 1 } : null;
        },
      },
      crmAllocationBatchItem: {
        findMany: async () => options.pendingItems || [],
      },
      crmCampaignCustomer: {
        findMany: async ({ where }: { where?: { legacyUserId?: number | { in?: number[] } } } = {}) => {
          const rows = options.campaignCustomers || [];
          const filter = where?.legacyUserId;
          if (typeof filter === 'number') {
            return rows.filter((r) => r.legacyUserId === filter);
          }
          if (filter && typeof filter === 'object' && Array.isArray(filter.in)) {
            const idSet = new Set(filter.in);
            return rows.filter((r) => idSet.has(r.legacyUserId));
          }
          return rows;
        },
      },
    },
    legacy: {
      $queryRawUnsafe: async (sql: string, ...params: SafeAny[]) => {
        return options.legacyQueryMock ? options.legacyQueryMock(sql, params) : [];
      },
    },
  } as SafeAny);

  app.decorate('cache', { get: () => null, set: () => {} } as SafeAny);
  return app;
}

test('GET /customers/ownership-lookup blocks CV roles and short/non-phone queries cleanly', async () => {
  const cvApp = buildLookupApp({ role: 'cv', userId: 20 });
  await registerCustomerOwnershipLookupRoutes(cvApp);
  const cvRes = await cvApp.inject({ method: 'GET', url: '/customers/ownership-lookup?phone=0901234567' });
  assert.equal(cvRes.statusCode, 403);
  await cvApp.close();

  let legacyCalls = 0;
  const bkApp = buildLookupApp({
    role: 'telesales',
    userId: 50,
    legacyQueryMock: () => {
      legacyCalls += 1;
      return [];
    },
  });
  await registerCustomerOwnershipLookupRoutes(bkApp);

  const shortRes = await bkApp.inject({ method: 'GET', url: '/customers/ownership-lookup?phone=0901234' });
  assert.equal(shortRes.statusCode, 200);
  assert.deepEqual(JSON.parse(shortRes.body), {
    data: [],
    queryDigits: '0901234',
    minDigitsRequired: 8,
  });

  const textRes = await bkApp.inject({ method: 'GET', url: '/customers/ownership-lookup?phone=Ngoc+09012345' });
  assert.equal(textRes.statusCode, 200);
  assert.equal(JSON.parse(textRes.body).data.length, 0);
  assert.equal(legacyCalls, 0);

  await bkApp.close();
});

test('GET /customers/ownership-lookup returns minimal locked card for BK telesales looking up another BK or pool customer', async () => {
  const futureClaim = new Date(Date.now() + 3600_000);
  const app = buildLookupApp({
    role: 'telesales',
    userId: 50,
    assignments: [
      {
        legacyUserId: 9001,
        staffId: 99,
        assignedAt: new Date('2026-12-01T00:00:00.000Z'),
        staff: { id: 99, displayName: 'Minh Thư', username: 'minhthu' },
      },
    ],
    campaignCustomers: [
      {
        legacyUserId: 9002,
        campaignId: 7,
        batchNumber: 1,
        poolStatus: 'AVAILABLE',
        claimedByStaffId: null,
        claimedByStaffName: null,
        claimExpiresAt: null,
        campaign: {
          id: 7,
          name: 'NYC Tháng 12',
          slug: 'nyc-t12',
          currentBatchNumber: 2,
          assignedStaffIds: '[50]',
        },
      },
      {
        legacyUserId: 9003,
        campaignId: 8,
        batchNumber: 1,
        poolStatus: 'CLAIMED',
        claimedByStaffId: 88,
        claimedByStaffName: 'Lan Anh',
        claimExpiresAt: futureClaim,
        campaign: {
          id: 8,
          name: 'VIP Q4',
          slug: 'vip-q4',
          currentBatchNumber: 2,
          assignedStaffIds: '[50, 88]',
        },
      },
    ],
    legacyQueryMock: (sql: string) => {
      if (sql.includes('FROM user_contact uc') && sql.includes('INNER JOIN `user`')) {
        return [
          { userId: 9001, name: 'Khách A', avatar: null, isDeleted: 0, matchedPhone: '0901234567', isDisabled: 0 },
          { userId: 9002, name: 'Khách B', avatar: null, isDeleted: 0, matchedPhone: '0901234568', isDisabled: 0 },
          { userId: 9003, name: 'Khách C', avatar: null, isDeleted: 0, matchedPhone: '0901234569', isDisabled: 0 },
          { userId: 9004, name: 'Khách D', avatar: null, isDeleted: 0, matchedPhone: '0901234570', isDisabled: 0 },
        ];
      }
      if (sql.includes('GROUP BY uc.user_id')) {
        return [
          { userId: 9001, phone: '0901234567' },
          { userId: 9002, phone: '0901234568' },
          { userId: 9003, phone: '0901234569' },
          { userId: 9004, phone: '0901234570' },
        ];
      }
      return [];
    },
  });

  await registerCustomerOwnershipLookupRoutes(app);

  const res = await app.inject({ method: 'GET', url: '/customers/ownership-lookup?phone=%2B84+901-234-567' });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.body);
  assert.equal(body.data.length, 4);

  const [itemA, itemB, itemC, itemD] = body.data;
  assert.equal(itemA.id, 9001);
  assert.equal(itemA.ownership.status, 'ASSIGNED');
  assert.equal(itemA.ownership.staffName, 'Minh Thư');
  assert.equal(itemA.canOpenProfile, false);
  assert.equal(itemA.canOpenCampaign, false);
  assert.equal('totalSpent' in itemA, false);
  assert.equal('notes' in itemA, false);

  assert.equal(itemB.id, 9002);
  assert.equal(itemB.ownership.status, 'SHARED_POOL_AVAILABLE');
  assert.equal(itemB.canOpenProfile, false);
  assert.equal(itemB.canOpenCampaign, true);
  assert.equal(itemB.campaignUrl, '/dashboard/nyc/campaigns/nyc-t12');

  assert.equal(itemC.id, 9003);
  assert.equal(itemC.ownership.status, 'SHARED_POOL_CLAIMED');
  assert.equal(itemC.ownership.staffName, 'Lan Anh');
  assert.equal(itemC.canOpenProfile, false);
  assert.equal(itemC.canOpenCampaign, false);

  assert.equal(itemD.id, 9004);
  assert.equal(itemD.ownership.status, 'UNASSIGNED');
  assert.equal(itemD.canOpenProfile, false);
  assert.equal(itemD.canOpenCampaign, false);

  await app.close();
});
