import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { buildCashSweepReferenceCode, resolveDefaultCashFloatAmounts, type SafeAny } from '@mos-lab/shared';
import { cashFloatRoutes } from './routes.js';
import {
  acceptStaffCashFloat,
  issueStaffCashWallet,
  queryStaffWalletLedgersWithSummary,
  recordOrderCashAdjustment,
  recordOrderCashIn,
  syncPostCheckoutAdjustmentCashFloat,
} from './cash-float-wallet.service.js';
import { buildCsvWithBom } from './cash-float-mappers.js';
import {
  createOrRefreshSweepRequest,
  processBankTransferWebhook,
  settleSweepRequest,
  submitSweepProofImage,
} from './cash-float-sweep.service.js';
import {
  isLastDayOfVnMonth,
  runDailyCutoffSweeps,
  runOverdueEscalations,
  runSweepReminders,
} from './cash-float-scheduler.service.js';
import { evaluateReceiptOcrMatch } from './cash-float-ocr.service.js';

function createInMemoryCashFloatApp(
  actorOverride: { id: number; role: string; displayName: string } = {
    id: 1,
    role: 'super_admin',
    displayName: 'Danny Do',
  }
) {
  const app = Fastify();
  let nextWalletId = 1;
  let nextLedgerId = 1;
  let nextSweepId = 1;
  let nextCashAccountId = 10;
  let nextCashFlowId = 1;

  const staffRows: SafeAny[] = [
    { id: 1, displayName: 'Danny Do', role: 'super_admin', legacyStaffId: 86, staffCode: 'ADMIN1', isActive: true },
    { id: 31, displayName: 'Diễm Hương', role: 'cc', legacyStaffId: 37790, staffCode: 'CC31', isActive: true },
    { id: 55, displayName: 'Thảo Ly', role: 'cv_plus', legacyStaffId: 46272, staffCode: 'CVL55', isActive: true },
    {
      id: 37,
      displayName: 'Khanh Cao',
      role: 'cv_plus_plus',
      legacyStaffId: 13783,
      staffCode: 'CVLL37',
      isActive: true,
    },
  ];

  const wallets: SafeAny[] = [];
  const ledgers: SafeAny[] = [];
  const sweeps: SafeAny[] = [];
  const configs: SafeAny[] = [];
  const cashAccounts: SafeAny[] = [
    {
      id: 1,
      code: 'BANK_VCB_SWEEP',
      name: 'VCB Nộp Quỹ Wings',
      accountType: 'BANK',
      accountNumber: '1024731897',
      bankName: 'VCB',
      storeId: null,
      initialBalance: 0,
      currentBalance: 0,
      minSafetyThreshold: 0,
      isActive: true,
      notes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const cashFlowEntries: SafeAny[] = [];
  const stores = [{ id: 6, name: 'Quận 1 (Đề Thám)', code: 'DT', isActive: true }];

  const applyWhere = (row: SafeAny, where: SafeAny): boolean => {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        const cond = v as SafeAny;
        if ('in' in cond && !cond.in.includes(row[k])) return false;
        if ('notIn' in cond && cond.notIn.includes(row[k])) return false;
        if ('not' in cond && row[k] === cond.not) return false;
        if ('lt' in cond && !(new Date(row[k]).getTime() < new Date(cond.lt).getTime())) return false;
        if ('gte' in cond && !(new Date(row[k]).getTime() >= new Date(cond.gte).getTime())) return false;
        if ('startsWith' in cond && !String(row[k] || '').startsWith(String(cond.startsWith))) return false;
      } else if (row[k] !== v) {
        return false;
      }
    }
    return true;
  };

  const crm: SafeAny = {
    $transaction: async (fn: (tx: SafeAny) => Promise<SafeAny>) => fn(crm),
    crmStaff: {
      findUnique: async ({ where }: SafeAny) => staffRows.find((s) => s.id === where.id) || null,
      findMany: async ({ where }: SafeAny = {}) => staffRows.filter((s) => applyWhere(s, where)),
      update: async () => ({}),
    },
    crmStore: {
      findMany: async () => stores,
    },
    crmConfig: {
      findUnique: async ({ where }: SafeAny) => configs.find((c) => c.key === where.key) || null,
      upsert: async ({ where, create, update }: SafeAny) => {
        const idx = configs.findIndex((c) => c.key === where.key);
        if (idx >= 0) {
          configs[idx] = { ...configs[idx], ...update };
          return configs[idx];
        }
        const row = { id: configs.length + 1, ...create };
        configs.push(row);
        return row;
      },
    },
    crmCashAccount: {
      findUnique: async ({ where }: SafeAny) =>
        cashAccounts.find((a) => (where.id ? a.id === where.id : a.code === where.code)) || null,
      findFirst: async ({ where }: SafeAny = {}) => cashAccounts.find((a) => applyWhere(a, where)) || null,
      findMany: async ({ where }: SafeAny = {}) => cashAccounts.filter((a) => applyWhere(a, where)),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextCashAccountId++, createdAt: new Date(), updatedAt: new Date(), ...data };
        cashAccounts.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = cashAccounts.findIndex((a) => a.id === where.id);
        cashAccounts[idx] = { ...cashAccounts[idx], ...data, updatedAt: new Date() };
        return cashAccounts[idx];
      },
    },
    crmCashFlowEntry: {
      create: async ({ data }: SafeAny) => {
        const row = { id: nextCashFlowId++, createdAt: new Date(), updatedAt: new Date(), ...data };
        cashFlowEntries.push(row);
        return row;
      },
    },
    crmStaffCashWallet: {
      findUnique: async ({ where }: SafeAny) =>
        wallets.find((w) => (where.id ? w.id === where.id : w.staffId === where.staffId)) || null,
      findFirst: async ({ where }: SafeAny) => wallets.find((w) => applyWhere(w, where)) || null,
      findMany: async ({ where }: SafeAny = {}) => wallets.filter((w) => applyWhere(w, where)),
      create: async ({ data }: SafeAny) => {
        const row = {
          id: nextWalletId++,
          acceptedAt: null,
          acceptedIp: null,
          closedAt: null,
          issuedAt: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        wallets.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = wallets.findIndex((w) => w.id === where.id);
        wallets[idx] = { ...wallets[idx], ...data, updatedAt: new Date() };
        return wallets[idx];
      },
    },
    crmStaffCashLedger: {
      findUnique: async ({ where }: SafeAny) => ledgers.find((l) => l.idempotencyKey === where.idempotencyKey) || null,
      findMany: async ({ where }: SafeAny = {}) =>
        ledgers.filter((l) => applyWhere(l, where)).sort((a, b) => b.id - a.id),
      create: async ({ data }: SafeAny) => {
        const row = {
          id: nextLedgerId++,
          orderId: null,
          sweepRequestId: null,
          cashFlowEntryId: null,
          ...data,
          createdAt: new Date(),
        };
        ledgers.push(row);
        return row;
      },
    },
    crmStaffCashSweepRequest: {
      findUnique: async ({ where }: SafeAny) =>
        sweeps.find((s) => (where.id ? s.id === where.id : s.referenceCode === where.referenceCode)) || null,
      findFirst: async ({ where }: SafeAny) => [...sweeps].reverse().find((s) => applyWhere(s, where)) || null,
      findMany: async ({ where }: SafeAny = {}) => sweeps.filter((s) => applyWhere(s, where)),
      create: async ({ data }: SafeAny) => {
        const row = {
          id: nextSweepId++,
          submittedAmount: null,
          proofImageUrl: null,
          proofImageSha256: null,
          bankTransactionRef: null,
          aiVerificationJson: null,
          verifiedByStaffId: null,
          verifiedByStaffName: null,
          verifiedAt: null,
          rejectionReason: null,
          reminderCount: 0,
          lastRemindedAt: null,
          escalatedAt: null,
          finalEscalatedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        sweeps.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = sweeps.findIndex((s) => s.id === where.id);
        sweeps[idx] = { ...sweeps[idx], ...data, updatedAt: new Date() };
        return sweeps[idx];
      },
    },
  };

  app.decorate('prisma', { crm, legacy: { $queryRawUnsafe: async () => [] } } as SafeAny);
  app.decorateRequest('user', null as SafeAny);
  app.addHook('onRequest', async (req) => {
    (req as SafeAny).user = {
      id: actorOverride.id,
      username: actorOverride.displayName.toLowerCase(),
      role: actorOverride.role,
      displayName: actorOverride.displayName,
    };
    (req as SafeAny).jwtVerify = async () => {};
  });

  return { app, crm, staffRows, wallets, ledgers, sweeps, cashAccounts, cashFlowEntries };
}

