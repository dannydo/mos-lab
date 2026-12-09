import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import {
  assertSafeSqlExpr,
  buildCustomerBalanceAggJoinSql,
  buildCustomerBucketCaseSql,
  buildHasRealComboHistorySql,
  buildLiveComboRowCondition,
  buildNoRealComboHistorySql,
  buildRealBucketUsbRowCondition,
  buildRealComboUsersUnionSql,
  buildRealUsbRowCondition,
  resolveCustomerBucket,
} from './customer-bucket-sql.helper.js';
import { registerCustomerSummaryRoute } from '../routes/detail/customer-summary.routes.js';
import { registerCustomerDetailedRoute } from '../routes/detail/customer-detailed.routes.js';
import { registerCustomerListRoutes } from '../routes/customer-list.routes.js';

test('resolveCustomerBucket enforces COMBO_ELSA > COMBO_LIVE > COMBO_DEAD > SINGLE priority', () => {
  assert.equal(resolveCustomerBucket({ isElsa: true, hasLiveCombo: true, hasComboHistory: true }), 'COMBO_ELSA');
  assert.equal(resolveCustomerBucket({ isElsa: false, hasLiveCombo: true, hasComboHistory: true }), 'COMBO_LIVE');
  assert.equal(resolveCustomerBucket({ isElsa: false, hasLiveCombo: false, hasComboHistory: true }), 'COMBO_DEAD');
  assert.equal(resolveCustomerBucket({ isElsa: false, hasLiveCombo: false, hasComboHistory: false }), 'SINGLE');
});

