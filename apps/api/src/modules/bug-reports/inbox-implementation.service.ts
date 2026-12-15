import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FastifyInstance } from 'fastify';
import {
  classifyAgNodeFromProvisionerId,
  formatBugReportKey,
  getExecutionOwnerDisplayName,
  isAgExecutionOwner,
  isSupportedImplementationOwner,
  type InboxImplementationTestResult,
  type InboxImplementationWorkerJob,
  type InboxImplementationWorkerResult,
  type InboxIdeTaskProvisioningRequest,
  type RecordInboxIdeCommitReceiptRequest,
  type RecordInboxIdeImplementationReceiptRequest,
  type ReleaseBugReportImplementationRequest,
  type ReviewBugReportImplementationAcceptanceRequest,
  type RequestBugReportImplementationChangesRequest,
  type RequestBugReportPlanChangesRequest,
  type BugReportPlanReviewCandidate,
  type InboxIdeReleaseToken,
  type InboxImplementationExecutionOwner,
  type InboxImplementationModelTier,
  removeVietnameseTones,
} from '@mos-lab/shared';
import { inboxImplementationSourceVersion } from './inbox-implementation-version.js';
import { InboxPlanService } from './inbox-plan.service.js';
import { InboxWorkerStatusService, MAX_CODING_SLOTS_PER_NODE } from './inbox-worker-status.service.js';
import { ExperienceJournalService } from '../experience-journal/experience-journal.service.js';
import { Prisma } from '../../generated/crm-client/index.js';
import { makeReleaseManifest, readReleaseManifest, matchesReleaseManifest } from './inbox-release-manifest.js';
import { cleanReleaseUrl } from './bug-report.service.js';

const LEASE_MS = 12 * 60 * 1000;
const IDE_PROVISIONING_LEASE_MS = 2 * 60 * 1000;
const RETRY_LIMIT = 3;
const CLI_ARGUMENTS_RECOVERY_ATTEMPT = 'CLI_ARGUMENTS_RECOVERED';
const CLI_PROCESS_RECOVERY_ATTEMPT = 'CLI_PROCESS_RECOVERED';
const JOB_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REVIEW_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const FAILURE_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const IMPLEMENTATION_CHECKPOINT_LIMIT = 1;
// A separate, explicit Danny action is required for every retry. The cap keeps
// terminal failures reviewable without turning the worker into an auto-loop.
const MAX_DANNY_RETRY_SEQUENCE = 2;
const WORKER_RECOVERY_RETRY_FAILURE_CODES = new Set(['CODEX_EXEC_EXIT_1']);
const SCHEMA_RECOVERY_RETRY_FAILURE_CODES = new Set(['CODEX_EXEC_EXIT_1']);
const QUALITY_GATE_RECOVERY_RETRY_FAILURE_CODES = new Set(['QUALITY_GATE_FAILED']);
const BUILD_LOCK_RECOVERY_RETRY_FAILURE_CODES = new Set(['QUALITY_GATE_FAILED']);
const SCHEMA_RECOVERY_DIAGNOSTIC_ACTION = 'WORKER_READONLY_DIAGNOSTIC_PASSED';
const SCHEMA_RECOVERY_ROOT_CAUSE = 'STRICT_RESPONSE_SCHEMA_REQUIRED_FIELDS';
const QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION = 'WORKER_VISUAL_QA_SELF_CHECK';
const QUALITY_GATE_RECOVERY_ROOT_CAUSE = 'SANDBOX_PORT_BINDING';
const LEGACY_GAME_BK_PRIVATE_QA_FAILURE_CODE = 'PRIVATE_QA_MANAGER_ASSERTION_FAILED';
const LEGACY_GAME_BK_PRIVATE_QA_ROOT_CAUSE = 'LEGACY_GAME_BK_PRIVATE_QA_MANAGER_ASSERTION_FAILED';
const LEGACY_GAME_BK_PRIVATE_QA_COMMAND =
  'Worker-owned Playwright Game BK visual QA at /dashboard/bk?tab=game (private synthetic manager and participant sessions)';
type QualityGateRecoveryRootCause =
  typeof QUALITY_GATE_RECOVERY_ROOT_CAUSE | typeof LEGACY_GAME_BK_PRIVATE_QA_ROOT_CAUSE;
const LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE = 4;
const execFileAsync = promisify(execFile);

const ALL_IMPLEMENTATION_OWNERS = ['AG_WIN', 'AG_MAC', 'AG', 'IDE', 'AUTO'] as const;

function resolveRetryExecutionOwner(owner?: string | null): InboxImplementationExecutionOwner {
  if (owner === 'AG_WIN' || owner === 'AG_MAC' || owner === 'AUTO') {
    return owner;
  }
  return 'AG_WIN';
}

export function canRetryInboxImplementation(source: { status: string; retrySequence: number }): boolean {
  return source.status === 'FAILED' && source.retrySequence < MAX_DANNY_RETRY_SEQUENCE;
}

const IMPLEMENTATION_PROGRESS_LABELS = {
  CODEX_STARTED: 'Codex đang phân tích và triển khai trong worktree riêng.',
  CODEX_EVENT: 'Codex đang tiếp tục xử lý code/test.',
  FILES_CHANGED: 'Đã có thay đổi mã nguồn trong worktree; Codex đang tiếp tục.',
  NO_PROGRESS_WARNING: 'Chưa có bằng chứng tiến triển mới trong 10 phút.',
  CHECKPOINT_CONTINUING: 'Đã lưu checkpoint an toàn; Codex tiếp tục chặng kế tiếp.',
} as const;

type ImplementationProgressPhase = keyof typeof IMPLEMENTATION_PROGRESS_LABELS;

const clean = (value: unknown, limit: number) =>
  Array.from(String(value ?? ''))
    .filter((character) => {
      const code = character.charCodeAt(0);
      return !(code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31));
    })
    .join('')
    .trim()
    .slice(0, limit);

type GateSource = {
  id: number;
  requestType: string;
  title: string;
  description: string;
  status: string;
  priority: string | null;
  clarificationStatus: string;
  clarificationSummary: string | null;
  businessContext: string | null;
  triageNote: string | null;
  sourcePath: string;
  implementationApprovedAt: Date | null;
  implementationApprovalSourceVersion: string | null;
  implementationActiveJobId: string | null;
  comments: Array<{ id: number; body: string }>;
  inboxPlanJobs: Array<{
    id: string;
    status: string;
    resultAction: string | null;
    sourceVersion: string | null;
    planVersion: string | null;
  }>;
};

type CurrentPlan = { id: string; sourceVersion: string; planVersion: string };

export class InboxImplementationError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
    readonly code = 'INBOX_IMPLEMENTATION_ERROR'
  ) {
    super(message);
  }
}

function implementationProgressPhase(value: unknown): ImplementationProgressPhase {
  const phase = clean(value, 32) as ImplementationProgressPhase;
  if (!(phase in IMPLEMENTATION_PROGRESS_LABELS)) {
    throw new InboxImplementationError('Pha tiến triển implementation không hợp lệ.', 422, 'INVALID_PROGRESS_PHASE');
  }
  return phase;
}

export function isInboxImplementationBaseEligible(
  source: Pick<GateSource, 'status' | 'priority' | 'clarificationStatus'>
): boolean {
  return source.status === 'APPROVED' && source.clarificationStatus === 'READY' && Boolean(source.priority);
}

export function inboxImplementationCurrentPlan(source: GateSource, sourceVersion: string): CurrentPlan | null {
  // A priority controls queue order, not the code/test scope. Reuse the native
  // plan created while the requirement was clarified, rather than making a
  // duplicate plan after Danny assigns a priority.
  const priorityNeutralSourceVersion = inboxImplementationSourceVersion({ ...source, priority: null });
  const candidate = source.inboxPlanJobs.find(
    (job) =>
      job.status === 'COMPLETED' &&
      job.resultAction === 'POST_PLAN' &&
      (job.sourceVersion === sourceVersion || job.sourceVersion === priorityNeutralSourceVersion) &&
      Boolean(job.planVersion)
  );
  return candidate?.planVersion && candidate.sourceVersion
    ? { id: candidate.id, sourceVersion: candidate.sourceVersion, planVersion: candidate.planVersion }
    : null;
}

export function inboxPlanReviewCandidate(source: GateSource): BugReportPlanReviewCandidate | null {
  if (!isInboxImplementationBaseEligible(source) || source.implementationApprovedAt || source.implementationActiveJobId)
    return null;
  const plan = inboxImplementationCurrentPlan(source, inboxImplementationSourceVersion(source));
  return plan ? { planJobId: plan.id, sourceVersion: plan.sourceVersion, planVersion: plan.planVersion } : null;
}

export function isInboxImplementationEligible(source: GateSource): {
  sourceVersion: string;
  plan: CurrentPlan | null;
  approved: boolean;
  eligible: boolean;
} {
  const sourceVersion = inboxImplementationSourceVersion(source);
  const plan = inboxImplementationCurrentPlan(source, sourceVersion);
  const approved = Boolean(
    source.implementationApprovedAt && source.implementationApprovalSourceVersion === sourceVersion
  );
  return {
    sourceVersion,
    plan,
    approved,
    eligible: isInboxImplementationBaseEligible(source) && approved && Boolean(plan),
  };
}

/**
 * A retry of a job that already reached `start` keeps the ticket IN_PROGRESS.
 * It still requires the exact recorded approval and native plan, but must not
 * be mistaken for a new approval gate.
 */
export function isInboxImplementationExecutionEligible(source: GateSource): {
  sourceVersion: string;
  plan: CurrentPlan | null;
  approved: boolean;
  eligible: boolean;
} {
  const sourceVersion = inboxImplementationSourceVersion(source);
  const plan = inboxImplementationCurrentPlan(source, sourceVersion);
  const approved = Boolean(
    source.implementationApprovedAt && source.implementationApprovalSourceVersion === sourceVersion
  );
  return {
    sourceVersion,
    plan,
    approved,
    eligible:
      ['APPROVED', 'IN_PROGRESS'].includes(source.status) &&
      source.clarificationStatus === 'READY' &&
      Boolean(source.priority) &&
      approved &&
      Boolean(plan),
  };
}

/**
 * This does not relax the normal retry cap. It identifies the one exceptional
 * retry that Danny may explicitly authorize after repairing known Worker/Codex
 * infrastructure. The resulting sequence is 3, so it cannot repeat.
 */
export function canAuthorizeWorkerRecoveryRetry(source: {
  status: string;
  retrySequence: number;
  failureCode: string | null;
}): boolean {
  return (
    source.status === 'FAILED' &&
    source.retrySequence === MAX_DANNY_RETRY_SEQUENCE &&
    Boolean(source.failureCode && WORKER_RECOVERY_RETRY_FAILURE_CODES.has(source.failureCode))
  );
}

/**
 * The schema-recovery path is distinct from the ordinary and Worker recovery
 * budgets. It requires a verified read-only diagnostic for this exact failed
 * job, and can only create sequence four once.
 */
export function canAuthorizeSchemaRecoveryRetry(
  source: { id: string; status: string; retrySequence: number; failureCode: string | null },
  diagnostic: { action: string; afterJson: string | null } | null | undefined
): boolean {
  if (
    source.status !== 'FAILED' ||
    source.retrySequence !== MAX_DANNY_RETRY_SEQUENCE + 1 ||
    !source.failureCode ||
    !SCHEMA_RECOVERY_RETRY_FAILURE_CODES.has(source.failureCode) ||
    diagnostic?.action !== SCHEMA_RECOVERY_DIAGNOSTIC_ACTION
  ) {
    return false;
  }
  try {
    const evidence = JSON.parse(diagnostic.afterJson || '{}') as { jobId?: unknown; rootCause?: unknown };
    return evidence.jobId === source.id && evidence.rootCause === SCHEMA_RECOVERY_ROOT_CAUSE;
  } catch {
    return false;
  }
}

function qualityGateRecoveryRootCause(testsJson: string | null | undefined): QualityGateRecoveryRootCause | null {
  try {
    const tests = JSON.parse(testsJson || '[]') as Array<{
      status?: unknown;
      failureCode?: unknown;
      command?: unknown;
    }>;
    if (!Array.isArray(tests)) return null;
    if (tests.some((test) => test?.status === 'FAILED' && test.failureCode === QUALITY_GATE_RECOVERY_ROOT_CAUSE)) {
      return QUALITY_GATE_RECOVERY_ROOT_CAUSE;
    }
    const failedTests = tests.filter((test) => test?.status === 'FAILED');
    return failedTests.length === 1 &&
      failedTests[0]?.failureCode === LEGACY_GAME_BK_PRIVATE_QA_FAILURE_CODE &&
      failedTests[0]?.command === LEGACY_GAME_BK_PRIVATE_QA_COMMAND
      ? LEGACY_GAME_BK_PRIVATE_QA_ROOT_CAUSE
      : null;
  } catch {
    return null;
  }
}

function qualityGateRecoveryRootCauseForRetrySequence(
  retrySequence: number,
  testsJson: string | null | undefined
): QualityGateRecoveryRootCause | null {
  const rootCause = qualityGateRecoveryRootCause(testsJson);
  if (rootCause === QUALITY_GATE_RECOVERY_ROOT_CAUSE && retrySequence === MAX_DANNY_RETRY_SEQUENCE) {
    return rootCause;
  }
  if (
    rootCause === LEGACY_GAME_BK_PRIVATE_QA_ROOT_CAUSE &&
    retrySequence === LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE
  ) {
    return rootCause;
  }
  return null;
}

/**
 * This is an exceptional, single recovery for the exact Game BK private
 * manager visual-QA failure. It does not reopen the general retry budget: the
 * trusted worker must first prove that its private harness can start Next and
 * run both synthetic role contexts for this same terminal job.
 */
export function canAuthorizeQualityGateRecoveryRetry(
  source: {
    id: string;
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
    !source.failureCode ||
    !QUALITY_GATE_RECOVERY_RETRY_FAILURE_CODES.has(source.failureCode) ||
    !rootCause ||
    diagnostic?.action !== QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION
  ) {
    return false;
  }
  try {
    const evidence = JSON.parse(diagnostic.afterJson || '{}') as {
      jobId?: unknown;
      rootCause?: unknown;
      selfCheck?: unknown;
    };
    return evidence.jobId === source.id && evidence.rootCause === rootCause && evidence.selfCheck === 'PASSED';
  } catch {
    return false;
  }
}

/**
 * A one-time, named recovery for a verified Next build-directory lock. This
 * sits after the quality-gate recovery and deliberately requires the exact
 * recorded failure text, so a generic QUALITY_GATE_FAILED result cannot open
 * another retry loop.
 */
export function canAuthorizeBuildLockRecoveryRetry(source: {
  status: string;
  retrySequence: number;
  failureCode: string | null;
  testsJson?: string | null;
}): boolean {
  const failureEvidence = String(source.testsJson ?? '');
  return (
    source.status === 'FAILED' &&
    source.retrySequence === MAX_DANNY_RETRY_SEQUENCE + 3 &&
    Boolean(source.failureCode && BUILD_LOCK_RECOVERY_RETRY_FAILURE_CODES.has(source.failureCode)) &&
    /private build-directory lock|another next build process is already running|WEB_BUILD_ALREADY_RUNNING/i.test(
      failureEvidence
    )
  );
}