test('resolveDefaultCashFloatAmounts assigns 500K for CC and 1M for CVL/CVLL with +1M excess threshold', () => {
  assert.deepEqual(resolveDefaultCashFloatAmounts('cc'), {
    baseFloatAmount: 500_000,
    sweepThresholdAmount: 1_500_000,
  });
  assert.deepEqual(resolveDefaultCashFloatAmounts('cvl'), {
    baseFloatAmount: 1_000_000,
    sweepThresholdAmount: 2_000_000,
  });
  assert.deepEqual(resolveDefaultCashFloatAmounts('CVLL'), {
    baseFloatAmount: 1_000_000,
    sweepThresholdAmount: 2_000_000,
  });
  assert.equal(buildCashSweepReferenceCode('CVL55', '2026-11-29'), 'WINGS NOPQUY CVL55 2911');
  assert.equal(buildCashSweepReferenceCode('CC31', '2026-11-29', 2), 'WINGS NOPQUY CC31 2911 S2');
});

test('CC (500K) & CVL (1M) float issuance, electronic acceptance, idempotent ORDER_CASH_IN, and ORDER_ADJUSTMENT', async () => {
  const { app, crm, cashFlowEntries, ledgers } = createInMemoryCashFloatApp();

  // 1. Issue 500K to CC (id=31) and 1M to CVL (id=55)
  const ccPending = await issueStaffCashWallet(app, { staffId: 31, storeId: 6 }, { id: 1, displayName: 'Danny Do' });
  assert.equal(ccPending.status, 'PENDING_ACCEPTANCE');
  assert.equal(ccPending.baseFloatAmount, 500_000);
  assert.equal(ccPending.sweepThresholdAmount, 1_500_000);

  const cvlPending = await issueStaffCashWallet(app, { staffId: 55, storeId: 6 }, { id: 1, displayName: 'Danny Do' });
  assert.equal(cvlPending.baseFloatAmount, 1_000_000);
  assert.equal(cvlPending.sweepThresholdAmount, 2_000_000);

  // 2. Electronic acceptance activates wallet + writes FLOAT_ISSUE + CrmCashFlowEntry
  const ccActive = await acceptStaffCashFloat(app, 31, '127.0.0.1');
  assert.equal(ccActive.status, 'ACTIVE');
  assert.equal(ccActive.currentBalance, 500_000);
  const cvlActive = await acceptStaffCashFloat(app, 55, '127.0.0.1');
  assert.equal(cvlActive.status, 'ACTIVE');
  assert.equal(cvlActive.currentBalance, 1_000_000);
  assert.equal(cashFlowEntries.length, 2);
  assert.equal(cashFlowEntries[0].category, 'STAFF_FLOAT_TRANSFER');

  // 3. Idempotent ORDER_CASH_IN (including customerName & service vs tip split)
  const added1 = await recordOrderCashIn(crm, {
    orderId: 340500,
    legacyStaffId: 46272,
    cashAmount: 1_350_000,
    customerName: 'Nguyễn Minh Anh',
    serviceCashAmount: 1_250_000,
    tipCashAmount: 100_000,
  });
  const addedDup = await recordOrderCashIn(crm, {
    orderId: 340500,
    legacyStaffId: 46272,
    cashAmount: 1_350_000,
  });
  assert.equal(added1, true);
  assert.equal(addedDup, false);
  const cvlSummary = await queryStaffWalletLedgersWithSummary(crm, cvlActive.id, 2_350_000, 'since_sweep');
  assert.equal(cvlSummary.shiftSummary.cashOrderCount, 1);
  assert.equal(cvlSummary.shiftSummary.serviceCashTotal, 1_250_000);
  assert.equal(cvlSummary.shiftSummary.tipCashTotal, 100_000);
  assert.equal(cvlSummary.ledgers[0].customerName, 'Nguyễn Minh Anh');

  // 4. ORDER_ADJUSTMENT delta & reassignment
  await recordOrderCashIn(crm, {
    orderId: 340501,
    legacyStaffId: 37790,
    cashAmount: 1_100_000,
  });
  await syncPostCheckoutAdjustmentCashFloat(crm, {
    orderId: 340501,
    adjustmentId: 'adj-1',
    previousCheckOutStaffId: 37790,
    targetCheckOutStaffId: 37790,
    previousCashAmount: 1_100_000,
    nextCashAmount: 1_000_000,
  });

  const ccWallet = await crm.crmStaffCashWallet.findUnique({ where: { staffId: 31 } });
  const cvlWallet = await crm.crmStaffCashWallet.findUnique({ where: { staffId: 55 } });
  assert.equal(ccWallet.currentBalance, 1_500_000); // 500K + 1.1M - 100K = 1.5M (hits CC threshold!)
  assert.equal(cvlWallet.currentBalance, 2_350_000); // 1M + 1.35M = 2.35M (hits CVL threshold!)
  assert.equal(ledgers.filter((l) => l.entryType === 'ORDER_CASH_IN').length, 2);
});

