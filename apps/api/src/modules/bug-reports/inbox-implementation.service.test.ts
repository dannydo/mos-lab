import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '../../generated/crm-client/index.js';
import {
  InboxImplementationService,
  canAuthorizeBuildLockRecoveryRetry,
  canAuthorizeQualityGateRecoveryRetry,
  canAuthorizeSchemaRecoveryRetry,
  canAuthorizeWorkerRecoveryRetry,
  inboxImplementationCurrentPlan,
  evaluateInboxImplementationQualityGate,
  isInboxImplementationExecutionEligible,
  isInboxImplementationEligible,
  resolveInboxImplementationCheckpointGate,
  normalizeInboxImplementationResult,
  qualityTestsForCheckpointApproval,
  recoverLegacyDeployQualityEvidence,
  testsAfterOperationalCheckpointFailure,
  resolveInboxReleaseUrl,
  extractModelTierFromLabel,
  stripModelTierMarker,
} from './inbox-implementation.service.js';
import { inboxImplementationSourceVersion } from './inbox-implementation-version.js';
import { InboxWorkerStatusService } from './inbox-worker-status.service.js';

type Source = Parameters<typeof isInboxImplementationEligible>[0];

function source(overrides: Partial<Source> = {}): Source {
  const base = {
    id: 16,
    requestType: 'BUG',
    title: 'Presentation-only health card',
    description: 'Use colors and icons to simplify worker health.',
    status: 'APPROVED',
    priority: 'P1',
    clarificationStatus: 'READY',
    clarificationSummary: 'The ticket scope is presentation-only.',
    businessContext: 'Do not alter health telemetry or production behavior.',
    triageNote: null,
    sourcePath: '/dashboard/bug-reports',
    implementationApprovedAt: new Date('2026-09-03T02:45:00.000Z'),
    implementationApprovalSourceVersion: null,
    implementationActiveJobId: null,
    comments: [{ id: 9, body: 'Reporter confirmed the approved scope.' }],
    inboxPlanJobs: [],
  } satisfies Source;
  const first = { ...base, ...overrides } as Source;
  const version = inboxImplementationSourceVersion(first);
  return { ...first, implementationApprovalSourceVersion: overrides.implementationApprovalSourceVersion ?? version };
}

test('preserves completed quality evidence when deploy is interrupted', () => {
  const existing = JSON.stringify([
    { command: 'pnpm --filter @mos-lab/shared build', status: 'PASSED' },
    { command: 'git diff --check', status: 'PASSED' },
  ]);

  assert.deepEqual(testsAfterOperationalCheckpointFailure(existing, 'DEPLOY_INTERRUPTED', 'Worker restart.', true), [
    { command: 'pnpm --filter @mos-lab/shared build', status: 'PASSED' },
    { command: 'git diff --check', status: 'PASSED' },
  ]);
});

test('records a code/test worker failure as failed quality evidence', () => {
  assert.deepEqual(testsAfterOperationalCheckpointFailure(null, 'CODEX_EXEC_EXIT_1', 'Executor exited.', false), [
    {
      command: 'Codex executor',
      status: 'FAILED',
      failureCode: 'CODEX_EXEC_EXIT_1',
      failureSummary: 'Executor exited.',
    },
  ]);
});

test('removes only legacy operational checkpoint evidence before re-approving deploy', () => {
  const tests = qualityTestsForCheckpointApproval(
    JSON.stringify([
      { command: 'pnpm --filter @mos-lab/shared build', status: 'PASSED' },
      {
        command: 'Codex executor',
        status: 'FAILED',
        failureCode: 'DEPLOY_INTERRUPTED',
        failureSummary: 'Worker restart.',
      },
      { command: 'git diff --check', status: 'PASSED' },
    ]),
    'DEPLOY_INTERRUPTED'
  );

  assert.deepEqual(tests, [
    { command: 'pnpm --filter @mos-lab/shared build', status: 'PASSED' },
    { command: 'git diff --check', status: 'PASSED' },
  ]);
});

test('recovers only a legacy interrupted deploy from its exact immutable review record', () => {
  const tests = recoverLegacyDeployQualityEvidence(
    JSON.stringify([
      {
        command: 'Codex executor',
        status: 'FAILED',
        failureCode: 'DEPLOY_INTERRUPTED',
        failureSummary: 'Worker restart.',
      },
    ]),
    'DEPLOY_INTERRUPTED',
    'job-24',
    [
      '## Kết quả implementation — chờ Danny duyệt commit\n\n- Patch / job: job-24\n\n### Kiểm thử\n- PASSED: pnpm --filter @mos-lab/shared build\n- PASSED: git diff --check',
    ]
  );

  assert.deepEqual(tests, [
    { command: 'pnpm --filter @mos-lab/shared build', status: 'PASSED' },
    { command: 'git diff --check', status: 'PASSED' },
  ]);
  assert.deepEqual(recoverLegacyDeployQualityEvidence(null, 'DEPLOY_INTERRUPTED', 'job-24', []), []);
});

test('implementation requires a distinct approval and a native plan for the exact material source version', () => {
  const pendingPlan = source();
  assert.equal(isInboxImplementationEligible(pendingPlan).eligible, false);

  const sourceVersion = inboxImplementationSourceVersion(pendingPlan);
  const ready = source({
    inboxPlanJobs: [
      {
        id: 'plan-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion,
        planVersion: 'v1:plan',
      },
    ],
  });
  assert.deepEqual(inboxImplementationCurrentPlan(ready, sourceVersion), {
    id: 'plan-1',
    sourceVersion,
    planVersion: 'v1:plan',
  });
  assert.equal(isInboxImplementationEligible(ready).eligible, true);

  const changed = source({
    description: 'The reporter materially narrowed the requested presentation behavior.',
    inboxPlanJobs: ready.inboxPlanJobs,
    implementationApprovalSourceVersion: sourceVersion,
  });
  assert.equal(isInboxImplementationEligible(changed).approved, false);
  assert.equal(isInboxImplementationEligible(changed).eligible, false);

  const retrying = source({ status: 'IN_PROGRESS', inboxPlanJobs: ready.inboxPlanJobs });
  assert.equal(isInboxImplementationEligible(retrying).eligible, false);
  assert.equal(isInboxImplementationExecutionEligible(retrying).eligible, true);

  const reopened = source({
    status: 'NEW',
    priority: null,
    clarificationStatus: 'PENDING_AGENT',
    clarificationSummary: null,
    implementationApprovedAt: null,
    implementationApprovalSourceVersion: null,
    inboxPlanJobs: ready.inboxPlanJobs,
  });
  assert.equal(isInboxImplementationEligible(reopened).approved, false);
  assert.equal(isInboxImplementationEligible(reopened).eligible, false);

  const reanalyzed = source({
    triageNote: 'Reporter reopened because the persistence regression remains.',
    inboxPlanJobs: ready.inboxPlanJobs,
    implementationApprovalSourceVersion: sourceVersion,
  });
  assert.equal(inboxImplementationCurrentPlan(reanalyzed, inboxImplementationSourceVersion(reanalyzed)), null);
  assert.equal(isInboxImplementationEligible(reanalyzed).approved, false);
});

test('implementation reuses the clarified plan when Danny only assigns priority', () => {
  const clarified = source({ priority: null });
  const clarifiedPlanSourceVersion = inboxImplementationSourceVersion(clarified);
  const approved = source({
    priority: 'P1',
    inboxPlanJobs: [
      {
        id: 'clarified-plan',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: clarifiedPlanSourceVersion,
        planVersion: 'v1:clarified-plan',
      },
    ],
  });

  assert.deepEqual(inboxImplementationCurrentPlan(approved, inboxImplementationSourceVersion(approved)), {
    id: 'clarified-plan',
    sourceVersion: clarifiedPlanSourceVersion,
    planVersion: 'v1:clarified-plan',
  });
  assert.equal(isInboxImplementationEligible(approved).eligible, true);
});

test('implementation outcome stores only bounded structured review metadata', () => {
  assert.deepEqual(
    normalizeInboxImplementationResult({
      summary: 'Updated safe presentation only.',
      tests: [
        { command: 'pnpm --filter @mos-lab/web test:run', status: 'PASSED' },
        { command: 'pnpm build', status: 'NOT_RUN' },
      ],
      risksAndRollback: 'Discard the isolated worktree if review is declined.',
    }),
    {
      summary: 'Updated safe presentation only.',
      tests: [
        { command: 'pnpm --filter @mos-lab/web test:run', status: 'PASSED' },
        { command: 'pnpm build', status: 'NOT_RUN' },
      ],
      risksAndRollback: 'Discard the isolated worktree if review is declined.',
    }
  );
  assert.throws(() => normalizeInboxImplementationResult({ summary: 'Only summary' }), /tóm tắt và rủi ro/i);
  assert.deepEqual(
    normalizeInboxImplementationResult({
      summary: 'Safe.',
      tests: [{ command: 'TOKEN=do-not-store pnpm test', status: 'PASSED' }],
      risksAndRollback: 'Review first.',
    }).tests,
    [{ command: 'TOKEN=[redacted] pnpm test', status: 'PASSED' }]
  );
  assert.deepEqual(
    normalizeInboxImplementationResult({
      summary: 'Safe failure evidence.',
      tests: [
        {
          command: 'pnpm build:web',
          status: 'FAILED',
          failureCode: 'TYPESCRIPT_ERROR',
          failureSummary: 'Missing prop; token=do-not-store and Bearer abcdefghijklmnopqrstuvwxyz1234567890.',
        },
      ],
      risksAndRollback: 'Keep the isolated worktree for review.',
    }).tests,
    [
      {
        command: 'pnpm build:web',
        status: 'FAILED',
        failureCode: 'TYPESCRIPT_ERROR',
        failureSummary: 'Missing prop; token=[redacted] and [redacted].',
      },
    ]
  );
  assert.match(
    String(
      normalizeInboxImplementationResult({
        summary: 'Safe fallback evidence.',
        tests: [{ command: 'pnpm build:web', status: 'FAILED' }],
        risksAndRollback: 'Keep the isolated worktree for review.',
      }).tests[0]?.failureSummary
    ),
    /chưa cung cấp tóm tắt lỗi an toàn/i
  );
});

