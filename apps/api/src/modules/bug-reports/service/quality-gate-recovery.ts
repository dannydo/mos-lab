import type { InboxImplementationTestResult } from '@mos-lab/shared';

export const MAX_DANNY_RETRY_SEQUENCE = 2;
export const LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE = 4;
const GAME_COMMAND =
  'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)';

export type QualityGateRecoveryRootCause =
  'SANDBOX_PORT_BINDING' | 'CODEX_SANDBOX_IPC' | 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED';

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

export function qualityGateRecoveryRootCauseForRetrySequence(
  retrySequence: number,
  testsJson?: string | null
): QualityGateRecoveryRootCause | null {
  try {
    const tests: InboxImplementationTestResult[] = JSON.parse(testsJson || '[]');
    if (!Array.isArray(tests)) return null;
    const failed = tests.filter((test) => test?.status === 'FAILED');
    if (retrySequence === MAX_DANNY_RETRY_SEQUENCE) {
      if (failed.some((test) => test.failureCode === 'SANDBOX_PORT_BINDING')) return 'SANDBOX_PORT_BINDING';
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
  retrySequence: number;
  testsJson: string | null;
  risksAndRollback: string | null;
}): QualityGateRecoveryRootCause | null {
  const cause = qualityGateRecoveryRootCauseForRetrySequence(job.retrySequence, job.testsJson);
  if (cause !== 'CODEX_SANDBOX_IPC') return cause;
  const note = job.risksAndRollback ?? '';
  return /\bEPERM\b/i.test(note) && /\bIPC\b/i.test(note) && /\b(?:socket|sandbox)\b/i.test(note) ? cause : null;
}
