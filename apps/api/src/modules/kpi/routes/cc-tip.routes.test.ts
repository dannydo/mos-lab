import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from '../services/cvl-training-mentorship.service.js';
import { registerCcTipRoutes } from './cc-tip.routes.js';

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

function registerCcTipHarness(sqlHandler: (sql: string, params: SafeAny[]) => SafeAny[]) {
  const routes = new Map<string, (req: SafeAny, reply: SafeAny) => Promise<SafeAny>>();
  const mockFastify = {
    get: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(path, handler);
    },
    log: { error: () => {}, warn: () => {} },
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string, ...params: SafeAny[]) => sqlHandler(sql, params),
      },
      crm: {
        crmStaff: {
          findMany: async () => [{ legacyStaffId: 37790 }],
        },
        cvlTrainingMentorship: {
          findMany: async () => [],
        },
      },
    },
  } as unknown as FastifyInstance;

  registerCcTipRoutes(mockFastify);
  return routes;
}

test('GET /kpi/cc-tip/leaderboard aggregates multi-service staff_tip per (order_id, user_id, order_service_id)', async (t) => {
  t.mock.method(CvlTrainingMentorshipService, 'getActivePairsForRange', async () => []);
  t.mock.method(CvlTrainingMentorshipService, 'reconcileTrainingCvlStaffTips', async () => {});

  const capturedSql: string[] = [];
  const routes = registerCcTipHarness((sql) => {
    capturedSql.push(sql);
    if (sql.includes('COUNT(*) as totalVisits') || sql.includes('COUNT(DISTINCT fo.orderId) as totalVisits')) {
      return [{ totalVisits: 10, totalTippedVisits: 4, totalCustomerTip: 400000 }];
    }
    return [
      {
        staffId: 37790,
        displayName: 'Minh Thư',
        avatar: null,
        store: 'EP',
        totalVisits: 10,
        tippedVisits: 4,
        totalCcTipBonus: 80000,
        totalCustomerTipAmount: 400000,
      },
    ];
  });

  const handler = routes.get('/kpi/cc-tip/leaderboard');
  assert.ok(handler);
  const reply = createMockReply();
  await handler({ query: { dateFrom: '2026-11-01', dateTo: '2026-11-30', storeId: 'ALL' } }, reply);

  assert.equal(reply.statusCode, 200);
  const summaryQuery = capturedSql.find((s) => s.includes('COUNT(DISTINCT fo.orderId) as totalVisits'));
  assert.ok(summaryQuery, 'expected summary query');
  assert.match(
    summaryQuery,
    /EXISTS \(\s*SELECT 1 FROM order_service os_cc\s*WHERE os_cc\.order_id = fo\.orderId\s*AND \(os_cc\.check_in_staff_id IN \([0-9,]+\) OR os_cc\.check_out_staff_id IN \([0-9,]+\)\)/
  );
  const lbQuery = capturedSql.find((s) => s.includes('ORDER BY totalCcTipBonus DESC'));
  assert.ok(lbQuery, 'expected leaderboard query');
  assert.match(lbQuery, /GROUP BY st_raw\.order_id, st_raw\.user_id, COALESCE\(st_raw\.order_service_id, 0\)/);
  assert.match(lbQuery, /SUM\(svc\.svc_customer_tip\) AS customer_tip_100/);
});

test('GET /kpi/cc-tip/records uses filtered_orders CTE, groups 1 row per order, and aligns tippedVisits with filtered total', async (t) => {
  t.mock.method(CvlTrainingMentorshipService, 'getActivePairsForRange', async () => []);
  t.mock.method(CvlTrainingMentorshipService, 'reconcileTrainingCvlStaffTips', async () => {});

  const capturedCalls: Array<{ sql: string; params: SafeAny[] }> = [];
  const routes = registerCcTipHarness((sql, params) => {
    capturedCalls.push({ sql, params });
    return [
      {
        orderId: 337698,
        serviceId: 366600,
        checkinTime: '2026-11-02 18:49:00',
        clientName: 'Ngọc Anh',
        store: 'Estella Place',
        serviceName: 'Flawless Under Mink 390 + Hyperlight 660',
        ccInName: 'Minh Thư',
        ccOutName: 'Minh Thư',
        ccInAvatar: null,
        ccOutAvatar: null,
        consultantName: 'Minh Thư',
        ccTipAmount: 6000,
        ccTipPercentage: 20,
        totalCustomerTip: 30000,
      },
      {
        orderId: 337699,
        serviceId: 366605,
        checkinTime: '2026-11-02 17:00:00',
        clientName: 'Lan',
        store: 'Estella Place',
        serviceName: 'Volume 550',
        ccInName: 'Minh Thư',
        ccOutName: 'Minh Thư',
        ccInAvatar: null,
        ccOutAvatar: null,
        consultantName: 'Minh Thư',
        ccTipAmount: 0,
        ccTipPercentage: 0,
        totalCustomerTip: 0,
      },
    ];
  });

  const handler = routes.get('/kpi/cc-tip/records');
  assert.ok(handler);
  const reply = createMockReply();
  await handler(
    {
      query: {
        dateFrom: '2026-11-01',
        dateTo: '2026-11-30',
        consultantId: '37790',
        tipFilter: 'TIPPED',
      },
    },
    reply
  );

  assert.equal(reply.statusCode, 200);
  assert.equal(capturedCalls.length, 1);
  const { sql, params } = capturedCalls[0];
  assert.match(sql, /WITH filtered_orders AS/);
  assert.match(sql, /GROUP BY o\.id, fo\.checkinTime/);
  assert.match(sql, /GROUP_CONCAT\(DISTINCT COALESCE\(sl\.service_name, s\.service_key\)/);
  assert.deepEqual(params, [
    '2026-11-01 00:00:00',
    '2026-11-30 23:59:59',
    '2026-11-01 00:00:00',
    '2026-11-30 23:59:59',
    37790,
    37790,
    37790,
  ]);
  assert.equal(reply.body.total, 1);
  assert.equal(reply.body.summary.tippedVisits, 1);
  assert.equal(reply.body.data[0].totalCustomerTip, 30000);
  assert.equal(reply.body.data[0].serviceName, 'Flawless Under Mink 390 + Hyperlight 660');
});
