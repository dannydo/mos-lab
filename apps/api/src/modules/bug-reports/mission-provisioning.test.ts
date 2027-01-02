import assert from 'node:assert/strict';
import test from 'node:test';
import { InboxImplementationService } from './inbox-implementation.service.js';
import { listReportInclude, mineReportInclude, reportInclude } from './service/bug-report-filters.js';
import { bugReportNextAction } from './service/bug-report-next-action.js';
import {
  bugReportAgentProgress,
  implementationStateDto,
  type AgentProgressSource,
} from './service/bug-report-progress.js';

const jobId = '11111111-1111-4111-8111-111111111111';
const requestId = '22222222-2222-4222-8222-222222222222';

async function defer(attempts: number, owner = 'AUTO', source = 'v1', code = 'CODEX_SANDBOX_MISMATCH') {
  const job = {
    reportId: 308,
    sourceVersion: 'v1',
    executionOwner: 'AG_MAC',
    ideProvisioningAttemptCount: attempts,
    progressLabel: 'Mac Codex [model:codex]',
  };
  const approval = { executionOwner: owner, modelTier: 'codex', implementationApprovalSourceVersion: source };
  const data: Record<string, unknown> = {};
  const crm = {
    crmBugReportAudit: { findFirst: async () => ({ afterJson: JSON.stringify(approval) }) },
    crmInboxImplementationJob: {
      findUnique: async () => job,
      updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        assert.equal(args.where.ideProvisioningRequestId, requestId);
        assert.equal(args.where.ideProvisioningState, 'LEASED');
        assert.equal(args.where.ideProvisioningAttemptCount, attempts);
        assert.equal(args.where.ideTaskId, null);
        assert.equal(args.where.ideHandoffRevokedAt, null);
        Object.assign(data, args.data);
        return { count: 1 };
      },
    },
  };
  await InboxImplementationService.deferIdeTaskProvisioning({ prisma: { crm } } as never, jobId, requestId, code);
  return data;
}

test('after three startup attempts a Mac overflow job is eligible for Zorin with a fresh request', async () => {
  const data = await defer(3);
  assert.equal(data.executionOwner, 'AUTO');
  assert.notEqual(data.ideProvisioningRequestId, requestId);
  assert.match(String(data.ideProvisioningRequestId), /^[a-f0-9-]{36}$/);
  assert.match(String(data.progressLabel), /Zorin.*\[model:codex\]/);
  assert.equal(data.ideProvisioningState, 'PENDING');
  assert.equal(data.ideProvisioningFailureCode, 'CODEX_SANDBOX_MISMATCH');
  assert.ok(data.ideProvisioningLeaseExpiresAt instanceof Date && data.ideProvisioningLeaseExpiresAt > new Date());
});

test('only admin Mission queries select startup diagnostics', () => {
  for (const include of [mineReportInclude, reportInclude]) {
    assert.equal('ideProvisioningFailureCode' in include.inboxImplementationJobs.select, false);
  }
  assert.equal(listReportInclude.inboxImplementationJobs.select.ideProvisioningFailureCode, true);
});

test('Zorin can take the deferred AUTO request while a healthy Zorin keeps Mac from reclaiming it', async () => {
  const data = await defer(3);
  const job = {
    ...data,
    id: jobId,
    reportId: 308,
    report: { id: 308, title: 'Auto', requestType: 'FEATURE' },
    branchName: 'codex/inbox/auto',
    sourceVersion: 'v1',
    planVersion: 'plan',
  };
  const crmInboxImplementationJob = {
    count: async () => 0,
    findFirst: async ({ where }: { where: { executionOwner: { in: string[] } } }) =>
      where.executionOwner.in.includes(String(data.executionOwner)) ? job : null,
    updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      assert.equal(args.where.ideProvisioningRequestId, data.ideProvisioningRequestId);
      assert.equal(args.data.executionOwner, 'AG_WIN');
      assert.equal(args.data.ideProvisioningFailureCode, null);
      return { count: 1 };
    },
  };
  const app = { prisma: { crm: { crmInboxImplementationJob } } } as never;
  assert.equal(await InboxImplementationService.claimAgTaskProvisioning(app, 'danny-mac-codex', true), null);
  const claimed = await InboxImplementationService.claimAgTaskProvisioning(app, 'danny-zorin-codex', true);
  assert.equal(claimed?.requestId, data.ideProvisioningRequestId);
});

