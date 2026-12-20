import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { SafeAny } from '@mos-lab/shared';
import { MemoryCache } from '../../../plugins/cache.js';
import { registerCsTipRoutes } from './cs-tip.routes.js';

function createMockReply() {
  return {
    statusCode: 200,
    body: null as SafeAny,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(payload: SafeAny) {
      this.body = payload;
      return this;
    },
  };
}

test('registerCsTipRoutes registers CS tip fund and CS staff tip routes', async () => {
  const registeredRoutes: Array<{ method: string; path: string }> = [];

  const mockFastify = {
    get: (path: string, _opts: unknown, _handler: unknown) => {
      registeredRoutes.push({ method: 'GET', path });
    },
  } as unknown as FastifyInstance;

  await registerCsTipRoutes(mockFastify);

  assert.deepEqual(registeredRoutes, [
    { method: 'GET', path: '/kpi/cs-tip' },
    { method: 'GET', path: '/kpi/cs/tip/leaderboard' },
    { method: 'GET', path: '/kpi/cs/tip/details' },
  ]);
});

test('CS Tip 3% bonus calculation and response formatting', async () => {
  const routes = new Map<string, (request: SafeAny, reply: SafeAny) => Promise<SafeAny>>();
  const capturedSql: string[] = [];

  const mockFastify = {
    get: (path: string, _opts: SafeAny, handler: SafeAny) => {
      routes.set(path, handler);
    },
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          capturedSql.push(sql);
          if (sql.includes('GROUP BY cs.client_store_key')) {
            // Store breakdown query
            return [
              {
                storeKey: 'DT',
                storeName: 'Đề Thám',
                totalVisits: 60,
                totalTippedVisits: 25,
                totalCustomerTip: 6000000,
                locaVisits: 40,
                locaCustomerTip: 4500000,
                singleVisits: 20,
                singleCustomerTip: 1500000,
              },
            ];
          }
          if (sql.includes('locaCustomerTip')) {
            // Summary query
            return [
              {
                totalVisits: 100,
                totalTippedVisits: 40,
                totalCustomerTip: 10000000, // 10,000,000 VND
                locaVisits: 60,
                locaTippedVisits: 25,
                locaCustomerTip: 7000000, // 7,000,000 VND
                singleVisits: 40,
                singleTippedVisits: 15,
                singleCustomerTip: 3000000, // 3,000,000 VND
              },
            ];
          }
          if (sql.includes('AS totalCount')) {
            // Count query
            return [{ totalCount: 1 }];
          }
          // Records query
          return [
            {
              orderId: 99999,
              checkinTime: new Date('2026-09-19T10:00:00Z'),
              customerName: 'Nguyễn Thị A',
              customerPhone: '0901234567',
              storeName: 'Đề Thám',
              storeKey: 'DT',
              isLoCa: 1,
              totalCustomerTip: 100000,
              technicianName: 'Chuyên Viên A',
              ccName: 'Tư vấn B',
            },
          ];
        },
      },
    },
    log: {
      error: () => {},
    },
  } as unknown as FastifyInstance;

  await registerCsTipRoutes(mockFastify);

  const mockRequest = {
    query: {
      dateFrom: '2026-09-01',
      dateTo: '2026-09-19',
      storeId: 'ALL',
      customerType: 'ALL',
      tipFilter: 'ALL',
      page: 1,
      limit: 20,
    },
  };

  let sentPayload: SafeAny = null;
  const mockReply = {
    send: (payload: SafeAny) => {
      sentPayload = payload;
      return payload;
    },
  };

  const routeHandler = routes.get('/kpi/cs-tip');
  assert.ok(routeHandler);
  await routeHandler(mockRequest, mockReply);

  assert.ok(sentPayload);
  assert.equal(sentPayload.summary.csBonusRatePercent, 3);

  // Total metrics
  assert.equal(sentPayload.summary.total.totalCustomerTip, 10000000);
  assert.equal(sentPayload.summary.total.csTipBonus, 300000); // 3% of 10,000,000 = 300,000
  assert.equal(sentPayload.summary.total.totalVisits, 100);
  assert.equal(sentPayload.summary.total.tippedVisits, 40);
  assert.equal(sentPayload.summary.total.tipRatePercent, 40);
  assert.equal(sentPayload.summary.total.avgTipPerVisit, 100000);
  assert.equal(sentPayload.summary.total.avgTipPerTippedVisit, 250000);

  // LoCa metrics
  assert.equal(sentPayload.summary.loca.totalCustomerTip, 7000000);
  assert.equal(sentPayload.summary.loca.csTipBonus, 210000); // 3% of 7,000,000 = 210,000
  assert.equal(sentPayload.summary.loca.sharePercent, 70); // 70% of total tip

  // Single metrics
  assert.equal(sentPayload.summary.single.totalCustomerTip, 3000000);
  assert.equal(sentPayload.summary.single.csTipBonus, 90000); // 3% of 3,000,000 = 90,000
  assert.equal(sentPayload.summary.single.sharePercent, 30); // 30% of total tip

  // Store breakdown
  assert.equal(sentPayload.storeBreakdown.length, 1);
  assert.equal(sentPayload.storeBreakdown[0].storeKey, 'DT');
  assert.equal(sentPayload.storeBreakdown[0].totalCustomerTip, 6000000);
  assert.equal(sentPayload.storeBreakdown[0].totalCsTipBonus, 180000); // 3% of 6,000,000 = 180,000

  // Records
  assert.equal(sentPayload.records.length, 1);
  assert.equal(sentPayload.records[0].orderId, 99999);
  assert.equal(sentPayload.records[0].isLoCa, true);
  assert.equal(sentPayload.records[0].customerType, 'LoCa');
  assert.equal(sentPayload.records[0].totalCustomerTip, 100000);
  assert.equal(sentPayload.records[0].csTipBonus, 3000); // 3% of 100,000 = 3,000

  assert.equal(capturedSql.length, 4);
  for (const sql of capturedSql) {
    assert.match(sql, /GROUP BY st_svc\.order_id, COALESCE\(st_svc\.order_service_id, 0\)/);
    assert.match(sql, /SUM\(svc\.svc_customer_tip\) AS customer_tip_100/);
  }
});