test('normalizes an executor failure as safe retry evidence', () => {
  assert.deepEqual(
    normalizeInboxImplementationResult({
      summary: 'Executor failure.',
      tests: [
        {
          command: 'Codex executor',
          status: 'FAILED',
          failureCode: 'CODEX_EXEC_EXIT_1',
          failureSummary: 'Error: token=do-not-store at /Users/dannydo/projects/mos-lab/file.ts',
        },
      ],
      risksAndRollback: 'Keep the isolated worktree for review.',
    }).tests,
    [
      {
        command: 'Codex executor',
        status: 'FAILED',
        failureCode: 'CODEX_EXEC_EXIT_1',
        failureSummary: 'Error: token=[redacted] at [internal-path]',
      },
    ]
  );
});

test('quality gate blocks an unverified web patch and permits only passed visual QA', () => {
  const blocked = evaluateInboxImplementationQualityGate({
    changedFiles: ['apps/web/app/dashboard/bug-reports/page.tsx'],
    tests: [
      { command: 'pnpm --filter @mos-lab/web typecheck', status: 'PASSED' },
      { command: 'playwright visual QA at 125% zoom', status: 'FAILED' },
    ],
  });
  assert.equal(blocked.eligible, false);
  assert.match(blocked.reason || '', /FAILED|NOT_RUN/i);

  const missingVisual = evaluateInboxImplementationQualityGate({
    changedFiles: ['apps/web/app/dashboard/bug-reports/page.tsx'],
    tests: [{ command: 'pnpm --filter @mos-lab/web typecheck', status: 'PASSED' }],
  });
  assert.equal(missingVisual.eligible, false);
  assert.match(missingVisual.reason || '', /visual QA/i);

  assert.deepEqual(
    evaluateInboxImplementationQualityGate({
      changedFiles: ['apps/web/app/dashboard/bug-reports/page.tsx'],
      tests: [
        { command: 'pnpm --filter @mos-lab/web typecheck', status: 'PASSED' },
        { command: 'playwright visual screenshot QA at 125% and 150%', status: 'PASSED' },
      ],
    }),
    { eligible: true, reason: null }
  );
});

test('quality gate accepts only an audited corrected archive measurement and never bypasses a real failure', () => {
  const archiveCommand = 'Initial newline-delimited archive measurement';
  const correctedCommand = 'Null-delimited before/after archive measurement';
  const accepted = evaluateInboxImplementationQualityGate({
    changedFiles: ['apps/api/src/modules/bug-reports/inbox-implementation.service.ts'],
    tests: [
      {
        command: archiveCommand,
        status: 'SUPERSEDED',
        failureCode: 'ARCHIVE_FILENAME_ENCODING',
        failureSummary: 'The archive tool misinterpreted a non-ASCII filename.',
        supersededBy: correctedCommand,
      },
      { command: correctedCommand, status: 'PASSED' },
    ],
  });
  assert.deepEqual(accepted, { eligible: true, reason: null });

  const acceptedPatternDiagnostic = evaluateInboxImplementationQualityGate({
    changedFiles: ['.vercelignore'],
    tests: [
      {
        command: 'BSD tar archive simulation',
        status: 'SUPERSEDED',
        failureCode: 'ARCHIVE_SIMULATION_PATTERN_MISMATCH',
        failureSummary: 'BSD tar does not implement Vercel root-anchored patterns.',
        supersededBy: correctedCommand,
      },
      { command: correctedCommand, status: 'PASSED' },
      { command: 'pnpm build:web', status: 'PASSED' },
    ],
  });
  assert.deepEqual(acceptedPatternDiagnostic, { eligible: true, reason: null });

  const packagingOnlyWithoutVisualQa = evaluateInboxImplementationQualityGate({
    changedFiles: ['.vercelignore'],
    tests: [
      { command: correctedCommand, status: 'PASSED' },
      { command: 'pnpm build:web', status: 'PASSED' },
      { command: 'Playwright visual QA', status: 'NOT_RUN' },
    ],
  });
  assert.deepEqual(packagingOnlyWithoutVisualQa, { eligible: true, reason: null });

  const blocked = evaluateInboxImplementationQualityGate({
    changedFiles: ['apps/api/src/modules/bug-reports/inbox-implementation.service.ts'],
    tests: [
      {
        command: 'pnpm build:web',
        status: 'SUPERSEDED',
        failureCode: 'NEXT_BUILD_LOCK_BUSY',
        failureSummary: 'A build lock was held.',
        supersededBy: correctedCommand,
      },
      { command: correctedCommand, status: 'PASSED' },
    ],
  });
  assert.equal(blocked.eligible, false);

  const sandboxBlocked = evaluateInboxImplementationQualityGate({
    changedFiles: ['.vercelignore'],
    tests: [
      { command: correctedCommand, status: 'PASSED' },
      {
        command: 'process diagnostic',
        status: 'SUPERSEDED',
        failureCode: 'SANDBOX_PROCESS_INSPECTION_DENIED',
        supersededBy: correctedCommand,
      },
    ],
  });
  assert.equal(sandboxBlocked.eligible, false);
});

test('a failed visual QA completes as a retry-only terminal job, never a commit review', async () => {
  const seed = source({ status: 'IN_PROGRESS' });
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'quality-gate-job',
    inboxPlanJobs: [
      {
        id: 'plan-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: inboxImplementationSourceVersion(seed),
        planVersion: 'v1:plan',
      },
    ],
  });
  const job = {
    id: 'quality-gate-job',
    reportId: 16,
    status: 'RUNNING',
    leaseToken: 'lease-1',
    leaseExpiresAt: new Date(Date.now() + 60_000),
    sourceVersion: inboxImplementationSourceVersion(report),
    planVersion: 'v1:plan',
    report,
  };
  const updates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async () => job,
        },
        crmInboxImplementationWorkerLock: { updateMany: async () => ({ count: 1 }) },
        $transaction: async (callback: (tx: unknown) => Promise<void>) =>
          callback({
            crmInboxImplementationJob: {
              update: async (input: { data: Record<string, unknown> }) => updates.push(input.data),
            },
            crmBugReport: { update: async () => ({ ...report, updatedAt: new Date() }) },
            crmBugReportComment: { create: async () => ({}) },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };

  await InboxImplementationService.complete(
    fastify as never,
    job.id,
    'lease-1',
    {
      summary: 'Layout patch was attempted.',
      risksAndRollback: 'Discard the isolated draft.',
      tests: [
        {
          command: 'playwright visual screenshot QA at 125% zoom',
          status: 'FAILED',
          failureCode: 'VISUAL_REGRESSION',
          failureSummary: 'Trang vẫn còn khoảng trống bên phải ở mức zoom 125%.',
        },
      ],
    },
    { changedFiles: ['apps/web/app/dashboard/bug-reports/page.tsx'], diffStat: '1 file changed' }
  );

  assert.equal(updates[0]?.status, 'FAILED');
  assert.equal(updates[0]?.failureCode, 'QUALITY_GATE_FAILED');
  assert.equal(updates[0]?.executionPhase, 'FAILED');
  assert.match(String(updates[0]?.testsJson), /VISUAL_REGRESSION/);
  assert.equal((audits[0]?.data as { action?: string }).action, 'AGENT_IMPLEMENTATION_FAILED');
});

test('duplicate approval delivery creates one durable implementation job for the same source and plan', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  let creates = 0;
  const jobs = new Map<string, Record<string, unknown>>();
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: {
          findUnique: async () => report,
          updateMany: async ({ data }: { data: Record<string, unknown> }) => {
            Object.assign(report, data);
            return { count: 1 };
          },
        },
        crmInboxImplementationJob: {
          findUnique: async ({ where }: { where: Record<string, unknown> }) => {
            const composite = where.reportId_sourceVersion_planVersion as
              { reportId: number; sourceVersion: string; planVersion: string } | undefined;
            if (composite) return [...jobs.values()].find((job) => job.reportId === composite.reportId) ?? null;
            return report.implementationActiveJobId ? (jobs.get(report.implementationActiveJobId) ?? null) : null;
          },
          findFirst: async () => null,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            creates += 1;
            jobs.set(String(data.id), data);
            return data;
          },
          update: async () => ({}),
        },
      },
    },
  };
  assert.equal(await InboxImplementationService.enqueueApproved(fastify as never, 16), true);
  assert.equal(await InboxImplementationService.enqueueApproved(fastify as never, 16), false);
  assert.equal(creates, 1);
});

test('Danny retry creates a bounded linked chain and leaves terminal evidence unchanged', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    implementationActiveJobId: 'terminal-job',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const terminal = {
    id: 'terminal-job',
    status: 'FAILED',
    retryOfJobId: 'prior-terminal-job',
    retrySequence: 1,
    sourceVersion,
    planVersion: 'v1:plan',
    failureCode: 'LEASE_EXPIRED',
  };
  const createdRows: Record<string, unknown>[] = [];
  let auditAction = '';
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: {
          findUnique: async () => terminal,
          findFirst: async () => null,
        },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              create: async ({ data }: { data: Record<string, unknown> }) => {
                createdRows.push(data);
                return data;
              },
              update: async () => ({}),
            },
            crmBugReport: {
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(report, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: {
              create: async ({ data }: { data: { action: string } }) => {
                auditAction = data.action;
                return {};
              },
            },
          }),
      },
    },
  };

  assert.equal(await InboxImplementationService.retryFailed(fastify as never, 16, 1), true);
  assert.equal(createdRows[0]?.retryOfJobId, 'terminal-job');
  assert.equal(createdRows[0]?.retrySequence, 2);
  assert.equal(createdRows[0]?.executionOwner, 'AG_WIN');
  assert.equal(createdRows[0]?.executionPhase, 'IDE_PROVISIONING_PENDING');
  assert.match(String(createdRows[0]?.ideProvisioningRequestId || ''), /^[a-f0-9-]{36}$/i);
  assert.equal(createdRows[0]?.ideReceiptNonce, undefined);
  assert.equal(terminal.status, 'FAILED');
  assert.equal(report.status, 'APPROVED');
  assert.equal(auditAction, 'AGENT_IMPLEMENTATION_RETRY_QUEUED');
});