test('23:59 cutoff sweep, month-end sweep, Gemini OCR + duplicate SHA256/FT guard, 1-click approve & webhook AUTO_MATCHED', async () => {
  const { app, crm, sweeps, cashFlowEntries } = createInMemoryCashFloatApp();

  await issueStaffCashWallet(app, { staffId: 31, storeId: 6 }, { id: 1, displayName: 'Danny Do' });
  await acceptStaffCashFloat(app, 31, '127.0.0.1');
  await issueStaffCashWallet(app, { staffId: 55, storeId: 6 }, { id: 1, displayName: 'Danny Do' });
  await acceptStaffCashFloat(app, 55, '127.0.0.1');
  await issueStaffCashWallet(app, { staffId: 37, storeId: 6 }, { id: 1, displayName: 'Danny Do' });
  await acceptStaffCashFloat(app, 37, '127.0.0.1');

  // CC=1.5M (>=1.5M), CVL=2.35M (>=2M), CVLL=1.4M (<2M, only sweeps at month-end)
  await recordOrderCashIn(crm, { orderId: 101, legacyStaffId: 37790, cashAmount: 1_000_000 });
  await recordOrderCashIn(crm, { orderId: 102, legacyStaffId: 46272, cashAmount: 1_350_000 });
  await recordOrderCashIn(crm, { orderId: 103, legacyStaffId: 13783, cashAmount: 400_000 });

  // Non-month-end cutoff (2026-11-29T16:59Z = 2026-11-29 23:59 VN)
  assert.equal(isLastDayOfVnMonth(new Date('2026-11-29T16:59:00Z')), false);
  const cutoffRes = await runDailyCutoffSweeps(app, new Date('2026-11-29T16:59:00Z'));
  assert.equal(cutoffRes.createdCount, 2); // CC + CVL only

  const ccSweep = sweeps.find((s) => s.staffId === 31);
  const cvlSweep = sweeps.find((s) => s.staffId === 55);
  assert.equal(ccSweep.requiredAmount, 1_000_000); // 1.5M - 500K
  assert.equal(cvlSweep.requiredAmount, 1_350_000); // 2.35M - 1M

  // Month-end cutoff (2026-11-30T16:59Z = 2026-11-30 23:59 VN) sweeps CVLL's 400K excess
  assert.equal(isLastDayOfVnMonth(new Date('2026-11-30T16:59:00Z')), true);
  const monthEndRes = await runDailyCutoffSweeps(app, new Date('2026-11-30T16:59:00Z'));
  assert.equal(monthEndRes.createdCount, 1);
  const cvllSweep = sweeps.find((s) => s.staffId === 37);
  assert.equal(cvllSweep.triggerType, 'MONTH_END');
  assert.equal(cvllSweep.requiredAmount, 400_000);

  // Proof upload with Gemini Vision mock -> AI_VERIFIED
  const sampleImg1 = 'data:image/png;base64,' + Buffer.from('fake-receipt-image-1').toString('base64');
  const sampleImg2 = 'data:image/png;base64,' + Buffer.from('fake-receipt-image-2').toString('base64');
  const verifiedSweep = await submitSweepProofImage(
    app,
    { sweepId: cvlSweep.id, staffId: 55, imageBase64: sampleImg1 },
    {
      skipFileWrite: true,
      ocrCaller: async () => ({
        recipientAccountNumber: '1024731897',
        recipientBankName: 'VCB',
        amountVnd: 1_350_000,
        transferContent: cvlSweep.referenceCode,
        transactionRef: 'FT26333123456',
        confidence: 0.99,
      }),
    }
  );
  assert.equal(verifiedSweep.status, 'AI_VERIFIED');
  assert.equal(verifiedSweep.aiVerification?.verified, true);

  // Duplicate SHA-256 photo rejected with 409
  await assert.rejects(
    () =>
      submitSweepProofImage(
        app,
        { sweepId: ccSweep.id, staffId: 31, imageBase64: sampleImg1 },
        { skipFileWrite: true }
      ),
    (err: SafeAny) => err?.statusCode === 409
  );

  // Duplicate FT transactionRef rejected with 409
  await assert.rejects(
    () =>
      submitSweepProofImage(
        app,
        { sweepId: ccSweep.id, staffId: 31, imageBase64: sampleImg2 },
        {
          skipFileWrite: true,
          ocrCaller: async () => ({
            recipientAccountNumber: '1024731897',
            amountVnd: 1_000_000,
            transferContent: ccSweep.referenceCode,
            transactionRef: 'FT26333123456',
          }),
        }
      ),
    (err: SafeAny) => err?.statusCode === 409
  );

  // Accountant approves AI_VERIFIED sweep -> CVL balance restored to exact 1.000.000đ
  const approved = await settleSweepRequest(app, {
    sweepId: cvlSweep.id,
    mode: 'APPROVED',
    actor: { id: 1, displayName: 'Danny Do' },
  });
  assert.equal(approved.status, 'APPROVED');
  const cvlWalletAfter = await crm.crmStaffCashWallet.findUnique({ where: { staffId: 55 } });
  assert.equal(cvlWalletAfter.currentBalance, 1_000_000);

  // Bank webhook AUTO_MATCHED for CC sweep -> CC balance restored to exact 500.000đ
  const webhookRes = await processBankTransferWebhook(app, {
    id: 'SEPAY-998877',
    transferAmount: 1_000_000,
    content: `Thanh toan ${ccSweep.referenceCode} gui cong ty`,
  });
  assert.equal(webhookRes.matched, true);
  assert.equal(webhookRes.sweep?.status, 'AUTO_MATCHED');
  const ccWalletAfter = await crm.crmStaffCashWallet.findUnique({ where: { staffId: 31 } });
  assert.equal(ccWalletAfter.currentBalance, 500_000);
  assert.ok(
    cashFlowEntries.some(
      (e) => e.category === 'STAFF_CASH_REMITTANCE' && e.status === 'COLLECTED' && Boolean(e.attachmentUrl)
    )
  );

  // Reminders & Overdue escalation on remaining CVLL sweep
  const rem = await runSweepReminders(app, new Date('2026-12-01T02:00:00Z'));
  assert.equal(rem.remindedCount, 1);
  const ov = await runOverdueEscalations(app, new Date('2026-12-01T14:05:00Z'));
  assert.equal(ov.markedOverdueCount, 1);
  const ov48 = await runOverdueEscalations(app, new Date('2026-12-03T15:00:00Z'));
  assert.equal(ov48.finalEscalatedCount, 1);
});

