import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import {
  matchStatementWithOrders,
  parsePastedBankStatement,
  parsePastedPosStatement,
  resolveOrderTipBreakdown,
  type SafeAny,
} from '@mos-lab/shared';
import { dailyReconciliationRoutes } from './routes.js';

function createInMemoryReconApp() {
  const app = Fastify();
  const savedRows = new Map<string, SafeAny>();

  const legacyRows: SafeAny[] = [
    {
      orderId: 340943,
      orderNumber: 340943,
      storeId: 6,
      orderState: 'Completed',
      orderTotalPrice: 475200,
      paidAtStr: '2026-12-09 20:21:02',
      bookingDateStartStr: '2026-12-09 17:00:00',
      actualDateYmd: '2026-12-09',
      customerId: 1001,
      customerName: 'Nguyễn Minh Anh',
      customerPhone: '0909123456',
      collectorStaffId: 31,
      collectorStaffName: 'Diễm Hương',
      cvName: 'Thảo Ly',
      cashAmount: 50000,
      posAmount: 0,
      bankAmount: 475200,
      tipAmount: 50000,
      posTransactionId: null,
      bankTransactionId: 'FT261209001',
    },
    {
      orderId: 341013,
      orderNumber: 341013,
      storeId: 16,
      orderState: 'Completed',
      orderTotalPrice: 4082400,
      paidAtStr: '2026-12-09 17:46:50',
      bookingDateStartStr: '2026-12-09 15:00:00',
      actualDateYmd: '2026-12-09',
      customerId: 1002,
      customerName: 'Trần Bảo Ngọc',
      customerPhone: '0918889900',
      collectorStaffId: 45,
      collectorStaffName: 'Thu Ngân EP',
      cvName: 'Khanh Cao',
      cashAmount: 200400,
      posAmount: 4082000,
      bankAmount: 0,
      tipAmount: 200000,
      posTransactionId: 'POS9981',
      bankTransactionId: null,
    },
  ];

  const crm = {
    crmDailyCashInReconciliation: {
      findUnique: async ({ where }: SafeAny) => savedRows.get(where.reconcileDate) || null,
      findMany: async () => Array.from(savedRows.values()),
      upsert: async ({ where, create, update }: SafeAny) => {
        const existing = savedRows.get(where.reconcileDate);
        const now = new Date();
        const next = existing
          ? { ...existing, ...update, updatedAt: now }
          : { id: savedRows.size + 1, ...create, createdAt: now, updatedAt: now };
        savedRows.set(where.reconcileDate, next);
        return next;
      },
    },
    crmStaffCashSweepRequest: {
      findMany: async () => [
        {
          id: 77,
          referenceCode: 'WINGS NOPQUY CC31 0912',
          staffName: 'Diễm Hương',
          storeId: 6,
          requiredAmount: 1500000,
          submittedAmount: 1500000,
          status: 'AUTO_MATCHED',
          bankTransactionRef: 'FT998877',
          verifiedAt: new Date('2026-12-09T14:00:00Z'),
          proofImageUrl: '/api/cash-float/proof/77.jpg',
        },
      ],
    },
    crmStaffCashLedger: {
      findMany: async () => [
        { storeId: 6, amount: 50000 },
        { storeId: 16, amount: 200400 },
      ],
    },
    crmConfig: {
      findMany: async () => [
        {
          key: 'IOS_BK_OVR:341013',
          value: JSON.stringify({
            billing: { posProofPhotoUrl: 'https://cdn.example/pos-341013.jpg', checkOutStaffName: 'CC EP' },
          }),
        },
      ],
    },
  };

  const legacy = {
    $queryRawUnsafe: async (sql: string) => {
      if (sql.includes('FROM order_payment op') && sql.includes('GROUP BY DATE_FORMAT')) {
        return [{ dayYmd: '2026-12-09', totalInflow: 4807600 }];
      }
      if (sql.includes('FROM order_payment op')) return legacyRows;
      if (sql.includes('FROM order_service os')) {
        return [{ orderId: 340943, ccInName: 'CC In', ccOutName: 'Diễm Hương' }];
      }
      if (sql.includes('FROM user_debt_payment udp')) return [];
      if (sql.includes("o.order_state = 'CheckOut'")) return [];
      return [];
    },
  };

  app.decorate('prisma', { crm, legacy } as SafeAny);
  app.decorateRequest('user', null as SafeAny);
  app.addHook('onRequest', async (req) => {
    (req as SafeAny).user = { id: 1, username: 'danny', role: 'super_admin', displayName: 'Danny Do' };
    (req as SafeAny).jwtVerify = async () => {};
  });

  return { app, savedRows };
}

test('resolveOrderTipBreakdown resolves single-channel, mixed exact, rounding overflow, and ambiguous mixed orders', () => {
  assert.deepEqual(resolveOrderTipBreakdown({ cash: 0, pos: 0, bank: 4629200, tip: 50000 }), {
    cash: 0,
    pos: 0,
    bank: 50000,
    isEstimatedMixed: false,
  });

  // Mixed exact match (cash=50,000 == tip=50,000, bank=475,200)
  assert.deepEqual(
    resolveOrderTipBreakdown({ cash: 50000, pos: 0, bank: 475200, tip: 50000, orderTotalPrice: 475200 }),
    { cash: 50000, pos: 0, bank: 0, isEstimatedMixed: false }
  );

  // Cash rounding overflow match (pos=4,082,000, cash=200,400, tip=200,000, total=4,082,400)
  assert.deepEqual(
    resolveOrderTipBreakdown({ cash: 200400, pos: 4082000, bank: 0, tip: 200000, orderTotalPrice: 4082400 }),
    { cash: 200000, pos: 0, bank: 0, isEstimatedMixed: false }
  );

  // Ambiguous mixed split (both cash=200k and pos=400k >= tip=150k) flags isEstimatedMixed = true
  const est = resolveOrderTipBreakdown({ cash: 200000, pos: 400000, bank: 0, tip: 150000, orderTotalPrice: 450000 });
  assert.equal(est.isEstimatedMixed, true);
  assert.equal(est.cash + est.pos + est.bank, 150000);
});