test('Danny may authorize exactly one recovery retry for a known Worker failure after the normal cap', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    implementationActiveJobId: 'worker-terminal-job',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const terminal = {
    id: 'worker-terminal-job',
    status: 'FAILED',
    retryOfJobId: 'retry-1',
    retrySequence: 2,
    sourceVersion,
    planVersion: 'v1:plan',
    failureCode: 'CODEX_EXEC_EXIT_1',
  };
  const createdRows: Record<string, unknown>[] = [];
  let auditAction = '';
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: {
          findUnique: async () => terminal,
          findFirst: async () => null,
        },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              create: async ({ data }: { data: Record<string, unknown> }) => {
                createdRows.push(data);
                return data;
              },
              update: async () => ({}),
            },
            crmBugReport: {
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(report, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: {
              create: async ({ data }: { data: { action: string } }) => {
                auditAction = data.action;
                return {};
              },
            },
          }),
      },
    },
  };

  assert.equal(canAuthorizeWorkerRecoveryRetry(terminal), true);
  assert.equal(await InboxImplementationService.authorizeWorkerRecoveryRetry(fastify as never, 16, 1), true);
  assert.equal(createdRows[0]?.retryOfJobId, 'worker-terminal-job');
  assert.equal(createdRows[0]?.retrySequence, 3);
  assert.equal(auditAction, 'DANNY_WORKER_RECOVERY_RETRY_AUTHORIZED');
  assert.equal(canAuthorizeWorkerRecoveryRetry({ ...terminal, retrySequence: 3 }), false);
  assert.equal(canAuthorizeWorkerRecoveryRetry({ ...terminal, failureCode: 'QUALITY_GATE_FAILED' }), false);
});

test('schema recovery needs a diagnostic for the exact exhausted job and creates only sequence four', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    implementationActiveJobId: 'schema-terminal-job',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const terminal = {
    id: 'schema-terminal-job',
    status: 'FAILED',
    retryOfJobId: 'worker-recovery-job',
    retrySequence: 3,
    sourceVersion,
    planVersion: 'v1:plan',
    failureCode: 'CODEX_EXEC_EXIT_1',
  };
  const diagnostic = {
    action: 'WORKER_READONLY_DIAGNOSTIC_PASSED',
    afterJson: JSON.stringify({
      jobId: 'schema-terminal-job',
      rootCause: 'STRICT_RESPONSE_SCHEMA_REQUIRED_FIELDS',
    }),
  };
  const createdRows: Record<string, unknown>[] = [];
  let auditAction = '';
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: {
          findUnique: async () => terminal,
          findFirst: async () => null,
        },
        crmBugReportAudit: { findFirst: async () => diagnostic },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              create: async ({ data }: { data: Record<string, unknown> }) => {
                createdRows.push(data);
                return data;
              },
              update: async () => ({}),
            },
            crmBugReport: {
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(report, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: {
              create: async ({ data }: { data: { action: string } }) => {
                auditAction = data.action;
                return {};
              },
            },
          }),
      },
    },
  };

  assert.equal(canAuthorizeSchemaRecoveryRetry(terminal, diagnostic), true);
  assert.equal(await InboxImplementationService.authorizeSchemaRecoveryRetry(fastify as never, 16, 1), true);
  assert.equal(createdRows[0]?.retryOfJobId, 'schema-terminal-job');
  assert.equal(createdRows[0]?.retrySequence, 4);
  assert.equal(auditAction, 'DANNY_SCHEMA_RECOVERY_RETRY_AUTHORIZED');
  assert.equal(
    canAuthorizeSchemaRecoveryRetry(terminal, {
      ...diagnostic,
      afterJson: JSON.stringify({ jobId: 'different-job', rootCause: 'STRICT_RESPONSE_SCHEMA_REQUIRED_FIELDS' }),
    }),
    false
  );
});

test('quality-gate recovery creates sequence three once after the matching private harness self-check', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    implementationActiveJobId: 'quality-gate-terminal-job',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const diagnostic = {
    action: 'WORKER_VISUAL_QA_SELF_CHECK',
    afterJson: JSON.stringify({
      jobId: 'quality-gate-terminal-job',
      rootCause: 'SANDBOX_PORT_BINDING',
      selfCheck: 'PASSED',
    }),
  };
  Object.assign(report, { audits: [diagnostic] });
  const terminal = {
    id: 'quality-gate-terminal-job',
    status: 'FAILED',
    retryOfJobId: 'schema-recovery-job',
    retrySequence: 2,
    sourceVersion,
    planVersion: 'v1:plan',
    failureCode: 'QUALITY_GATE_FAILED',
    testsJson: JSON.stringify([
      { status: 'FAILED', failureCode: 'SANDBOX_PORT_BINDING', command: 'next dev --port private' },
    ]),
  };
  const createdRows: Record<string, unknown>[] = [];
  let auditAction = '';
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: {
          findUnique: async () => terminal,
        },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              create: async ({ data }: { data: Record<string, unknown> }) => {
                createdRows.push(data);
                return data;
              },
              update: async () => ({}),
            },
            crmBugReport: {
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(report, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: {
              create: async ({ data }: { data: { action: string } }) => {
                auditAction = data.action;
                return {};
              },
            },
          }),
      },
    },
  };

  assert.equal(canAuthorizeQualityGateRecoveryRetry(terminal, diagnostic), true);
  assert.equal(await InboxImplementationService.authorizeQualityGateRecoveryRetry(fastify as never, 16, 1), true);
  assert.equal(createdRows[0]?.retryOfJobId, 'quality-gate-terminal-job');
  assert.equal(createdRows[0]?.retrySequence, 3);
  assert.equal(auditAction, 'DANNY_GATE_RECOVERY_RETRY_AUTH');
  assert.equal(canAuthorizeQualityGateRecoveryRetry({ ...terminal, retrySequence: 3 }, diagnostic), false);
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry({ ...terminal, failureCode: 'NEXT_BUILD_STALLED' }, diagnostic),
    false
  );
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(terminal, {
      ...diagnostic,
      afterJson: JSON.stringify({
        jobId: 'other-job',
        rootCause: 'SANDBOX_PORT_BINDING',
        selfCheck: 'PASSED',
      }),
    }),
    false
  );
});

test('the exact sequence-four Game BK manager assertion needs its matching audited self-check', () => {
  const terminal = {
    id: 'legacy-quality-gate-job',
    status: 'FAILED',
    retrySequence: 4,
    failureCode: 'QUALITY_GATE_FAILED',
    testsJson: JSON.stringify([
      {
        status: 'FAILED',
        failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
        command:
          'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)',
      },
    ]),
  };
  const diagnostic = {
    action: 'WORKER_VISUAL_QA_SELF_CHECK',
    afterJson: JSON.stringify({
      jobId: terminal.id,
      rootCause: 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED',
      selfCheck: 'PASSED',
    }),
  };

  assert.equal(canAuthorizeQualityGateRecoveryRetry(terminal, diagnostic), true);
  assert.equal(canAuthorizeQualityGateRecoveryRetry({ ...terminal, retrySequence: 2 }, diagnostic), false);
  assert.equal(canAuthorizeQualityGateRecoveryRetry({ ...terminal, retrySequence: 3 }, diagnostic), false);
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(
      {
        ...terminal,
        testsJson: JSON.stringify([
          {
            status: 'FAILED',
            failureCode: 'PRIVATE_QA_PARTICIPANT_ASSERTION_FAILED',
            command:
              'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)',
          },
        ]),
      },
      diagnostic
    ),
    false
  );
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(
      {
        ...terminal,
        testsJson: JSON.stringify([
          {
            status: 'FAILED',
            failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
            command: 'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game',
          },
        ]),
      },
      diagnostic
    ),
    false
  );
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(
      {
        ...terminal,
        testsJson: JSON.stringify([
          {
            status: 'FAILED',
            failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
            command:
              'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)',
          },
          { status: 'FAILED', failureCode: 'TYPESCRIPT_ERROR', command: 'pnpm --filter @mos-lab/web typecheck' },
        ]),
      },
      diagnostic
    ),
    false
  );
  assert.equal(
    canAuthorizeQualityGateRecoveryRetry(terminal, {
      ...diagnostic,
      afterJson: JSON.stringify({
        jobId: terminal.id,
        rootCause: 'SANDBOX_PORT_BINDING',
        selfCheck: 'PASSED',
      }),
    }),
    false
  );
});

test('records a private visual-QA self-check only for the active exact sequence-four Game BK manager assertion', async () => {
  const audits: Array<{ data: Record<string, unknown> }> = [];
  const job = {
    id: 'quality-gate-terminal-job',
    reportId: 16,
    status: 'FAILED',
    retrySequence: 4,
    failureCode: 'QUALITY_GATE_FAILED',
    testsJson: JSON.stringify([
      {
        status: 'FAILED',
        failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
        command:
          'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)',
      },
    ]),
    report: { implementationActiveJobId: 'quality-gate-terminal-job', audits: [] },
  };
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: { findUnique: async () => job },
        $transaction: async (callback: (tx: unknown) => Promise<void>) =>
          callback({
            crmBugReport: { update: async () => ({}) },
            crmBugReportAudit: { create: async (input: { data: Record<string, unknown> }) => audits.push(input) },
          }),
      },
    },
  };

  assert.equal(
    await InboxImplementationService.recordQualityGateRecoverySelfCheck(fastify as never, job.id, {
      selfCheck: 'PASSED',
      rootCause: 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED',
    }),
    true
  );
  assert.equal(audits[0]?.data.action, 'WORKER_VISUAL_QA_SELF_CHECK');
  assert.match(String(audits[0]?.data.afterJson), /quality-gate-terminal-job/);
  await assert.rejects(
    InboxImplementationService.recordQualityGateRecoverySelfCheck(fastify as never, job.id, {
      selfCheck: 'PASSED',
      rootCause: 'OTHER_FAILURE',
    }),
    /không khớp/i
  );
});

test('queues only the active sequence-four exact Game BK manager assertion for a self-check', async () => {
  let where: unknown;
  const job = {
    id: 'legacy-quality-gate-job',
    retrySequence: 4,
    testsJson: JSON.stringify([
      {
        status: 'FAILED',
        failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
        command:
          'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)',
      },
    ]),
    report: { implementationActiveJobId: 'legacy-quality-gate-job', audits: [] },
  };
  const rejectedJob = {
    ...job,
    id: 'other-quality-gate-job',
    testsJson: JSON.stringify([
      {
        status: 'FAILED',
        failureCode: 'PRIVATE_QA_MANAGER_ASSERTION_FAILED',
        command: 'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game',
      },
    ]),
    report: { implementationActiveJobId: 'other-quality-gate-job', audits: [] },
  };
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findMany: async (input: { where: unknown }) => {
            where = input.where;
            return [job, rejectedJob];
          },
        },
      },
    },
  };

  assert.deepEqual(await InboxImplementationService.qualityGateRecoverySelfCheckCandidates(fastify as never), [
    { id: job.id, rootCause: 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED' },
  ]);
  assert.deepEqual(where, {
    status: 'FAILED',
    retrySequence: { in: [2, 4] },
    failureCode: 'QUALITY_GATE_FAILED',
  });
});