test('Store Change Safe 1M & webhook secret verification via Fastify routes', async () => {
  const { app } = createInMemoryCashFloatApp();
  await app.register(cashFloatRoutes, { prefix: '/api' });

  const safesRes = await app.inject({ method: 'GET', url: '/api/cash-float/admin/store-safes' });
  assert.equal(safesRes.statusCode, 200);
  const safesJson = safesRes.json();
  assert.equal(safesJson.safes[0].code, 'STORE_CHANGE_SAFE_6');
  assert.equal(safesJson.safes[0].currentBalance, 1_000_000);

  const prevSecret = process.env.STAFF_CASH_WEBHOOK_SECRET;
  process.env.STAFF_CASH_WEBHOOK_SECRET = 'test-secret-123';
  try {
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/cash-float/webhooks/bank-transfer',
      payload: { amount: 100000, content: 'WINGS NOPQUY X 2911' },
    });
    assert.equal(unauth.statusCode, 401);

    const authOk = await app.inject({
      method: 'POST',
      url: '/api/cash-float/webhooks/bank-transfer',
      headers: { 'x-webhook-secret': 'test-secret-123' },
      payload: { amount: 100000, content: 'no matching code' },
    });
    assert.equal(authOk.statusCode, 200);
    assert.equal(authOk.json().matched, false);
  } finally {
    if (prevSecret === undefined) delete process.env.STAFF_CASH_WEBHOOK_SECRET;
    else process.env.STAFF_CASH_WEBHOOK_SECRET = prevSecret;
  }

  const ocrMismatch = evaluateReceiptOcrMatch({
    extracted: {
      recipientAccountNumber: '9999999999',
      amountVnd: 500_000,
      transferContent: 'wrong memo',
      transactionRef: '',
    },
    expectedAccountNumber: '1024731897',
    expectedAmount: 1_000_000,
    expectedReferenceCode: 'WINGS NOPQUY CVL55 2911',
  });
  assert.equal(ocrMismatch.verified, false);
  assert.equal(ocrMismatch.checks.accountMatched, false);
  assert.equal(ocrMismatch.checks.amountMatched, false);

  const csv = buildCsvWithBom(['ColA', 'ColB'], [['Hello, World', 500000]]);
  assert.ok(csv.startsWith('\uFEFFColA,ColB'));
  assert.ok(csv.includes('"Hello, World",500000'));
});

