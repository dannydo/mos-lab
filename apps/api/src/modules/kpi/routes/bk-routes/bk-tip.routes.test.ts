import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { MemoryCache } from '../../../../plugins/cache.js';
import { registerBkTipRoutes } from './bk-tip.routes.js';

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

function registerBkTipHarness(sqlHandler: (sql: string, params: SafeAny[]) => Promise<SafeAny[]> | SafeAny[]) {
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
                { legacyStaffId: 101, isActive: true },
                { legacyStaffId: 102, isActive: true },
              ],
            };
          },
        },
      },
    },
  } as unknown as FastifyInstance;

  registerBkTipRoutes(mockFastify);
  return { routes, cache, inspectedTeamCodes };
}

test('GET /kpi/bk/tip/leaderboard scopes to BK_TELESALES, uses actual checkin CTE without +-2 day cutoff, splits single vs combo tips, and sorts DESC', async () => {
  const capturedSql: string[] = [];
  const { routes, inspectedTeamCodes } = registerBkTipHarness((sql) => {
    capturedSql.push(sql);
    if (sql.includes('SELECT user_id FROM user_profile')) {
      return [{ user_id: 101 }, { user_id: 102 }];
    }
    if (sql.includes('up.user_id as bookerId') && !sql.includes('ord_tip')) {
      return [
        { bookerId: 101, displayName: 'Booker A', avatar: null, store: 'DT' },
        { bookerId: 102, displayName: 'Booker B', avatar: null, store: 'EP' },
      ];
    }
    if (sql.includes('ord_tip.customer_tip_100')) {
      return [
        { orderId: 1001, bookerId: 101, customer_tip_100: 100000 },
        { orderId: 1002, bookerId: 102, customer_tip_100: 250000 },
        { orderId: 1003, bookerId: 102, customer_tip_100: 50000 },
      ];
    }
    if (sql.includes('FROM order_service_combo')) {
      return [{ order_id: 1002 }];
    }
    return [];
  });

  const handler = routes.get('/kpi/bk/tip/leaderboard');
  assert.ok(handler);
  const reply = createMockReply();
  const body =
    (await handler({ query: { dateFrom: '2099-01-01', dateTo: '2099-01-31', storeId: 'DT' } }, reply)) || reply.body;

  assert.equal(reply.statusCode, 200);
  assert.deepEqual(inspectedTeamCodes, ['BK_TELESALES']);

  const tipQueries = capturedSql.filter((s) => s.includes('ord_tip.customer_tip_100'));
  assert.equal(tipQueries.length, 1, 'should execute tipped-orders scan once instead of twice');
  assert.match(tipQueries[0], /WITH filtered_orders AS/);
  assert.match(tipQueries[0], /SUM\(svc\.svc_customer_tip\) AS customer_tip_100/);
  assert.match(tipQueries[0], /LEFT JOIN `client_store` cs ON cs\.id = o\.client_store_id/);
  assert.doesNotMatch(tipQueries[0], /INTERVAL 2 DAY/);

  assert.equal(body.leaderboard.length, 2);
  assert.equal(body.leaderboard[0].bookerId, 102);
  assert.equal(body.leaderboard[0].rank, 1);
  assert.equal(body.leaderboard[0].comboCustomerTip, 250000);
  assert.equal(body.leaderboard[0].singleCustomerTip, 50000);
  assert.equal(body.leaderboard[0].totalCustomerTip, 300000);
  assert.equal(body.leaderboard[1].bookerId, 101);
  assert.equal(body.leaderboard[1].rank, 2);
  assert.equal(body.leaderboard[1].singleCustomerTip, 100000);
  assert.equal(body.summary.totalCustomerTip, 400000);
});

test('GET /kpi/bk/tip/details executes tip details SQL and check-in computation concurrently and aggregates summary', async () => {
  const startedOrder: string[] = [];
  let releaseDetails!: () => void;
  let releaseCheckins!: () => void;
  const detailsGate = new Promise<void>((resolve) => {
    releaseDetails = resolve;
  });
  const checkinsGate = new Promise<void>((resolve) => {
    releaseCheckins = resolve;
  });

  const { routes, inspectedTeamCodes } = registerBkTipHarness(async (sql) => {
    if (sql.includes('SELECT user_id FROM user_profile')) {
      return [{ user_id: 101 }, { user_id: 102 }];
    }
    if (sql.includes('ord_tip.customer_tip_100')) {
      startedOrder.push('detailsSql');
      if (startedOrder.includes('checkinsSql')) {
        releaseCheckins();
        releaseDetails();
      }
      await detailsGate;
      return [
        {
          orderId: 2001,
          customerId: 9001,
          checkinTime: '2099-02-10T10:00:00Z',
          clientName: 'Ngọc Anh',
          clientAvatar: null,
          store: 'DT',
          bookerName: 'Booker A',
          bookerAvatar: null,
          totalCustomerTip: 200000,
        },
        {
          orderId: 2002,
          customerId: 9002,
          checkinTime: '2099-02-09T10:00:00Z',
          clientName: 'Minh Thư',
          clientAvatar: null,
          store: 'DT',
          bookerName: 'Booker A',
          bookerAvatar: null,
          totalCustomerTip: 100000,
        },
      ];
    }
    if (sql.includes("o.order_state IN ('Completed', 'CheckOut')")) {
      startedOrder.push('checkinsSql');
      if (startedOrder.includes('detailsSql')) {
        releaseCheckins();
        releaseDetails();
      }
      await checkinsGate;
      return [];
    }
    if (sql.includes('FROM order_service_combo')) {
      startedOrder.push('comboSql');
      return [{ order_id: 2001 }];
    }
    return [];
  });

  const handler = routes.get('/kpi/bk/tip/details');
  assert.ok(handler);
  const reply = createMockReply();
  const body =
    (await handler({ query: { dateFrom: '2099-02-01', dateTo: '2099-02-28', bookerId: '101' } }, reply)) || reply.body;

  assert.equal(reply.statusCode, 200);
  assert.deepEqual(inspectedTeamCodes, ['BK_TELESALES']);
  assert.ok(startedOrder.includes('detailsSql'));
  assert.ok(startedOrder.includes('checkinsSql'));
  assert.equal(startedOrder[startedOrder.length - 1], 'comboSql');
  assert.equal(body.total, 2);
  assert.equal(body.data[0].customerId, 9001);
  assert.equal(body.summary.totalComboCustomerTip, 200000);
  assert.equal(body.summary.totalSingleCustomerTip, 100000);
  assert.equal(body.summary.totalCustomerTip, 300000);
});

test('GET /kpi/bk/tip/details returns empty result when bookerId is outside active BK_TELESALES roster', async () => {
  let legacySqlCalled = false;
  const { routes } = registerBkTipHarness((sql) => {
    if (sql.includes('SELECT user_id FROM user_profile')) {
      return [{ user_id: 101 }, { user_id: 102 }];
    }
    legacySqlCalled = true;
    return [];
  });

  const handler = routes.get('/kpi/bk/tip/details');
  assert.ok(handler);
  const reply = createMockReply();
  await handler({ query: { dateFrom: '2099-02-01', dateTo: '2099-02-28', bookerId: '99999' } }, reply);
  const body = reply.body;

  assert.equal(reply.statusCode, 200);
  assert.equal(legacySqlCalled, false);
  assert.deepEqual(body.data, []);
  assert.equal(body.total, 0);
  assert.equal(body.summary.totalCustomerTip, 0);
});