function registerCsStaffTipHarness(sqlHandler: (sql: string, params: SafeAny[]) => Promise<SafeAny[]> | SafeAny[]) {
  const routes = new Map<string, (req: SafeAny, reply: SafeAny) => Promise<SafeAny>>();
  const cache = new MemoryCache();
  const inspectedTeamCodes: string[] = [];
  const mockFastify = {
    cache,
    get: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(path, handler);
    },
    log: { error: () => {}, warn: () => {} },
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string, ...params: SafeAny[]) => sqlHandler(sql, params),
      },
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
        crmStaff: {
          findMany: async () => [],
        },
        crmTeam: {
          findUnique: async ({ where }: { where: { code: string } }) => {
            inspectedTeamCodes.push(where.code);
            return {
              members: [
                { legacyStaffId: 43554, isActive: true },
                { legacyStaffId: 52454, isActive: true },
              ],
            };
          },
        },
      },
    },
  } as unknown as FastifyInstance;

  registerCsTipRoutes(mockFastify);
  return { routes, inspectedTeamCodes };
}

test('GET /kpi/cs/tip/leaderboard scopes to BK_CS, uses 7% share like BK, splits single vs combo tips, and sorts DESC', async () => {
  const { routes, inspectedTeamCodes } = registerCsStaffTipHarness((sql) => {
    if (sql.includes('SELECT user_id FROM user_profile')) {
      return [{ user_id: 43554 }, { user_id: 52454 }];
    }
    if (sql.includes('up.user_id as bookerId') && !sql.includes('ord_tip')) {
      return [
        { bookerId: 43554, displayName: 'Bảo Hân', avatar: null, store: 'DT' },
        { bookerId: 52454, displayName: 'Phương Giao', avatar: null, store: 'EP' },
      ];
    }
    if (sql.includes('ord_tip.customer_tip_100')) {
      return [
        { orderId: 1001, bookerId: 43554, customer_tip_100: 100000 },
        { orderId: 1002, bookerId: 52454, customer_tip_100: 250000 },
        { orderId: 1003, bookerId: 52454, customer_tip_100: 50000 },
      ];
    }
    if (sql.includes('FROM order_service_combo')) {
      return [{ order_id: 1002 }];
    }
    return [];
  });

  const handler = routes.get('/kpi/cs/tip/leaderboard');
  assert.ok(handler);
  const reply = createMockReply();
  const body =
    (await handler({ query: { dateFrom: '2099-01-01', dateTo: '2099-01-31', storeId: 'de-tham' } }, reply)) ||
    reply.body;

  assert.equal(reply.statusCode, 200);
  assert.deepEqual(inspectedTeamCodes, ['BK_CS']);
  assert.equal(body.leaderboard.length, 2);
  assert.equal(body.leaderboard[0].staffId, 52454);
  assert.equal(body.leaderboard[0].rank, 1);
  assert.equal(body.leaderboard[0].comboCustomerTip, 250000);
  assert.equal(body.leaderboard[0].singleCustomerTip, 50000);
  assert.equal(body.leaderboard[0].totalCustomerTip, 300000);
  assert.equal(body.leaderboard[0].totalCsTipBonus, 21000); // 7% of 300,000
  assert.equal(body.leaderboard[1].staffId, 43554);
  assert.equal(body.leaderboard[1].rank, 2);
  assert.equal(body.leaderboard[1].totalCsTipBonus, 7000); // 7% of 100,000
  assert.equal(body.summary.totalCustomerTip, 400000);
  assert.equal(body.summary.totalCsTipBonus, 28000);
});

