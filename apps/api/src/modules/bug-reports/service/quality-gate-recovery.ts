import type { InboxImplementationTestResult, VerifiedDraftCheck } from '@mos-lab/shared';

export const MAX_DANNY_RETRY_SEQUENCE = 2;

type FailedAttempt = {
  status: string;
  retrySequence?: number;
  executionPhase?: string | null;
  failureCode?: string | null;
  testsJson?: string | null;
  commitSha?: string | null;
};

export function canReturnFailedAttempt(job: FailedAttempt): boolean {
  return (
    job.status === 'FAILED' &&
    job.executionPhase === 'FAILED' &&
    !job.commitSha &&
    job.failureCode === 'QUALITY_GATE_FAILED' &&
    (job.retrySequence ?? 0) >= MAX_DANNY_RETRY_SEQUENCE
  );
}

// Extra runs require explicit confirmation bound to the failed job.
// Keep infrastructure and missing evidence on their diagnostic recovery paths.
export function canRetryReviewedFailure(job: FailedAttempt): boolean {
  if (!canReturnFailedAttempt(job)) return false;
  try {
    const tests: InboxImplementationTestResult[] = JSON.parse(job.testsJson || '[]');
    if (!Array.isArray(tests)) return false;
    const blockers = tests.filter((test) => test?.status !== 'PASSED');
    return (
      blockers.length > 0 &&
      blockers.every(
        (test) =>
          test?.status === 'FAILED' &&
          Boolean(test.command) &&
          (test.failureCode === 'MISSION_ACCEPTANCE'
            ? test.command === 'Mission QA'
            : /^(VERIFY_QUICK|LINT|TYPECHECK|FOCUSED_TEST|TEST|TEST_ASSERTION|UI_CONTRACT|PLAYWRIGHT_VISUAL)_FAILED$/.test(
                test.failureCode ?? ''
              ))
      )
    );
  } catch {
    return false;
  }
}

// Legacy Inbox clients have one extra run for isolated acceptance failures.
// The new run must pass the same technical and independent QA checks.
export function canRetryInboxImplementation(job: FailedAttempt): boolean {
  if (job.status !== 'FAILED') return false;
  const sequence = job.retrySequence ?? 0;
  if (sequence < MAX_DANNY_RETRY_SEQUENCE) return true;
  if (sequence !== MAX_DANNY_RETRY_SEQUENCE || !canReturnFailedAttempt(job)) return false;
  try {
    const tests: InboxImplementationTestResult[] = JSON.parse(job.testsJson || '[]');
    if (!Array.isArray(tests)) return false;
    const blockers = tests.filter((test) => test?.status !== 'PASSED');
    return (
      blockers.length === 1 &&
      blockers[0]?.command === 'Mission QA' &&
      blockers[0].status === 'FAILED' &&
      blockers[0].failureCode === 'MISSION_ACCEPTANCE' &&
      tests.some((test) => test.command === 'pnpm verify:quick' && test.status === 'PASSED')
    );
  } catch {
    return false;
  }
}

export const CODEX_VISUAL_RETRY_SEQUENCE = 3;
export const LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE = 4;
// Legacy checkout recovery was approved only for the last failed attempt of MOS-FEAT-300.
export const CHECKOUT_DRAFT_JOB = 'e3906531-702e-41be-a055-7d24af3d4d80';
const GAME_COMMAND =
  'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)';

export type QualityGateRecoveryRootCause =
  | 'VERIFIED_CHECKOUT_DRAFT'
  | 'SANDBOX_PORT_BINDING'
  | 'CODEX_SANDBOX_IPC'
  | 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED';