test('FM manages branch cash float & sweeps (200), blocked from system settings (403); CC blocked from admin routes (403)', async () => {
  const { app: fmApp } = createInMemoryCashFloatApp({ id: 20, role: 'fm', displayName: 'Quản Lý FM' });
  await fmApp.register(cashFloatRoutes, { prefix: '/api' });

  const fmOverview = await fmApp.inject({ method: 'GET', url: '/api/cash-float/admin/overview' });
  assert.equal(fmOverview.statusCode, 200);
  assert.equal(fmOverview.json().scope.isAdmin, false);

  const fmSafes = await fmApp.inject({ method: 'GET', url: '/api/cash-float/admin/store-safes' });
  assert.equal(fmSafes.statusCode, 200);

  const fmSettings = await fmApp.inject({ method: 'GET', url: '/api/cash-float/admin/settings' });
  assert.equal(fmSettings.statusCode, 403);

  const { app: ccApp } = createInMemoryCashFloatApp({ id: 31, role: 'cc', displayName: 'Diễm Hương' });
  await ccApp.register(cashFloatRoutes, { prefix: '/api' });
  const ccOverview = await ccApp.inject({ method: 'GET', url: '/api/cash-float/admin/overview' });
  assert.equal(ccOverview.statusCode, 403);
});

test('GET /cash-float/my/wallet denies a stale cv_plus JWT when DB role has been downgraded to cv', async () => {
  const { app, staffRows } = createInMemoryCashFloatApp({
    id: 37,
    role: 'cv_plus',
    displayName: 'Khanh Cao',
  });
  const khanh = staffRows.find((s) => s.id === 37);
  if (khanh) khanh.role = 'cv';

  await app.register(cashFloatRoutes, { prefix: '/api' });
  const res = await app.inject({ method: 'GET', url: '/api/cash-float/my/wallet' });
  assert.equal(res.statusCode, 403);
});