test('build-lock recovery opens only once for the recorded private Next output lock', () => {
  const terminal = {
    status: 'FAILED',
    retrySequence: 5,
    failureCode: 'QUALITY_GATE_FAILED',
    testsJson: JSON.stringify([
      {
        status: 'FAILED',
        summary:
          'The repeated build was rejected because the initial build process still held the private build-directory lock.',
      },
    ]),
  };
  assert.equal(canAuthorizeBuildLockRecoveryRetry(terminal), true);
  assert.equal(canAuthorizeBuildLockRecoveryRetry({ ...terminal, retrySequence: 6 }), false);
  assert.equal(
    canAuthorizeBuildLockRecoveryRetry({
      ...terminal,
      testsJson: JSON.stringify([{ status: 'FAILED', code: 'WEB_BUILD_ALREADY_RUNNING' }]),
    }),
    true
  );
  assert.equal(canAuthorizeBuildLockRecoveryRetry({ ...terminal, testsJson: 'quality gate failed' }), false);
  assert.equal(canAuthorizeBuildLockRecoveryRetry({ ...terminal, failureCode: 'NEXT_BUILD_STALLED' }), false);
});

test('lease renewal accepts only the same active worker, token, and Codex process epoch', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'job-1',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const renewals: Record<string, unknown>[] = [];
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async () => ({
            id: 'job-1',
            sourceVersion,
            planVersion: 'v1:plan',
            report,
          }),
          updateMany: async ({ data }: { data: Record<string, unknown> }) => {
            renewals.push(data);
            return { count: 1 };
          },
        },
      },
    },
  };
  assert.equal(await InboxImplementationService.renew(fastify as never, 'job-1', 'lease-1', 'worker-a', 4242), true);
  assert.equal(renewals[0]?.executionPhase, undefined);
  assert.ok(renewals[0]?.leaseHeartbeatAt instanceof Date);
  assert.ok(renewals[0]?.leaseExpiresAt instanceof Date);
});

test('generated Prisma client includes every implementation lease and retry field', () => {
  const model = Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === 'CrmInboxImplementationJob');
  assert.ok(model);
  const fields = new Set(model.fields.map((field) => field.name));
  for (const field of [
    'retryOfJobId',
    'retrySequence',
    'leaseHeartbeatAt',
    'processPid',
    'executionPhase',
    'progressLabel',
    'lastProgressAt',
    'progressCount',
    'checkpointCount',
  ]) {
    assert.equal(fields.has(field), true, `generated Prisma client is missing ${field}`);
  }
});

test('a worker restart terminalizes an expired lease before another job can be claimed', async () => {
  const expiredJob = {
    id: 'expired-job',
    reportId: 16,
    status: 'RUNNING',
    leaseExpiresAt: new Date('2026-09-03T03:00:00.000Z'),
  };
  const updates: Array<Record<string, unknown>> = [];
  let permitCleared = false;
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findMany: async () => [expiredJob],
          updateMany: async ({ data }: { data: Record<string, unknown> }) => {
            updates.push(data);
            return { count: 1 };
          },
          findFirst: async () => null,
        },
        crmBugReport: { updateMany: async () => ({ count: 1 }) },
        crmBugReportAudit: { create: async () => ({}) },
        crmInboxImplementationWorkerLock: {
          updateMany: async () => {
            permitCleared = true;
            return { count: 1 };
          },
        },
      },
    },
  };

  assert.equal(await InboxImplementationService.claim(fastify as never, 'restarted-worker'), null);
  assert.deepEqual(updates[0], {
    status: 'FAILED',
    leaseToken: null,
    leasedBy: null,
    leaseExpiresAt: null,
    processPid: null,
    executionPhase: 'FAILED',
    failureCode: 'LEASE_EXPIRED',
    retainUntil: updates[0]?.retainUntil,
  });
  assert.ok(updates[0]?.retainUntil instanceof Date);
  assert.equal(permitCleared, true);
});

test('a database permit enforces global implementation concurrency and stale jobs never claim', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    implementationActiveJobId: 'job-1',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const job = {
    id: 'job-1',
    reportId: 16,
    sourceVersion,
    planVersion: 'v1:plan',
    branchName: 'codex/inbox/mos-bug-16-job-1',
    commitSha: 'fb757616e4a48f1fdb2f4b236b20bee68ae65716',
    changedFilesJson: JSON.stringify(['apps/web/app/dashboard/bug-reports/page.tsx']),
    worktreePath: '/Users/dannydo/projects/.mos-inbox-worktrees/job-1',
    executionPhase: 'COMMIT_APPROVED',
    attemptCount: 1,
    updatedAt: new Date('2026-09-03T03:00:00.000Z'),
    report,
  };
  let permitAvailable = true;
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findMany: async () => [],
          findFirst: async () => job,
          updateMany: async () => ({ count: 1 }),
        },
        crmInboxImplementationWorkerLock: {
          upsert: async () => ({}),
          updateMany: async () => {
            if (!permitAvailable) return { count: 0 };
            permitAvailable = false;
            return { count: 1 };
          },
        },
        crmBugReport: { updateMany: async () => ({ count: 1 }) },
      },
    },
  };
  const first = await InboxImplementationService.claim(fastify as never, 'mac-worker');
  const second = await InboxImplementationService.claim(fastify as never, 'mac-worker-duplicate');
  assert.equal(first?.id, 'job-1');
  assert.equal(first?.operation, 'COMMIT');
  assert.equal(first?.commitSha, 'fb757616e4a48f1fdb2f4b236b20bee68ae65716');
  assert.equal(second, null);

  const staleReport = source({
    implementationActiveJobId: 'stale-job',
    description: 'Reporter changed the approved material scope after the lease was created.',
    inboxPlanJobs: job.report.inboxPlanJobs,
    implementationApprovalSourceVersion: sourceVersion,
  });
  const staleFastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findMany: async () => [],
          findFirst: async () => ({ ...job, id: 'stale-job', report: staleReport }),
          updateMany: async ({ data }: { data: Record<string, unknown> }) => {
            assert.equal(data.status, 'STALE');
            return { count: 1 };
          },
        },
        crmBugReport: { updateMany: async () => ({ count: 1 }) },
      },
    },
  };
  assert.equal(await InboxImplementationService.claim(staleFastify as never, 'mac-worker'), null);
});

test('recovery reattaches only the exact stale in-progress job without a new approval or job', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: null,
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const job = {
    id: 'job-1',
    status: 'STALE',
    failureCode: 'STALE_APPROVAL_OR_PLAN',
    sourceVersion,
    planVersion: 'v1:plan',
  };
  const tx = {
    crmInboxImplementationJob: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (where.status === 'STALE' && job.status === 'STALE') {
          job.status = String(data.status);
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    crmBugReport: {
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(report, data);
        return { count: 1 };
      },
    },
  };
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findMany: async () => [report] },
        crmInboxImplementationJob: { findFirst: async () => ({ ...job, attemptCount: 2 }) },
        $transaction: async (callback: (value: typeof tx) => Promise<boolean>) => callback(tx),
      },
    },
  };

  assert.equal(await InboxImplementationService.recoverInterruptedImplementationJobs(fastify as never), 1);
  assert.equal(job.status, 'PENDING');
  assert.equal(report.implementationActiveJobId, 'job-1');
});

test('recovery grants only one extra claim for the known pre-fix CLI argument failure', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'job-1',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const job = {
    id: 'job-1',
    status: 'FAILED',
    failureCode: 'CODEX_EXEC_EXIT_2',
    sourceVersion,
    planVersion: 'v1:plan',
  };
  const tx = {
    crmInboxImplementationJob: {
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        job.status = String(data.status);
        job.failureCode = String(data.failureCode);
        return { count: 1 };
      },
    },
    crmBugReport: {
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(report, data);
        return { count: 1 };
      },
    },
  };
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findMany: async () => [report] },
        crmInboxImplementationJob: { findFirst: async () => ({ ...job, attemptCount: 3 }) },
        $transaction: async (callback: (value: typeof tx) => Promise<boolean>) => callback(tx),
      },
    },
  };

  assert.equal(await InboxImplementationService.recoverInterruptedImplementationJobs(fastify as never), 1);
  assert.equal(job.status, 'PENDING');
  assert.equal(job.failureCode, 'CLI_ARGUMENTS_RECOVERED');
  assert.equal(report.implementationActiveJobId, 'job-1');
});

test('recovery marks one final close-event repair after a lease-expired process', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'job-1',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const job = {
    id: 'job-1',
    status: 'PENDING',
    failureCode: 'LEASE_EXPIRED',
    sourceVersion,
    planVersion: 'v1:plan',
  };
  const tx = {
    crmInboxImplementationJob: {
      updateMany: async ({ data }: { data: Record<string, unknown> }) => {
        job.status = String(data.status);
        job.failureCode = String(data.failureCode);
        return { count: 1 };
      },
    },
    crmBugReport: { updateMany: async () => ({ count: 1 }) },
  };
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findMany: async () => [report] },
        crmInboxImplementationJob: { findFirst: async () => ({ ...job, attemptCount: 4 }) },
        $transaction: async (callback: (value: typeof tx) => Promise<boolean>) => callback(tx),
      },
    },
  };

  assert.equal(await InboxImplementationService.recoverInterruptedImplementationJobs(fastify as never), 1);
  assert.equal(job.failureCode, 'CLI_PROCESS_RECOVERED');
});

test('a lease that expires after its one process recovery becomes a terminal failure', async () => {
  const draft = source();
  const sourceVersion = inboxImplementationSourceVersion(draft);
  const report = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'job-1',
    inboxPlanJobs: [
      { id: 'plan-1', status: 'COMPLETED', resultAction: 'POST_PLAN', sourceVersion, planVersion: 'v1:plan' },
    ],
  });
  const job = {
    id: 'job-1',
    reportId: 16,
    status: 'PENDING',
    failureCode: 'LEASE_EXPIRED',
    sourceVersion,
    planVersion: 'v1:plan',
    attemptCount: 5,
  };
  let auditAction = '';
  let permitCleared = false;
  const tx = {
    crmInboxImplementationJob: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        assert.equal(where.status, 'PENDING');
        assert.equal(where.failureCode, 'LEASE_EXPIRED');
        assert.deepEqual(where.attemptCount, { gte: 5 });
        job.status = String(data.status);
        job.failureCode = String(data.failureCode);
        return { count: 1 };
      },
    },
    crmBugReport: { update: async () => ({ ...report, updatedAt: new Date() }) },
    crmBugReportAudit: {
      create: async ({ data }: { data: { action: string } }) => {
        auditAction = data.action;
        return {};
      },
    },
  };
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findMany: async () => [report] },
        crmInboxImplementationJob: { findFirst: async () => ({ ...job }) },
        crmInboxImplementationWorkerLock: {
          updateMany: async () => {
            permitCleared = true;
            return { count: 1 };
          },
        },
        $transaction: async (callback: (value: typeof tx) => Promise<boolean>) => callback(tx),
      },
    },
  };

  assert.equal(await InboxImplementationService.recoverInterruptedImplementationJobs(fastify as never), 1);
  assert.equal(job.status, 'FAILED');
  assert.equal(job.failureCode, 'LEASE_EXPIRED');
  assert.equal(auditAction, 'AGENT_IMPLEMENTATION_FAILED');
  assert.equal(permitCleared, true);
});