// Older Codex receipts lost the per-command error code. Require the worker's
// exact failure pattern, including a passing run of the same UI check via Node.
function legacyIpcTests(tests: InboxImplementationTestResult[]) {
  const expected = new Set(['mOS Codex verification', 'pnpm verify:quick', 'pnpm check:ui-contract']);
  let passedUi = false;
  let screenshotFailed = false;
  for (const test of tests) {
    if (test.status === 'PASSED') {
      if (test.command === 'node --import tsx scripts/check-ui-contract.ts') passedUi = true;
      continue;
    }
    if (test.status !== 'FAILED' || test.failureCode) return false;
    if (expected.delete(test.command)) continue;
    if (!/^pnpm exec playwright screenshot --(?:browser chromium|channel chrome) /.test(test.command)) return false;
    screenshotFailed = true;
  }
  return !expected.size && passedUi && screenshotFailed;
}

// The old Zorin runner stopped before worker QA if Codex tried the reserved
// browser command itself. Only that exact pair of uncoded failures qualifies.
function legacyVisualReportId(tests: InboxImplementationTestResult[]): number | null {
  if (tests.length < 3 || tests.length > 6) return null;
  const verification = tests[0];
  const visual = tests[tests.length - 1];
  if (
    verification?.command !== 'mOS Codex verification' ||
    verification.status !== 'FAILED' ||
    verification.failureCode ||
    visual?.status !== 'FAILED' ||
    visual.failureCode ||
    !tests.slice(1, -1).every((test) => test?.status === 'PASSED' && test.command?.trim())
  )
    return null;
  const match = /^node output\/mos-(?:feat|bug)-([1-9]\d*)-playwright-visual\.mjs$/.exec(visual.command);
  return match ? Number(match[1]) : null;
}

export function qualityGateRecoveryRootCauseForRetrySequence(
  retrySequence: number,
  testsJson?: string | null,
  reportId?: number
): QualityGateRecoveryRootCause | null {
  try {
    const tests: InboxImplementationTestResult[] = JSON.parse(testsJson || '[]');
    if (!Array.isArray(tests)) return null;
    const failed = tests.filter((test) => test?.status === 'FAILED');
    if (retrySequence === CODEX_VISUAL_RETRY_SEQUENCE) {
      const visualId = legacyVisualReportId(tests);
      return visualId && (reportId === undefined || reportId === visualId) ? 'CODEX_SANDBOX_IPC' : null;
    }
    if (retrySequence === MAX_DANNY_RETRY_SEQUENCE) {
      if (failed.some((test) => test.failureCode === 'SANDBOX_PORT_BINDING')) return 'SANDBOX_PORT_BINDING';
      if (
        (reportId === undefined || reportId === 300) &&
        failed.length === 1 &&
        failed[0]?.command === 'pnpm verify:quick' &&
        failed[0].failureCode === 'VERIFY_QUICK_FAILED' &&
        failed[0].failureSummary === 'Lệnh trả mã 1.' &&
        tests.every((test) => test === failed[0] || test.status === 'PASSED') &&
        tests.some(
          (test) => test.command === 'node --import tsx --test apps/api/src/modules/ios/ios-checkout-debt.test.ts'
        ) &&
        tests.some((test) => test.command === 'pnpm check:ui-contract') &&
        tests.some((test) => test.command === 'node output/mos-feat-300-playwright-visual.mjs')
      )
        return 'VERIFIED_CHECKOUT_DRAFT';
      if (legacyIpcTests(tests)) return 'CODEX_SANDBOX_IPC';
    }
    if (
      retrySequence === LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE &&
      failed.length === 1 &&
      failed[0]?.failureCode === 'PRIVATE_QA_MANAGER_ASSERTION_FAILED' &&
      failed[0]?.command === GAME_COMMAND
    ) {
      return 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED';
    }
  } catch {
    return null;
  }
  return null;
}

