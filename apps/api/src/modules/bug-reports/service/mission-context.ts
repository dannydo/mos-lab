import { approvedCriteria } from './mission-acceptance.js';
import { isSupportedImplementationOwner, type InboxIdeTaskBridgeHandoff } from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';
import type {
  implementationReportInclude,
  resolveInboxImplementationCheckpointGate,
} from '../inbox-implementation.service.js';
import { inboxImplementationPlanVersion } from '../inbox-implementation-version.js';
import { missionOwner, extractModelTierFromLabel } from '../mission-model.js';
import type { InboxMissionContext, RecordInboxIdeImplementationReceiptRequest } from '@mos-lab/shared';
import {
  Prisma,
  type CrmBugReport,
  type CrmInboxImplementationJob,
  type CrmInboxPlanJob,
} from '../../../generated/crm-client/index.js';
import { matchesReleaseManifest, parseReleaseEvidence, readReleaseManifest } from '../inbox-release-manifest.js';

function safeText(value: string | null, limit = 2000) {
  return (value || '')
    .replace(
      /\b(?:Bearer\s+\S+|(?:token|password|secret|receiptNonce|api[_-]?key|authorization)\s*[:=]\s*(?:Bearer\s+)?\S+)/gi,
      '[ẩn]'
    )
    .replace(/\b\w+:\/\/[^/\s]+@/g, '[ẩn]@')
    .replace(/(?:\+?84|0)(?:[ .-]?\d){9}\b/g, '[SĐT]')
    .slice(0, limit);
}

type LocalReview = RecordInboxIdeImplementationReceiptRequest['localReview'];

// Keep worker-local references relative to the reviewed checkout. Never fetch a submitted URL.
export function localEvidence(input: LocalReview) {
  const url = input?.url;
  const localUrl =
    typeof url === 'string' &&
    url.length <= 500 &&
    /^http:\/\/(?:localhost|127\.0\.0\.1):\d{1,5}\/(?:dashboard|ios-app|chat)(?:\/[\w-]+)*\/?(?:\?(?:tab|view|mode)=[\w-]+)?$/.test(
      url
    )
      ? url
      : undefined;
  const screenshots = Array.isArray(input?.screenshots)
    ? input.screenshots
        .filter((file) => typeof file === 'string' && /^output\/[\w-]{1,120}\.png$/.test(file))
        .slice(0, 4)
    : [];
  return { url: localUrl, screenshots };
}

export async function missionReviewEvidence(tx: Prisma.TransactionClient, job: CrmInboxImplementationJob) {
  const audit = await tx.crmBugReportAudit.findFirst({
    where: { reportId: job.reportId, action: 'AGENT_IMPLEMENTATION_REVIEW_READY', afterJson: { contains: job.id } },
    orderBy: { id: 'desc' },
    select: { afterJson: true },
  });
  // Historical jobs can predate immutable review manifests.
  if (!audit) return null;
  const manifest = readReleaseManifest(audit.afterJson);
  if (
    !manifest ||
    JSON.stringify(manifest.tests) !== job.testsJson ||
    !matchesReleaseManifest(manifest, job, manifest.tests)
  )
    return { manifest: null };
  return { manifest, afterJson: audit.afterJson };
}

async function reviewedPatch(tx: Prisma.TransactionClient, job: CrmInboxImplementationJob, unavailable: () => Error) {
  if (job.executionPhase !== 'IDE_COMMIT_HANDOFF') return null;
  const evidence = await missionReviewEvidence(tx, job);
  if (!evidence) return null;
  const { manifest, afterJson } = evidence;
  if (!manifest) throw unavailable();
  const extra = parseReleaseEvidence(afterJson);
  const local = localEvidence(extra.localReview as LocalReview);
  const { baseCommit, patchHash, changedFiles, tests } = manifest;
  return {
    baseCommit,
    patchHash,
    changedFiles,
    tests: tests.map(({ command, status }) => ({ command: safeText(command, 300), status })),
    summary: safeText(job.summary, 1200),
    localUrl: local.url,
    screenshots: local.screenshots,
  };
}

// Direct approvals from Chat and Telemetry have no plan comment.
function directPlan(plan: CrmInboxPlanJob) {
  if (plan.eventKind !== 'IMPLEMENTATION_APPROVAL' || !plan.sourceVersion || !plan.eventContextJson) return null;
  const draft = parseReleaseEvidence(plan.eventContextJson).approvedPlan;
  if (
    !draft ||
    typeof draft !== 'object' ||
    inboxImplementationPlanVersion(plan.sourceVersion, draft) !== plan.planVersion
  )
    return null;
  return safeText(JSON.stringify(draft), 12000);
}