test('a verified release hands a reviewed implementation to reporter acceptance exactly once', async () => {
  const report = {
    ...source({ status: 'IN_PROGRESS', implementationActiveJobId: 'review-job' }),
    reporterStaffId: 7,
  };
  const job = {
    id: 'review-job',
    reportId: 16,
    status: 'AWAITING_DEPLOY_REVIEW',
    changedFilesJson: JSON.stringify(['apps/web/app/dashboard/bug-reports/page.tsx']),
    testsJson: JSON.stringify([
      { command: 'pnpm --filter @mos-lab/web typecheck', status: 'PASSED' },
      { command: 'playwright visual screenshot QA', status: 'PASSED' },
    ]),
  };
  const jobUpdates: Array<Record<string, unknown>> = [];
  const reportUpdates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const comments: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const resolutions: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: { findFirst: async () => job },
        $transaction: async (callback: (tx: unknown) => Promise<void>) =>
          callback({
            crmInboxImplementationJob: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                jobUpdates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReport: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                reportUpdates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportResolution: { upsert: async (input: Record<string, unknown>) => resolutions.push(input) },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
            crmBugReportComment: { create: async (input: Record<string, unknown>) => comments.push(input) },
            crmBugReportNotification: { create: async (input: Record<string, unknown>) => notifications.push(input) },
          }),
      },
    },
  };
  const originalCommit = process.env.DEPLOY_COMMIT;
  process.env.DEPLOY_COMMIT = '5e682f81c472d5d10364a7a5131e6f2d2ad04e7c';
  try {
    await InboxImplementationService.recordReleasedForReporterAcceptance(fastify as never, 16, 1, {
      acknowledged: true,
      commitSha: '5e682f81c472d5d10364a7a5131e6f2d2ad04e7c',
    });
  } finally {
    if (originalCommit === undefined) delete process.env.DEPLOY_COMMIT;
    else process.env.DEPLOY_COMMIT = originalCommit;
  }

  assert.deepEqual(jobUpdates[0], {
    status: 'RELEASED',
    executionPhase: 'AWAITING_REPORTER_ACCEPTANCE',
    retainUntil: jobUpdates[0]?.retainUntil,
  });
  assert.equal(reportUpdates[0]?.status, 'FIXED');
  assert.equal(reportUpdates[0]?.implementationActiveJobId, null);
  assert.equal(resolutions.length, 1);
  assert.equal(
    audits[0]?.data && (audits[0].data as { action?: string }).action,
    'DANNY_RELEASED_FOR_REPORTER_ACCEPTANCE'
  );
  assert.equal(comments.length, 1);
  assert.equal(notifications.length, 1);
});

test('commit approval requeues only the retained reviewed patch for the Mac worker', async () => {
  const readySource = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'review-job',
    inboxPlanJobs: [
      {
        id: 'plan-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: inboxImplementationSourceVersion(source()),
        planVersion: 'v1:plan',
      },
    ],
  });
  const job = {
    id: 'review-job',
    reportId: 16,
    status: 'AWAITING_COMMIT_REVIEW',
    sourceVersion: inboxImplementationSourceVersion(readySource),
    planVersion: 'v1:plan',
    changedFilesJson: JSON.stringify(['apps/web/app/dashboard/bug-reports/page.tsx']),
    testsJson: JSON.stringify([
      { command: 'pnpm --filter @mos-lab/web typecheck', status: 'PASSED' },
      { command: 'playwright visual screenshot QA', status: 'PASSED' },
    ]),
    updatedAt: new Date('2026-09-04T00:00:00.000Z'),
  };
  const updates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => readySource },
        crmInboxImplementationJob: { findFirst: async () => job },
        crmBugReportComment: { findMany: async () => [] },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                updates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };

  const originalTransaction = fastify.prisma.crm.$transaction;
  fastify.prisma.crm.$transaction = (callback) =>
    originalTransaction(async (tx) => {
      (tx as { crmBugReportAudit: { findFirst?: () => Promise<null> } }).crmBugReportAudit.findFirst = async () => null;
      return callback(tx);
    });
  assert.equal(await InboxImplementationService.approveCommit(fastify as never, 16, 1), true);
  assert.equal(updates[0]?.status, 'PENDING');
  assert.equal(updates[0]?.executionPhase, 'COMMIT_APPROVED');
  assert.equal((audits[0]?.data as { action?: string }).action, 'DANNY_COMMIT_APPROVED');
});

test('IDE code/test and commit receipts consume a fresh handoff once and never duplicate their audit', async () => {
  const report = { ...source(), implementationActiveJobId: 'ide-job' };
  const job = {
    id: 'ide-job',
    reportId: 16,
    executionOwner: 'IDE',
    status: 'PENDING',
    executionPhase: 'IDE_HANDOFF_READY',
    ideReceiptNonce: 'code-nonce',
    ideHandoffRevokedAt: null,
    sourceVersion: 'v1:source',
    planVersion: 'v1:plan',
    changedFilesJson: null,
    testsJson: null,
    failureCode: null,
    commitSha: null,
  };
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: { findUnique: async () => job },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            $queryRaw: async () => [],
            crmBugReport: { findUnique: async () => report },
            crmInboxImplementationJob: {
              findUnique: async () => job,
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(job, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };
  const codeReceipt = {
    handoff: { jobId: 'ide-job', sourceVersion: 'v1:source', planVersion: 'v1:plan', receiptNonce: 'code-nonce' },
    result: {
      summary: 'Verified in the visible IDE.',
      risksAndRollback: 'Revert the reviewed change.',
      tests: [{ command: 'pnpm --filter @mos-lab/api typecheck', status: 'PASSED' as const }],
    },
    changedFiles: ['apps/api/src/modules/bug-reports/routes.ts'],
    diffStat: '1 file changed',
    baseCommit: 'a'.repeat(40),
    patchHash: 'b'.repeat(64),
  };
  assert.equal(await InboxImplementationService.recordIdeReceipt(fastify as never, 16, 1, codeReceipt), 'RECORDED');
  assert.equal(await InboxImplementationService.recordIdeReceipt(fastify as never, 16, 1, codeReceipt), 'DUPLICATE');
  assert.equal(audits.length, 2);
  assert.equal((audits[1]?.data as { action?: string }).action, 'AGENT_IMPLEMENTATION_REVIEW_READY');
  assert.equal(job.status, 'AWAITING_COMMIT_REVIEW');

  Object.assign(job, { status: 'PENDING', executionPhase: 'IDE_COMMIT_HANDOFF', ideReceiptNonce: 'commit-nonce' });
  const commitReceipt = {
    handoff: { ...codeReceipt.handoff, receiptNonce: 'commit-nonce' },
    commitSha: 'a'.repeat(40),
  };
  assert.equal(
    await InboxImplementationService.recordIdeCommitReceipt(fastify as never, 16, 1, commitReceipt),
    'RECORDED'
  );
  assert.equal(
    await InboxImplementationService.recordIdeCommitReceipt(fastify as never, 16, 1, commitReceipt),
    'DUPLICATE'
  );
  assert.equal(audits.length, 3);
  assert.equal(job.status, 'AWAITING_DEPLOY_REVIEW');
  await assert.rejects(
    InboxImplementationService.recordIdeCommitReceipt(fastify as never, 16, 1, {
      ...commitReceipt,
      commitSha: 'b'.repeat(40),
    }),
    { code: 'IDE_COMMIT_REJECTED' }
  );
  assert.equal(audits.length, 3);
});

test('trusted IDE task receipt accepts only its bound task and keeps replays audit-idempotent', async () => {
  const report = { ...source(), implementationActiveJobId: 'bound-ide-job' };
  const job = {
    id: 'bound-ide-job',
    reportId: 16,
    executionOwner: 'IDE',
    ideTaskId: 'task-ide-30',
    status: 'PENDING',
    executionPhase: 'IDE_HANDOFF_READY',
    ideReceiptNonce: 'bound-nonce',
    ideHandoffRevokedAt: null,
    sourceVersion: 'v1:source',
    planVersion: 'v1:plan',
    changedFilesJson: null,
    testsJson: null,
    failureCode: null,
  };
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async ({ where }: { where: { ideTaskId?: string } }) =>
            where.ideTaskId === 'task-ide-30' ? job : null,
        },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            $queryRaw: async () => [],
            crmBugReport: { findUnique: async () => report },
            crmInboxImplementationJob: {
              findUnique: async () => job,
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(job, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };
  const receipt = {
    handoff: {
      jobId: 'bound-ide-job',
      sourceVersion: 'v1:source',
      planVersion: 'v1:plan',
      receiptNonce: 'bound-nonce',
    },
    result: {
      summary: 'Verified by the bound IDE task.',
      risksAndRollback: 'Revert the candidate.',
      tests: [{ command: 'pnpm test', status: 'PASSED' as const }],
    },
    changedFiles: ['apps/api/src/modules/bug-reports/routes.ts'],
    diffStat: '1 file changed',
    baseCommit: 'a'.repeat(40),
    patchHash: 'b'.repeat(64),
  };
  await assert.rejects(() => InboxImplementationService.recordIdeTaskReceipt(fastify as never, 'other-task', receipt), {
    code: 'IDE_TASK_HANDOFF_UNAVAILABLE',
  });
  assert.equal(
    await InboxImplementationService.recordIdeTaskReceipt(fastify as never, 'task-ide-30', receipt),
    'RECORDED'
  );
  assert.equal(
    await InboxImplementationService.recordIdeTaskReceipt(fastify as never, 'task-ide-30', receipt),
    'DUPLICATE'
  );
  assert.equal(audits.length, 2);
  assert.equal((audits[1]?.data as { action?: string }).action, 'AGENT_IMPLEMENTATION_REVIEW_READY');
  assert.equal((audits[0]?.data as { actorStaffId?: number | null }).actorStaffId, null);
});

test('trusted IDE task commit receipt accepts only its bound task and keeps replays audit-idempotent', async () => {
  const report = { ...source(), implementationActiveJobId: 'bound-ide-commit-job' };
  const job = {
    id: 'bound-ide-commit-job',
    reportId: 16,
    executionOwner: 'IDE',
    ideTaskId: 'task-ide-30',
    status: 'PENDING',
    executionPhase: 'IDE_COMMIT_HANDOFF',
    ideReceiptNonce: 'bound-commit-nonce',
    ideHandoffRevokedAt: null,
    sourceVersion: 'v1:source',
    planVersion: 'v1:plan',
    commitSha: null,
  };
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async ({ where }: { where: { ideTaskId?: string } }) =>
            where.ideTaskId === 'task-ide-30' ? job : null,
        },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            $queryRaw: async () => [],
            crmBugReport: { findUnique: async () => report },
            crmInboxImplementationJob: {
              findUnique: async () => job,
              updateMany: async ({ data }: { data: Record<string, unknown> }) => {
                Object.assign(job, data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };
  const receipt = {
    handoff: {
      jobId: job.id,
      sourceVersion: job.sourceVersion,
      planVersion: job.planVersion,
      receiptNonce: job.ideReceiptNonce,
    },
    commitSha: 'c'.repeat(40),
  };
  await assert.rejects(
    () => InboxImplementationService.recordIdeTaskCommitReceipt(fastify as never, 'other-task', receipt),
    {
      code: 'IDE_TASK_HANDOFF_UNAVAILABLE',
    }
  );
  assert.equal(
    await InboxImplementationService.recordIdeTaskCommitReceipt(fastify as never, 'task-ide-30', receipt),
    'RECORDED'
  );
  assert.equal(
    await InboxImplementationService.recordIdeTaskCommitReceipt(fastify as never, 'task-ide-30', receipt),
    'DUPLICATE'
  );
  assert.equal(audits.length, 1);
  assert.equal((audits[0]?.data as { actorStaffId?: number | null }).actorStaffId, null);
});

test('commit approval rejects a retained patch when quality gate evidence failed', async () => {
  const readySource = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'failed-review-job',
    inboxPlanJobs: [
      {
        id: 'plan-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: inboxImplementationSourceVersion(source()),
        planVersion: 'v1:plan',
      },
    ],
  });
  const job = {
    id: 'failed-review-job',
    reportId: 16,
    status: 'AWAITING_COMMIT_REVIEW',
    sourceVersion: inboxImplementationSourceVersion(readySource),
    planVersion: 'v1:plan',
    changedFilesJson: JSON.stringify(['apps/web/app/dashboard/bug-reports/page.tsx']),
    testsJson: JSON.stringify([{ command: 'playwright visual screenshot QA', status: 'FAILED' }]),
  };
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => readySource },
        crmInboxImplementationJob: { findFirst: async () => job },
      },
    },
  };

  await assert.rejects(
    () => InboxImplementationService.approveCommit(fastify as never, 16, 1),
    (error: unknown) => error instanceof Error && /không thể duyệt commit/i.test(error.message)
  );
});