function parseOptionalTimestampMs(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Validates commit/deploy/release checkpoints for an already-approved implementation job.
 * Post-approval STAFF comments (e.g. live replies synced from mOS Chat while AG/Worker
 * is coding or awaiting Gate 2/3) must not trap an active approved job in a 409 deadlock
 * as long as base eligibility, approval binding, and pre-approval ticket scope still match.
 */
export function resolveInboxImplementationCheckpointGate(source: GateSource) {
  const gate = isInboxImplementationExecutionEligible(source);
  if (gate.eligible && gate.plan) return gate;

  if (
    !isInboxImplementationBaseEligible(source) ||
    !source.implementationApprovedAt ||
    !source.implementationApprovalSourceVersion ||
    !source.implementationActiveJobId
  ) {
    return gate;
  }

  const approvedMs = parseOptionalTimestampMs(source.implementationApprovedAt);
  const approvedVersion = source.implementationApprovalSourceVersion;
  const comments = (source.comments ?? []) as Array<{ id: number; body: string; createdAt?: Date | string | null }>;
  const preApprovalComments = comments.filter((comment) => {
    const commentMs = parseOptionalTimestampMs(comment.createdAt);
    return commentMs === null || approvedMs === null || commentMs <= approvedMs;
  });

  const candidates: Array<typeof comments> = [preApprovalComments];
  // CRM DATETIME(0) stores second precision; comments created later in the same second as
  // Gate 1 approval sit at the head of newest-first comments, so trim matching-second entries.
  if (approvedMs !== null) {
    for (let i = 0; i < preApprovalComments.length; i += 1) {
      if (parseOptionalTimestampMs(preApprovalComments[i]?.createdAt) !== approvedMs) break;
      candidates.push(preApprovalComments.slice(i + 1));
    }
  }

  const baseTriageNote = source.triageNote ?? null;
  const triageCandidates: Array<string | null> =
    baseTriageNote === 'Mở lại ticket sau thời gian tạm hoãn' ? [baseTriageNote, null] : [baseTriageNote];

  for (const triageNote of triageCandidates) {
    for (const subset of candidates) {
      const candidateVersion = inboxImplementationSourceVersion({
        ...source,
        triageNote,
        comments: subset,
      });
      if (candidateVersion === approvedVersion) {
        const plan = inboxImplementationCurrentPlan(source, approvedVersion);
        if (plan) {
          return {
            ...gate,
            eligible: true,
            sourceVersion: approvedVersion,
            plan,
          };
        }
      }
    }
  }
  return gate;
}

function isCurrentExecution(source: GateSource, sourceVersion: string, planVersion: string): boolean {
  const gate = resolveInboxImplementationCheckpointGate(source);
  return gate.eligible && gate.sourceVersion === sourceVersion && gate.plan?.planVersion === planVersion;
}

function safeBranchName(ticketKey: string, id: string): string {
  return `codex/inbox/${ticketKey.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${id.slice(0, 8)}`.slice(0, 160);
}

export function normalizeInboxModelTier(value: unknown): InboxImplementationModelTier | undefined {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  if (
    normalized === 'hydrogen' ||
    normalized === 'orchestrator_neon' ||
    normalized === 'orchestrator_carbon' ||
    normalized === 'orchestrator_argon' ||
    normalized === 'flash'
  ) {
    return normalized;
  }
  // Backward-compatible mapping for historical approvals/labels
  if (normalized === 'pro') return 'orchestrator_argon';
  if (normalized === 'flash_lite') return 'flash';
  return undefined;
}

const MODEL_TIER_LABEL_PATTERN =
  /\[model:(hydrogen|orchestrator_neon|orchestrator_carbon|orchestrator_argon|flash|flash_lite|pro)\]/i;
const MODEL_TIER_LABEL_STRIP_PATTERN =
  /\s*\[model:(?:hydrogen|orchestrator_neon|orchestrator_carbon|orchestrator_argon|flash|flash_lite|pro)\]/gi;

export function extractModelTierFromLabel(label: string | null | undefined): InboxImplementationModelTier | undefined {
  if (!label) return undefined;
  const match = label.match(MODEL_TIER_LABEL_PATTERN);
  return match ? normalizeInboxModelTier(match[1]) : undefined;
}

export function stripModelTierMarker(label: string | null | undefined): string | null {
  if (!label) return null;
  const stripped = label.replace(MODEL_TIER_LABEL_STRIP_PATTERN, '').trim();
  return stripped || null;
}

function snapshot(source: GateSource, extra?: Record<string, unknown>) {
  return JSON.stringify({
    status: source.status,
    priority: source.priority,
    clarificationStatus: source.clarificationStatus,
    implementationApprovedAt: source.implementationApprovedAt,
    implementationApprovalSourceVersion: source.implementationApprovalSourceVersion,
    implementationActiveJobId: source.implementationActiveJobId,
    ...(extra || {}),
  });
}

export function implementationReportInclude() {
  return {
    comments: { where: { authorType: 'STAFF' }, orderBy: { createdAt: 'desc' as const }, take: 8 },
    inboxPlanJobs: { orderBy: { createdAt: 'desc' as const }, take: 12 },
  };
}

async function releaseApprovalSnapshot(
  tx: Prisma.TransactionClient,
  report: GateSource,
  job: {
    id: string;
    reportId: number;
    sourceVersion: string;
    planVersion: string;
    changedFilesJson: string | null;
    testsJson: string | null;
    failureCode: string | null;
    commitSha: string | null;
  }
) {
  const audit = await tx.crmBugReportAudit.findFirst({
    where: { reportId: report.id, action: 'AGENT_IMPLEMENTATION_REVIEW_READY', afterJson: { contains: job.id } },
    orderBy: { id: 'desc' },
  });
  const manifest = readReleaseManifest(audit?.afterJson || null);
  const tests = qualityTestsForCheckpointApproval(job.testsJson, job.failureCode);
  return JSON.stringify({
    ...JSON.parse(snapshot(report)),
    ...(manifest && matchesReleaseManifest(manifest, job, tests)
      ? {
          releaseApproval: {
            jobId: job.id,
            manifestDigest: manifest.digest,
            commitSha: job.commitSha,
            sourceVersion: job.sourceVersion,
            planVersion: job.planVersion,
            reviewAuditId: audit!.id,
          },
        }
      : {}),
  });
}

function normalizeTests(value: unknown): InboxImplementationTestResult[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 8)
    .map((entry): InboxImplementationTestResult | null => {
      let item: Partial<InboxImplementationTestResult>;
      if (typeof entry === 'string') {
        const isFailed = /\bfailed\b/i.test(entry);
        const isSuperseded = /\bsuperseded\b/i.test(entry);
        const isNotRun = /\bnot_run\b/i.test(entry);
        const status = isFailed ? 'FAILED' : isSuperseded ? 'SUPERSEDED' : isNotRun ? 'NOT_RUN' : 'PASSED';
        item = {
          command: entry.replace(/\s*(passed|failed|not_run|superseded)\s*$/i, '').trim() || entry,
          status,
        };
      } else if (entry && typeof entry === 'object') {
        item = entry as Partial<InboxImplementationTestResult>;
      } else {
        item = {};
      }
      const command = redactCommand(item.command);
      const status = item.status;
      if (!command || !['PASSED', 'FAILED', 'NOT_RUN', 'SUPERSEDED'].includes(status || '')) return null;
      const failureCode =
        clean(item.failureCode, 80)
          .replace(/[^A-Z0-9_]/gi, '_')
          .slice(0, 80) || null;
      const failureSummary = redactFailureSummary(item.failureSummary);
      const supersededBy = redactCommand(item.supersededBy);
      return {
        command,
        status: status as InboxImplementationTestResult['status'],
        ...(status === 'FAILED'
          ? {
              failureCode,
              failureSummary:
                failureSummary || 'Worker báo lệnh này không đạt nhưng chưa cung cấp tóm tắt lỗi an toàn.',
            }
          : status === 'SUPERSEDED'
            ? {
                failureCode: failureCode || 'SUPERSEDED_DIAGNOSTIC',
                failureSummary:
                  failureSummary || 'Phép đo chẩn đoán này đã được thay thế bằng một phép đo đã hiệu chỉnh.',
                supersededBy: supersededBy || null,
              }
            : {}),
      };
    })
    .filter((item): item is InboxImplementationTestResult => Boolean(item));
}

/**
 * A commit/deploy interruption is operational evidence, not a failed code or
 * visual quality check. Preserve the review's completed test evidence so the
 * exact retained commit can be resumed from its approval checkpoint.
 */
export function testsAfterOperationalCheckpointFailure(
  existingTestsJson: string | null,
  failureCode: string,
  failureSummary: unknown,
  preserveQualityEvidence: boolean
): InboxImplementationTestResult[] {
  if (preserveQualityEvidence) return normalizeTests(safeJsonValue(existingTestsJson));
  return normalizeTests([
    {
      command: 'Codex executor',
      status: 'FAILED',
      failureCode,
      failureSummary,
    },
  ]);
}

/** Repairs the legacy shape where a deploy/commit interruption was appended as a failed code test. */
export function qualityTestsForCheckpointApproval(
  existingTestsJson: string | null,
  checkpointFailureCode: string | null
): InboxImplementationTestResult[] {
  const tests = normalizeTests(safeJsonValue(existingTestsJson));
  if (!checkpointFailureCode) return tests;
  return tests.filter(
    (test) =>
      !(test.command === 'Codex executor' && test.status === 'FAILED' && test.failureCode === checkpointFailureCode)
  );
}

/**
 * A pre-1.17 deploy interruption could replace the completed quality evidence
 * with a synthetic `Codex executor` failure. Recover only that legacy shape
 * from its immutable review record; never infer tests from a title, diff, or
 * arbitrary comment.
 */
export function recoverLegacyDeployQualityEvidence(
  existingTestsJson: string | null,
  checkpointFailureCode: string | null,
  jobId: string,
  reviewCommentBodies: readonly string[]
): InboxImplementationTestResult[] {
  const current = qualityTestsForCheckpointApproval(existingTestsJson, checkpointFailureCode);
  if (current.length || checkpointFailureCode !== 'DEPLOY_INTERRUPTED') return current;

  const jobMarker = `Patch / job: ${jobId}`;
  for (const body of reviewCommentBodies) {
    if (!body.includes(jobMarker) || !body.includes('Kết quả implementation — chờ Danny duyệt commit')) continue;
    const recovered = normalizeTests(
      Array.from(body.matchAll(/^- PASSED:\s*(.+)$/gm), ([, command]) => ({ command, status: 'PASSED' }))
    );
    if (recovered.length) return recovered;
  }
  return current;
}