test('GET /kpi/cs/tip/details returns itemized records for active BK_CS staff and rejects outside staffId', async () => {
  const { routes, inspectedTeamCodes } = registerCsStaffTipHarness((sql) => {
    if (sql.includes('SELECT user_id FROM user_profile')) {
      return [{ user_id: 43554 }, { user_id: 52454 }];
    }
    if (sql.includes('ord_tip.customer_tip_100')) {
      return [
        {
          orderId: 3001,
          customerId: 9101,
          staffId: 43554,
          checkinTime: '2099-02-10T10:00:00Z',
          clientName: 'Ngọc Anh',
          clientAvatar: null,
          store: 'DE-THAM',
          bookerName: 'Bảo Hân',
          bookerAvatar: null,
          totalCustomerTip: 200000,
        },
      ];
    }
    if (sql.includes('FROM order_service_combo')) {
      return [{ order_id: 3001 }];
    }
    return [];
  });

  const handler = routes.get('/kpi/cs/tip/details');
  assert.ok(handler);

  const validReply = createMockReply();
  const validBody =
    (await handler({ query: { dateFrom: '2099-02-01', dateTo: '2099-02-28', staffId: '43554' } }, validReply)) ||
    validReply.body;

  assert.equal(validReply.statusCode, 200);
  assert.deepEqual(inspectedTeamCodes, ['BK_CS']);
  assert.equal(validBody.total, 1);
  assert.equal(validBody.data[0].staffName, 'Bảo Hân');
  assert.equal(validBody.data[0].csTipAmount, 14000); // 7% of 200,000
  assert.equal(validBody.data[0].csTipPercentage, 7);
  assert.equal(validBody.data[0].bookingCategory, 'COMBO');

  const outsideReply = createMockReply();
  const outsideBody =
    (await handler({ query: { dateFrom: '2099-02-01', dateTo: '2099-02-28', staffId: '99999' } }, outsideReply)) ||
    outsideReply.body;

  assert.equal(outsideReply.statusCode, 200);
  assert.deepEqual(outsideBody.data, []);
  assert.equal(outsideBody.total, 0);
  assert.equal(outsideBody.summary.totalCsTipBonus, 0);
});