test('parsePastedBankStatement auto-excludes SWEEP & MPOS lines and matches orders across 3 passes', () => {
  const sampleVcb = [
    'Ngày GD\tSố tiền ghi có\tNội dung giao dịch\tSố dư',
    '09/12/2026\t+475.200\tDT 123456 DV TIP 50K\t50.000.000',
    '09/12/2026\t1.500.000\tWINGS NOPQUY CC31 0912\t51.500.000',
    '09/12/2026\t4.082.000\tTHANH TOAN THE MPOS BATCH\t55.582.000',
    '09/12/2026\t600.000\tEP 998877 DV\t56.182.000',
    'Tổng phát sinh có\t6.657.200\t\t',
  ].join('\n');

  const lines = parsePastedBankStatement(sampleVcb, ['WINGS NOPQUY CC31 0912']);
  assert.equal(lines.length, 4);
  assert.equal(lines[0].category, 'SHOP_CUSTOMER');
  assert.equal(lines[0].branchHint, 'DT');
  assert.equal(lines[0].phoneHint, '123456');
  assert.equal(lines[1].category, 'SWEEP');
  assert.equal(lines[1].excludedByDefault, true);
  assert.equal(lines[2].category, 'MPOS_SETTLEMENT');
  assert.equal(lines[2].excludedByDefault, true);

  const activeLines = lines.filter((l) => !l.excludedByDefault);
  const match = matchStatementWithOrders(activeLines, [
    { orderId: 340943, amount: 475200, storeCode: 'DT', customerPhone: '0909123456', orderNumber: 'BK-340943' },
    { orderId: 999999, amount: 550000, storeCode: 'EP', customerPhone: '0901112233', orderNumber: 'BK-999999' },
  ]);

  assert.equal(match.matchedPairs.length, 1);
  assert.equal(match.matchedPairs[0].orderId, 340943);
  assert.equal(match.matchedPairs[0].pass, 1);
  assert.equal(match.unmatchedOrders.length, 1);
  assert.equal(match.unmatchedOrders[0].orderId, 999999);
  assert.equal(match.unmatchedStatementLines.length, 1);
  assert.equal(match.unmatchedStatementLines[0].amount, 600000);
  assert.equal(match.activeStatementTotal, 1075200);

  const posLines = parsePastedPosStatement('17:46\t4.082.000\tAPPROVAL 9981');
  assert.equal(posLines.length, 1);
  assert.equal(posLines[0].amount, 4082000);
});

test('GET /daily-reconciliation/day and PUT /daily-reconciliation/day/:date persist checksum status', async () => {
  const { app } = createInMemoryReconApp();
  await app.register(dailyReconciliationRoutes, { prefix: '/api' });

  const dayRes = await app.inject({ method: 'GET', url: '/api/daily-reconciliation/day?date=2026-12-09' });
  assert.equal(dayRes.statusCode, 200);
  const dayJson = dayRes.json();
  assert.equal(dayJson.data.system.bank, 475200);
  assert.equal(dayJson.data.system.posEp, 4082000);
  assert.equal(dayJson.data.system.cashDt, 50000);
  assert.equal(dayJson.data.system.cashEp, 200400);
  assert.equal(dayJson.data.sweepIntoVcbTotal, 1500000);
  assert.equal(dayJson.data.tipTotals.cash, 250000);
  assert.equal(dayJson.data.orders[1].proofPhotoUrl, 'https://cdn.example/pos-341013.jpg');

  // Save matched numbers
  const saveMatched = await app.inject({
    method: 'PUT',
    url: '/api/daily-reconciliation/day/2026-12-09',
    payload: {
      bankActualVnd: 475200,
      posDtActualVnd: 0,
      posEpActualVnd: 4082000,
      cashDtActualVnd: 50000,
      cashEpActualVnd: 200400,
      checkedOrderIds: [340943],
    },
  });
  assert.equal(saveMatched.statusCode, 200);
  assert.equal(saveMatched.json().data.saved.status, 'MATCHED');
  assert.deepEqual(saveMatched.json().data.saved.checkedOrderIds, [340943]);

  // Save mismatch then mark resolved with note
  const saveResolved = await app.inject({
    method: 'PUT',
    url: '/api/daily-reconciliation/day/2026-12-09',
    payload: {
      cashEpActualVnd: 200000,
      markResolved: true,
      note: 'Làm tròn lẻ 400đ',
    },
  });
  assert.equal(saveResolved.statusCode, 200);
  assert.equal(saveResolved.json().data.saved.status, 'RESOLVED');

  const calRes = await app.inject({
    method: 'GET',
    url: '/api/daily-reconciliation/calendar?days=5&endDate=2026-12-09',
  });
  assert.equal(calRes.statusCode, 200);
  const dec9 = calRes.json().data.find((d: SafeAny) => d.date === '2026-12-09');
  assert.equal(dec9.status, 'RESOLVED');
  assert.equal(dec9.totalDeltaVnd, -400);
});