/** Keeps a useful diagnosis without retaining raw worker logs or secrets. */
function redactFailureSummary(value: unknown): string | null {
  const summary = clean(value, 420);
  if (!summary) return null;
  return (
    summary
      .replace(/\b(token|secret|password|authorization|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
      .replace(/\b(?:Bearer\s+)?[A-Za-z0-9_-]{32,}\b/g, '[redacted]')
      .replace(/\/(?:Users|home)\/[^\s:]+/g, '[internal-path]') || null
  );
}

function redactCommand(value: unknown): string {
  const command = clean(value, 300);
  if (!command) return '';
  return command
    .replace(/\b(token|secret|password|authorization|api[_-]?key)\s*=\s*[^\s]+/gi, '$1=[redacted]')
    .replace(/([?&](?:token|secret|password|api[_-]?key)=)[^&\s]+/gi, '$1[redacted]');
}

export function normalizeInboxImplementationResult(value: unknown): InboxImplementationWorkerResult {
  const input = value && typeof value === 'object' ? (value as Partial<InboxImplementationWorkerResult>) : {};
  const summary = clean(input.summary, 1_200);
  const risksAndRollback = clean(input.risksAndRollback, 1_200);
  const tests = normalizeTests(input.tests);
  if (!summary || !risksAndRollback) {
    throw new InboxImplementationError('Kết quả implementation phải có tóm tắt và rủi ro/rollback.', 422);
  }
  return { summary, tests, risksAndRollback };
}

function safeFileList(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map((item) => clean(item, 300))
        .filter(
          (item) =>
            item && !item.startsWith('/') && !item.includes('..') && !/(token|secret|password|api[_-]?key)/i.test(item)
        )
        .slice(0, 100)
    : [];
}

function safeDiffStat(value: unknown): string {
  return clean(value, 4_000)
    .split(/\r?\n/)
    .filter((line) => !/(token|secret|password|api[_-]?key)/i.test(line))
    .join('\n');
}

function safeJsonValue(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

export function resolveInboxReleaseUrl(options: {
  explicitUrl?: string | null;
  report: {
    id: number;
    title: string;
    sourcePath?: string | null;
    description?: string | null;
    requestType?: string;
  };
  job?: {
    summary?: string | null;
    changedFilesJson?: string | null;
  } | null;
  changedFiles?: string[];
}): string | null {
  // 1. Explicit releaseUrl from caller or worker receipt
  const rawExplicit = options.explicitUrl?.trim() || null;
  if (rawExplicit) {
    const cleaned = cleanReleaseUrl(rawExplicit);
    if (cleaned && !cleaned.endsWith('/dashboard/bug-reports') && !cleaned.endsWith('/dashboard/inbox')) {
      return cleaned.startsWith('/') ? `https://lab.masteros.app${cleaned}` : cleaned;
    }
  }

  // 2. Scan route in title, description, or job summary
  const textToScan = `${options.report.title || ''} ${options.report.description || ''} ${options.job?.summary || ''}`;
  const routeMatch = textToScan.match(/(?:https?:\/\/[^\s"'`]+)?(\/dashboard\/[a-zA-Z0-9_\-/?=&#.]+)/i);
  if (routeMatch && routeMatch[1]) {
    const matchedPath = routeMatch[1].replace(/[.,;!?)]+$/, '');
    if (
      !matchedPath.startsWith('/dashboard/bug-reports') &&
      !matchedPath.startsWith('/dashboard/inbox') &&
      matchedPath !== '/dashboard'
    ) {
      return `https://lab.masteros.app${matchedPath}`;
    }
  }

  // 3. Use report.sourcePath if valid feature route
  const sourcePath = options.report.sourcePath?.trim() || '';
  if (
    sourcePath.startsWith('/') &&
    !sourcePath.startsWith('/dashboard/bug-reports') &&
    !sourcePath.startsWith('/dashboard/inbox') &&
    sourcePath !== '/'
  ) {
    return `https://lab.masteros.app${sourcePath}`;
  }

  // 4. Infer from changed files
  const files = options.changedFiles || safeFileList(safeJsonValue(options.job?.changedFilesJson ?? null));
  for (const file of files) {
    const match = file.match(/apps\/web\/app\/dashboard\/([a-zA-Z0-9_-]+)/);
    if (match && match[1] && match[1] !== 'bug-reports' && match[1] !== 'inbox') {
      const moduleName = match[1];
      if (moduleName === 'bk') {
        if (file.toLowerCase().includes('game') || textToScan.toLowerCase().includes('game')) {
          return 'https://lab.masteros.app/dashboard/bk?tab=game';
        }
        return 'https://lab.masteros.app/dashboard/bk';
      }
      return `https://lab.masteros.app/dashboard/${moduleName}`;
    }
  }

  // 5. If it specifically modified bug-reports / inbox UI:
  const isInboxFeature =
    (sourcePath.startsWith('/dashboard/bug-reports') || sourcePath.startsWith('/dashboard/inbox')) &&
    files.some((f) => f.includes('dashboard/bug-reports') || f.includes('apps/web/components/bug-reports'));
  if (isInboxFeature) {
    return 'https://lab.masteros.app/dashboard/bug-reports';
  }

  return null;
}

export type InboxImplementationQualityGate = {
  eligible: boolean;
  reason: string | null;
};

const SUPERSEDABLE_ARCHIVE_DIAGNOSTICS = new Set([
  'ARCHIVE_FILENAME_ENCODING',
  // BSD tar does not implement Vercel's root-anchored ignore syntax. This is
  // only a diagnostic when the same result includes a later, null-delimited
  // repository measurement that passed.
  'ARCHIVE_SIMULATION_PATTERN_MISMATCH',
]);

/**
 * Commit and deploy are safety gates, not a second chance to reinterpret a
 * failed worker result.  The server owns this decision so an old UI, delayed
 * event, or direct route call cannot move an unverified patch forward.
 */
export function evaluateInboxImplementationQualityGate(input: {
  changedFiles: unknown;
  tests: unknown;
}): InboxImplementationQualityGate {
  const changedFiles = safeFileList(input.changedFiles);
  const tests = normalizeTests(input.tests);
  if (!changedFiles.length) {
    return { eligible: false, reason: 'Worker chưa ghi nhận tệp thay đổi an toàn để review.' };
  }
  if (!tests.length) {
    return { eligible: false, reason: 'Worker chưa gửi kết quả kiểm thử bắt buộc.' };
  }
  const changedWeb = changedFiles.some((file) => file.startsWith('apps/web/'));
  const hasBlockingTest = tests.some((test, index) => {
    if (test.status === 'PASSED') return false;
    // A visual test is mandatory for user-visible web changes. For a
    // packaging-only change, a NOT_RUN visual test is irrelevant evidence and
    // must not turn an otherwise verified artifact build into a false failure.
    if (
      !changedWeb &&
      test.status === 'NOT_RUN' &&
      /playwright/i.test(test.command) &&
      /(visual|screenshot|snapshot|tohavescreenshot)/i.test(test.command)
    ) {
      return false;
    }
    if (test.status !== 'SUPERSEDED') return true;
    // Only a narrowly-defined archive diagnostic may be superseded, and its
    // corrected measurement must appear later in the same immutable result.
    // A build, test, type, lint, visual-QA, or sandbox failure can never be
    // bypassed.
    return !(
      test.failureCode &&
      SUPERSEDABLE_ARCHIVE_DIAGNOSTICS.has(test.failureCode) &&
      test.supersededBy &&
      tests
        .slice(index + 1)
        .some((candidate) => candidate.status === 'PASSED' && candidate.command === test.supersededBy)
    );
  });
  if (hasBlockingTest) {
    return { eligible: false, reason: 'Có kiểm thử FAILED hoặc NOT_RUN; phải chạy lại code/test.' };
  }
  const passedVisualQa = tests.some(
    (test) =>
      test.status === 'PASSED' &&
      /playwright/i.test(test.command) &&
      /(visual|screenshot|snapshot|tohavescreenshot)/i.test(test.command)
  );
  if (changedWeb && !passedVisualQa) {
    return {
      eligible: false,
      reason: 'Thay đổi giao diện cần Playwright visual QA PASSED trước khi có thể commit hoặc deploy.',
    };
  }
  return { eligible: true, reason: null };
}

function releaseCommitSha(): string {
  const commitSha = clean(process.env.DEPLOY_COMMIT, 64);
  if (!/^[a-f0-9]{7,64}$/i.test(commitSha)) {
    throw new InboxImplementationError(
      'Production chưa có release marker hợp lệ để bàn giao ticket nghiệm thu.',
      503,
      'RELEASE_MARKER_UNAVAILABLE'
    );
  }
  return commitSha;
}

/** A release marker proves the version currently live, not a ticket by itself. */
async function verifiedReleasedCommit(
  input: ReleaseBugReportImplementationRequest
): Promise<{ reviewedCommitSha: string; deployedCommitSha: string }> {
  const reviewedCommitSha = clean(input?.commitSha, 64);
  if (!/^[a-f0-9]{7,64}$/i.test(reviewedCommitSha)) {
    throw new InboxImplementationError(
      'Cần nhập commit đã được duyệt trước khi xác nhận deploy.',
      422,
      'REVIEWED_COMMIT_REQUIRED'
    );
  }
  const deployedCommitSha = releaseCommitSha();
  if (deployedCommitSha.startsWith(reviewedCommitSha) || reviewedCommitSha.startsWith(deployedCommitSha)) {
    return { reviewedCommitSha, deployedCommitSha };
  }
  try {
    await execFileAsync('git', ['merge-base', '--is-ancestor', reviewedCommitSha, deployedCommitSha], {
      cwd: process.cwd(),
      timeout: 5_000,
    });
  } catch {
    throw new InboxImplementationError(
      'Commit đã duyệt chưa khớp release đang chạy trên production. Hãy deploy đúng commit đó trước.',
      409,
      'RELEASE_COMMIT_MISMATCH'
    );
  }
  return { reviewedCommitSha, deployedCommitSha };
}

function safeWorktreePath(value: unknown): string {
  const path = clean(value, 500);
  if (!path || !path.startsWith('/') || path.includes('..')) {
    throw new InboxImplementationError('Đường dẫn worktree không hợp lệ.', 422, 'INVALID_WORKTREE');
  }
  return path;
}

function safeWorkerId(value: unknown): string {
  const workerId = clean(value, 100);
  if (!workerId) throw new InboxImplementationError('Worker ID không hợp lệ.');
  return workerId;
}

function safeProcessId(value: unknown): number {
  const processId = Number(value);
  if (!Number.isSafeInteger(processId) || processId <= 0 || processId > 4_294_967_295) {
    throw new InboxImplementationError('PID Codex không hợp lệ.', 422, 'INVALID_PROCESS_ID');
  }
  return processId;
}

function clearGlobalPermit(fastify: FastifyInstance, jobId: string) {
  return fastify.prisma.crm.crmInboxImplementationWorkerLock.updateMany({
    where: { id: 1, activeJobId: jobId },
    data: { activeJobId: null },
  });
}

async function clearTicketActiveJob(fastify: FastifyInstance, reportId: number, jobId: string) {
  await fastify.prisma.crm.crmBugReport.updateMany({
    where: { id: reportId, implementationActiveJobId: jobId },
    data: { implementationActiveJobId: null },
  });
}

function buildProvisioningClaimableFilter(now: Date) {
  return [
    {
      ideProvisioningState: 'PENDING',
      OR: [{ ideProvisioningLeaseExpiresAt: null }, { ideProvisioningLeaseExpiresAt: { lte: now } }],
    },
    { ideProvisioningState: 'LEASED', ideProvisioningLeaseExpiresAt: { lt: now } },
  ];
}

const PROVISIONING_CLAIM_ORDER_BY = [{ ideProvisioningAttemptCount: 'asc' as const }, { createdAt: 'asc' as const }];

export class InboxImplementationService {
  /**
   * Gives an opted-in local companion one bounded creation request. The stable
   * request id lets a crashed companion finish the task it already created,
   * rather than starting a second Codex task after reconnecting.
   */
  static async claimAgTaskProvisioning(
    fastify: FastifyInstance,
    provisionerId: unknown
  ): Promise<InboxIdeTaskProvisioningRequest | null> {
    const rawProvisionerId = safeWorkerId(provisionerId);
    const callerNode = classifyAgNodeFromProvisionerId(rawProvisionerId);
    const now = new Date();

    const activeNodeCount = await InboxWorkerStatusService.countNodeActiveCodingSessions(fastify, callerNode);
    if (activeNodeCount >= MAX_CODING_SLOTS_PER_NODE) {
      return null;
    }

    let eligibleOwners: string[];
    if (callerNode === 'AG_WIN') {
      eligibleOwners = ['AG_WIN', 'AUTO', 'AG'];
    } else {
      const winOnline = await InboxWorkerStatusService.isNodeOnline(fastify, 'AG_WIN', now);
      const winCount = await InboxWorkerStatusService.countNodeActiveCodingSessions(fastify, 'AG_WIN');
      if (winOnline && winCount < MAX_CODING_SLOTS_PER_NODE) {
        eligibleOwners = ['AG_MAC'];
      } else {
        eligibleOwners = winOnline ? ['AG_MAC', 'AUTO'] : ['AG_MAC', 'AUTO', 'AG'];
      }
    }

    const candidate = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        executionOwner: { in: eligibleOwners },
        status: 'PENDING',
        ideTaskId: null,
        ideHandoffRevokedAt: null,
        ideProvisioningRequestId: { not: null },
        OR: buildProvisioningClaimableFilter(now),
      },
      include: {
        report: {
          select: {
            id: true,
            requestType: true,
            title: true,
            comments: {
              select: {
                id: true,
                body: true,
                authorType: true,
                createdAt: true,
                author: { select: { displayName: true } },
              },
              orderBy: { createdAt: 'desc' },
              take: 8,
            },
          },
        },
      },
      orderBy: PROVISIONING_CLAIM_ORDER_BY,
    });
    if (!candidate?.ideProvisioningRequestId) return null;
    const modelTier = extractModelTierFromLabel(candidate.progressLabel);
    const nodeLabel = callerNode === 'AG_WIN' ? 'Zorin AG' : 'Mac AG';
    const leaseToken = randomUUID();
    const claimed = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id: candidate.id,
        status: 'PENDING',
        ideTaskId: null,
        ideHandoffRevokedAt: null,
        ideProvisioningRequestId: candidate.ideProvisioningRequestId,
        OR: buildProvisioningClaimableFilter(now),
      },
      data: {
        executionOwner: callerNode,
        ideProvisioningState: 'LEASED',
        ideProvisioningLeaseToken: leaseToken,
        ideProvisioningLeaseExpiresAt: new Date(now.getTime() + IDE_PROVISIONING_LEASE_MS),
        ideProvisioningAttemptCount: { increment: 1 },
        ideProvisioningFailureCode: null,
        executionPhase: 'IDE_PROVISIONING_LEASED',
        progressLabel: modelTier
          ? `${nodeLabel} đang tạo handoff cục bộ. [model:${modelTier}]`
          : `${nodeLabel} đang tạo handoff cục bộ.`,
      },
    });
    if (!claimed.count) return null;
    const recentComments = (candidate.report.comments || []).map((c) => ({
      id: c.id,
      authorName: c.author?.displayName || (c.authorType === 'AGENT' ? 'Antigravity' : c.authorType),
      content: c.body,
      createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
    }));
    return {
      jobId: candidate.id,
      requestId: candidate.ideProvisioningRequestId,
      reportId: candidate.reportId,
      ticketKey: formatBugReportKey(
        candidate.report.id,
        candidate.report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG'
      ),
      title: clean(candidate.report.title, 240),
      branchName: candidate.branchName,
      sourceVersion: candidate.sourceVersion,
      planVersion: candidate.planVersion,
      ...(modelTier ? { modelTier } : {}),
      ...(recentComments.length > 0 ? { recentComments } : {}),
    };
  }

  static async claimIdeTaskProvisioning(
    fastify: FastifyInstance,
    provisionerId: unknown
  ): Promise<InboxIdeTaskProvisioningRequest | null> {
    safeWorkerId(provisionerId);
    const now = new Date();
    const candidate = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        executionOwner: { in: ['AG', 'IDE', 'AUTO'] },
        status: 'PENDING',
        ideTaskId: null,
        ideHandoffRevokedAt: null,
        ideProvisioningRequestId: { not: null },
        OR: buildProvisioningClaimableFilter(now),
      },
      include: {
        report: {
          select: {
            id: true,
            requestType: true,
            title: true,
            comments: {
              select: {
                id: true,
                body: true,
                authorType: true,
                createdAt: true,
                author: { select: { displayName: true } },
              },
              orderBy: { createdAt: 'desc' },
              take: 8,
            },
          },
        },
      },
      orderBy: PROVISIONING_CLAIM_ORDER_BY,
    });
    if (!candidate?.ideProvisioningRequestId) return null;
    const leaseToken = randomUUID();
    const claimed = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id: candidate.id,
        status: 'PENDING',
        ideTaskId: null,
        ideHandoffRevokedAt: null,
        ideProvisioningRequestId: candidate.ideProvisioningRequestId,
        OR: buildProvisioningClaimableFilter(now),
      },
      data: {
        executionOwner: 'IDE',
        ideProvisioningState: 'LEASED',
        ideProvisioningLeaseToken: leaseToken,
        ideProvisioningLeaseExpiresAt: new Date(now.getTime() + IDE_PROVISIONING_LEASE_MS),
        ideProvisioningAttemptCount: { increment: 1 },
        ideProvisioningFailureCode: null,
        executionPhase: 'IDE_PROVISIONING_LEASED',
        progressLabel: 'Codex IDE đang tạo handoff cục bộ.',
      },
    });
    if (!claimed.count) return null;
    const recentComments = (candidate.report.comments || []).map((c) => ({
      id: c.id,
      authorName: c.author?.displayName || (c.authorType === 'AGENT' ? 'Antigravity' : c.authorType),
      content: c.body,
      createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
    }));
    return {
      jobId: candidate.id,
      requestId: candidate.ideProvisioningRequestId,
      reportId: candidate.reportId,
      ticketKey: formatBugReportKey(
        candidate.report.id,
        candidate.report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG'
      ),
      title: clean(candidate.report.title, 240),
      branchName: candidate.branchName,
      sourceVersion: candidate.sourceVersion,
      planVersion: candidate.planVersion,
      ...(recentComments.length > 0 ? { recentComments } : {}),
    };
  }

  static async deferIdeTaskProvisioning(
    fastify: FastifyInstance,
    jobId: unknown,
    requestId: unknown,
    failureCode: unknown
  ) {
    const normalizedJobId = String(jobId || '').trim();
    const normalizedRequestId = String(requestId || '').trim();
    const normalizedFailureCode = clean(failureCode, 100);
    if (!/^[a-f0-9-]{36}$/i.test(normalizedJobId) || !/^[a-f0-9-]{36}$/i.test(normalizedRequestId))
      throw new InboxImplementationError('Yêu cầu provisioning IDE không hợp lệ.', 422, 'IDE_PROVISIONING_INVALID');
    if (!/^[A-Z0-9_]{3,100}$/.test(normalizedFailureCode))
      throw new InboxImplementationError('Mã lỗi provisioning IDE không hợp lệ.', 422, 'IDE_PROVISIONING_INVALID');
    const existingJob = await fastify.prisma.crm.crmInboxImplementationJob.findUnique?.({
      where: { id: normalizedJobId },
      select: { ideProvisioningAttemptCount: true, executionOwner: true, progressLabel: true },
    });
    const attemptCount = Math.max(1, Number(existingJob?.ideProvisioningAttemptCount || 1));
    const backoffMs = Math.min(300_000, 60_000 * 2 ** (attemptCount - 1));
    const retryAfter = new Date(Date.now() + backoffMs);
    const modelTier = extractModelTierFromLabel(existingJob?.progressLabel);
    const ownerLabel = existingJob?.executionOwner
      ? getExecutionOwnerDisplayName(existingJob.executionOwner)
      : 'Codex IDE';
    const progressLabel = modelTier
      ? `Chờ ${ownerLabel} tạo handoff cục bộ. [model:${modelTier}]`
      : `Chờ ${ownerLabel} tạo handoff cục bộ.`;
    const deferred = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id: normalizedJobId,
        ideProvisioningRequestId: normalizedRequestId,
        ideProvisioningState: 'LEASED',
        ideTaskId: null,
        ideHandoffRevokedAt: null,
      },
      data: {
        ideProvisioningState: 'PENDING',
        ideProvisioningLeaseToken: null,
        ideProvisioningLeaseExpiresAt: retryAfter,
        ideProvisioningFailureCode: normalizedFailureCode,
        executionPhase: 'IDE_PROVISIONING_PENDING',
        progressLabel,
      },
    });
    if (!deferred.count)
      throw new InboxImplementationError(
        'Provisioning IDE đã stale hoặc bị thu hồi.',
        409,
        'IDE_PROVISIONING_REJECTED'
      );
    return 'DEFERRED' as const;
  }

  static async completeIdeTaskProvisioning(
    fastify: FastifyInstance,
    jobId: unknown,
    requestId: unknown,
    taskId: unknown
  ) {
    const normalizedJobId = String(jobId || '').trim();
    const normalizedRequestId = String(requestId || '').trim();
    if (!/^[a-f0-9-]{36}$/i.test(normalizedJobId) || !/^[a-f0-9-]{36}$/i.test(normalizedRequestId))
      throw new InboxImplementationError('Yêu cầu provisioning IDE không hợp lệ.', 422, 'IDE_PROVISIONING_INVALID');
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({ where: { id: normalizedJobId } });
    if (!job || job.ideProvisioningRequestId !== normalizedRequestId)
      throw new InboxImplementationError('Provisioning IDE không còn hiệu lực.', 409, 'IDE_PROVISIONING_REJECTED');
    return this.bindIdeTask(fastify, job.reportId, taskId, normalizedRequestId);
  }

  static async recordIdeCommitReceipt(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number | null,
    input: RecordInboxIdeCommitReceiptRequest,
    expectedTaskId?: string
  ) {
    const sha = String(input?.commitSha || '');
    if (!/^[a-f0-9]{40}$/i.test(sha))
      throw new InboxImplementationError('Commit IDE không hợp lệ.', 422, 'IDE_COMMIT_INVALID');
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({ where: { id: reportId } });
      const job = report?.implementationActiveJobId
        ? await tx.crmInboxImplementationJob.findUnique({ where: { id: report.implementationActiveJobId } })
        : null;
      if (
        job &&
        isSupportedImplementationOwner(job.executionOwner) &&
        (expectedTaskId === undefined || job.ideTaskId === expectedTaskId || job.id === expectedTaskId) &&
        job.status === 'AWAITING_DEPLOY_REVIEW' &&
        job.executionPhase === 'AWAITING_DEPLOY_REVIEW' &&
        job.commitSha === sha &&
        !job.ideReceiptNonce
      ) {
        return 'DUPLICATE' as const;
      }
      if (
        !report ||
        !job ||
        !isSupportedImplementationOwner(job.executionOwner) ||
        (expectedTaskId !== undefined && job.ideTaskId !== expectedTaskId && job.id !== expectedTaskId) ||
        job.status !== 'PENDING' ||
        job.executionPhase !== 'IDE_COMMIT_HANDOFF' ||
        job.ideHandoffRevokedAt ||
        input?.handoff?.jobId !== job.id ||
        input?.handoff?.sourceVersion !== job.sourceVersion ||
        input?.handoff?.planVersion !== job.planVersion ||
        job.ideReceiptNonce !== input?.handoff?.receiptNonce
      )
        throw new InboxImplementationError('Commit receipt stale hoặc không được duyệt.', 409, 'IDE_COMMIT_REJECTED');
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'PENDING', ideReceiptNonce: input.handoff.receiptNonce },
        data: {
          status: 'AWAITING_DEPLOY_REVIEW',
          executionPhase: 'AWAITING_DEPLOY_REVIEW',
          ideReceiptNonce: null,
          commitSha: sha,
        },
      });
      if (!updated.count) throw new InboxImplementationError('Commit receipt đã thay đổi.', 409, 'IDE_COMMIT_REJECTED');
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'IDE_COMMIT_RECEIPT_RECORDED',
          note: 'IDE đã ghi commit đã review; Worker Mac không có quyền commit.',
          beforeJson: '{}',
          afterJson: JSON.stringify({ jobId: job.id, commitSha: sha }),
        },
      });
      return 'RECORDED' as const;
    });
  }
  /** IDE receipt is serialized on the ticket and is deliberately unusable by the worker. */
  static async recordIdeReceipt(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number | null,
    input: RecordInboxIdeImplementationReceiptRequest,
    expectedTaskId?: string
  ) {
    const result = normalizeInboxImplementationResult(input?.result);
    const files = safeFileList(input?.changedFiles);
    const gateResult = evaluateInboxImplementationQualityGate({ changedFiles: files, tests: result.tests });
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({
        where: { id: reportId },
        include: implementationReportInclude(),
      });
      const job = report?.implementationActiveJobId
        ? await tx.crmInboxImplementationJob.findUnique({ where: { id: report.implementationActiveJobId } })
        : null;
      if (
        !report ||
        !job ||
        !(isAgExecutionOwner(job.executionOwner) || job.executionOwner === 'IDE') ||
        job.ideHandoffRevokedAt ||
        (expectedTaskId !== undefined && job.ideTaskId !== expectedTaskId && job.id !== expectedTaskId) ||
        input?.handoff?.jobId !== job.id ||
        input?.handoff?.sourceVersion !== job.sourceVersion ||
        input?.handoff?.planVersion !== job.planVersion
      )
        throw new InboxImplementationError('IDE handoff không hợp lệ.', 409, 'IDE_RECEIPT_REJECTED');
      if (job.status === 'AWAITING_COMMIT_REVIEW' && !job.ideReceiptNonce) return 'DUPLICATE' as const;
      if (
        job.status !== 'PENDING' ||
        job.executionPhase !== 'IDE_HANDOFF_READY' ||
        job.ideReceiptNonce !== input?.handoff?.receiptNonce
      )
        throw new InboxImplementationError('IDE receipt stale hoặc đã dùng.', 409, 'IDE_RECEIPT_REJECTED');
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, ideReceiptNonce: input.handoff.receiptNonce, status: 'PENDING' },
        data: {
          status: gateResult.eligible ? 'AWAITING_COMMIT_REVIEW' : 'FAILED',
          executionPhase: gateResult.eligible ? 'AWAITING_COMMIT_REVIEW' : 'FAILED',
          ideReceiptNonce: null,
          changedFilesJson: JSON.stringify(files),
          testsJson: JSON.stringify(result.tests),
          diffStat: safeDiffStat(input?.diffStat),
          summary: clean(result.summary, 1200),
          risksAndRollback: clean(result.risksAndRollback, 1200),
          failureCode: gateResult.eligible ? null : 'QUALITY_GATE_FAILED',
        },
      });
      if (!updated.count) throw new InboxImplementationError('IDE receipt đã thay đổi.', 409, 'IDE_RECEIPT_REJECTED');
      const releaseManifest = gateResult.eligible
        ? makeReleaseManifest({
            reportId,
            jobId: job.id,
            sourceVersion: job.sourceVersion,
            planVersion: job.planVersion,
            baseCommit: String(input?.baseCommit || ''),
            patchHash: String(input?.patchHash || ''),
            changedFiles: files,
            tests: result.tests,
          })
        : null;
      if (gateResult.eligible && !releaseManifest)
        throw new InboxImplementationError('Manifest review IDE không hợp lệ.', 409, 'IDE_MANIFEST_INVALID');
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'IDE_RECEIPT_RECORDED',
          note: expectedTaskId
            ? 'IDE task đã bind ghi receipt qua bridge tin cậy; worker không nhận quyền thực thi.'
            : 'IDE receipt được ghi; worker không nhận quyền thực thi.',
          beforeJson: snapshot(report),
          afterJson: JSON.stringify({ jobId: job.id, ...(releaseManifest ? { releaseManifest } : {}) }),
        },
      });
      if (releaseManifest) {
        await tx.crmBugReportAudit.create({
          data: {
            reportId,
            actorStaffId,
            action: 'AGENT_IMPLEMENTATION_REVIEW_READY',
            note: 'IDE code/test receipt đã tạo immutable manifest; chờ Danny duyệt commit.',
            beforeJson: snapshot(report),
            afterJson: JSON.stringify({ releaseManifest }),
          },
        });
      }
      return 'RECORDED' as const;
    });
  }

  /** The bridge may record only for its already-bound task, never by report id alone. */
  static async recordIdeTaskReceipt(
    fastify: FastifyInstance,
    taskId: unknown,
    input: RecordInboxIdeImplementationReceiptRequest
  ) {
    const normalizedTaskId = String(taskId || '').trim();
    if (!/^[A-Za-z0-9_-]{8,160}$/.test(normalizedTaskId))
      throw new InboxImplementationError('Mã task Codex IDE không hợp lệ.', 422, 'IDE_TASK_INVALID');
    const job =
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { id: normalizedTaskId },
      }));
    if (!job)
      throw new InboxImplementationError(
        'IDE task không có handoff đang hiệu lực.',
        409,
        'IDE_TASK_HANDOFF_UNAVAILABLE'
      );
    return this.recordIdeReceipt(fastify, job.reportId, null, input, normalizedTaskId);
  }

  /** A commit receipt can only be recorded by the task already bound to this handoff. */
  static async recordIdeTaskCommitReceipt(
    fastify: FastifyInstance,
    taskId: unknown,
    input: RecordInboxIdeCommitReceiptRequest
  ) {
    const normalizedTaskId = String(taskId || '').trim();
    if (!/^[A-Za-z0-9_-]{8,160}$/.test(normalizedTaskId))
      throw new InboxImplementationError('Mã task Codex IDE không hợp lệ.', 422, 'IDE_TASK_INVALID');
    const job =
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { id: normalizedTaskId },
      }));
    if (!job)
      throw new InboxImplementationError(
        'IDE task không có handoff đang hiệu lực.',
        409,
        'IDE_TASK_HANDOFF_UNAVAILABLE'
      );
    return this.recordIdeCommitReceipt(fastify, job.reportId, null, input, normalizedTaskId);
  }

  static async cancelIdeHandoff(fastify: FastifyInstance, reportId: number, actorStaffId: number) {
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({ where: { id: reportId } });
      if (!report?.implementationActiveJobId) return false;
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: {
          id: report.implementationActiveJobId,
          executionOwner: { in: [...ALL_IMPLEMENTATION_OWNERS] },
          status: 'PENDING',
          ideHandoffRevokedAt: null,
        },
        data: {
          status: 'STALE',
          executionPhase: 'IDE_HANDOFF_CANCELLED',
          ideReceiptNonce: null,
          ideHandoffRevokedAt: new Date(),
          failureCode: 'IDE_HANDOFF_CANCELLED',
        },
      });
      if (!updated.count) return false;
      await tx.crmBugReport.update({
        where: { id: reportId },
        data: { implementationActiveJobId: null, status: 'APPROVED', statusSort: 0 },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'IDE_HANDOFF_CANCELLED',
          note: 'IDE handoff bị thu hồi; receipt cũ bị chặn.',
          beforeJson: '{}',
          afterJson: '{}',
        },
      });
      return true;
    });
  }

  static async bindIdeTask(
    fastify: FastifyInstance,
    reportId: number,
    taskId: unknown,
    expectedProvisioningRequestId?: string
  ) {
    const normalizedTaskId = String(taskId || '').trim();
    if (!/^[A-Za-z0-9_-]{8,160}$/.test(normalizedTaskId))
      throw new InboxImplementationError('Mã task Codex IDE không hợp lệ.', 422, 'IDE_TASK_INVALID');
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({ where: { id: reportId } });
      const job = report?.implementationActiveJobId
        ? await tx.crmInboxImplementationJob.findUnique({ where: { id: report.implementationActiveJobId } })
        : null;
      if (
        !report ||
        !job ||
        !isSupportedImplementationOwner(job.executionOwner) ||
        job.status !== 'PENDING' ||
        job.ideHandoffRevokedAt
      )
        throw new InboxImplementationError(
          'IDE handoff không còn sẵn sàng để gán task.',
          409,
          'IDE_TASK_BIND_REJECTED'
        );
      const now = new Date();
      if (
        expectedProvisioningRequestId !== undefined &&
        (job.ideProvisioningRequestId !== expectedProvisioningRequestId ||
          job.ideProvisioningState !== 'LEASED' ||
          !job.ideProvisioningLeaseExpiresAt ||
          job.ideProvisioningLeaseExpiresAt <= now)
      )
        throw new InboxImplementationError(
          'Provisioning IDE đã stale hoặc bị thu hồi.',
          409,
          'IDE_PROVISIONING_REJECTED'
        );
      if (job.ideTaskId === normalizedTaskId) return { outcome: 'DUPLICATE' as const, jobId: job.id };
      if (job.ideTaskId)
        throw new InboxImplementationError('IDE handoff đã được gán cho task khác.', 409, 'IDE_TASK_ALREADY_BOUND');
      const existingTask = await tx.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId, status: 'PENDING', id: { not: job.id } },
      });
      if (existingTask)
        throw new InboxImplementationError(
          'Task Codex IDE đã được gán cho handoff khác.',
          409,
          'IDE_TASK_ALREADY_BOUND'
        );
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'PENDING', ideTaskId: null, ideHandoffRevokedAt: null },
        data: {
          ideTaskId: normalizedTaskId,
          ideTaskBoundAt: now,
          ideProvisioningState: 'READY',
          ideProvisioningLeaseToken: null,
          ideProvisioningLeaseExpiresAt: null,
          ideProvisioningFailureCode: null,
          executionPhase: 'IDE_HANDOFF_READY',
          ideReceiptNonce: job.ideReceiptNonce || randomUUID(),
        },
      });
      if (!updated.count) throw new InboxImplementationError('IDE handoff đã thay đổi.', 409, 'IDE_TASK_BIND_REJECTED');
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId: null,
          action: 'IDE_TASK_BOUND',
          note: 'Handoff IDE đã được gán đúng một task Codex IDE qua bridge tin cậy.',
          beforeJson: '{}',
          afterJson: JSON.stringify({ jobId: job.id, taskId: normalizedTaskId }),
        },
      });
      return { outcome: 'BOUND' as const, jobId: job.id };
    });
  }

  static async receiveIdeTaskHandoff(fastify: FastifyInstance, taskId: unknown) {
    const normalizedTaskId = String(taskId || '').trim();
    if (!/^[A-Za-z0-9_-]{8,160}$/.test(normalizedTaskId))
      throw new InboxImplementationError('Mã task Codex IDE không hợp lệ.', 422, 'IDE_TASK_INVALID');
    const job =
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { ideTaskId: normalizedTaskId },
        orderBy: { createdAt: 'desc' },
      })) ||
      (await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: { id: normalizedTaskId },
      }));
    if (
      !job ||
      !isSupportedImplementationOwner(job.executionOwner) ||
      job.status !== 'PENDING' ||
      !['IDE_HANDOFF_READY', 'IDE_COMMIT_HANDOFF'].includes(job.executionPhase || '') ||
      job.ideHandoffRevokedAt ||
      !job.ideReceiptNonce
    )
      throw new InboxImplementationError(
        'IDE task không có handoff đang hiệu lực.',
        409,
        'IDE_TASK_HANDOFF_UNAVAILABLE'
      );
    await fastify.prisma.crm.crmInboxImplementationJob.update({
      where: { id: job.id },
      data: {
        startedAt: job.startedAt || new Date(),
        lastProgressAt: new Date(),
        progressLabel: `${getExecutionOwnerDisplayName(job.executionOwner)} đang triển khai code và kiểm thử`,
      },
    });
    const comments = await fastify.prisma.crm.crmBugReportComment.findMany({
      where: { reportId: job.reportId },
      select: {
        id: true,
        body: true,
        authorType: true,
        createdAt: true,
        author: { select: { displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
    });
    return {
      phase: job.executionPhase as 'IDE_HANDOFF_READY' | 'IDE_COMMIT_HANDOFF',
      reportId: job.reportId,
      jobId: job.id,
      sourceVersion: job.sourceVersion,
      planVersion: job.planVersion,
      receiptNonce: job.ideReceiptNonce,
      recentComments: comments.map((c) => ({
        id: c.id,
        authorName: c.author?.displayName || (c.authorType === 'AGENT' ? 'Antigravity' : c.authorType),
        content: c.body,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }
  /** Retire only the reviewed plan, preserving its content and all historical evidence. */
  static async requestPlanChanges(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number,
    input: RequestBugReportPlanChangesRequest
  ): Promise<void> {
    const reason = clean(input?.reason, 2000);
    if (
      input?.acknowledged !== true ||
      typeof input?.reason !== 'string' ||
      reason.length < 10 ||
      String(input.reason).length > 2000 ||
      !/^[a-f0-9-]{36}$/i.test(input?.planJobId || '') ||
      !input?.sourceVersion ||
      !input?.planVersion
    ) {
      throw new InboxImplementationError(
        'Cần đúng plan và lý do sửa lại từ 10 đến 2000 ký tự.',
        422,
        'PLAN_CHANGES_INVALID'
      );
    }
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({
        where: { id: reportId },
        include: implementationReportInclude(),
      });
      if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
      const plan = await tx.crmInboxPlanJob.findUnique({ where: { id: input.planJobId } });
      if (
        !plan ||
        plan.reportId !== reportId ||
        plan.sourceVersion !== input.sourceVersion ||
        plan.planVersion !== input.planVersion
      )
        throw new InboxImplementationError('Plan đã thay đổi. Hãy tải lại ticket.', 409, 'PLAN_REVIEW_CHANGED');
      if (plan.status === 'SUPERSEDED') {
        const previous = await tx.crmBugReportAudit.findFirst({
          where: { reportId, action: 'DANNY_PLAN_CHANGES_REQUESTED', afterJson: { contains: plan.id } },
          orderBy: { id: 'desc' },
        });
        const decision = previous?.afterJson ? JSON.parse(previous.afterJson) : null;
        if (decision?.planJobId === plan.id && decision.reason === reason && previous?.actorStaffId === actorStaffId)
          return;
        throw new InboxImplementationError('Plan đã có quyết định sửa khác.', 409, 'PLAN_REVIEW_CONFLICT');
      }
      const candidate = inboxPlanReviewCandidate(report);
      if (!candidate || candidate.planJobId !== plan.id)
        throw new InboxImplementationError(
          'Chỉ plan sẵn sàng chưa duyệt code/test mới được trả sửa.',
          409,
          'PLAN_REVIEW_NOT_OPEN'
        );
      const now = new Date();
      await tx.crmInboxPlanJob.update({ where: { id: plan.id }, data: { status: 'SUPERSEDED' } });
      // An older leased plan must not land after this decision and reopen the old approval gate.
      await tx.crmInboxPlanJob.updateMany({
        where: { reportId, status: { in: ['PENDING', 'LEASED'] } },
        data: { status: 'SUPERSEDED', leaseToken: null, leasedBy: null, leaseExpiresAt: null },
      });
      await tx.crmBugReport.update({
        where: { id: reportId },
        data: {
          clarificationStatus: 'PENDING_AGENT',
          clarificationSummary: null,
          clarifiedAt: null,
          implementationApprovedAt: null,
          implementationApprovedByStaffId: null,
          implementationApprovalSourceVersion: null,
          updatedAt: now,
        },
      });
      const comment = await tx.crmBugReportComment.create({
        data: {
          reportId,
          authorType: 'STAFF',
          authorStaffId: actorStaffId,
          kind: 'COMMENT',
          body: `Yêu cầu sửa lại plan ${plan.id}:\n${reason}\n\nGiữ lịch sử plan cũ. Agent lập plan mới; cần Danny duyệt mới trước code/test.`,
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_PLAN_CHANGES_REQUESTED',
          note: reason,
          beforeJson: JSON.stringify({ report: JSON.parse(snapshot(report)), plan }),
          afterJson: JSON.stringify({
            ...candidate,
            reason,
            commentId: comment.id,
            nextAction: 'AGENT_REPLAN',
            implementationApprovedAt: null,
          }),
        },
      });
      await tx.crmInboxFollowUpJob.create({
        data: {
          id: randomUUID(),
          reportId,
          eventKind: 'REPORTER_COMMENT',
          eventVersion: `plan-review:${plan.id}`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
    });
  }

  /** A review rejection is not a worker failure or permission to execute again. */
  static async requestChanges(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number,
    input: RequestBugReportImplementationChangesRequest
  ): Promise<void> {
    const reason = clean(input?.reason, 2000);
    if (
      input?.acknowledged !== true ||
      reason.length < 10 ||
      String(input.reason).length > 2000 ||
      !/^[a-f0-9-]{36}$/i.test(input?.jobId || '') ||
      !input?.sourceVersion ||
      !input?.planVersion
    ) {
      throw new InboxImplementationError(
        'Cần đúng candidate và lý do sửa lại từ 10 đến 2000 ký tự.',
        422,
        'REVIEW_CHANGES_INVALID'
      );
    }
    await fastify.prisma.crm.$transaction(async (tx) => {
      // Serialize review decisions on this ticket, without touching any other ticket.
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({
        where: { id: reportId },
        include: implementationReportInclude(),
      });
      if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
      const job = await tx.crmInboxImplementationJob.findUnique({ where: { id: input.jobId } });
      if (
        !job ||
        job.reportId !== reportId ||
        job.sourceVersion !== input.sourceVersion ||
        job.planVersion !== input.planVersion
      ) {
        throw new InboxImplementationError(
          'Candidate đã thay đổi. Hãy tải lại ticket.',
          409,
          'REVIEW_CANDIDATE_CHANGED'
        );
      }
      if (job.status === 'CHANGES_REQUESTED') {
        const previous = await tx.crmBugReportAudit.findFirst({
          where: { reportId, action: 'DANNY_CHANGES_REQUESTED', afterJson: { contains: job.id } },
          orderBy: { id: 'desc' },
        });
        const decision = previous?.afterJson ? JSON.parse(previous.afterJson) : null;
        if (decision?.jobId === job.id && decision.reason === reason && previous?.actorStaffId === actorStaffId) return;
        throw new InboxImplementationError(
          'Candidate đã được yêu cầu sửa với quyết định khác.',
          409,
          'REVIEW_DECISION_CONFLICT'
        );
      }
      if (
        !['IN_PROGRESS', 'APPROVED'].includes(report.status) ||
        report.implementationActiveJobId !== job.id ||
        job.status !== 'AWAITING_COMMIT_REVIEW' ||
        job.executionPhase !== 'AWAITING_COMMIT_REVIEW' ||
        job.commitSha
      ) {
        throw new InboxImplementationError(
          'Chỉ candidate đang chờ duyệt commit mới được trả sửa.',
          409,
          'REVIEW_NOT_OPEN'
        );
      }
      const now = new Date();
      const changed = await tx.crmInboxImplementationJob.updateMany({
        where: {
          id: job.id,
          reportId,
          status: 'AWAITING_COMMIT_REVIEW',
          executionPhase: 'AWAITING_COMMIT_REVIEW',
          updatedAt: job.updatedAt,
        },
        data: { status: 'CHANGES_REQUESTED', executionPhase: 'CHANGES_REQUESTED' },
      });
      if (!changed.count)
        throw new InboxImplementationError('Quyết định commit đã thay đổi. Hãy tải lại.', 409, 'REVIEW_NOT_OPEN');
      const updated = await tx.crmBugReport.updateMany({
        where: { id: reportId, status: { in: ['IN_PROGRESS', 'APPROVED'] }, implementationActiveJobId: job.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          clarificationStatus: 'PENDING_AGENT',
          clarificationSummary: null,
          clarifiedAt: null,
          implementationActiveJobId: null,
          implementationApprovedAt: null,
          implementationApprovedByStaffId: null,
          implementationApprovalSourceVersion: null,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          updatedAt: now,
        },
      });
      if (!updated.count)
        throw new InboxImplementationError('Ticket đã thay đổi. Hãy tải lại.', 409, 'REVIEW_NOT_OPEN');
      const comment = await tx.crmBugReportComment.create({
        data: {
          reportId,
          authorType: 'STAFF',
          authorStaffId: actorStaffId,
          kind: 'COMMENT',
          body: `Yêu cầu sửa lại candidate ${job.id}:\n${reason}\n\nGiữ nguyên bằng chứng cũ. Agent lập phương án mới; code/test cần Danny duyệt mới, không commit hoặc deploy.`,
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_CHANGES_REQUESTED',
          note: reason,
          beforeJson: JSON.stringify({ report: JSON.parse(snapshot(report)), candidate: job }),
          afterJson: JSON.stringify({
            jobId: job.id,
            sourceVersion: job.sourceVersion,
            planVersion: job.planVersion,
            reason,
            commentId: comment.id,
            status: 'CHANGES_REQUESTED',
            nextAction: 'AGENT_REPLAN',
            implementationApprovedAt: null,
          }),
        },
      });
      // Durable native follow-up in the SAME transaction: a crash cannot lose the replan event.
      await tx.crmInboxFollowUpJob.create({
        data: {
          id: randomUUID(),
          reportId,
          eventKind: 'REPORTER_COMMENT',
          eventVersion: `review:${job.id}`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
    });
  }

  /** Stores a distinct Danny approval. It never starts code by itself. */
  static async approve(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number,
    expectedPlan?: BugReportPlanReviewCandidate,
    executionOwner: InboxImplementationExecutionOwner = 'AG_WIN',
    modelTier?: InboxImplementationModelTier
  ) {
    const normalizedModelTier = normalizeInboxModelTier(modelTier);
    const approvalResult = await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
      const report = await tx.crmBugReport.findUnique({
        where: { id: reportId },
        include: implementationReportInclude(),
      });
      if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
      if (!isInboxImplementationBaseEligible(report)) {
        throw new InboxImplementationError(
          'Ticket cần ở trạng thái Đã duyệt, có priority và đã đủ rõ trước khi duyệt triển khai.',
          409
        );
      }
      const sourceVersion = inboxImplementationSourceVersion(report);
      const plan = inboxImplementationCurrentPlan(report, sourceVersion);
      const revision = await tx.crmBugReportAudit.findFirst({
        where: { reportId, action: 'DANNY_PLAN_CHANGES_REQUESTED' },
      });
      if (
        (revision && !expectedPlan) ||
        (expectedPlan &&
          (!plan ||
            expectedPlan.planJobId !== plan.id ||
            expectedPlan.sourceVersion !== plan.sourceVersion ||
            expectedPlan.planVersion !== plan.planVersion))
      ) {
        throw new InboxImplementationError(
          'Plan đã thay đổi. Hãy tải lại và duyệt đúng plan mới.',
          409,
          'PLAN_REVIEW_CHANGED'
        );
      }
      if (!inboxImplementationCurrentPlan(report, sourceVersion)) {
        const returnedCandidate = await tx.crmInboxImplementationJob.findFirst({
          where: { reportId, status: 'CHANGES_REQUESTED' },
          select: { id: true },
        });
        if (returnedCandidate) {
          throw new InboxImplementationError(
            'Agent phải đăng plan mới trước khi Danny duyệt code/test lại.',
            409,
            'REPLAN_REQUIRED'
          );
        }
      }
      const alreadyApproved = Boolean(
        report.implementationApprovedAt && report.implementationApprovalSourceVersion === sourceVersion
      );

      if (!alreadyApproved) {
        const now = new Date();
        const current = await tx.crmBugReport.update({
          where: { id: reportId },
          data: {
            implementationApprovedByStaffId: actorStaffId,
            implementationApprovedAt: now,
            implementationApprovalSourceVersion: sourceVersion,
          },
        });
        await tx.crmBugReportAudit.create({
          data: {
            reportId,
            actorStaffId,
            action: 'IMPLEMENTATION_APPROVED',
            note: isAgExecutionOwner(executionOwner)
              ? `Danny đã duyệt ${getExecutionOwnerDisplayName(executionOwner)} chỉ sửa code và chạy kiểm thử trong worktree riêng; commit, push và deploy vẫn cần duyệt riêng.`
              : executionOwner === 'AUTO'
                ? 'Danny đã duyệt Auto-overflow (Zorin AG mặc định, tự tràn sang Mac AG khi đầy slot/offline) chỉ sửa code và chạy kiểm thử trong worktree riêng; commit, push và deploy vẫn cần duyệt riêng.'
                : 'Danny đã duyệt AI chỉ sửa code và chạy kiểm thử trong worktree riêng; commit, push và deploy vẫn cần duyệt riêng.',
            beforeJson: snapshot(report),
            afterJson: snapshot(
              {
                ...report,
                ...current,
                comments: report.comments,
                inboxPlanJobs: report.inboxPlanJobs,
              },
              normalizedModelTier ? { modelTier: normalizedModelTier } : undefined
            ),
          },
        });
      }
      return { sourceVersion, alreadyApproved };
    });
    const queued = await this.enqueueApproved(fastify, reportId, executionOwner, normalizedModelTier);
    const refreshed = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    const planRequested = Boolean(
      refreshed && !inboxImplementationCurrentPlan(refreshed, approvalResult.sourceVersion)
    );
    return { implementationQueued: queued || approvalResult.alreadyApproved, planRequested };
  }

  /** Called only by a ticket event (approval or new native plan), never a poller. */
  static async enqueueApproved(
    fastify: FastifyInstance,
    reportId: number,
    executionOwner: InboxImplementationExecutionOwner = 'AG_WIN',
    modelTier?: InboxImplementationModelTier
  ): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) return false;
    const gate = isInboxImplementationEligible(report);
    if (!gate.eligible || !gate.plan) return false;

    const activeId = report.implementationActiveJobId;
    if (activeId) {
      const active = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({ where: { id: activeId } });
      if (
        active &&
        ['PENDING', 'LEASED', 'RUNNING', 'AWAITING_COMMIT_REVIEW', 'AWAITING_DEPLOY_REVIEW'].includes(active.status)
      )
        return false;
      if (active && active.sourceVersion === gate.sourceVersion && active.planVersion === gate.plan.planVersion)
        return false;
      await clearTicketActiveJob(fastify, report.id, activeId);
    }

    const existing = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        reportId,
        sourceVersion: gate.sourceVersion,
        planVersion: gate.plan.planVersion,
      },
      orderBy: { retrySequence: 'desc' },
    });
    if (existing) {
      await fastify.prisma.crm.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: null },
        data: { implementationActiveJobId: existing.id },
      });
      return false;
    }

    let resolvedModelTier = normalizeInboxModelTier(modelTier);
    if (!resolvedModelTier && fastify.prisma.crm.crmBugReportAudit?.findFirst) {
      try {
        const latestApprovalAudit = await fastify.prisma.crm.crmBugReportAudit.findFirst({
          where: { reportId, action: 'IMPLEMENTATION_APPROVED' },
          orderBy: { createdAt: 'desc' },
        });
        const parsedAfter = safeJsonValue(latestApprovalAudit?.afterJson ?? null) as { modelTier?: unknown } | null;
        resolvedModelTier = normalizeInboxModelTier(parsedAfter?.modelTier);
      } catch {
        // Non-blocking fallback
      }
    }

    const baseProgressLabel = `Chờ ${getExecutionOwnerDisplayName(executionOwner)} tạo handoff cục bộ.`;

    const planVersion = gate.plan.planVersion;
    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    try {
      await fastify.prisma.crm.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          branchName: safeBranchName(ticketKey, id),
          executionOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: resolvedModelTier ? `${baseProgressLabel} [model:${resolvedModelTier}]` : baseProgressLabel,
          expiresAt: new Date(Date.now() + JOB_TTL_MS),
        },
      });
      const claimed = await fastify.prisma.crm.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: null },
        data: { implementationActiveJobId: id },
      });
      if (claimed.count) return true;
      await fastify.prisma.crm.crmInboxImplementationJob.update({
        where: { id },
        data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE' },
      });
      return false;
    } catch (error) {
      if (error && typeof error === 'object' && (error as { code?: string }).code === 'P2002') return false;
      throw error;
    }
  }

  /**
   * Danny's explicit retry authority creates a new, linked execution record.
   * Terminal evidence remains immutable; only the new row can ever be leased.
   */
  static async retryFailed(fastify: FastifyInstance, reportId: number, actorStaffId: number): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = isInboxImplementationExecutionEligible(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn đủ điều kiện để retry implementation.',
        409,
        'RETRY_NOT_ELIGIBLE'
      );
    }
    const failed = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id: report.implementationActiveJobId },
    });
    if (
      !failed ||
      failed.status !== 'FAILED' ||
      failed.sourceVersion !== gate.sourceVersion ||
      failed.planVersion !== gate.plan.planVersion
    ) {
      throw new InboxImplementationError(
        'Retry chỉ áp dụng cho job terminal đang khớp approval và plan.',
        409,
        'RETRY_NOT_ALLOWED'
      );
    }
    if (failed.retrySequence >= MAX_DANNY_RETRY_SEQUENCE) {
      throw new InboxImplementationError(
        'Ticket đã dùng hết hai retry có xác nhận riêng; cần rà soát scope hoặc worktree trước khi tạo authorization mới.',
        409,
        'RETRY_LIMIT_REACHED'
      );
    }

    const planVersion = gate.plan.planVersion;
    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const retryOwner = resolveRetryExecutionOwner(failed.executionOwner);
    const now = new Date();
    const queued = await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          retryOfJobId: failed.id,
          retrySequence: failed.retrySequence + 1,
          branchName: safeBranchName(ticketKey, id),
          executionOwner: retryOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: `Chờ ${getExecutionOwnerDisplayName(retryOwner)} tạo handoff cục bộ.`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
      const attached = await tx.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: failed.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          implementationActiveJobId: id,
          updatedAt: now,
        },
      });
      if (!attached.count) {
        await tx.crmInboxImplementationJob.update({
          where: { id },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE', executionPhase: 'STALE' },
        });
        return false;
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'AGENT_IMPLEMENTATION_RETRY_QUEUED',
          note: 'Danny đã xác nhận retry sạch; handoff Codex IDE mới liên kết job terminal cũ và vẫn dừng trước commit.',
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: 'APPROVED',
            implementationActiveJobId: id,
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      return true;
    });
    return queued;
  }

  /**
   * A named, auditable recovery path for a Worker failure after the ordinary
   * retry budget is exhausted. It cannot be used for code or QA failures and
   * only creates the single next retry-chain entry.
   */
  static async authorizeWorkerRecoveryRetry(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number
  ): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = isInboxImplementationExecutionEligible(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn đủ điều kiện để cấp retry khôi phục Worker.',
        409,
        'WORKER_RECOVERY_RETRY_NOT_ELIGIBLE'
      );
    }
    const planVersion = gate.plan.planVersion;
    const failed = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id: report.implementationActiveJobId },
    });
    if (
      !failed ||
      failed.sourceVersion !== gate.sourceVersion ||
      failed.planVersion !== planVersion ||
      !canAuthorizeWorkerRecoveryRetry(failed)
    ) {
      throw new InboxImplementationError(
        'Quyền retry khôi phục chỉ áp dụng một lần cho lỗi Worker đã được nhận diện sau hai retry thường.',
        409,
        'WORKER_RECOVERY_RETRY_NOT_ALLOWED'
      );
    }

    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const retryOwner = resolveRetryExecutionOwner(failed.executionOwner);
    const now = new Date();
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          retryOfJobId: failed.id,
          retrySequence: failed.retrySequence + 1,
          branchName: safeBranchName(ticketKey, id),
          executionOwner: retryOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: `Chờ ${getExecutionOwnerDisplayName(retryOwner)} tạo handoff cục bộ.`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
      const attached = await tx.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: failed.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          implementationActiveJobId: id,
          updatedAt: now,
        },
      });
      if (!attached.count) {
        await tx.crmInboxImplementationJob.update({
          where: { id },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE', executionPhase: 'STALE' },
        });
        return false;
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_WORKER_RECOVERY_RETRY_AUTHORIZED',
          note: 'Danny đã xác nhận một retry khôi phục sau khi Worker được sửa. Quyền này chỉ áp dụng cho lỗi hạ tầng đã nhận diện; job mới vẫn chỉ chạy code/test và dừng trước commit.',
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: 'APPROVED',
            implementationActiveJobId: id,
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      return true;
    });
  }

  /** One additional, separately audited recovery only after a successful read-only schema diagnostic. */
  static async authorizeSchemaRecoveryRetry(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number
  ): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = isInboxImplementationExecutionEligible(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn đủ điều kiện để cấp retry sau khi sửa schema.',
        409,
        'SCHEMA_RECOVERY_RETRY_NOT_ELIGIBLE'
      );
    }
    const failed = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id: report.implementationActiveJobId },
    });
    const diagnostic = await fastify.prisma.crm.crmBugReportAudit.findFirst({
      where: { reportId, action: SCHEMA_RECOVERY_DIAGNOSTIC_ACTION },
      orderBy: { createdAt: 'desc' },
    });
    if (
      !failed ||
      failed.sourceVersion !== gate.sourceVersion ||
      failed.planVersion !== gate.plan.planVersion ||
      !canAuthorizeSchemaRecoveryRetry(failed, diagnostic)
    ) {
      throw new InboxImplementationError(
        'Quyền retry này chỉ áp dụng một lần sau chẩn đoán chỉ-đọc đã xác minh lỗi schema cho đúng job hiện tại.',
        409,
        'SCHEMA_RECOVERY_RETRY_NOT_ALLOWED'
      );
    }
    const planVersion = gate.plan.planVersion;
    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const retryOwner = resolveRetryExecutionOwner(failed.executionOwner);
    const now = new Date();
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          retryOfJobId: failed.id,
          retrySequence: failed.retrySequence + 1,
          branchName: safeBranchName(ticketKey, id),
          executionOwner: retryOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: `Chờ ${getExecutionOwnerDisplayName(retryOwner)} tạo handoff cục bộ.`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
      const attached = await tx.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: failed.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          implementationActiveJobId: id,
          updatedAt: now,
        },
      });
      if (!attached.count) {
        await tx.crmInboxImplementationJob.update({
          where: { id },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE', executionPhase: 'STALE' },
        });
        return false;
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_SCHEMA_RECOVERY_RETRY_AUTHORIZED',
          note: 'Danny đã xác nhận một retry sau khi chẩn đoán chỉ-đọc xác minh schema structured output đã được sửa. Job mới chỉ chạy code/test và dừng trước commit.',
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: 'APPROVED',
            implementationActiveJobId: id,
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      return true;
    });
  }

  /**
   * Returns only terminal runner failures that are still the ticket's active
   * job and have not yet received a trusted harness self-check. The worker
   * learns no ticket content from this queue.
   */
  static async qualityGateRecoverySelfCheckCandidates(
    fastify: FastifyInstance
  ): Promise<Array<{ id: string; rootCause: QualityGateRecoveryRootCause }>> {
    const jobs = await fastify.prisma.crm.crmInboxImplementationJob.findMany({
      where: {
        status: 'FAILED',
        retrySequence: { in: [MAX_DANNY_RETRY_SEQUENCE, LEGACY_GAME_BK_PRIVATE_QA_RETRY_SEQUENCE] },
        failureCode: 'QUALITY_GATE_FAILED',
      },
      select: {
        id: true,
        retrySequence: true,
        testsJson: true,
        report: {
          select: {
            implementationActiveJobId: true,
            audits: {
              where: { action: QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION },
              select: { action: true, afterJson: true },
              orderBy: { createdAt: 'desc' },
              take: 8,
            },
          },
        },
      },
      take: 8,
    });
    return jobs.flatMap((job) => {
      const rootCause = qualityGateRecoveryRootCauseForRetrySequence(job.retrySequence, job.testsJson);
      if (
        job.report.implementationActiveJobId !== job.id ||
        !rootCause ||
        job.report.audits.some((audit) =>
          canAuthorizeQualityGateRecoveryRetry(
            {
              id: job.id,
              status: 'FAILED',
              retrySequence: job.retrySequence,
              failureCode: 'QUALITY_GATE_FAILED',
              testsJson: job.testsJson,
            },
            audit
          )
        )
      ) {
        return [];
      }
      return [{ id: job.id, rootCause }];
    });
  }

  /** Records sanitized proof from the trusted worker's private visual-QA harness. */
  static async recordQualityGateRecoverySelfCheck(
    fastify: FastifyInstance,
    id: string,
    raw: unknown
  ): Promise<boolean> {
    const result = raw && typeof raw === 'object' ? (raw as { selfCheck?: unknown; rootCause?: unknown }) : {};
    if (result.selfCheck !== 'PASSED') {
      throw new InboxImplementationError(
        'Chẩn đoán cổng kiểm thử không hợp lệ.',
        422,
        'QUALITY_GATE_SELF_CHECK_INVALID'
      );
    }
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id },
      select: {
        id: true,
        reportId: true,
        status: true,
        retrySequence: true,
        failureCode: true,
        testsJson: true,
        report: {
          select: {
            implementationActiveJobId: true,
            audits: {
              where: { action: QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION },
              select: { action: true, afterJson: true },
              orderBy: { createdAt: 'desc' },
              take: 8,
            },
          },
        },
      },
    });
    if (
      !job ||
      job.report.implementationActiveJobId !== job.id ||
      job.status !== 'FAILED' ||
      job.failureCode !== 'QUALITY_GATE_FAILED' ||
      !qualityGateRecoveryRootCauseForRetrySequence(job.retrySequence, job.testsJson)
    ) {
      throw new InboxImplementationError(
        'Chẩn đoán chỉ áp dụng cho đúng job quality gate đã ghi nhận category recovery.',
        409,
        'QUALITY_GATE_SELF_CHECK_NOT_ELIGIBLE'
      );
    }
    const rootCause = qualityGateRecoveryRootCauseForRetrySequence(job.retrySequence, job.testsJson);
    if (!rootCause || result.rootCause !== rootCause) {
      throw new InboxImplementationError(
        'Chẩn đoán cổng kiểm thử không khớp failure category đã ghi nhận.',
        422,
        'QUALITY_GATE_SELF_CHECK_INVALID'
      );
    }
    const evidence = JSON.stringify({
      jobId: job.id,
      rootCause,
      selfCheck: 'PASSED',
      harness: 'private-synthetic-visual-qa-v1',
    });
    const existing = job.report.audits.some((audit) =>
      canAuthorizeQualityGateRecoveryRetry(
        {
          id: job.id,
          status: job.status,
          retrySequence: job.retrySequence,
          failureCode: job.failureCode,
          testsJson: job.testsJson,
        },
        audit
      )
    );
    if (existing) return false;
    const now = new Date();
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmBugReport.update({ where: { id: job.reportId }, data: { updatedAt: now } });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION,
          note: 'Worker đã xác minh private visual QA harness bằng hai session tổng hợp; chỉ category QA đã ghi nhận có thể retry lại.',
          afterJson: evidence,
        },
      });
    });
    return true;
  }

  /** One final, audited recovery after a verified quality-gate infrastructure repair. */
  static async authorizeQualityGateRecoveryRetry(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number
  ): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: {
        ...implementationReportInclude(),
        audits: {
          where: { action: QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION },
          select: { action: true, afterJson: true },
          orderBy: { createdAt: 'desc' },
          take: 8,
        },
      },
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = isInboxImplementationExecutionEligible(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn đủ điều kiện để cấp retry sau khi sửa cổng kiểm thử.',
        409,
        'QUALITY_GATE_RECOVERY_RETRY_NOT_ELIGIBLE'
      );
    }
    const failed = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id: report.implementationActiveJobId },
    });
    if (
      !failed ||
      failed.sourceVersion !== gate.sourceVersion ||
      failed.planVersion !== gate.plan.planVersion ||
      !canAuthorizeQualityGateRecoveryRetry(
        failed,
        report.audits.find((audit) => audit.action === QUALITY_GATE_RECOVERY_DIAGNOSTIC_ACTION)
      )
    ) {
      throw new InboxImplementationError(
        'Quyền retry này chỉ áp dụng một lần sau khi đã sửa cổng kiểm thử cho đúng job quality gate bị dừng.',
        409,
        'QUALITY_GATE_RECOVERY_RETRY_NOT_ALLOWED'
      );
    }

    const planVersion = gate.plan.planVersion;
    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const retryOwner = resolveRetryExecutionOwner(failed.executionOwner);
    const now = new Date();
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          retryOfJobId: failed.id,
          retrySequence: failed.retrySequence + 1,
          branchName: safeBranchName(ticketKey, id),
          executionOwner: retryOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: `Chờ ${getExecutionOwnerDisplayName(retryOwner)} tạo handoff cục bộ.`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
      const attached = await tx.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: failed.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          implementationActiveJobId: id,
          updatedAt: now,
        },
      });
      if (!attached.count) {
        await tx.crmInboxImplementationJob.update({
          where: { id },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE', executionPhase: 'STALE' },
        });
        return false;
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          // crmBugReportAudit.action is VARCHAR(40); keep this durable event
          // below that database boundary so the authorization transaction
          // cannot create a job and then roll back while writing its audit.
          action: 'DANNY_GATE_RECOVERY_RETRY_AUTH',
          note: 'Đã xác nhận một retry cuối sau khi cổng kiểm thử được sửa và kiểm chứng. Job mới chỉ chạy code/test trong worktree riêng; commit và deploy vẫn bị chặn bởi quality gate.',
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: 'APPROVED',
            implementationActiveJobId: id,
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      return true;
    });
  }

  /** One audited retry after the verified Next private-output locking repair. */
  static async authorizeBuildLockRecoveryRetry(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number
  ): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = isInboxImplementationExecutionEligible(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn đủ điều kiện để cấp retry sau khi sửa lock build.',
        409,
        'BUILD_LOCK_RECOVERY_RETRY_NOT_ELIGIBLE'
      );
    }
    const planVersion = gate.plan.planVersion;
    const failed = await fastify.prisma.crm.crmInboxImplementationJob.findUnique({
      where: { id: report.implementationActiveJobId },
    });
    if (
      !failed ||
      failed.sourceVersion !== gate.sourceVersion ||
      failed.planVersion !== planVersion ||
      !canAuthorizeBuildLockRecoveryRetry(failed)
    ) {
      throw new InboxImplementationError(
        'Quyền retry này chỉ áp dụng một lần cho đúng lỗi lock build đã được ghi nhận và sửa.',
        409,
        'BUILD_LOCK_RECOVERY_RETRY_NOT_ALLOWED'
      );
    }

    const id = randomUUID();
    const ticketKey = formatBugReportKey(report.id, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const retryOwner = resolveRetryExecutionOwner(failed.executionOwner);
    const now = new Date();
    return fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.create({
        data: {
          id,
          reportId,
          sourceVersion: gate.sourceVersion,
          planVersion,
          retryOfJobId: failed.id,
          retrySequence: failed.retrySequence + 1,
          branchName: safeBranchName(ticketKey, id),
          executionOwner: retryOwner,
          executionPhase: 'IDE_PROVISIONING_PENDING',
          ideProvisioningRequestId: randomUUID(),
          progressLabel: `Chờ ${getExecutionOwnerDisplayName(retryOwner)} tạo handoff cục bộ.`,
          expiresAt: new Date(now.getTime() + JOB_TTL_MS),
        },
      });
      const attached = await tx.crmBugReport.updateMany({
        where: { id: reportId, implementationActiveJobId: failed.id },
        data: {
          status: 'APPROVED',
          statusSort: 0,
          startedAt: null,
          resolvedAt: null,
          closedAt: null,
          implementationActiveJobId: id,
          updatedAt: now,
        },
      });
      if (!attached.count) {
        await tx.crmInboxImplementationJob.update({
          where: { id },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE', executionPhase: 'STALE' },
        });
        return false;
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_BUILD_LOCK_RECOVERY_AUTH',
          note: 'Đã xác nhận một retry sau khi cơ chế khóa build riêng được sửa và kiểm chứng. Job mới chỉ chạy code/test trong worktree riêng; commit và deploy vẫn bị chặn bởi quality gate.',
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: 'APPROVED',
            implementationActiveJobId: id,
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      return true;
    });
  }

  /**
   * Danny's commit approval reuses the exact retained review job.  It never
   * creates a fresh patch, stages arbitrary files, pushes, merges, or deploys.
   * The Mac worker receives a short-lived lease for one fixed commit operation.
   */
  static async approveCommit(fastify: FastifyInstance, reportId: number, actorStaffId: number): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = resolveInboxImplementationCheckpointGate(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn ở checkpoint duyệt commit hợp lệ.',
        409,
        'COMMIT_NOT_ELIGIBLE'
      );
    }
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        id: report.implementationActiveJobId,
        reportId,
        status: 'AWAITING_COMMIT_REVIEW',
        sourceVersion: gate.sourceVersion,
        planVersion: gate.plan.planVersion,
      },
    });
    if (!job || !safeFileList(safeJsonValue(job.changedFilesJson)).length) {
      throw new InboxImplementationError(
        'Không có danh sách tệp review an toàn để commit. Hãy retry code/test thay vì commit mù.',
        409,
        'COMMIT_REVIEW_ARTIFACT_MISSING'
      );
    }
    if (isSupportedImplementationOwner(job.executionOwner)) {
      const now = new Date();
      return fastify.prisma.crm.$transaction(async (tx) => {
        const updated = await tx.crmInboxImplementationJob.updateMany({
          where: { id: job.id, status: 'AWAITING_COMMIT_REVIEW', updatedAt: job.updatedAt },
          data: {
            status: 'PENDING',
            executionPhase: 'IDE_COMMIT_HANDOFF',
            ideReceiptNonce: randomUUID(),
            updatedAt: now,
          },
        });
        if (!updated.count) return false;
        await tx.crmBugReportAudit.create({
          data: {
            reportId,
            actorStaffId,
            action: 'DANNY_COMMIT_APPROVED',
            note: 'Danny đã duyệt commit trong Codex IDE; Worker Mac không nhận commit job.',
            beforeJson: snapshot(report),
            afterJson: await releaseApprovalSnapshot(tx, report, job),
          },
        });
        if (typeof (tx as { crmBugReport?: { update?: unknown } }).crmBugReport?.update === 'function') {
          await tx.crmBugReport.update({
            where: { id: reportId },
            data: { updatedAt: now },
          });
        } else if (typeof (tx as { crmBugReport?: { updateMany?: unknown } }).crmBugReport?.updateMany === 'function') {
          await tx.crmBugReport.updateMany({
            where: { id: reportId },
            data: { updatedAt: now },
          });
        }
        return true;
      });
    }
    const qualityGate = evaluateInboxImplementationQualityGate({
      changedFiles: safeJsonValue(job.changedFilesJson),
      tests: safeJsonValue(job.testsJson),
    });
    if (!qualityGate.eligible) {
      throw new InboxImplementationError(`Không thể duyệt commit: ${qualityGate.reason}`, 409, 'QUALITY_GATE_BLOCKED');
    }
    const now = new Date();
    const queued = await fastify.prisma.crm.$transaction(async (tx) => {
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'AWAITING_COMMIT_REVIEW', updatedAt: job.updatedAt },
        data: {
          status: 'PENDING',
          executionPhase: 'COMMIT_APPROVED',
          failureCode: null,
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          updatedAt: now,
        },
      });
      if (!updated.count) return false;
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_COMMIT_APPROVED',
          note: 'Danny đã duyệt commit bản diff đã review. Worker Mac chỉ được stage các tệp đã ghi nhận, commit vào branch riêng, rồi dừng chờ deploy.',
          beforeJson: snapshot(report),
          afterJson: await releaseApprovalSnapshot(tx, report, job),
        },
      });
      if (typeof (tx as { crmBugReport?: { update?: unknown } }).crmBugReport?.update === 'function') {
        await tx.crmBugReport.update({
          where: { id: reportId },
          data: { updatedAt: now },
        });
      } else if (typeof (tx as { crmBugReport?: { updateMany?: unknown } }).crmBugReport?.updateMany === 'function') {
        await tx.crmBugReport.updateMany({
          where: { id: reportId },
          data: { updatedAt: now },
        });
      }
      return true;
    });
    return queued;
  }

  /** Danny may authorize deployment only for the exact commit produced by the prior commit gate. */
  static async approveDeploy(fastify: FastifyInstance, reportId: number, actorStaffId: number): Promise<boolean> {
    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    const gate = resolveInboxImplementationCheckpointGate(report);
    if (!gate.eligible || !gate.plan || !report.implementationActiveJobId) {
      throw new InboxImplementationError(
        'Ticket không còn ở checkpoint duyệt deploy hợp lệ.',
        409,
        'DEPLOY_NOT_ELIGIBLE'
      );
    }
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        id: report.implementationActiveJobId,
        reportId,
        status: 'AWAITING_DEPLOY_REVIEW',
        sourceVersion: gate.sourceVersion,
        planVersion: gate.plan.planVersion,
      },
    });
    if (!job?.commitSha) {
      throw new InboxImplementationError('Không có commit đã duyệt để deploy.', 409, 'DEPLOY_COMMIT_MISSING');
    }
    if (isAgExecutionOwner(job.executionOwner) || job.executionOwner === 'IDE') {
      const engineLabel = getExecutionOwnerDisplayName(job.executionOwner);
      const deployProgressLabel = `${engineLabel} đang tự động merge main và triển khai production...`;
      return fastify.prisma.crm.$transaction(async (tx) => {
        await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${reportId} FOR UPDATE`);
        const unchanged = await tx.crmInboxImplementationJob.findUnique({ where: { id: job.id } });
        if (!unchanged || unchanged.status !== 'AWAITING_DEPLOY_REVIEW') return false;
        const afterJson = await releaseApprovalSnapshot(tx, report, job);
        const existing = await tx.crmBugReportAudit.findFirst({
          where: { reportId, actorStaffId, action: 'DANNY_DEPLOY_APPROVED', afterJson },
        });
        if (existing) {
          if (unchanged.executionPhase !== 'DEPLOY_APPROVED') {
            await tx.crmInboxImplementationJob.updateMany({
              where: { id: job.id },
              data: {
                executionPhase: 'DEPLOY_APPROVED',
                progressLabel: deployProgressLabel,
                updatedAt: new Date(),
              },
            });
          }
          return true;
        }
        await tx.crmBugReportAudit.create({
          data: {
            reportId,
            actorStaffId,
            action: 'DANNY_DEPLOY_APPROVED',
            note: `Danny đã duyệt deploy do ${engineLabel} thực hiện. Inbox đang tự động merge và chờ release receipt đã xác minh.`,
            beforeJson: snapshot(report),
            afterJson,
          },
        });
        await tx.crmInboxImplementationJob.updateMany({
          where: { id: job.id },
          data: {
            executionPhase: 'DEPLOY_APPROVED',
            progressLabel: deployProgressLabel,
            updatedAt: new Date(),
          },
        });
        if (typeof (tx as { crmBugReport?: { update?: unknown } }).crmBugReport?.update === 'function') {
          await tx.crmBugReport.update({
            where: { id: reportId },
            data: { updatedAt: new Date() },
          });
        } else if (typeof (tx as { crmBugReport?: { updateMany?: unknown } }).crmBugReport?.updateMany === 'function') {
          await tx.crmBugReport.updateMany({
            where: { id: reportId },
            data: { updatedAt: new Date() },
          });
        }
        return true;
      });
    }
    const recoveryComments = await fastify.prisma.crm.crmBugReportComment.findMany({
      where: {
        reportId,
        authorType: 'AGENT',
        kind: 'COMMENT',
        body: { contains: `Patch / job: ${job.id}` },
      },
      select: { body: true },
      take: 2,
    });
    const preRecoveryTests = qualityTestsForCheckpointApproval(job.testsJson, job.failureCode);
    const qualityTests = recoverLegacyDeployQualityEvidence(
      job.testsJson,
      job.failureCode,
      job.id,
      recoveryComments.map((comment) => comment.body)
    );
    const recoveredLegacyEvidence = !preRecoveryTests.length && qualityTests.length > 0;
    const qualityGate = evaluateInboxImplementationQualityGate({
      changedFiles: safeJsonValue(job.changedFilesJson),
      tests: qualityTests,
    });
    if (!qualityGate.eligible) {
      throw new InboxImplementationError(`Không thể duyệt deploy: ${qualityGate.reason}`, 409, 'QUALITY_GATE_BLOCKED');
    }
    const now = new Date();
    return fastify.prisma.crm.$transaction(async (tx) => {
      const updated = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'AWAITING_DEPLOY_REVIEW', updatedAt: job.updatedAt },
        data: {
          status: 'PENDING',
          executionPhase: 'DEPLOY_APPROVED',
          progressLabel: 'Worker Mac đang tự động merge main và triển khai production...',
          failureCode: null,
          testsJson: JSON.stringify(qualityTests),
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          updatedAt: now,
        },
      });
      if (!updated.count) return false;
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: 'DANNY_DEPLOY_APPROVED',
          note: `Danny đã duyệt deploy. Worker Mac chỉ được merge commit đã ghi nhận, push main, chạy pipeline production và xác minh release marker.${recoveredLegacyEvidence ? ' Đã khôi phục bằng chứng test từ review record bất biến sau gián đoạn deploy cũ.' : ''}`,
          beforeJson: snapshot(report),
          afterJson: await releaseApprovalSnapshot(tx, report, { ...job, testsJson: JSON.stringify(qualityTests) }),
        },
      });
      if (typeof (tx as { crmBugReport?: { update?: unknown } }).crmBugReport?.update === 'function') {
        await tx.crmBugReport.update({
          where: { id: reportId },
          data: { updatedAt: now },
        });
      } else if (typeof (tx as { crmBugReport?: { updateMany?: unknown } }).crmBugReport?.updateMany === 'function') {
        await tx.crmBugReport.updateMany({
          where: { id: reportId },
          data: { updatedAt: now },
        });
      }
      return true;
    });
  }

  /**
   * Durable outbox recovery for a previously recorded Danny approval. This is
   * invoked by the existing worker claim/fallback path only; it never approves
   * a ticket or starts code, and it is idempotent per source + event kind.
   */
  static async recoverApprovedPlanEvents(fastify: FastifyInstance): Promise<number> {
    const reports = await fastify.prisma.crm.crmBugReport.findMany({
      where: {
        status: 'APPROVED',
        priority: { not: null },
        clarificationStatus: 'READY',
        implementationApprovedAt: { not: null },
      },
      include: implementationReportInclude(),
      orderBy: { implementationApprovedAt: 'asc' },
      take: 20,
    });
    let queued = 0;
    for (const report of reports) {
      const sourceVersion = inboxImplementationSourceVersion(report);
      if (report.implementationApprovalSourceVersion !== sourceVersion) continue;
      if (inboxImplementationCurrentPlan(report, sourceVersion)) continue;
      if (await InboxPlanService.enqueue(fastify, report.id, 'IMPLEMENTATION_APPROVAL')) queued += 1;
    }
    return queued;
  }

  /**
   * Repair only a retryable job that was incorrectly marked stale after its
   * own `start` moved the report to IN_PROGRESS. This is an outbox recovery
   * for the exact existing source/plan/job; it neither records approval nor
   * creates a second worktree or job.
   */
  static async recoverInterruptedImplementationJobs(fastify: FastifyInstance): Promise<number> {
    const reports = await fastify.prisma.crm.crmBugReport.findMany({
      where: {
        status: 'IN_PROGRESS',
        priority: { not: null },
        clarificationStatus: 'READY',
        implementationApprovedAt: { not: null },
      },
      include: implementationReportInclude(),
      orderBy: { startedAt: 'asc' },
      take: 20,
    });
    let restored = 0;
    for (const report of reports) {
      const gate = isInboxImplementationExecutionEligible(report);
      if (!gate.eligible || !gate.plan) continue;
      const planVersion = gate.plan.planVersion;
      const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
        where: {
          id: report.implementationActiveJobId || undefined,
          reportId: report.id,
          sourceVersion: gate.sourceVersion,
          planVersion,
          OR: [
            {
              status: 'STALE',
              failureCode: 'STALE_APPROVAL_OR_PLAN',
              attemptCount: { lt: RETRY_LIMIT },
            },
            // One bounded repair for a worker that ran the pre-fix conflicting
            // CLI flags while the API was rolling forward. The marker lets
            // claim grant exactly one fourth invocation, never a retry loop.
            {
              status: 'FAILED',
              failureCode: 'CODEX_EXEC_EXIT_2',
              attemptCount: RETRY_LIMIT,
            },
            // A process that exited without a lifecycle notification can leave
            // a RUNNING lease to expire. Once the worker gains close-event
            // handling, allow exactly one marked recovery of that same job.
            {
              status: 'PENDING',
              failureCode: 'LEASE_EXPIRED',
              attemptCount: RETRY_LIMIT + 1,
            },
            // The one process-lifecycle recovery was already consumed and its
            // replacement lease expired. Keep this exact job visible as a
            // terminal failure instead of leaving the ticket indefinitely
            // IN_PROGRESS with an unclaimable PENDING row.
            {
              status: 'PENDING',
              failureCode: 'LEASE_EXPIRED',
              attemptCount: { gte: RETRY_LIMIT + 2 },
            },
          ],
        },
      });
      if (!job) continue;
      // Keep the original active-job pointer when it already names this exact
      // recoverable job. A different pointer is a hard stop: never replace a
      // possible concurrent execution.
      if (report.implementationActiveJobId && report.implementationActiveJobId !== job.id) continue;
      const exhaustedLeaseRecovery =
        job.status === 'PENDING' && job.failureCode === 'LEASE_EXPIRED' && job.attemptCount >= RETRY_LIMIT + 2;
      if (exhaustedLeaseRecovery) {
        const now = new Date();
        const failed = await fastify.prisma.crm.$transaction(async (tx) => {
          const terminalized = await tx.crmInboxImplementationJob.updateMany({
            where: {
              id: job.id,
              status: 'PENDING',
              failureCode: 'LEASE_EXPIRED',
              attemptCount: { gte: RETRY_LIMIT + 2 },
            },
            data: {
              status: 'FAILED',
              failureCode: 'LEASE_EXPIRED',
              leaseToken: null,
              leasedBy: null,
              leaseExpiresAt: null,
              processPid: null,
              executionPhase: 'FAILED',
              completedAt: now,
              retainUntil: new Date(now.getTime() + FAILURE_RETENTION_MS),
            },
          });
          if (!terminalized.count) return false;
          const updated = await tx.crmBugReport.update({
            where: { id: report.id },
            data: { status: 'APPROVED', statusSort: 0, updatedAt: now },
          });
          await tx.crmBugReportAudit.create({
            data: {
              reportId: report.id,
              action: 'AGENT_IMPLEMENTATION_FAILED',
              note: 'Implementation worker đã dừng sau số lần thử an toàn; giữ worktree để Danny rà soát.',
              beforeJson: snapshot(report),
              afterJson: snapshot({
                ...report,
                ...updated,
                comments: report.comments,
                inboxPlanJobs: report.inboxPlanJobs,
              }),
            },
          });
          return true;
        });
        if (failed) {
          await clearGlobalPermit(fastify, job.id);
          restored += 1;
        }
        continue;
      }
      const recoveryKind =
        job.status === 'FAILED' ? 'CLI_ARGUMENTS' : job.failureCode === 'LEASE_EXPIRED' ? 'CLI_PROCESS' : 'STALE';
      const recovered = await fastify.prisma.crm.$transaction(async (tx) => {
        const reset = await tx.crmInboxImplementationJob.updateMany({
          where: {
            id: job.id,
            status: job.status,
            failureCode:
              recoveryKind === 'CLI_ARGUMENTS'
                ? 'CODEX_EXEC_EXIT_2'
                : recoveryKind === 'CLI_PROCESS'
                  ? 'LEASE_EXPIRED'
                  : 'STALE_APPROVAL_OR_PLAN',
          },
          data: {
            status: 'PENDING',
            failureCode:
              recoveryKind === 'CLI_ARGUMENTS'
                ? CLI_ARGUMENTS_RECOVERY_ATTEMPT
                : recoveryKind === 'CLI_PROCESS'
                  ? CLI_PROCESS_RECOVERY_ATTEMPT
                  : null,
            leaseToken: null,
            leasedBy: null,
            leaseExpiresAt: null,
          },
        });
        if (!reset.count) return false;
        if (report.implementationActiveJobId === job.id) return true;
        const attached = await tx.crmBugReport.updateMany({
          where: { id: report.id, implementationActiveJobId: null },
          data: { implementationActiveJobId: job.id },
        });
        if (attached.count) return true;
        await tx.crmInboxImplementationJob.updateMany({
          where: { id: job.id, status: 'PENDING' },
          data: { status: 'STALE', failureCode: 'ACTIVE_JOB_RACE' },
        });
        return false;
      });
      if (recovered) restored += 1;
    }
    return restored;
  }

  static async claim(fastify: FastifyInstance, workerId: string): Promise<InboxImplementationWorkerJob | null> {
    const worker = safeWorkerId(workerId);
    const now = new Date();
    const expired = await fastify.prisma.crm.crmInboxImplementationJob.findMany({
      where: { status: { in: ['LEASED', 'RUNNING'] }, leaseExpiresAt: { lte: now }, expiresAt: { gt: now } },
      take: 20,
    });
    for (const job of expired) {
      const expiredLease = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: { in: ['LEASED', 'RUNNING'] }, leaseExpiresAt: { lte: now } },
        data: {
          status: 'FAILED',
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          executionPhase: 'FAILED',
          failureCode: 'LEASE_EXPIRED',
          retainUntil: new Date(now.getTime() + FAILURE_RETENTION_MS),
        },
      });
      if (!expiredLease.count) continue;
      await fastify.prisma.crm.crmBugReport.updateMany({
        where: { id: job.reportId, implementationActiveJobId: job.id, status: 'IN_PROGRESS' },
        data: { status: 'APPROVED', statusSort: 0 },
      });
      await fastify.prisma.crm.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: 'AGENT_IMPLEMENTATION_FAILED',
          note: 'Lease implementation đã hết hạn; worker dừng an toàn, giữ worktree và chờ Danny quyết định retry liên kết.',
          beforeJson: '{}',
          afterJson: '{}',
        },
      });
      await clearGlobalPermit(fastify, job.id);
    }

    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        status: 'PENDING',
        expiresAt: { gt: now },
        OR: [
          // Commit approval deliberately reuses the reviewed job, whose first
          // attempt was the completed code/test run. It is still exactly one
          // separate fixed operation, not a retry of Codex execution.
          { executionPhase: 'COMMIT_APPROVED' },
          { executionPhase: 'DEPLOY_APPROVED' },
          { attemptCount: { lt: 1 } },
          {
            retryOfJobId: null,
            attemptCount: RETRY_LIMIT,
            failureCode: CLI_ARGUMENTS_RECOVERY_ATTEMPT,
          },
          {
            retryOfJobId: null,
            attemptCount: RETRY_LIMIT + 1,
            failureCode: CLI_PROCESS_RECOVERY_ATTEMPT,
          },
        ],
      },
      include: { report: { include: implementationReportInclude() } },
      orderBy: { createdAt: 'asc' },
    });
    if (!job) return null;
    const gate = isInboxImplementationExecutionEligible(job.report);
    const operation =
      job.executionPhase === 'COMMIT_APPROVED'
        ? 'COMMIT'
        : job.executionPhase === 'DEPLOY_APPROVED'
          ? 'DEPLOY'
          : 'CODE_TEST';
    if (
      !gate.eligible ||
      !gate.plan ||
      job.report.implementationActiveJobId !== job.id ||
      job.sourceVersion !== gate.sourceVersion ||
      job.planVersion !== gate.plan.planVersion
    ) {
      await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'PENDING' },
        data: { status: 'STALE', failureCode: 'STALE_APPROVAL_OR_PLAN' },
      });
      await clearTicketActiveJob(fastify, job.reportId, job.id);
      return null;
    }
    const reviewedFiles = safeFileList(safeJsonValue(job.changedFilesJson));
    if (
      operation !== 'CODE_TEST' &&
      (!reviewedFiles.length || !job.worktreePath || (operation === 'DEPLOY' && !job.commitSha))
    ) {
      await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
        where: { id: job.id, status: 'PENDING', executionPhase: { in: ['COMMIT_APPROVED', 'DEPLOY_APPROVED'] } },
        data: {
          status: operation === 'DEPLOY' ? 'AWAITING_DEPLOY_REVIEW' : 'AWAITING_COMMIT_REVIEW',
          executionPhase: operation === 'DEPLOY' ? 'AWAITING_DEPLOY_REVIEW' : 'AWAITING_COMMIT_REVIEW',
          failureCode: 'COMMIT_REVIEW_ARTIFACT_MISSING',
        },
      });
      return null;
    }
    let releaseManifestDigest: string | null = null;
    if (operation === 'DEPLOY') {
      const reviewAudit = await fastify.prisma.crm.crmBugReportAudit.findFirst({
        where: { reportId: job.reportId, action: 'AGENT_IMPLEMENTATION_REVIEW_READY', afterJson: { contains: job.id } },
        orderBy: { id: 'desc' },
      });
      const manifest = readReleaseManifest(reviewAudit?.afterJson || null);
      const tests = qualityTestsForCheckpointApproval(job.testsJson, job.failureCode);
      if (!manifest || !matchesReleaseManifest(manifest, job, tests)) {
        await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
          where: { id: job.id, status: 'PENDING', executionPhase: 'DEPLOY_APPROVED' },
          data: {
            status: 'AWAITING_DEPLOY_REVIEW',
            executionPhase: 'AWAITING_DEPLOY_REVIEW',
            failureCode: 'RELEASE_MANIFEST_MISSING',
          },
        });
        return null;
      }
      releaseManifestDigest = manifest.digest;
    }

    await fastify.prisma.crm.crmInboxImplementationWorkerLock.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });
    const permit = await fastify.prisma.crm.crmInboxImplementationWorkerLock.updateMany({
      where: { id: 1, activeJobId: null },
      data: { activeJobId: job.id },
    });
    if (!permit.count) return null;
    const leaseToken = randomUUID();
    const leased = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: { id: job.id, status: 'PENDING', updatedAt: job.updatedAt },
      data: {
        status: 'LEASED',
        attemptCount: { increment: 1 },
        leaseToken,
        leasedBy: worker,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
      },
    });
    if (!leased.count) {
      await clearGlobalPermit(fastify, job.id);
      return null;
    }
    return {
      id: job.id,
      ticketId: job.report.id,
      ticketKey: formatBugReportKey(job.report.id, job.report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG'),
      sourceVersion: job.sourceVersion,
      planVersion: job.planVersion,
      branchName: job.branchName,
      commitSha: job.commitSha,
      releaseManifestDigest,
      operation,
      reviewedFiles,
      retryOfJobId: job.retryOfJobId,
      context: {
        requestType: job.report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG',
        title: clean(job.report.title, 180),
        description: clean(job.report.description, 2_000),
        priority: job.report.priority as InboxImplementationWorkerJob['context']['priority'],
        clarificationSummary: job.report.clarificationSummary ? clean(job.report.clarificationSummary, 1_200) : null,
        businessContext: job.report.businessContext ? clean(job.report.businessContext, 2_000) : null,
        sourcePath: clean(job.report.sourcePath, 500),
      },
      leaseToken,
      attemptCount: job.attemptCount + 1,
    };
  }

  static async start(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    workerId: unknown,
    worktreePath: unknown,
    processId: unknown
  ): Promise<boolean> {
    const path = safeWorktreePath(worktreePath);
    const worker = safeWorkerId(workerId);
    const pid = safeProcessId(processId);
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: 'LEASED', leaseToken, leasedBy: worker, leaseExpiresAt: { gt: new Date() } },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job) throw new InboxImplementationError('Lease implementation đã hết hạn.', 409, 'LEASE_EXPIRED');
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      await fastify.prisma.crm.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: 'STALE',
          failureCode: 'STALE_BEFORE_START',
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          executionPhase: 'STALE',
        },
      });
      await clearGlobalPermit(fastify, id);
      await clearTicketActiveJob(fastify, job.reportId, id);
      return false;
    }
    const now = new Date();
    await fastify.prisma.crm.$transaction(async (tx) => {
      const updated = await tx.crmBugReport.update({
        where: { id: job.reportId },
        data: {
          status: 'IN_PROGRESS',
          statusSort: 0,
          startedAt: job.report.startedAt ?? now,
          resolvedAt: null,
          closedAt: null,
        },
      });
      await tx.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: 'RUNNING',
          worktreePath: path,
          startedAt: now,
          leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
          leaseHeartbeatAt: now,
          processPid: pid,
          executionPhase:
            job.executionPhase === 'COMMIT_APPROVED'
              ? 'COMMITTING'
              : job.executionPhase === 'DEPLOY_APPROVED'
                ? 'DEPLOYING'
                : 'CODEX_RUNNING',
          progressLabel:
            job.executionPhase === 'COMMIT_APPROVED'
              ? 'Worker Mac đang tạo commit từ bản diff đã duyệt.'
              : job.executionPhase === 'DEPLOY_APPROVED'
                ? 'Worker Mac đang merge và triển khai commit đã duyệt.'
                : IMPLEMENTATION_PROGRESS_LABELS.CODEX_STARTED,
          lastProgressAt: now,
          progressCount: { increment: 1 },
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: 'AGENT_PROGRESS_IMPLEMENTING',
          note: 'Codex CLI đã thực sự bắt đầu trong worktree riêng; chỉ được sửa code và chạy kiểm thử.',
          beforeJson: snapshot(job.report),
          afterJson: snapshot({
            ...job.report,
            ...updated,
            comments: job.report.comments,
            inboxPlanJobs: job.report.inboxPlanJobs,
          }),
        },
      });
    });
    return true;
  }

  /** Renews only the current process epoch; server time owns lease duration. */
  static async renew(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    workerId: unknown,
    processId: unknown
  ): Promise<boolean> {
    const worker = safeWorkerId(workerId);
    const pid = safeProcessId(processId);
    const now = new Date();
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        id,
        status: 'RUNNING',
        leaseToken,
        leasedBy: worker,
        processPid: pid,
        leaseExpiresAt: { gt: now },
      },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job)
      throw new InboxImplementationError(
        'Lease implementation đã hết hạn hoặc không còn thuộc worker này.',
        409,
        'LEASE_RENEW_REJECTED'
      );
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      throw new InboxImplementationError(
        'Approval hoặc plan implementation không còn hiện hành.',
        409,
        'STALE_BEFORE_RENEW'
      );
    }
    const renewed = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id,
        status: 'RUNNING',
        leaseToken,
        leasedBy: worker,
        processPid: pid,
        leaseExpiresAt: { gt: now },
      },
      data: {
        leaseHeartbeatAt: now,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
      },
    });
    if (!renewed.count)
      throw new InboxImplementationError(
        'Lease implementation không thể gia hạn an toàn.',
        409,
        'LEASE_RENEW_REJECTED'
      );
    return true;
  }

  /** Records only bounded operational evidence; it never stores Codex output or ticket text. */
  static async progress(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    workerId: unknown,
    processId: unknown,
    rawPhase: unknown,
    hasEvidence: unknown
  ): Promise<boolean> {
    const worker = safeWorkerId(workerId);
    const pid = safeProcessId(processId);
    const phase = implementationProgressPhase(rawPhase);
    const now = new Date();
    const progressed = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id,
        status: 'RUNNING',
        leaseToken,
        leasedBy: worker,
        processPid: pid,
        leaseExpiresAt: { gt: now },
      },
      data: {
        executionPhase: phase,
        progressLabel: IMPLEMENTATION_PROGRESS_LABELS[phase],
        ...(hasEvidence === true ? { lastProgressAt: now } : {}),
        progressCount: { increment: 1 },
      },
    });
    if (!progressed.count) {
      throw new InboxImplementationError('Không thể ghi tiến triển cho lease hiện hành.', 409, 'LEASE_RENEW_REJECTED');
    }
    return true;
  }

  /** Starts the one permitted follow-up slice without reopening Danny's approval gate. */
  static async continueAfterCheckpoint(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    workerId: unknown,
    worktreePath: unknown,
    processId: unknown
  ): Promise<boolean> {
    const worker = safeWorkerId(workerId);
    const path = safeWorktreePath(worktreePath);
    const pid = safeProcessId(processId);
    const now = new Date();
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: 'RUNNING', leaseToken, leasedBy: worker, leaseExpiresAt: { gt: now } },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job || job.checkpointCount >= IMPLEMENTATION_CHECKPOINT_LIMIT) {
      throw new InboxImplementationError('Checkpoint implementation không còn hợp lệ.', 409, 'CHECKPOINT_REJECTED');
    }
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      throw new InboxImplementationError(
        'Approval hoặc plan implementation không còn hiện hành.',
        409,
        'STALE_BEFORE_RENEW'
      );
    }
    const continued = await fastify.prisma.crm.crmInboxImplementationJob.updateMany({
      where: {
        id,
        status: 'RUNNING',
        leaseToken,
        leasedBy: worker,
        leaseExpiresAt: { gt: now },
        checkpointCount: { lt: IMPLEMENTATION_CHECKPOINT_LIMIT },
      },
      data: {
        worktreePath: path,
        processPid: pid,
        executionPhase: 'CHECKPOINT_CONTINUING',
        progressLabel: IMPLEMENTATION_PROGRESS_LABELS.CHECKPOINT_CONTINUING,
        lastProgressAt: now,
        progressCount: { increment: 1 },
        checkpointCount: { increment: 1 },
        leaseHeartbeatAt: now,
        leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
      },
    });
    if (!continued.count)
      throw new InboxImplementationError('Không thể tiếp tục checkpoint an toàn.', 409, 'CHECKPOINT_REJECTED');
    return true;
  }

  static async complete(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    raw: unknown,
    artifacts: { changedFiles?: unknown; diffStat?: unknown; baseCommit?: unknown; patchHash?: unknown }
  ): Promise<void> {
    const result = normalizeInboxImplementationResult(raw);
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: 'RUNNING', leaseToken, leaseExpiresAt: { gt: new Date() } },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job) throw new InboxImplementationError('Lease implementation đã hết hạn.', 409, 'LEASE_EXPIRED');
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      await fastify.prisma.crm.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: 'STALE',
          failureCode: 'STALE_BEFORE_RESULT',
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          executionPhase: 'STALE',
        },
      });
      await clearGlobalPermit(fastify, id);
      await clearTicketActiveJob(fastify, job.reportId, id);
      return;
    }
    const changedFiles = safeFileList(artifacts.changedFiles);
    const diffStat = safeDiffStat(artifacts.diffStat);
    const releaseManifest = makeReleaseManifest({
      reportId: job.reportId,
      jobId: job.id,
      sourceVersion: job.sourceVersion,
      planVersion: job.planVersion,
      baseCommit: String(artifacts.baseCommit || ''),
      patchHash: String(artifacts.patchHash || ''),
      changedFiles,
      tests: result.tests,
    });
    const qualityGate = evaluateInboxImplementationQualityGate({ changedFiles, tests: result.tests });
    const now = new Date();
    // Do not reflect ticket-owned text (including sourcePath) into the durable
    // review artifact.  File paths and bounded test commands below are the only
    // structured execution evidence retained for Danny's review.
    const safeSummary = 'Codex CLI completed approved code/test work in the isolated branch.';
    const safeRisks =
      'Review the isolated diff before any separate commit approval; discard the worktree to roll back this uncommitted patch.';
    const reviewBody = [
      qualityGate.eligible
        ? '## Kết quả implementation — chờ Danny duyệt commit'
        : '## Kết quả implementation — quality gate chưa đạt',
      '',
      `- Tóm tắt: ${safeSummary}`,
      `- Patch / job: ${job.id}`,
      `- Branch riêng: ${job.branchName}`,
      `- Worktree riêng: ${job.worktreePath || 'đã tạo bởi worker'}`,
      '',
      '### Tệp thay đổi',
      ...(changedFiles.length
        ? changedFiles.map((file) => `- ${file}`)
        : ['- Không có thay đổi source được ghi nhận.']),
      '',
      '### Kiểm thử',
      ...(result.tests.length
        ? result.tests.map((item) => `- ${item.status}: ${item.command}`)
        : ['- NOT_RUN: Chưa có lệnh test được báo cáo.']),
      '',
      ...(qualityGate.eligible
        ? []
        : [
            '### Cổng chặn bắt buộc',
            `- Chặn commit và deploy: ${qualityGate.reason}`,
            '- Bước tiếp theo: Danny chỉ có thể chọn chạy lại code/test; không có nút duyệt commit hoặc duyệt deploy.',
            '',
          ]),
      '### Diff tóm tắt',
      diffStat || 'Không có diff stat được báo cáo.',
      '',
      '### Rủi ro / rollback',
      safeRisks,
      '',
      qualityGate.eligible
        ? 'Đã dừng tại checkpoint review. Worker không commit, push, merge, deploy, chạy migration hoặc thay đổi production.'
        : 'Đã dừng an toàn trước checkpoint commit. Worker không commit, push, merge, deploy, chạy migration hoặc thay đổi production.',
    ].join('\n');
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: qualityGate.eligible ? 'AWAITING_COMMIT_REVIEW' : 'FAILED',
          summary: safeSummary,
          changedFilesJson: JSON.stringify(changedFiles),
          testsJson: JSON.stringify(result.tests),
          diffStat,
          risksAndRollback: safeRisks,
          failureCode: qualityGate.eligible ? null : 'QUALITY_GATE_FAILED',
          completedAt: now,
          retainUntil: new Date(now.getTime() + (qualityGate.eligible ? REVIEW_RETENTION_MS : FAILURE_RETENTION_MS)),
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          leaseHeartbeatAt: now,
          processPid: null,
          executionPhase: qualityGate.eligible ? 'AWAITING_COMMIT_REVIEW' : 'FAILED',
        },
      });
      const updated = await tx.crmBugReport.update({ where: { id: job.reportId }, data: { updatedAt: now } });
      await tx.crmBugReportComment.create({
        data: { reportId: job.reportId, authorType: 'AGENT', kind: 'COMMENT', body: reviewBody },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: qualityGate.eligible ? 'AGENT_IMPLEMENTATION_REVIEW_READY' : 'AGENT_IMPLEMENTATION_FAILED',
          note: qualityGate.eligible
            ? 'Code và kiểm thử đã hoàn tất trong worktree riêng; chờ Danny duyệt commit.'
            : `Quality gate chặn commit và deploy: ${qualityGate.reason}`,
          beforeJson: snapshot(job.report),
          afterJson: JSON.stringify({ ...JSON.parse(snapshot({ ...job.report, ...updated })), releaseManifest }),
        },
      });
    });
    await clearGlobalPermit(fastify, id);
  }

  /** Completes only the fixed git-commit operation authorized from the Inbox review checkpoint. */
  static async completeCommit(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    rawCommitSha: unknown
  ): Promise<void> {
    const commitSha = clean(rawCommitSha, 64);
    if (!/^[a-f0-9]{7,64}$/i.test(commitSha)) {
      throw new InboxImplementationError('Commit SHA worker trả về không hợp lệ.', 422, 'INVALID_COMMIT_SHA');
    }
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: 'RUNNING', executionPhase: 'COMMITTING', leaseToken, leaseExpiresAt: { gt: new Date() } },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job) throw new InboxImplementationError('Lease commit đã hết hạn.', 409, 'LEASE_EXPIRED');
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      throw new InboxImplementationError(
        'Approval hoặc plan không còn hiện hành khi commit.',
        409,
        'STALE_BEFORE_RESULT'
      );
    }
    const now = new Date();
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: 'AWAITING_DEPLOY_REVIEW',
          executionPhase: 'AWAITING_DEPLOY_REVIEW',
          commitSha,
          completedAt: now,
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          leaseHeartbeatAt: now,
          failureCode: null,
          retainUntil: new Date(now.getTime() + REVIEW_RETENTION_MS),
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: 'AGENT_IMPLEMENTATION_COMMITTED',
          note: 'Worker Mac đã commit đúng danh sách tệp Danny duyệt vào branch riêng; chưa push, merge hoặc deploy.',
          beforeJson: snapshot(job.report),
          afterJson: snapshot(job.report),
        },
      });
    });
    await clearGlobalPermit(fastify, id);
  }

  /** The worker may finish deploy only after production has been restarted with the merged main commit. */
  static async completeDeployment(fastify: FastifyInstance, id: string, leaseToken: string): Promise<void> {
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: 'RUNNING', executionPhase: 'DEPLOYING', leaseToken, leaseExpiresAt: { gt: new Date() } },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job?.commitSha)
      throw new InboxImplementationError('Lease deploy đã hết hạn hoặc thiếu commit đã duyệt.', 409, 'LEASE_EXPIRED');
    if (!isCurrentExecution(job.report, job.sourceVersion, job.planVersion)) {
      throw new InboxImplementationError(
        'Approval hoặc plan không còn hiện hành khi deploy.',
        409,
        'STALE_BEFORE_RESULT'
      );
    }
    const now = new Date();
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: 'AWAITING_DEPLOY_REVIEW',
          executionPhase: 'AWAITING_DEPLOY_REVIEW',
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          leaseHeartbeatAt: now,
          completedAt: now,
          failureCode: null,
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: 'AGENT_IMPLEMENTATION_DEPLOYED',
          note: 'Worker đã hoàn tất pipeline deploy; server đang đối chiếu commit đã duyệt với release marker production trước khi bàn giao nghiệm thu.',
          beforeJson: snapshot(job.report),
          afterJson: snapshot(job.report),
        },
      });
    });
    await clearGlobalPermit(fastify, id);
  }

  /**
   * A deploy is a separate, Danny-controlled transition. The worker never calls
   * this method: it only moves a reviewed patch to reporter acceptance once the
   * server can prove the explicitly-recorded reviewed commit is currently live.
   * It then stops at the reporter's acceptance gate; it never closes the ticket.
   */
  static async recordReleasedForReporterAcceptance(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number | null,
    input: ReleaseBugReportImplementationRequest,
    ide?: {
      tx: Prisma.TransactionClient;
      evidence: InboxIdeReleaseToken;
      approvalActors: number[];
      source?: 'IDE' | 'TECHNICAL_HOTFIX' | 'IDE_RELEASE_CHECKPOINT';
    }
  ): Promise<void> {
    const db = ide?.tx || fastify.prisma.crm;
    const report = await db.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    if (!['IN_PROGRESS', 'APPROVED'].includes(report.status) || !report.implementationActiveJobId) {
      throw new InboxImplementationError('Ticket chưa ở checkpoint duyệt commit để bàn giao nghiệm thu.', 409);
    }

    const job = await db.crmInboxImplementationJob.findFirst({
      where: {
        id: report.implementationActiveJobId,
        reportId,
        status: 'AWAITING_DEPLOY_REVIEW',
      },
    });
    if (!job) {
      throw new InboxImplementationError('Không tìm thấy commit đang chờ Danny xác nhận deploy.', 409);
    }
    if (report.status === 'APPROVED' && !isSupportedImplementationOwner(job.executionOwner)) {
      throw new InboxImplementationError('Projection APPROVED chỉ hợp lệ cho commit IDE đã được duyệt.', 409);
    }

    const qualityGate = evaluateInboxImplementationQualityGate({
      changedFiles: safeJsonValue(job.changedFilesJson),
      tests: safeJsonValue(job.testsJson),
    });
    if (!qualityGate.eligible) {
      throw new InboxImplementationError(
        `Không thể bàn giao nghiệm thu: ${qualityGate.reason}`,
        409,
        'QUALITY_GATE_BLOCKED'
      );
    }

    const { reviewedCommitSha, deployedCommitSha } = await verifiedReleasedCommit({
      ...input,
      commitSha: input.commitSha || job.commitSha || '',
    });
    const changedFiles = safeFileList(safeJsonValue(job.changedFilesJson));
    const tests = normalizeTests(safeJsonValue(job.testsJson));
    const now = new Date();
    const key = formatBugReportKey(reportId, report.requestType === 'FEATURE' ? 'FEATURE' : 'BUG');
    const problemSummary = 'Bản sửa đã được phát hành và đang chờ người báo nghiệm thu.';
    const verificationSummary = tests.length
      ? tests.map((test) => `${test.status}: ${test.command}`).join('\n')
      : 'Đã đối chiếu release marker production; không có lệnh kiểm thử được worker ghi nhận.';
    const resolutionSearch = removeVietnameseTones(
      `${report.title} ${report.sourcePath} ${problemSummary} ${changedFiles.join(' ')}`
    );
    const releaseUrl = resolveInboxReleaseUrl({
      explicitUrl: input.releaseUrl || (ide?.evidence as { releaseUrl?: string | null })?.releaseUrl,
      report,
      job,
      changedFiles,
    });

    const writeCheckpoint = async (tx: Prisma.TransactionClient) => {
      const releasedJob = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, reportId, status: 'AWAITING_DEPLOY_REVIEW' },
        data: {
          status: 'RELEASED',
          executionPhase: 'AWAITING_REPORTER_ACCEPTANCE',
          ...(ide ? { failureCode: null } : {}),
          retainUntil: new Date(now.getTime() + REVIEW_RETENTION_MS),
        },
      });
      if (!releasedJob.count) {
        throw new InboxImplementationError('Checkpoint duyệt commit đã thay đổi. Vui lòng tải lại ticket.', 409);
      }

      const fixedReport = await tx.crmBugReport.updateMany({
        where: { id: reportId, status: { in: ['IN_PROGRESS', 'APPROVED'] }, implementationActiveJobId: job.id },
        data: {
          status: 'FIXED',
          statusSort: 0,
          resolvedAt: now,
          closedAt: null,
          triageNote: problemSummary,
          implementationActiveJobId: null,
          updatedAt: now,
        },
      });
      if (!fixedReport.count) {
        throw new InboxImplementationError('Ticket đã thay đổi trước khi bàn giao nghiệm thu. Vui lòng tải lại.', 409);
      }

      await tx.crmBugReportResolution.upsert({
        where: { reportId },
        create: {
          reportId,
          problemSummary,
          rootCause: 'Bản vá đã hoàn tất checkpoint review, commit đã được Danny ghi nhận và khớp release production.',
          solutionSummary: 'Đã deploy bản thay đổi đã duyệt; mOS chờ người báo nghiệm thu.',
          verificationSummary,
          changedFilesJson: JSON.stringify(changedFiles),
          commitSha: reviewedCommitSha,
          releaseUrl,
          searchNormalized: resolutionSearch,
        },
        update: {
          problemSummary,
          rootCause: 'Bản vá đã hoàn tất checkpoint review, commit đã được Danny ghi nhận và khớp release production.',
          solutionSummary: 'Đã deploy bản thay đổi đã duyệt; mOS chờ người báo nghiệm thu.',
          verificationSummary,
          changedFilesJson: JSON.stringify(changedFiles),
          commitSha: reviewedCommitSha,
          releaseUrl,
          searchNormalized: resolutionSearch,
        },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          ...(actorStaffId ? { actorStaffId } : {}),
          action: ide
            ? ide.source === 'TECHNICAL_HOTFIX'
              ? 'DIRECT_TECHNICAL_HOTFIX_RELEASE_RECORDED'
              : ide.source === 'IDE_RELEASE_CHECKPOINT'
                ? 'IDE_RELEASE_CHECKPOINT_RECORDED'
                : 'IDE_RELEASE_RECORDED'
            : 'DANNY_RELEASED_FOR_REPORTER_ACCEPTANCE',
          note: ide
            ? ide.source === 'TECHNICAL_HOTFIX'
              ? `Đã ghi nhận hotfix kỹ thuật trực tiếp; server xác minh commit ${reviewedCommitSha.slice(0, 12)}. Người ủy quyền/ghi nhận #${actorStaffId}. Chờ người báo nghiệm thu.`
              : ide.source === 'IDE_RELEASE_CHECKPOINT'
                ? `IDE release publisher đã gửi metadata; server xác minh commit ${reviewedCommitSha.slice(0, 12)} và release Production. Chờ người báo nghiệm thu.`
                : `Đã ghi nhận release từ IDE; server xác minh commit ${reviewedCommitSha.slice(0, 12)}. Người ghi nhận #${actorStaffId}; người duyệt #${ide.approvalActors.join(', #')}. Chờ người báo nghiệm thu.`
            : actorStaffId
              ? `Danny đã xác nhận commit ${reviewedCommitSha.slice(0, 12)} đã có trong release ${deployedCommitSha.slice(0, 12)}; ticket chuyển sang chờ người báo nghiệm thu.`
              : `Worker đã xác minh commit ${reviewedCommitSha.slice(0, 12)} có trong release ${deployedCommitSha.slice(0, 12)}; ticket chuyển sang chờ người báo nghiệm thu.`,
          beforeJson: snapshot(report),
          afterJson: JSON.stringify({
            ...JSON.parse(snapshot({ ...report, status: 'FIXED', implementationActiveJobId: null })),
            ...(ide
              ? {
                  source:
                    ide.source === 'TECHNICAL_HOTFIX'
                      ? 'TECHNICAL_HOTFIX'
                      : ide.source === 'IDE_RELEASE_CHECKPOINT'
                        ? 'IDE_RELEASE_CHECKPOINT'
                        : 'IDE',
                  recordedByStaffId: actorStaffId,
                  approvalActors: ide.approvalActors,
                  evidence: ide.evidence,
                }
              : {}),
          }),
        },
      });
      await tx.crmBugReportComment.create({
        data: {
          reportId,
          authorType: 'AGENT',
          kind: 'COMMENT',
          body: [
            '## Đã phát hành — chờ người báo nghiệm thu',
            '',
            `- Commit đã duyệt: ${reviewedCommitSha}`,
            `- Release đang chạy: ${deployedCommitSha}`,
            ...(ide ? ['- Nguồn ghi nhận: IDE; không giả worker completion hoặc nghiệm thu của người báo.'] : []),
            `- Ticket: ${key}`,
            '- Bản sửa đã được deploy. Người báo nghiệm thu đạt hoặc yêu cầu chỉnh lại.',
          ].join('\n'),
        },
      });
      await tx.crmBugReportNotification.create({
        data: {
          reportId,
          recipientStaffId: report.reporterStaffId,
          type: report.requestType === 'FEATURE' ? 'FEATURE_IMPLEMENTED_REVIEW' : 'BUG_FIXED_REVIEW',
          title: `${key} đã deploy — mời bạn nghiệm thu`,
          message: 'Bản thay đổi đã lên production. Hãy xác nhận đạt hoặc mô tả điểm cần sửa thêm.',
          actionUrl: `/dashboard?bugReview=${encodeURIComponent(key)}`,
        },
      });
    };
    if (ide) await writeCheckpoint(ide.tx);
    else await fastify.prisma.crm.$transaction(writeCheckpoint);
  }

  /**
   * The final business decision belongs to the reporter, after the release is visible
   * in production. Reopening never creates another implementation or deploy.
   */
  static async reviewReporterAcceptance(
    fastify: FastifyInstance,
    reportId: number,
    actorStaffId: number,
    input: ReviewBugReportImplementationAcceptanceRequest
  ): Promise<void> {
    const decision = input?.decision;
    if (decision !== 'APPROVE' && decision !== 'REOPEN') {
      throw new InboxImplementationError('Quyết định nghiệm thu không hợp lệ.', 422);
    }
    const note = clean(input?.note, 2_000) || null;
    if (decision === 'REOPEN' && !note) {
      throw new InboxImplementationError('Cần mô tả điểm vẫn chưa đúng trước khi mở lại ticket.', 422);
    }

    const report = await fastify.prisma.crm.crmBugReport.findUnique({
      where: { id: reportId },
      include: implementationReportInclude(),
    });
    if (!report) throw new InboxImplementationError('Không tìm thấy ticket.', 404, 'BUG_NOT_FOUND');
    if (report.status !== 'FIXED') {
      throw new InboxImplementationError('Ticket chưa ở bước người báo nghiệm thu.', 409);
    }
    if (report.reporterStaffId !== actorStaffId) {
      throw new InboxImplementationError(
        'Chỉ người báo ticket mới có thể nghiệm thu bản deploy.',
        403,
        'REPORTER_ACCEPTANCE_REQUIRED'
      );
    }
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: {
        reportId,
        status: 'RELEASED',
        executionPhase: 'AWAITING_REPORTER_ACCEPTANCE',
      },
      orderBy: { updatedAt: 'desc' },
    });
    if (!job) {
      throw new InboxImplementationError('Không tìm thấy release đang chờ người báo nghiệm thu.', 409);
    }

    const now = new Date();
    const accepted = decision === 'APPROVE';
    await fastify.prisma.crm.$transaction(async (tx) => {
      const reviewedJob = await tx.crmInboxImplementationJob.updateMany({
        where: { id: job.id, reportId, status: 'RELEASED', executionPhase: 'AWAITING_REPORTER_ACCEPTANCE' },
        data: { executionPhase: accepted ? 'ACCEPTED' : 'REOPENED_BY_REPORTER' },
      });
      if (!reviewedJob.count) {
        throw new InboxImplementationError('Bước nghiệm thu đã thay đổi. Vui lòng tải lại ticket.', 409);
      }
      const reviewedReport = await tx.crmBugReport.updateMany({
        where: { id: reportId, status: 'FIXED' },
        data: {
          status: accepted ? 'CLOSED' : 'IN_PROGRESS',
          statusSort: accepted ? 9 : 0,
          startedAt: report.startedAt ?? now,
          resolvedAt: accepted ? (report.resolvedAt ?? now) : null,
          closedAt: accepted ? now : null,
          triageNote: note ?? report.triageNote,
          updatedAt: now,
        },
      });
      if (!reviewedReport.count) {
        throw new InboxImplementationError('Ticket đã thay đổi trước khi lưu nghiệm thu. Vui lòng tải lại.', 409);
      }
      await tx.crmBugReportAudit.create({
        data: {
          reportId,
          actorStaffId,
          action: accepted ? 'REPORTER_IMPLEMENTATION_ACCEPTED' : 'REPORTER_IMPLEMENTATION_REOPENED',
          note: note ?? (accepted ? 'Người báo đã nghiệm thu bản sửa trên production.' : 'Người báo yêu cầu sửa thêm.'),
          beforeJson: snapshot(report),
          afterJson: snapshot({
            ...report,
            status: accepted ? 'CLOSED' : 'IN_PROGRESS',
            comments: report.comments,
            inboxPlanJobs: report.inboxPlanJobs,
          }),
        },
      });
      await tx.crmBugReportComment.create({
        data: {
          reportId,
          authorType: 'AGENT',
          kind: 'COMMENT',
          body: accepted
            ? '## Người báo đã nghiệm thu\n\n- Bản sửa production đạt yêu cầu; ticket đã hoàn tất.'
            : `## Người báo yêu cầu sửa thêm\n\n${note}`,
        },
      });
    });
  }

  static async fail(
    fastify: FastifyInstance,
    id: string,
    leaseToken: string,
    failureCode: unknown,
    failureSummary?: unknown
  ): Promise<void> {
    const job = await fastify.prisma.crm.crmInboxImplementationJob.findFirst({
      where: { id, status: { in: ['LEASED', 'RUNNING'] }, leaseToken },
      include: { report: { include: implementationReportInclude() } },
    });
    if (!job) return;
    const code = clean(failureCode, 100) || 'IMPLEMENTATION_FAILED';
    const now = new Date();
    const commitFailure = job.executionPhase === 'COMMITTING';
    const deployFailure = job.executionPhase === 'DEPLOYING';
    const tests = testsAfterOperationalCheckpointFailure(
      job.testsJson,
      code,
      failureSummary,
      commitFailure || deployFailure
    );
    await fastify.prisma.crm.$transaction(async (tx) => {
      await tx.crmInboxImplementationJob.update({
        where: { id },
        data: {
          status: deployFailure ? 'AWAITING_DEPLOY_REVIEW' : commitFailure ? 'AWAITING_COMMIT_REVIEW' : 'FAILED',
          failureCode: code,
          testsJson: JSON.stringify(tests),
          leaseToken: null,
          leasedBy: null,
          leaseExpiresAt: null,
          processPid: null,
          executionPhase: deployFailure
            ? 'AWAITING_DEPLOY_REVIEW'
            : commitFailure
              ? 'AWAITING_COMMIT_REVIEW'
              : 'FAILED',
          retainUntil: new Date(now.getTime() + FAILURE_RETENTION_MS),
        },
      });
      const updated = await tx.crmBugReport.update({
        where: { id: job.reportId },
        data:
          commitFailure || deployFailure ? { updatedAt: now } : { status: 'APPROVED', statusSort: 0, updatedAt: now },
      });
      await tx.crmBugReportAudit.create({
        data: {
          reportId: job.reportId,
          action: deployFailure
            ? 'AGENT_IMPLEMENTATION_DEPLOY_FAILED'
            : commitFailure
              ? 'AGENT_IMPLEMENTATION_COMMIT_FAILED'
              : 'AGENT_IMPLEMENTATION_FAILED',
          note: deployFailure
            ? 'Worker không thể deploy an toàn. Commit đã duyệt được giữ nguyên và ticket quay lại checkpoint duyệt deploy.'
            : commitFailure
              ? 'Worker không thể commit an toàn. Bản review được giữ nguyên và ticket quay lại checkpoint duyệt commit.'
              : 'Implementation worker đã dừng an toàn; giữ worktree để Danny rà soát và quyết định một retry liên kết nếu cần.',
          beforeJson: snapshot(job.report),
          afterJson: snapshot({
            ...job.report,
            ...updated,
            comments: job.report.comments,
            inboxPlanJobs: job.report.inboxPlanJobs,
          }),
        },
      });
    });
    // Journal failures must never alter the worker's terminal state. The journal
    // groups by a stable operational cause while the sanitized detail remains
    // available only to internal triage.
    await ExperienceJournalService.record(fastify, {
      category: 'INFRA',
      severity: 'ERROR',
      component: 'INBOX_IMPLEMENTATION_WORKER',
      code,
      summary: `Implementation worker stopped safely during ${job.executionPhase}.`,
      reportId: job.reportId,
      jobId: job.id,
      metadata: {
        executionPhase: job.executionPhase,
        failureDetail: clean(failureSummary, 160) || 'No structured failure detail was provided.',
      },
    }).catch(() => undefined);
    await clearGlobalPermit(fastify, id);
  }
}
