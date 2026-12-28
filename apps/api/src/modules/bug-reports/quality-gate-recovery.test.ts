import assert from 'node:assert/strict';
import test from 'node:test';
import { canAuthorizeQualityGateRecoveryRetry, InboxImplementationService } from './inbox-implementation.service.js';
import { CHECKOUT_DRAFT_JOB, recoveryCandidate } from './service/quality-gate-recovery.js';

const tests = [
  { command: 'mOS Codex verification', status: 'FAILED' },
  { command: 'pnpm verify:quick', status: 'FAILED' },
  { command: 'pnpm check:ui-contract', status: 'FAILED' },
  { command: 'node --import tsx scripts/check-ui-contract.ts', status: 'PASSED' },
  { command: 'pnpm exec playwright screenshot --browser chromium app.html desktop.png', status: 'FAILED' },
  { command: 'pnpm exec playwright screenshot --channel chrome app.html mobile.png', status: 'FAILED' },
];
const job = {
  id: 'active-ide-job',
  reportId: 12,
  status: 'FAILED',
  failureCode: 'QUALITY_GATE_FAILED',
  retrySequence: 2,
  testsJson: JSON.stringify(tests),
  risksAndRollback: 'tsx EPERM khi mở IPC. Chromium bị chặn socket.',
  report: { implementationActiveJobId: 'active-ide-job', audits: [] },
};

test('legacy Codex recovery rejects unrelated failures, missing IPC evidence and further retries', () => {
  assert.equal(recoveryCandidate(job), 'CODEX_SANDBOX_IPC');
  assert.equal(recoveryCandidate({ ...job, risksAndRollback: 'Chromium timeout' }), null);
  assert.equal(recoveryCandidate({ ...job, retrySequence: 3 }), null);
  for (const entries of [
    tests.slice(0, 4),
    tests.filter((entry) => entry.status !== 'PASSED'),
    [...tests, { status: 'FAILED', command: 'pnpm typecheck' }],
    [...tests, { status: 'NOT_RUN', command: 'pnpm test' }],
    tests.map((entry) => ({ ...entry, failureCode: 'VISUAL_REGRESSION' })),
  ]) {
    assert.equal(recoveryCandidate({ ...job, testsJson: JSON.stringify(entries) }), null);
  }
});

test('requires IPC and private browser proof for the same active job before Danny may authorize recovery', async () => {
  const audits: Array<{ action: string; afterJson: string }> = [];
  const activeJob = { ...job, report: { ...job.report, audits } };
  const crm = {
    crmInboxImplementationJob: {
      findMany: async () => [activeJob, { ...job, id: 'stale' }],
      findUnique: async () => activeJob,
    },
    $transaction: async (callback: (tx: unknown) => Promise<void>) =>
      callback({
        crmBugReport: {
          update: async ({ where }: { where: unknown }) =>
            assert.deepEqual(where, { id: job.reportId, implementationActiveJobId: job.id }),
        },
        crmBugReportAudit: { create: async ({ data }: { data: (typeof audits)[number] }) => audits.push(data) },
      }),
  };
  const app = { prisma: { crm } } as never;
  const service = InboxImplementationService;
  const rootCause = 'CODEX_SANDBOX_IPC';
  assert.deepEqual(await service.qualityGateRecoverySelfCheckCandidates(app), [{ id: job.id, rootCause }]);
  assert.equal(canAuthorizeQualityGateRecoveryRetry(job, null), false);
  const proof = { rootCause, selfCheck: 'PASSED', ipcCheck: 'PASSED' };
  await assert.rejects(service.recordQualityGateRecoverySelfCheck(app, job.id, { ...proof, ipcCheck: 'FAILED' }));
  await assert.rejects(service.recordQualityGateRecoverySelfCheck(app, job.id, { ...proof, selfCheck: 'FAILED' }));
  assert.equal(await service.recordQualityGateRecoverySelfCheck(app, job.id, proof), true);
  assert.equal(await service.recordQualityGateRecoverySelfCheck(app, job.id, proof), false);
  assert.equal(canAuthorizeQualityGateRecoveryRetry(job, audits[0]), true);
  assert.deepEqual(await service.qualityGateRecoverySelfCheckCandidates(app), []);
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(job, {
      action: audits[0].action,
      afterJson: JSON.stringify({ jobId: job.id, rootCause, selfCheck: 'PASSED' }),
    }),
    false
  );
  assert.equal(canAuthorizeQualityGateRecoveryRetry({ ...job, id: 'other' }, audits[0]), false);
  assert.equal(canAuthorizeQualityGateRecoveryRetry({ ...job, retrySequence: 3 }, audits[0]), false);
});

