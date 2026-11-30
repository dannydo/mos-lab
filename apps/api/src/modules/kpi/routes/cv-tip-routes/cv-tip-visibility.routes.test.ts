import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from '../../services/cvl-training-mentorship.service.js';
import { registerCvTipCustomerHistoryRoutes } from './cv-tip-customer-history.routes.js';
import { registerCvTipRecordsRoutes } from './cv-tip-records.routes.js';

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

function registerRouteHarness(sqlHandler: (sql: string) => SafeAny[]) {
  const routes = new Map<string, (req: SafeAny, reply: SafeAny) => Promise<SafeAny>>();
  const mockFastify = {
    get: (path: string, _opts: SafeAny, handler: (req: SafeAny, reply: SafeAny) => Promise<SafeAny>) => {
      routes.set(path, handler);
    },
    log: { error: () => {} },
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => sqlHandler(sql),
      },
      crm: {
        crmStaff: {
          findMany: async () => [{ legacyStaffId: 47510 }],
        },
        cvlTrainingMentorship: {
          findMany: async () => [],
        },
      },
    },
  } as unknown as FastifyInstance;

  registerCvTipRecordsRoutes(mockFastify);
  registerCvTipCustomerHistoryRoutes(mockFastify);
  return routes;
}

test('GET /kpi/cv-tip/customer-history allows FM/CHO/Admin and blocks CV/CVL/CC/Booker/CS with 403 [MOS-FEAT-267]', async () => {
  const routes = registerRouteHarness(() => [
    {
      orderId: 8001,
      checkinTime: '2026-11-20 10:00:00',
      clientId: 33732,
      clientName: 'Ngọc Anh',
      store: 'DT',
      lashSets: 'Hyperlight 770',
      cvNames: 'Tú Trinh',
      ccInName: 'Minh Thư',
      ccOutName: 'Minh Thư',
      bookerName: 'Thuỳ Linh',
      totalCustomerTip: 50000,
    },
  ]);

  const handler = routes.get('/kpi/cv-tip/customer-history');
  assert.ok(handler, 'expected /kpi/cv-tip/customer-history handler');

  for (const role of ['cv', 'cvl', 'cvll', 'cc', 'booker', 'cs', 'manager']) {
    const reply = createMockReply();
    await handler({ user: { id: 10, role }, query: { clientId: '33732' } }, reply);
    assert.equal(reply.statusCode, 403, `role ${role} should be blocked from customer tip history`);
  }

  for (const role of ['fm', 'cho', 'admin', 'super_admin']) {
    const reply = createMockReply();
    await handler({ user: { id: 1, role }, query: { clientId: '33732' } }, reply);
    assert.equal(reply.statusCode, 200, `role ${role} should be allowed`);
    assert.equal(reply.body.data.length, 1);
    assert.equal(reply.body.data[0].totalCustomerTip, 50000);
  }
});

test('GET /kpi/cv-tip/records redacts clientTippedVisits/clientTotalVisits and exposes canViewCustomerTipHistory flag [MOS-FEAT-267]', async (t) => {
  t.mock.method(CvlTrainingMentorshipService, 'getActivePairsForRange', async () => []);
  t.mock.method(CvlTrainingMentorshipService, 'reconcileTrainingCvlStaffTips', async () => {});

  let queriedCustomerHistory = false;
  const routes = registerRouteHarness((sql) => {
    if (sql.includes('history_o.user_id')) {
      queriedCustomerHistory = true;
      return [{ clientId: 33732, clientTotalVisits: 5, clientTippedVisits: 3 }];
    }
    if (sql.includes('COUNT(DISTINCT CONCAT(o.id')) {
      return [{ total: 1 }];
    }
    return [
      {
        orderId: 8001,
        serviceId: 12001,
        checkinTime: '2026-11-20 10:00:00',
        clientId: 33732,
        clientName: 'Ngọc Anh',
        store: 'DT',
        serviceName: 'Hyperlight 770',
        techName: 'Tú Trinh',
        avatar: null,
        totalCustomerTip: 50000,
        cvTipAmount: 35000,
        cvTipPercentage: 70,
      },
    ];
  });

  const handler = routes.get('/kpi/cv-tip/records');
  assert.ok(handler, 'expected /kpi/cv-tip/records handler');

  const cvlReply = createMockReply();
  await handler(
    {
      user: { id: 22, role: 'cvl' },
      query: { dateFrom: '2026-11-01', dateTo: '2026-11-30', includeSummary: 'false' },
    },
    cvlReply
  );
  assert.equal(cvlReply.statusCode, 200);
  assert.equal(cvlReply.body.canViewCustomerTipHistory, false);
  assert.equal(queriedCustomerHistory, false);
  assert.equal(cvlReply.body.data[0].clientTippedVisits, undefined);
  assert.equal(cvlReply.body.data[0].clientTotalVisits, undefined);
  assert.equal(cvlReply.body.data[0].cvTipAmount, 35000);

  const fmReply = createMockReply();
  await handler(
    {
      user: { id: 3, role: 'fm' },
      query: { dateFrom: '2026-11-01', dateTo: '2026-11-30', includeSummary: 'false' },
    },
    fmReply
  );
  assert.equal(fmReply.statusCode, 200);
  assert.equal(fmReply.body.canViewCustomerTipHistory, true);
  assert.equal(queriedCustomerHistory, true);
  assert.equal(fmReply.body.data[0].clientTippedVisits, 3);
  assert.equal(fmReply.body.data[0].clientTotalVisits, 5);
});

test('GET /kpi/cv-tip/records deduplicates multi-service orders per visit and guards name filters by activeCvStr', async (t) => {
  t.mock.method(CvlTrainingMentorshipService, 'getActivePairsForRange', async () => []);
  t.mock.method(CvlTrainingMentorshipService, 'reconcileTrainingCvlStaffTips', async () => {});

  const capturedSql: string[] = [];
  const routes = registerRouteHarness((sql) => {
    capturedSql.push(sql);
    if (sql.includes('COUNT(DISTINCT CONCAT(o.id')) {
      return [{ total: 1 }];
    }
    return [];
  });

  const handler = routes.get('/kpi/cv-tip/records');
  assert.ok(handler, 'expected /kpi/cv-tip/records handler');

  const reply = createMockReply();
  await handler(
    {
      user: { id: 1, role: 'admin' },
      query: { dateFrom: '2026-11-01', dateTo: '2026-11-30', consultantId: 'Cẩm Tiên', includeSummary: 'false' },
    },
    reply
  );

  assert.equal(reply.statusCode, 200);
  const rawQuery = capturedSql.find((s) => s.includes('ORDER BY fo.checkinTime DESC'));
  const countQuery = capturedSql.find((s) => s.includes('COUNT(DISTINCT CONCAT(o.id'));
  assert.ok(rawQuery, 'expected records query');
  assert.ok(countQuery, 'expected deduplicated count query');
  assert.match(rawQuery, /GROUP BY o\.id, os\.assigned_staff_id, fo\.checkinTime/);
  assert.match(rawQuery, /GROUP_CONCAT\(DISTINCT COALESCE\(sl\.service_name, s\.service_key\)/);
  assert.match(rawQuery, /os\.assigned_staff_id IN \([^)]+\) AND tech_p\.full_name LIKE \?/);
  assert.match(countQuery, /COUNT\(DISTINCT CONCAT\(o\.id, ':', os\.assigned_staff_id\)\)/);
});
