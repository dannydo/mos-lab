import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { registerMissionDeployRoutes } from './routes/mission-deploy.routes.js';
import { needsCleanWorktree } from '@mos-lab/shared';
import { InboxImplementationService } from './inbox-implementation.service.js';
import { InboxWorkerStatusService } from './inbox-worker-status.service.js';
import { implementationStateDto } from './service/bug-report-progress.js';

test('Zorin receives the exact failed job to recover on a linked retry', async () => {
  InboxWorkerStatusService.resetForTesting();
  const crmInboxImplementationJob = {
    findFirst: async () => ({
      id: 'job-2',
      executionOwner: 'AG_WIN',
      retryOfJobId: 'job-1',
      ideProvisioningRequestId: 'req-2',
      reportId: 28,
      report: { id: 28, requestType: 'FEATURE', title: 'QA' },
    }),
    updateMany: async () => ({ count: 1 }),
  };
  const app = { prisma: { crm: { crmInboxImplementationJob } } };
  const request = await InboxImplementationService.claimAgTaskProvisioning(app as never, 'danny-zorin-codex');
  assert.equal(request?.retryOfJobId, 'job-1');
});

test('classifies legacy and current receipts without reopening an exhausted budget', () => {
  for (const [command, failureCode, category] of [
    ['mOS Codex verification', null, 'EVIDENCE'],
    ['pnpm verify:quick', 'LINT_FAILED', 'CODE'],
    ['pnpm verify:quick', 'INFRA_EPERM', 'INFRASTRUCTURE'],
    ['node ui', 'PLAYWRIGHT_EVIDENCE_MISSING', 'EVIDENCE'],
  ]) {
    const state = implementationStateDto({
      status: 'FAILED',
      executionPhase: 'FAILED',
      retrySequence: 2,
      failureCode: 'QUALITY_GATE_FAILED',
      testsJson: JSON.stringify([{ command, status: 'FAILED', failureCode }]),
      progressLabel: null,
      lastProgressAt: null,
      progressCount: 1,
      checkpointCount: 0,
      retainUntil: null,
      startedAt: null,
      completedAt: null,
      updatedAt: new Date(),
    });
    assert.equal(state?.failure?.category, category);
    assert.equal(state?.canRetryImplementation, false);
    assert.equal(needsCleanWorktree(state?.failureCode ?? null), false);
  }
  assert.equal(needsCleanWorktree('WORKTREE_LOST_OS_REINSTALL'), true);
});

test('deploy attempts require the current lease and stop after a conflict or three failures', async () => {
  const app = Fastify();
  let attemptCount = 1;
  let holder: string | null = null;
  let phase = 'DEPLOY_APPROVED';
  const jobs = {
    findFirst: async ({ where }: { where: { leasedBy: string } }) =>
      holder && holder === where.leasedBy ? { attemptCount } : null,
    updateMany: async ({
      where,
      data,
    }: {
      where: { executionPhase: string | { in: string[] }; status: string; commitSha: string; leasedBy?: string };
      data: {
        executionPhase?: string;
        leasedBy: string | null;
        attemptCount?: { decrement?: number };
        leaseExpiresAt?: Date | null;
      };
    }) => {
      assert.equal(where.status, 'AWAITING_DEPLOY_REVIEW');
      const phases = typeof where.executionPhase === 'string' ? [where.executionPhase] : where.executionPhase.in;
      if (!phases.includes(phase)) return { count: 0 };
      assert.equal(where.commitSha, 'a'.repeat(40));
      if (where.leasedBy && where.leasedBy !== holder) return { count: 0 };
      holder = data.leasedBy;
      phase = data.executionPhase ?? phase;
      if (phase === 'WAITING_LIVE_QA') {
        assert.equal(data.leaseExpiresAt, null);
        assert.equal(holder, null);
        assert.deepEqual(data.attemptCount, { decrement: 1 });
      }
      return { count: 1 };
    },
  };
  app.decorate('prisma', { crm: { crmInboxImplementationJob: jobs } } as unknown as typeof app.prisma);
  registerMissionDeployRoutes(app);
  const previous = process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
  const token = 'synthetic-bridge-auth-for-mission-test';
  process.env.MOS_IDE_TASK_BRIDGE_TOKEN = token;
  const post = (action: string, payload: Record<string, unknown>, auth = token) =>
    app.inject({
      method: 'POST',
      url: '/ag-task-bridge/deploy/' + action,
      headers: { authorization: 'Bearer ' + auth },
      payload,
    });
  try {
    const job = { jobId: 'b'.repeat(36), commitSha: 'a'.repeat(40), revision: 0 };
    assert.equal((await post('claim', job, 'wrong')).statusCode, 401);
    const reservation = await post('claim', job);
    const identity = { ...job, token: reservation.json().data.token };
    assert.equal((await post('wait-qa', identity)).statusCode, 200);
    assert.equal(phase, 'WAITING_LIVE_QA');
    assert.equal((await post('wait-qa', identity)).statusCode, 409);
    assert.equal((await post('claim', job)).json().data, null);
    const resume = await app.inject({
      method: 'POST',
      url: '/ag-task-bridge/deploy/claim',
      headers: { authorization: 'Bearer ' + token, 'x-mission-qa-ready': '1' },
      payload: { ...job, revision: 1 },
    });
    assert.ok(resume.json().data.token);
    assert.equal(phase, 'DEPLOY_APPROVED');
    for (const [attempt, stage, expected] of [
      [1, 'GIT', 'DEPLOY_APPROVED'],
      [3, 'VERIFY', 'DEPLOY_BLOCKED'],
      [1, 'CONFLICT', 'DEPLOY_BLOCKED'],
    ] as const) {
      attemptCount = attempt;
      phase = 'DEPLOY_APPROVED';
      const claim = await post('claim', job);
      const body = { ...job, token: claim.json().data.token, stage };
      assert.equal((await post('failure', { ...body, stage: 'untrusted text' })).statusCode, 400);
      assert.equal((await post('failure', body)).statusCode, 200);
      assert.equal(phase, expected);
      assert.equal((await post('failure', body)).statusCode, 409);
    }
  } finally {
    if (previous === undefined) delete process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
    else process.env.MOS_IDE_TASK_BRIDGE_TOKEN = previous;
    await app.close();
  }
});