test('deploy approval requeues only the recorded implementation commit for the Mac worker', async () => {
  const readySource = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'deploy-job',
    inboxPlanJobs: [
      {
        id: 'plan-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: inboxImplementationSourceVersion(source()),
        planVersion: 'v1:plan',
      },
    ],
  });
  const job = {
    id: 'deploy-job',
    reportId: 16,
    status: 'AWAITING_DEPLOY_REVIEW',
    sourceVersion: inboxImplementationSourceVersion(readySource),
    planVersion: 'v1:plan',
    commitSha: 'fb757616e4a48f1fdb2f4b236b20bee68ae65716',
    changedFilesJson: JSON.stringify(['apps/api/src/modules/bug-reports/inbox-implementation.service.ts']),
    testsJson: JSON.stringify([{ command: 'pnpm --filter @mos-lab/api typecheck', status: 'PASSED' }]),
    updatedAt: new Date('2026-09-04T00:00:00.000Z'),
  };
  const updates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => readySource },
        crmInboxImplementationJob: { findFirst: async () => job },
        crmBugReportComment: { findMany: async () => [] },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            crmInboxImplementationJob: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                updates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
          }),
      },
    },
  };

  const originalTransaction = fastify.prisma.crm.$transaction;
  fastify.prisma.crm.$transaction = (callback) =>
    originalTransaction(async (tx) => {
      (tx as { crmBugReportAudit: { findFirst?: () => Promise<null> } }).crmBugReportAudit.findFirst = async () => null;
      return callback(tx);
    });
  assert.equal(await InboxImplementationService.approveDeploy(fastify as never, 16, 1), true);
  assert.equal(updates[0]?.status, 'PENDING');
  assert.equal(updates[0]?.executionPhase, 'DEPLOY_APPROVED');
  assert.equal(updates[0]?.progressLabel, 'Worker Mac đang tự động merge main và triển khai production...');
  assert.equal((audits[0]?.data as { action?: string }).action, 'DANNY_DEPLOY_APPROVED');
});

test('deploy approval for AG owned job immediately sets active progressLabel', async () => {
  const readySource = source({
    status: 'IN_PROGRESS',
    implementationActiveJobId: 'ag-deploy-job',
    inboxPlanJobs: [
      {
        id: 'plan-job-ag',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: inboxImplementationSourceVersion(source()),
        planVersion: 'v1:plan',
      },
    ],
  });
  const agJob = {
    id: 'ag-deploy-job',
    reportId: 17,
    executionOwner: 'AG',
    status: 'AWAITING_DEPLOY_REVIEW',
    sourceVersion: inboxImplementationSourceVersion(readySource),
    planVersion: 'v1:plan',
    commitSha: 'fb757616e4a48f1fdb2f4b236b20bee68ae65717',
    changedFilesJson: JSON.stringify(['apps/api/src/modules/bug-reports/inbox-implementation.service.ts']),
    testsJson: JSON.stringify([{ command: 'pnpm --filter @mos-lab/api typecheck', status: 'PASSED' }]),
    updatedAt: new Date('2026-09-04T00:00:00.000Z'),
  };
  const updates: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => readySource },
        crmInboxImplementationJob: { findFirst: async () => agJob },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            $queryRaw: async () => [],
            crmInboxImplementationJob: {
              findUnique: async () => agJob,
              updateMany: async (input: { data: Record<string, unknown> }) => {
                updates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: {
              findFirst: async () => null,
              create: async () => ({ id: 1 }),
            },
          }),
      },
    },
  };
  assert.equal(await InboxImplementationService.approveDeploy(fastify as never, 17, 1), true);
  assert.equal(updates[0]?.executionPhase, 'DEPLOY_APPROVED');
  assert.equal(updates[0]?.progressLabel, 'Antigravity đang tự động merge main và triển khai production...');
});

test('reporter acceptance closes a released ticket without queuing more implementation', async () => {
  const report = {
    ...source({ status: 'FIXED', implementationActiveJobId: null }),
    reporterStaffId: 1,
    startedAt: null,
    resolvedAt: new Date(),
  };
  const job = {
    id: 'released-job',
    reportId: 16,
    status: 'RELEASED',
    executionPhase: 'AWAITING_REPORTER_ACCEPTANCE',
  };
  const jobUpdates: Array<Record<string, unknown>> = [];
  const reportUpdates: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const comments: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => report },
        crmInboxImplementationJob: { findFirst: async () => job },
        $transaction: async (callback: (tx: unknown) => Promise<void>) =>
          callback({
            crmInboxImplementationJob: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                jobUpdates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReport: {
              updateMany: async (input: { data: Record<string, unknown> }) => {
                reportUpdates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { create: async (input: Record<string, unknown>) => audits.push(input) },
            crmBugReportComment: { create: async (input: Record<string, unknown>) => comments.push(input) },
          }),
      },
    },
  };

  await InboxImplementationService.reviewReporterAcceptance(fastify as never, 16, 1, { decision: 'APPROVE' });

  assert.deepEqual(jobUpdates[0], { executionPhase: 'ACCEPTED' });
  assert.equal(reportUpdates[0]?.status, 'CLOSED');
  assert.equal(audits[0]?.data && (audits[0].data as { action?: string }).action, 'REPORTER_IMPLEMENTATION_ACCEPTED');
  assert.equal(comments.length, 1);
});

test('Danny reopen requires a note and does not create an implementation job', async () => {
  await assert.rejects(
    () => InboxImplementationService.reviewReporterAcceptance({} as never, 16, 1, { decision: 'REOPEN' }),
    /cần mô tả/i
  );
});

test('IDE provisioning leases exactly one stable request under a concurrent claim race', async () => {
  let available = true;
  const job = {
    id: '11111111-1111-4111-8111-111111111111',
    reportId: 16,
    sourceVersion: 'source-v1',
    planVersion: 'plan-v1',
    branchName: 'codex/mos-feat-16-11111111',
    ideProvisioningRequestId: '22222222-2222-4222-8222-222222222222',
    report: { id: 16, requestType: 'FEATURE', title: 'Provision an IDE task once' },
  };
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async () => job,
          updateMany: async () => {
            if (!available) return { count: 0 };
            available = false;
            return { count: 1 };
          },
        },
      },
    },
  };
  const [first, second] = await Promise.all([
    InboxImplementationService.claimIdeTaskProvisioning(fastify as never, 'local-codex'),
    InboxImplementationService.claimIdeTaskProvisioning(fastify as never, 'local-codex'),
  ]);
  const claimed = [first, second].filter(Boolean);
  assert.equal(claimed.length, 1);
  assert.deepEqual(claimed[0], {
    jobId: job.id,
    requestId: job.ideProvisioningRequestId,
    reportId: 16,
    ticketKey: 'MOS-FEAT-16',
    title: job.report.title,
    branchName: job.branchName,
    sourceVersion: 'source-v1',
    planVersion: 'plan-v1',
  });
});

test('IDE provisioning defer is rejected once its handoff has been revoked', async () => {
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          updateMany: async () => ({ count: 0 }),
        },
      },
    },
  };
  await assert.rejects(
    () =>
      InboxImplementationService.deferIdeTaskProvisioning(
        fastify as never,
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
        'CODEX_APP_SERVER_UNAVAILABLE'
      ),
    /stale hoặc bị thu hồi/i
  );
});