test('Zorin browser launch failure needs matching ticket, passing focused tests and fresh worker proof', async () => {
  const visual = { command: 'node output/mos-feat-12-playwright-visual.mjs', status: 'FAILED', failureCode: null };
  const focused = { command: 'pnpm test', status: 'PASSED' };
  const failed = {
    ...job,
    executionOwner: 'AG_WIN',
    retrySequence: 3,
    testsJson: JSON.stringify([tests[0], focused, visual]),
    risksAndRollback: 'Chromium bị sandbox chặn thao tác socket khi khởi động, nên chưa tạo được ảnh.',
  };
  const rootCause = 'CODEX_SANDBOX_IPC';
  assert.equal(recoveryCandidate(failed), rootCause);
  for (const change of [
    { executionOwner: 'AG_MAC' },
    { reportId: 13 },
    { retrySequence: 4 },
    { risksAndRollback: 'Chromium assertion failed' },
    { testsJson: JSON.stringify([tests[0], visual]) },
    { testsJson: JSON.stringify([tests[0], { ...focused, status: 'FAILED' }, visual]) },
    { testsJson: JSON.stringify([tests[0], focused, { ...visual, failureCode: 'VISUAL_REGRESSION' }]) },
    { testsJson: JSON.stringify([tests[0], focused, { ...visual, command: visual.command + ' extra' }]) },
  ])
    assert.equal(recoveryCandidate({ ...failed, ...change }), null);
  const app = {
    prisma: { crm: { crmInboxImplementationJob: { findMany: async () => [failed] } } },
  } as never;
  assert.deepEqual(await InboxImplementationService.qualityGateRecoverySelfCheckCandidates(app), [
    { id: job.id, rootCause },
  ]);
  const diagnostic = (jobId: string, ipcCheck: string) => ({
    action: 'WORKER_VISUAL_QA_SELF_CHECK',
    afterJson: JSON.stringify({ jobId, rootCause, ipcCheck, selfCheck: 'PASSED' }),
  });
  assert.equal(canAuthorizeQualityGateRecoveryRetry(failed, diagnostic('previous', 'PASSED')), false);
  assert.equal(canAuthorizeQualityGateRecoveryRetry(failed, diagnostic(job.id, 'FAILED')), false);
  assert.equal(canAuthorizeQualityGateRecoveryRetry(failed, diagnostic(job.id, 'PASSED')), true);
});

test('checkout recovery is limited to the failed job, matching versions and five passing checks', () => {
  const checkout = {
    ...job,
    id: CHECKOUT_DRAFT_JOB,
    executionOwner: 'AG_WIN',
    reportId: 300,
    sourceVersion: 'source',
    planVersion: 'plan',
    testsJson: JSON.stringify([
      { command: 'node --import tsx --test apps/api/src/modules/ios/ios-checkout-debt.test.ts', status: 'PASSED' },
      { command: 'pnpm check:ui-contract', status: 'PASSED' },
      { command: 'node output/mos-feat-300-playwright-visual.mjs', status: 'PASSED' },
      {
        command: 'pnpm verify:quick',
        status: 'FAILED',
        failureCode: 'VERIFY_QUICK_FAILED',
        failureSummary: 'Lệnh trả mã 1.',
      },
    ]),
  };
  const rootCause = 'VERIFIED_CHECKOUT_DRAFT';
  assert.equal(recoveryCandidate(checkout), rootCause);
  for (const change of [{ reportId: 301 }, { id: 'other' }, { executionOwner: 'AG_MAC' }, { retrySequence: 3 }]) {
    assert.equal(recoveryCandidate({ ...checkout, ...change }), null);
  }
  const exitCodes = { API_DEBT: 0, WEB_PAYMENT: 0, UI_CONTRACT: 0, PLAYWRIGHT_VISUAL: 0, VERIFY_QUICK: 0 };
  const draft = {
    jobId: checkout.id,
    sourceVersion: checkout.sourceVersion,
    planVersion: checkout.planVersion,
    baseCommit: 'a'.repeat(40),
    patchHash: 'b'.repeat(64),
    exitCodes,
  };
  const proof = (data: unknown) => ({
    action: 'WORKER_VISUAL_QA_SELF_CHECK',
    afterJson: JSON.stringify({ jobId: checkout.id, rootCause, selfCheck: 'PASSED', draft: data }),
  });
  assert.equal(canAuthorizeQualityGateRecoveryRetry(checkout, proof(draft)), true);
  for (const change of [
    { jobId: 'other' },
    { sourceVersion: 'stale' },
    { planVersion: 'stale' },
    { patchHash: 'invalid' },
    { exitCodes: { ...exitCodes, VERIFY_QUICK: 1 } },
    { exitCodes: { ...exitCodes, WEB_PAYMENT: '0' } },
    { exitCodes: { ...exitCodes, API_DEBT: undefined } },
  ]) {
    assert.equal(canAuthorizeQualityGateRecoveryRetry(checkout, proof({ ...draft, ...change })), false);
  }
});