test('SQL helpers reject unsafe identifiers and enforce ghost-row, LashesUnder, and order_service_combo rules', () => {
  assert.throws(() => assertSafeSqlExpr('u.id; DROP TABLE user'));
  assert.equal(assertSafeSqlExpr('u.id'), 'u.id');

  const realUsb = buildRealUsbRowCondition('usb');
  assert.match(realUsb, /usb\.service_price_id IS NOT NULL/);
  assert.match(realUsb, /usb\.date_expired IS NOT NULL/);
  assert.match(realUsb, /usb\.normal_count > 0/);
  assert.match(realUsb, /usb\.retain_count > 0/);

  const bucketUsb = buildRealBucketUsbRowCondition('usb_hist');
  assert.match(bucketUsb, /usb_hist\.service_group != 'LashesUnder'/);

  const liveCond = buildLiveComboRowCondition('usb_live');
  assert.match(liveCond, /\(usb_live\.normal_count > 0 OR usb_live\.retain_count > 0\)/);
  assert.match(liveCond, /usb_live\.service_group != 'LashesUnder'/);

  const hasHist = buildHasRealComboHistorySql('u.id');
  assert.match(hasHist, /FROM user_service_balance usb_hist/);
  assert.match(hasHist, /FROM order_service_combo osc_hist/);
  assert.match(hasHist, /osc_hist\.total_price > 0/);
  assert.match(hasHist, /o_hist\.order_state = 'Completed'/);

  const noHist = buildNoRealComboHistorySql('u.id');
  assert.match(noHist, /NOT EXISTS \(\s*SELECT 1 FROM user_service_balance usb_hist/);
  assert.match(noHist, /AND NOT EXISTS \(\s*SELECT 1 FROM order_service_combo osc_hist/);

  const caseSql = buildCustomerBucketCaseSql('u.id', { elsaAlias: 'elsa_res' });
  assert.match(caseSql, /WHEN elsa_res\.id IS NOT NULL THEN 'COMBO_ELSA'/);
  assert.match(caseSql, /THEN 'COMBO_LIVE'/);
  assert.match(caseSql, /THEN 'COMBO_DEAD'/);
  assert.match(caseSql, /ELSE 'SINGLE'/);

  const aggJoin = buildCustomerBalanceAggJoinSql('usb', 'WHERE user_id = ?');
  assert.match(aggJoin, /GROUP BY user_id/);
  assert.match(aggJoin, /WHERE user_id = \?/);

  const unionSql = buildRealComboUsersUnionSql({
    deletedFilter: 'COALESCE(up.is_deleted, 0) = 0',
    scopedUserIds: [35379, 31718],
  });
  assert.match(unionSql, /UNION/);
  assert.match(unionSql, /usb\.user_id IN \(35379,31718\)/);
  assert.match(unionSql, /osc\.user_id IN \(35379,31718\)/);
});

function createBucketRouteTestApp(options: {
  pageBalanceRow?: { live_count: number; real_combo_count: number; normalCount: number; retainCount: number };
  comboOrderUsers?: number[];
}) {
  const legacyQueries: Array<{ sql: string; params: unknown[] }> = [];
  const app = Fastify();
  app.decorateRequest('user', null as SafeAny);
  app.addHook('onRequest', async (req) => {
    (req as SafeAny).user = { id: 1, username: 'admin', role: 'admin', displayName: 'Admin' };
    (req as SafeAny).jwtVerify = async () => {};
  });

  const mockCrm: SafeAny = {
    crmConfig: { findUnique: async () => null },
    crmStaff: {
      findFirst: async () => ({ id: 1, role: 'admin', isActive: true }),
      findUnique: async () => ({ id: 1, role: 'admin', isActive: true }),
      findMany: async () => [],
    },
    crmTeamMember: { findFirst: async () => null, findMany: async () => [] },
    crmCustomerAssignment: { findFirst: async () => null, findMany: async () => [] },
    crmAssignmentHistory: { findMany: async () => [] },
    crmAllocationBatchItem: { findMany: async () => [] },
    crmCustomerElsaReservation: { findFirst: async () => null, findMany: async () => [] },
    crmCampaignCustomer: { findUnique: async () => null, findMany: async () => [] },
    crmLocaTouchpoint: { count: async () => 0, findMany: async () => [] },
    crmCampaignTouchpointLog: { count: async () => 0 },
    crmCallLog: { count: async () => 0, findMany: async () => [] },
    crmDailyPlan: { findMany: async () => [] },
    crmAllocationLedgerEvent: { count: async () => 0 },
    crmBookingLog: { groupBy: async () => [] },
    $queryRawUnsafe: async () => [],
  };

  const mockLegacy: SafeAny = {
    user_contact: { findMany: async () => [{ id: 1, phone_number: '0906135132', is_disabled: 0 }] },
    order_service: { findMany: async () => [] },
    user_note: { findMany: async () => [] },
    $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
      legacyQueries.push({ sql, params });
      if (sql.includes('SELECT id FROM `user` WHERE id = ?')) return [{ id: 35379 }];
      if (sql.includes('FROM user u') && sql.includes('as bucket')) {
        return [
          {
            id: 35379,
            name: 'Phương Nam',
            avatar: null,
            isDeleted: 0,
            is_foreign: 0,
            is_foreign_overridden: 0,
            phone: '0906135132',
            email: null,
            gender: null,
            dob: '1985-04-15',
            lastVisit: new Date('2026-10-22T15:31:35.000Z'),
            daysSinceLastVisit: 40,
            bucket: 'SINGLE',
            normalCount: 0,
            retainCount: 0,
            expiryDate: null,
          },
        ];
      }
      if (/SELECT COUNT\(\*\) as total FROM/i.test(sql)) return [{ total: 1 }];
      if (/^\s*SELECT u\.id\s+FROM user u/i.test(sql)) return [{ id: 35379 }];
      if (/FROM user u\s+LEFT JOIN user_profile up ON u\.id = up\.user_id\s+WHERE u\.id IN/i.test(sql)) {
        return [
          {
            id: 35379,
            name: 'Phương Nam',
            avatar: null,
            isForeign: 0,
            isForeignOverridden: 0,
            phone: '0906135132',
            email: null,
            gender: null,
            dob: '1985-04-15',
            age: 41,
            lastVisit: null,
            daysSinceLastVisit: 40,
            totalSpent: 0,
            totalVisits: 0,
            totalPromotionsUsed: 0,
            totalReferrals: 0,
            bucket: 'SINGLE',
            normalCount: 0,
            retainCount: 0,
            expiryDate: null,
          },
        ];
      }
      if (sql.includes('real_combo_count')) {
        if (!options.pageBalanceRow) return [];
        return [{ userId: 35379, ...options.pageBalanceRow, expiryDate: null }];
      }
      if (sql.includes('FROM order_service_combo osc')) {
        return (options.comboOrderUsers || []).map((userId) => ({ userId }));
      }
      if (sql.includes('SELECT COUNT(*) as cnt')) return [{ cnt: 0 }];
      return [];
    },
  };

  app.decorate('prisma', { crm: mockCrm, legacy: mockLegacy } as SafeAny);
  app.decorate('cache', { get: () => null, set: () => {} } as SafeAny);

  return { app, legacyQueries };
}

test('GET /customers/:id/summary and /detailed send canonical bucket SQL with aggregated USB params', async () => {
  const { app, legacyQueries } = createBucketRouteTestApp({});
  await registerCustomerSummaryRoute(app);
  await registerCustomerDetailedRoute(app);

  const summaryRes = await app.inject({ method: 'GET', url: '/customers/35379/summary' });
  assert.equal(summaryRes.statusCode, 200);
  assert.equal(JSON.parse(summaryRes.body).customer.bucket, 'SINGLE');

  const summaryBucketSql = legacyQueries.find((q) => q.sql.includes('as bucket'));
  assert.ok(summaryBucketSql);
  assert.match(summaryBucketSql.sql, /service_price_id IS NOT NULL/);
  assert.match(summaryBucketSql.sql, /order_service_combo osc_hist/);
  assert.deepEqual(summaryBucketSql.params, [35379, 35379]);

  legacyQueries.length = 0;

  const detailedRes = await app.inject({ method: 'GET', url: '/customers/35379/detailed' });
  assert.equal(detailedRes.statusCode, 200);
  assert.equal(JSON.parse(detailedRes.body).customer.bucket, 'SINGLE');

  const detailedBucketSql = legacyQueries.find((q) => q.sql.includes('as bucket'));
  assert.ok(detailedBucketSql);
  assert.match(detailedBucketSql.sql, /service_price_id IS NOT NULL/);
  assert.match(detailedBucketSql.sql, /order_service_combo osc_hist/);
  assert.deepEqual(detailedBucketSql.params, [35379, 35379]);

  await app.close();
});

test('GET /customers classifies ghost USB row as SINGLE and real combo/OSC history as COMBO_DEAD', async () => {
  // Case 1: Customer has a ghost USB row (real_combo_count=0, live_count=0) and 0 combo orders -> SINGLE
  const ghostApp = createBucketRouteTestApp({
    pageBalanceRow: { live_count: 0, real_combo_count: 0, normalCount: 0, retainCount: 0 },
    comboOrderUsers: [],
  });
  await registerCustomerListRoutes(ghostApp.app);
  const ghostRes = await ghostApp.app.inject({ method: 'GET', url: '/customers?page=1&limit=20' });
  assert.equal(ghostRes.statusCode, 200);
  assert.equal(JSON.parse(ghostRes.body).data[0].bucket, 'SINGLE');
  await ghostApp.app.close();

  // Case 2: Customer has reset USB row (real_combo_count=0) but has completed order_service_combo -> COMBO_DEAD
  const oscApp = createBucketRouteTestApp({
    pageBalanceRow: { live_count: 0, real_combo_count: 0, normalCount: 0, retainCount: 0 },
    comboOrderUsers: [35379],
  });
  await registerCustomerListRoutes(oscApp.app);
  const oscRes = await oscApp.app.inject({ method: 'GET', url: '/customers?page=1&limit=20' });
  assert.equal(oscRes.statusCode, 200);
  assert.equal(JSON.parse(oscRes.body).data[0].bucket, 'COMBO_DEAD');
  await oscApp.app.close();

  // Case 3: Transferred combo customer (real_combo_count=1, live_count=0, no order_service_combo) -> COMBO_DEAD
  const transferApp = createBucketRouteTestApp({
    pageBalanceRow: { live_count: 0, real_combo_count: 1, normalCount: 0, retainCount: 0 },
    comboOrderUsers: [],
  });
  await registerCustomerListRoutes(transferApp.app);
  const transferRes = await transferApp.app.inject({ method: 'GET', url: '/customers?page=1&limit=20' });
  assert.equal(transferRes.statusCode, 200);
  assert.equal(JSON.parse(transferRes.body).data[0].bucket, 'COMBO_DEAD');
  await transferApp.app.close();
});