test('IDE provisioning cannot bind a task after its local creation lease expires', async () => {
  const report = { id: 16, implementationActiveJobId: '11111111-1111-4111-8111-111111111111' };
  const job = {
    id: report.implementationActiveJobId,
    reportId: 16,
    executionOwner: 'IDE',
    status: 'PENDING',
    ideHandoffRevokedAt: null,
    ideTaskId: null,
    ideProvisioningRequestId: '22222222-2222-4222-8222-222222222222',
    ideProvisioningState: 'LEASED',
    ideProvisioningLeaseExpiresAt: new Date(Date.now() - 1_000),
  };
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: { findUnique: async () => job },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
          callback({
            $queryRaw: async () => [],
            crmBugReport: { findUnique: async () => report },
            crmInboxImplementationJob: { findUnique: async () => job },
          }),
      },
    },
  };
  await assert.rejects(
    () =>
      InboxImplementationService.completeIdeTaskProvisioning(
        fastify as never,
        job.id,
        job.ideProvisioningRequestId,
        'task-ide-stale-30'
      ),
    /stale hoặc bị thu hồi/i
  );
});

test('Antigravity (AG) task bridge claims provisioning for Win AG default and adopts it to AG_WIN', async () => {
  InboxWorkerStatusService.resetForTesting();
  const job = {
    id: 'ag-job-1',
    executionOwner: 'AG_WIN',
    ideProvisioningRequestId: 'ag-req-1',
    reportId: 28,
    branchName: 'task/mos-feat-28-antigravity',
    sourceVersion: 'source-v2',
    planVersion: 'plan-v2',
    report: { id: 28, requestType: 'FEATURE', title: 'Provision Antigravity task' },
  };
  let claimedOwner: unknown;
  let updatedOwner: unknown;
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async (args: { where: { executionOwner?: unknown } }) => {
            claimedOwner = args.where.executionOwner;
            return job;
          },
          updateMany: async (args: { data?: { executionOwner?: unknown } }) => {
            updatedOwner = args.data?.executionOwner;
            return { count: 1 };
          },
        },
      },
    },
  };
  const claimed = await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-win-ag');
  assert.deepEqual(claimedOwner, { in: ['AG_WIN', 'AUTO', 'AG'] });
  assert.equal(updatedOwner, 'AG_WIN');
  assert.deepEqual(claimed, {
    jobId: job.id,
    requestId: job.ideProvisioningRequestId,
    reportId: 28,
    ticketKey: 'MOS-FEAT-28',
    title: job.report.title,
    branchName: job.branchName,
    sourceVersion: 'source-v2',
    planVersion: 'plan-v2',
  });
});

test('Antigravity task bridge provisioning blocks when 2 coding sessions are already active on that node', async () => {
  InboxWorkerStatusService.resetForTesting();
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          count: async () => 2,
          findFirst: async () => {
            throw new Error('should not query candidate when slots are full');
          },
        },
      },
    },
  };
  const claimed = await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-win-ag');
  assert.equal(claimed, null);
});

test('Mac AG holds off AUTO tasks while Win AG is online with free slots, and overflows when Win AG is full', async () => {
  InboxWorkerStatusService.resetForTesting();
  const now = new Date();
  let winCount = 1;
  let queriedOwners: unknown;
  const fastify = {
    prisma: {
      crm: {
        crmConfig: { findMany: async () => [], upsert: async () => ({}) },
        crmInboxImplementationJob: {
          count: async (args: { where: { executionOwner?: unknown } }) =>
            args.where.executionOwner === 'AG_WIN' ? winCount : 0,
          findFirst: async (args: { where: { executionOwner?: unknown } }) => {
            queriedOwners = args.where.executionOwner;
            return null;
          },
        },
      },
    },
  };
  InboxWorkerStatusService.recordHeartbeat('AG', 'danny-win-ag', fastify as never, now);

  await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-antigravity-desktop');
  assert.deepEqual(queriedOwners, { in: ['AG_MAC'] });

  winCount = 2;
  await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-antigravity-desktop');
  assert.deepEqual(queriedOwners, { in: ['AG_MAC', 'AUTO'] });

  InboxWorkerStatusService.resetForTesting();
  await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-antigravity-desktop');
  assert.deepEqual(queriedOwners, { in: ['AG_MAC', 'AUTO', 'AG'] });
});

test('Antigravity task bridge provisioning includes recent subthread comments when present', async () => {
  InboxWorkerStatusService.resetForTesting();
  const commentCreatedAt = new Date('2026-10-25T11:00:00.000Z');
  const job = {
    id: 'ag-job-2',
    reportId: 112,
    branchName: 'task/mos-bug-112-comments',
    sourceVersion: 'source-v3',
    planVersion: 'plan-v3',
    ideProvisioningRequestId: 'ag-req-2',
    progressLabel: null,
    report: {
      id: 112,
      requestType: 'BUG',
      title: 'Customer note crash',
      comments: [
        {
          id: 513,
          body: 'Modal không hiện ra, kiểm tra lại dữ liệu note cũ',
          authorType: 'STAFF',
          createdAt: commentCreatedAt,
          author: { displayName: 'Danny Do' },
        },
      ],
    },
  };
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async () => job,
          updateMany: async () => ({ count: 1 }),
        },
      },
    },
  };
  const claimed = await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'antigravity-worker');
  assert.deepEqual(claimed?.recentComments, [
    {
      id: 513,
      authorName: 'Danny Do',
      content: 'Modal không hiện ra, kiểm tra lại dữ liệu note cũ',
      createdAt: commentCreatedAt.toISOString(),
    },
  ]);
});

test('claimAgTaskProvisioning filters terminal reports in where and marks orphan jobs STALE', async () => {
  InboxWorkerStatusService.resetForTesting();
  let capturedWhere: Record<string, unknown> | undefined;
  let updatedWhere: Record<string, unknown> | undefined;
  let updatedData: Record<string, unknown> | undefined;

  const orphanJob = {
    id: 'orphan-job-267',
    reportId: 267,
    branchName: 'codex/inbox/mos-feat-267-483f4498',
    sourceVersion: 'source-v1',
    planVersion: 'plan-v1',
    ideProvisioningRequestId: 'req-orphan-267',
    progressLabel: null,
    report: {
      id: 267,
      requestType: 'FEATURE',
      title: 'Orphan job test',
      implementationActiveJobId: 'newer-active-job-267',
      comments: [],
    },
  };

  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findFirst: async (args: { where: Record<string, unknown> }) => {
            capturedWhere = args.where;
            return orphanJob;
          },
          updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
            updatedWhere = args.where;
            updatedData = args.data;
            return { count: 1 };
          },
        },
      },
    },
  };

  const claimed = await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-win-ag');
  assert.equal(claimed, null);
  assert.deepEqual(capturedWhere?.report, {
    status: { notIn: ['CLOSED', 'FIXED', 'REJECTED', 'DUPLICATE'] },
    implementationActiveJobId: { not: null },
  });
  assert.deepEqual(updatedWhere, { id: 'orphan-job-267', status: 'PENDING' });
  assert.equal(updatedData?.status, 'STALE');
  assert.equal(updatedData?.failureCode, 'IDE_ORPHAN_JOB_STALE');
});

test('approveImplementation is idempotent and creates only one IMPLEMENTATION_APPROVED audit for same source version', async () => {
  let auditsCreated = 0;
  let updatesCount = 0;
  const mockReport = {
    id: 28,
    requestType: 'BUG',
    title: 'Idempotency test for code approval',
    description: 'Prevent duplicate IMPLEMENTATION_APPROVED audit.',
    status: 'APPROVED',
    priority: 'P1',
    clarificationStatus: 'READY',
    clarificationSummary: 'Scope is ready.',
    businessContext: 'Do not allow duplicate approval audits.',
    triageNote: null,
    sourcePath: '/dashboard/bug-reports',
    implementationApprovedAt: null as Date | null,
    implementationApprovalSourceVersion: null as string | null,
    implementationActiveJobId: null,
    comments: [],
    inboxPlanJobs: [],
  };

  const fastify = {
    prisma: {
      crm: {
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) => {
          return callback({
            $queryRaw: async () => [],
            crmBugReport: {
              findUnique: async () => mockReport,
              update: async (args: {
                data: { implementationApprovedAt: Date; implementationApprovalSourceVersion: string };
              }) => {
                updatesCount++;
                mockReport.implementationApprovedAt = args.data.implementationApprovedAt;
                mockReport.implementationApprovalSourceVersion = args.data.implementationApprovalSourceVersion;
                return mockReport;
              },
            },
            crmBugReportAudit: {
              findFirst: async () => null,
              create: async (args: { data: { action: string } }) => {
                if (args.data.action === 'IMPLEMENTATION_APPROVED') {
                  auditsCreated++;
                }
                return {};
              },
            },
            crmInboxImplementationJob: {
              findFirst: async () => null,
            },
          });
        },
        crmBugReport: {
          findUnique: async () => mockReport,
        },
        crmInboxImplementationJob: {
          findFirst: async () => null,
          create: async () => ({ id: 'job-1' }),
        },
      },
    },
  };

  // First approval call
  const firstResult = await InboxImplementationService.approve(fastify as never, 28, 1, undefined, 'AG');
  assert.equal(auditsCreated, 1);
  assert.equal(updatesCount, 1);
  assert.equal(firstResult.planRequested, true);

  // Second repeated approval call with the exact same source version
  const secondResult = await InboxImplementationService.approve(fastify as never, 28, 1, undefined, 'AG');
  assert.equal(auditsCreated, 1, 'Should not create a second audit record');
  assert.equal(updatesCount, 1, 'Should not update the report again');
  assert.equal(secondResult.implementationQueued, true);
});

test('resolveInboxReleaseUrl prioritizes explicit feature URL and ignores bug-reports path', () => {
  const url = resolveInboxReleaseUrl({
    explicitUrl: 'https://lab.masteros.app/dashboard/customers?tab=history',
    report: { id: 1, title: 'Test', sourcePath: '/dashboard/bug-reports' },
  });
  assert.equal(url, 'https://lab.masteros.app/dashboard/customers?tab=history');

  // Should ignore if explicitUrl is just bug-reports or inbox
  const ignoredUrl = resolveInboxReleaseUrl({
    explicitUrl: 'https://lab.masteros.app/dashboard/bug-reports',
    report: { id: 1, title: 'Fix bug on customers', sourcePath: '/dashboard/customers' },
  });
  assert.equal(ignoredUrl, 'https://lab.masteros.app/dashboard/customers');
});