test('respect pinned approval, source changes, initial retries and busy workers', async () => {
  for (const data of [
    await defer(2),
    await defer(3, 'AG_MAC'),
    await defer(4, 'AUTO', 'other'),
    await defer(4, 'AUTO', 'v1', 'CODEX_TICKET_BUSY'),
  ]) {
    assert.equal(data.executionOwner, undefined);
    assert.equal(data.ideProvisioningRequestId, undefined);
  }
});

function approvedSource() {
  const now = new Date();
  const job = {
    id: jobId,
    status: 'PENDING',
    executionOwner: 'AUTO',
    executionPhase: 'IDE_PROVISIONING_PENDING',
    ideProvisioningFailureCode: 'CODEX_SANDBOX_MISMATCH',
    ideProvisioningAttemptCount: 3,
    progressLabel: 'Chờ Codex [model:codex]',
    lastProgressAt: null,
    progressCount: 0,
    checkpointCount: 0,
    failureCode: null,
    retainUntil: null,
    startedAt: null,
    completedAt: null,
    updatedAt: now,
  };
  const source: AgentProgressSource = {
    status: 'APPROVED',
    clarificationStatus: 'READY',
    createdAt: now,
    updatedAt: now,
    approvedAt: now,
    implementationApprovedAt: now,
    implementationActiveJobId: jobId,
    startedAt: null,
    resolvedAt: null,
    closedAt: null,
    audits: [],
    implementation: job,
  };
  return { source, job };
}

test('the handoff, next action and queue show the same cause until the next claim', () => {
  const { source, job } = approvedSource();
  const issue = implementationStateDto(job)?.ideHandoff?.provisioningIssue;
  assert.match(issue ?? '', /Mac.*lần 3.*Quyền.*Zorin/);
  assert.equal(bugReportNextAction(source).detail, issue);
  assert.equal(bugReportAgentProgress(source).note, issue);
  assert.equal(
    implementationStateDto({ ...job, executionPhase: 'IDE_PROVISIONING_LEASED' })?.ideHandoff?.provisioningIssue,
    undefined
  );
});

test('an approved IDE job shows implementation from the first handoff until receipt', () => {
  const { source, job } = approvedSource();
  const startedAt = new Date('2027-01-02T04:21:26Z');
  const lastProgressAt = new Date('2027-01-02T04:38:15Z');
  const active = {
    ...job,
    executionOwner: 'AG_MAC',
    executionPhase: 'IDE_HANDOFF_READY',
    ideTaskId: 'task-308',
    ideProvisioningFailureCode: null,
    progressLabel: 'Mac Codex đang triển khai code và kiểm thử [model:codex]',
    startedAt,
    lastProgressAt,
  };
  const current = { ...source, implementation: active };
  assert.deepEqual(bugReportAgentProgress(current), {
    stage: 'IMPLEMENTING',
    updatedAt: lastProgressAt.toISOString(),
    note: 'Mac Codex đang triển khai code và kiểm thử',
  });
  assert.equal(bugReportNextAction(current).waitingSince, startedAt.toISOString());
  assert.equal(bugReportNextAction(current).type, 'CONTINUE_IMPLEMENTATION');
  for (const change of [
    { startedAt: null },
    { ideTaskId: null },
    { ideHandoffRevokedAt: new Date() },
    { id: 'older-job' },
  ]) {
    assert.equal(
      bugReportAgentProgress({ ...source, implementation: { ...active, ...change } }).stage,
      'QUEUED_FOR_FIX'
    );
  }
  for (const [status, stage] of [
    ['AWAITING_COMMIT_REVIEW', 'AWAITING_DANNY_COMMIT_REVIEW'],
    ['FAILED', 'IMPLEMENTATION_FAILED'],
  ]) {
    assert.equal(bugReportAgentProgress({ ...source, implementation: { ...active, status } }).stage, stage);
  }
});