// Check the stored diagnosis both when offering a self-check and when recording it.
// Only the sanitized, job-bound diagnostic is used by the dashboard afterwards.
export function recoveryCandidate(job: {
  id?: string;
  reportId?: number;
  executionOwner?: string;
  retrySequence: number;
  testsJson: string | null;
  risksAndRollback: string | null;
}): QualityGateRecoveryRootCause | null {
  const cause = qualityGateRecoveryRootCauseForRetrySequence(job.retrySequence, job.testsJson, job.reportId);
  if (cause === 'VERIFIED_CHECKOUT_DRAFT')
    return job.id === CHECKOUT_DRAFT_JOB && job.executionOwner === 'AG_WIN' ? cause : null;
  if (cause !== 'CODEX_SANDBOX_IPC') return cause;
  const note = job.risksAndRollback ?? '';
  if (job.retrySequence === CODEX_VISUAL_RETRY_SEQUENCE) {
    return job.executionOwner === 'AG_WIN' &&
      job.reportId !== undefined &&
      /Chromium bị sandbox chặn thao tác socket khi khởi động/i.test(note)
      ? cause
      : null;
  }
  return /\bEPERM\b/i.test(note) && /\bIPC\b/i.test(note) && /\b(?:socket|sandbox)\b/i.test(note) ? cause : null;
}

type DraftScope = { id: string; sourceVersion?: string | null; planVersion?: string | null };

export function validatedDraft(raw: unknown, job: DraftScope): VerifiedDraftCheck | null {
  const draft = raw as Partial<VerifiedDraftCheck> | null;
  if (
    !draft ||
    job.id !== CHECKOUT_DRAFT_JOB ||
    draft.jobId !== job.id ||
    !job.sourceVersion ||
    !job.planVersion ||
    draft.sourceVersion !== job.sourceVersion ||
    draft.planVersion !== job.planVersion ||
    typeof draft.patchHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(draft.patchHash) ||
    typeof draft.baseCommit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(draft.baseCommit)
  )
    return null;
  const exitCodes = { API_DEBT: 0, WEB_PAYMENT: 0, UI_CONTRACT: 0, PLAYWRIGHT_VISUAL: 0, VERIFY_QUICK: 0 };
  for (const key of Object.keys(exitCodes) as Array<keyof typeof exitCodes>) {
    if (draft.exitCodes?.[key] !== 0) return null;
  }
  return {
    jobId: job.id,
    sourceVersion: job.sourceVersion,
    planVersion: job.planVersion,
    baseCommit: draft.baseCommit,
    patchHash: draft.patchHash,
    exitCodes,
  };
}

export function checkedDraftHash(afterJson: string | null | undefined, job: DraftScope) {
  try {
    const proof = JSON.parse(afterJson || '{}');
    if (proof?.jobId !== job.id || proof.rootCause !== 'VERIFIED_CHECKOUT_DRAFT' || proof.selfCheck !== 'PASSED')
      return;
    return validatedDraft(proof.draft, job)?.patchHash;
  } catch {
    return;
  }
}

/** One recovery after a matching trusted self-check, subject to Danny approval. */
export function canAuthorizeQualityGateRecoveryRetry(
  source: DraftScope & {
    status: string;
    retrySequence: number;
    failureCode: string | null;
    testsJson?: string | null;
  },
  diagnostic: { action: string; afterJson: string | null } | null | undefined
): boolean {
  const rootCause = qualityGateRecoveryRootCauseForRetrySequence(source.retrySequence, source.testsJson);
  if (
    source.status !== 'FAILED' ||
    source.failureCode !== 'QUALITY_GATE_FAILED' ||
    !rootCause ||
    diagnostic?.action !== 'WORKER_VISUAL_QA_SELF_CHECK'
  ) {
    return false;
  }
  if (rootCause === 'VERIFIED_CHECKOUT_DRAFT') return Boolean(checkedDraftHash(diagnostic.afterJson, source));
  try {
    const evidence = JSON.parse(diagnostic.afterJson || '{}') as {
      jobId?: unknown;
      rootCause?: unknown;
      selfCheck?: unknown;
      ipcCheck?: unknown;
    };
    if (rootCause === 'CODEX_SANDBOX_IPC' && evidence.ipcCheck !== 'PASSED') return false;
    return evidence.jobId === source.id && evidence.rootCause === rootCause && evidence.selfCheck === 'PASSED';
  } catch {
    return false;
  }
}