async function missionHandoffContext(
  tx: Prisma.TransactionClient,
  job: CrmInboxImplementationJob,
  report: CrmBugReport,
  plan: CrmInboxPlanJob,
  unavailable: () => Error
) {
  const reportId = job.reportId;
  const comments = await tx.crmBugReportComment.findMany({
    where: { reportId },
    select: { id: true, body: true, authorType: true, createdAt: true, author: { select: { displayName: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 8,
  });
  // Older plans predate reviewCommentId. Only the agent's exact native marker can identify those.
  const marker = '<!-- mos-inbox-plan source=' + plan.sourceVersion + ' plan=' + plan.planVersion + ' -->';
  const approved = await tx.crmBugReportComment.findFirst({
    where: {
      reportId,
      authorType: 'AGENT',
      ...(plan.reviewCommentId ? { id: plan.reviewCommentId } : { body: { contains: marker } }),
    },
    orderBy: { id: 'desc' },
    select: { body: true },
  });
  const revisions = await tx.crmBugReportAudit.findMany({
    where: { reportId, action: { in: ['DANNY_PLAN_CHANGES_REQUESTED', 'DANNY_CHANGES_REQUESTED'] } },
    select: { action: true, note: true, createdAt: true },
    orderBy: { id: 'desc' },
    take: 4,
  });
  const prior = job.retryOfJobId
    ? await tx.crmInboxImplementationJob.findFirst({
        where: {
          id: job.retryOfJobId,
          reportId,
          sourceVersion: job.sourceVersion,
          planVersion: job.planVersion,
          status: 'FAILED',
        },
        select: { failureCode: true },
      })
    : null;
  const missionContext: InboxMissionContext = {
    acceptance: approvedCriteria(plan),
    intent: {
      title: safeText(report.title, 180),
      description: safeText(report.description, 8000),
      businessContext: safeText(report.businessContext, 4000) || null,
      triageNote: safeText(report.triageNote) || null,
      sourcePath: report.sourcePath.split(/[?#]/)[0],
      clarification: safeText(report.clarificationSummary, 1200) || null,
    },
    approvedPlan: approved?.body.includes(marker)
      ? safeText(approved.body.replace(marker, ''), 12000).trim()
      : directPlan(plan),
    requestedChanges: revisions.map((row) => ({
      stage: row.action === 'DANNY_PLAN_CHANGES_REQUESTED' ? 'PLAN' : 'IMPLEMENTATION',
      reason: safeText(row.note),
      createdAt: row.createdAt.toISOString(),
    })),
    nextAction: job.executionPhase === 'IDE_COMMIT_HANDOFF' ? 'COMMIT_REVIEWED_PATCH' : 'IMPLEMENT_AND_TEST',
    retrySequence: job.retrySequence,
    previousFailure: prior?.failureCode || null,
    review: await reviewedPatch(tx, job, unavailable),
  };
  return {
    missionContext,
    recentComments: comments.map((c) => ({
      id: c.id,
      authorName: c.author?.displayName || (c.authorType === 'AGENT' ? 'Antigravity' : c.authorType),
      content: safeText(c.body, 12000),
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function receiveMissionHandoff(
  fastify: FastifyInstance,
  normalizedTaskId: string,
  include: ReturnType<typeof implementationReportInclude>,
  resolveGate: typeof resolveInboxImplementationCheckpointGate,
  unavailable: () => Error
): Promise<InboxIdeTaskBridgeHandoff> {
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
    throw unavailable();
  const receiptNonce = job.ideReceiptNonce;
  const phase = job.executionPhase as 'IDE_HANDOFF_READY' | 'IDE_COMMIT_HANDOFF';
  return fastify.prisma.crm.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM crm_bug_reports WHERE id = ${job.reportId} FOR UPDATE`);
    const report = await tx.crmBugReport.findUnique({ where: { id: job.reportId }, include });
    const gate = report && resolveGate(report);
    const plan = report?.inboxPlanJobs.find((p) => p.id === gate?.plan?.id);
    if (
      !report ||
      report.implementationActiveJobId !== job.id ||
      !gate?.eligible ||
      gate.sourceVersion !== job.sourceVersion ||
      !plan ||
      plan.planVersion !== job.planVersion
    )
      throw unavailable();
    const context = await missionHandoffContext(tx, job, report, plan, unavailable);
    const tier = extractModelTierFromLabel(job.progressLabel);
    const label =
      missionOwner(job.executionOwner, tier) +
      (phase === 'IDE_COMMIT_HANDOFF' ? ' đang nhận bản sửa đã duyệt' : ' đang triển khai code và kiểm thử');
    const updated = await tx.crmInboxImplementationJob.updateMany({
      where: {
        id: job.id,
        status: 'PENDING',
        executionPhase: phase,
        ideReceiptNonce: receiptNonce,
        ideHandoffRevokedAt: null,
        ideTaskId: job.ideTaskId,
        sourceVersion: job.sourceVersion,
        planVersion: job.planVersion,
      },
      data: {
        startedAt: job.startedAt || new Date(),
        lastProgressAt: new Date(),
        progressLabel: tier ? label + ' [model:' + tier + ']' : label,
      },
    });
    if (!updated.count) throw unavailable();
    return {
      phase,
      reportId: job.reportId,
      jobId: job.id,
      sourceVersion: job.sourceVersion,
      planVersion: job.planVersion,
      receiptNonce,
      ...context,
    };
  });
}