test('resolveInboxReleaseUrl extracts route from title like Ticket 30 Game BK', () => {
  const url = resolveInboxReleaseUrl({
    report: {
      id: 30,
      title:
        'Bỏ mục sidebar trái ‘Game BK’, giữ mục ‘Báo Cáo BK’. Giữ nguyên tab Game BK bên trong BK Leaderboard và URL /dashboard/bk?tab=game.',
      sourcePath: '/dashboard/bug-reports',
    },
    changedFiles: ['apps/web/config/sidebar.config.tsx'],
  });
  assert.equal(url, 'https://lab.masteros.app/dashboard/bk?tab=game');
});

test('resolveInboxReleaseUrl uses report sourcePath when valid feature page', () => {
  const url = resolveInboxReleaseUrl({
    report: {
      id: 34,
      title: 'em không đổi lịch đặt sẵn được ở trên này',
      sourcePath: '/dashboard/loca',
    },
    changedFiles: ['apps/api/src/modules/customers/routes/booking.routes.ts'],
  });
  assert.equal(url, 'https://lab.masteros.app/dashboard/loca');
});

test('resolveInboxReleaseUrl infers dashboard module from changed web files', () => {
  const url = resolveInboxReleaseUrl({
    report: {
      id: 26,
      title: 'Yêu cầu chỉnh sửa: Hồ sơ nhân sự vai trò Telesales Executive',
      sourcePath: '/dashboard/bug-reports',
    },
    changedFiles: ['apps/web/app/dashboard/staff/page.tsx', 'apps/api/src/modules/staff/routes.ts'],
  });
  assert.equal(url, 'https://lab.masteros.app/dashboard/staff');
});

test('resolveInboxReleaseUrl returns null for pure backend changes with no web UI', () => {
  const url = resolveInboxReleaseUrl({
    report: {
      id: 24,
      title: 'Tách luồng deploy theo phạm vi thay đổi',
      sourcePath: '/dashboard/bug-reports',
    },
    changedFiles: ['apps/api/src/modules/bug-reports/deploy-lane.ts'],
  });
  assert.equal(url, null);
});

test('extractModelTierFromLabel and stripModelTierMarker round-trip model tier markers cleanly', () => {
  const raw = 'Chờ Antigravity tạo task/worktree [model:hydrogen]';
  assert.equal(extractModelTierFromLabel(raw), 'hydrogen');
  assert.equal(stripModelTierMarker(raw), 'Chờ Antigravity tạo task/worktree');
  assert.equal(
    extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:orchestrator_neon]'),
    'orchestrator_neon'
  );
  assert.equal(
    extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:orchestrator_carbon]'),
    'orchestrator_carbon'
  );
  assert.equal(
    extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:orchestrator_argon]'),
    'orchestrator_argon'
  );
  assert.equal(extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:flash]'), 'flash');
  // Legacy markers remain safely readable
  assert.equal(extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:flash_lite]'), 'flash');
  assert.equal(extractModelTierFromLabel('Chờ Antigravity tạo task/worktree [model:pro]'), 'orchestrator_argon');
  assert.equal(extractModelTierFromLabel('Chờ Antigravity tạo task/worktree'), undefined);
});

test('claimAgTaskProvisioning prioritizes fresh jobs (attemptCount asc) and respects PENDING defer cooldown', async () => {
  InboxWorkerStatusService.resetForTesting();
  const captured: {
    findArgs: { where?: { OR?: unknown }; orderBy?: unknown } | null;
  } = { findArgs: null };
  const fastify = {
    prisma: {
      crm: {
        crmConfig: { findMany: async () => [], upsert: async () => ({}) },
        crmInboxImplementationJob: {
          count: async () => 0,
          findFirst: async (args: { where?: { OR?: unknown }; orderBy?: unknown }) => {
            captured.findArgs = args;
            return null;
          },
        },
      },
    },
  };

  await InboxImplementationService.claimAgTaskProvisioning(fastify as never, 'danny-codex-desktop');
  assert.deepEqual(captured.findArgs?.orderBy, [{ ideProvisioningAttemptCount: 'asc' }, { createdAt: 'asc' }]);
  const orFilters = captured.findArgs?.where?.OR as Array<Record<string, unknown>> | undefined;
  assert.equal(Array.isArray(orFilters), true);
  assert.equal(orFilters?.[0]?.ideProvisioningState, 'PENDING');
  assert.equal(Array.isArray(orFilters?.[0]?.OR), true);
});

test('deferIdeTaskProvisioning sets exponential cooldown backoff and preserves Mac AG + model tag', async () => {
  const captured: { updateData: Record<string, unknown> | null } = { updateData: null };
  const before = Date.now();
  const fastify = {
    prisma: {
      crm: {
        crmInboxImplementationJob: {
          findUnique: async () => ({
            ideProvisioningAttemptCount: 2,
            executionOwner: 'AG_MAC',
            progressLabel: 'Mac AG đang tạo handoff cục bộ. [model:hydrogen]',
          }),
          updateMany: async (args: { data: Record<string, unknown> }) => {
            captured.updateData = args.data;
            return { count: 1 };
          },
        },
      },
    },
  };

  const outcome = await InboxImplementationService.deferIdeTaskProvisioning(
    fastify as never,
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    'AGENTAPI_UNAVAILABLE'
  );
  assert.equal(outcome, 'DEFERRED');
  assert.equal(captured.updateData?.ideProvisioningState, 'PENDING');
  assert.equal(captured.updateData?.progressLabel, 'Chờ Mac AG tạo handoff cục bộ. [model:hydrogen]');
  const retryAt = captured.updateData?.ideProvisioningLeaseExpiresAt as Date;
  assert.ok(retryAt instanceof Date);
  const deltaMs = retryAt.getTime() - before;
  assert.ok(deltaMs >= 115_000 && deltaMs <= 125_000, `Expected ~120s backoff for attempt 2, got ${deltaMs}ms`);
});

test('commit and deploy checkpoints succeed when STAFF comments arrive after Gate 1 approval, while core scope edits still fail', async () => {
  const approvedAt = new Date('2026-11-21T09:58:18.000Z');
  const preApprovalComment = {
    id: 873,
    body: 'Initial CVL tip clarification.',
    createdAt: new Date('2026-11-21T09:50:00.000Z'),
  };
  const basePreApproval = source({
    status: 'APPROVED',
    implementationApprovedAt: approvedAt,
    comments: [preApprovalComment],
  });
  const approvedVersion = inboxImplementationSourceVersion(basePreApproval);
  const readyWithPostComments = source({
    status: 'APPROVED',
    implementationApprovedAt: approvedAt,
    implementationApprovalSourceVersion: approvedVersion,
    implementationActiveJobId: 'ag-drift-job',
    comments: [
      { id: 877, body: 'Post-approval thread reply #2', createdAt: new Date('2026-11-21T10:48:52.000Z') },
      { id: 874, body: 'Same-second reply after Gate 1 approval', createdAt: approvedAt },
      preApprovalComment,
    ],
    inboxPlanJobs: [
      {
        id: 'plan-drift-1',
        status: 'COMPLETED',
        resultAction: 'POST_PLAN',
        sourceVersion: approvedVersion,
        planVersion: 'v1:plan-drift',
      },
    ],
  });

  // Raw Gate 1 execution check still sees comment drift, whereas checkpoint gate resolves cleanly.
  assert.equal(isInboxImplementationExecutionEligible(readyWithPostComments).eligible, false);
  const checkpointGate = resolveInboxImplementationCheckpointGate(readyWithPostComments);
  assert.equal(checkpointGate.eligible, true);
  assert.equal(checkpointGate.sourceVersion, approvedVersion);

  const coreChanged = { ...readyWithPostComments, description: 'Changed ticket scope after approval.' };
  assert.equal(resolveInboxImplementationCheckpointGate(coreChanged).eligible, false);

  const reopenedAfterDefer = {
    ...readyWithPostComments,
    triageNote: 'Mở lại ticket sau thời gian tạm hoãn',
  };
  assert.equal(resolveInboxImplementationCheckpointGate(reopenedAfterDefer).eligible, true);
  assert.equal(
    resolveInboxImplementationCheckpointGate({ ...reopenedAfterDefer, description: 'Altered scope.' }).eligible,
    false
  );

  const agJob = {
    id: 'ag-drift-job',
    reportId: 16,
    executionOwner: 'AG',
    status: 'AWAITING_COMMIT_REVIEW',
    sourceVersion: approvedVersion,
    planVersion: 'v1:plan-drift',
    commitSha: null as string | null,
    changedFilesJson: JSON.stringify(['apps/api/src/modules/kpi/routes/cv-tip.routes.ts']),
    testsJson: JSON.stringify([{ command: 'pnpm verify:quick', status: 'PASSED' }]),
    updatedAt: new Date('2026-11-21T11:00:00.000Z'),
  };
  const updates: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmBugReport: { findUnique: async () => readyWithPostComments },
        crmInboxImplementationJob: {
          findFirst: async ({ where }: { where: { sourceVersion?: string; status?: string } }) =>
            where.sourceVersion === agJob.sourceVersion && where.status === agJob.status ? agJob : null,
          findUnique: async () => agJob,
        },
        crmBugReportComment: { findMany: async () => [] },
        $transaction: async (callback: (tx: unknown) => Promise<boolean>) =>
          callback({
            $queryRaw: async () => [],
            crmInboxImplementationJob: {
              findUnique: async () => agJob,
              updateMany: async (input: { data: Record<string, unknown> }) => {
                updates.push(input.data);
                return { count: 1 };
              },
            },
            crmBugReportAudit: { findFirst: async () => null, create: async () => ({ id: 1 }) },
            crmBugReport: { update: async () => ({}), updateMany: async () => ({ count: 1 }) },
          }),
      },
    },
  };

  assert.equal(await InboxImplementationService.approveCommit(fastify as never, 16, 1), true);
  agJob.status = 'AWAITING_DEPLOY_REVIEW';
  agJob.commitSha = 'a'.repeat(40);
  assert.equal(await InboxImplementationService.approveDeploy(fastify as never, 16, 1), true);
  assert.equal(updates[0]?.executionPhase, 'IDE_COMMIT_HANDOFF');
  assert.equal(updates[1]?.executionPhase, 'DEPLOY_APPROVED');
});
