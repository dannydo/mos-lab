import { inboxImplementationPlanVersion, inboxImplementationSourceVersion } from './inbox-implementation-version.js';
import { makeReleaseManifest } from './inbox-release-manifest.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { INBOX_IMPLEMENTATION_MODEL_TIERS } from '@mos-lab/shared';
import { pendingMission, extractModelTierFromLabel, stripModelTierMarker } from './mission-model.js';
import Fastify from 'fastify';
import { bugReportRoutes } from './routes.js';
import { InboxImplementationService } from './inbox-implementation.service.js';

test('worker readiness, independent persistent switches and gated provisioning', async (t) => {
  const app = Fastify();
  const prior = process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
  const token = 'local-mission-control-test-only-12345678';
  process.env.MOS_IDE_TASK_BRIDGE_TOKEN = token;
  t.after(async () => {
    await app.close();
    if (prior === undefined) delete process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
    else process.env.MOS_IDE_TASK_BRIDGE_TOKEN = prior;
  });
  const db = new Map<string, string>();
  const crmConfig = {
    findMany: async () => Array.from(db, ([key, value]) => ({ key, value })),
    upsert: async ({ create, update }: { create: { key: string; value: string }; update: { value?: string } }) => {
      db.set(create.key, db.has(create.key) ? (update.value ?? db.get(create.key)!) : create.value);
    },
  };
  app.decorate('prisma', {
    crm: { crmStaff: { update: async () => ({}) }, crmConfig },
  } as unknown as typeof app.prisma);
  app.decorateRequest('jwtVerify', async function () {
    if (!this.headers['x-test-name']) throw new Error('no session');
    this.user = { id: 1, username: String(this.headers['x-test-name']), displayName: 'Test', role: 'super_admin' };
  });
  const claim = t.mock.method(InboxImplementationService, 'claimAgTaskProvisioning', async () => null);
  await app.register(bugReportRoutes);
  const headers = { authorization: 'Bearer ' + token, 'x-ag-provisioner-id': 'danny-mac-codex' };
  const url = '/bug-reports/mission-workers';
  const change = (name: string, enabled: unknown) =>
    app.inject({ method: 'PATCH', url: url + '/CODEX_MAC', headers: { 'x-test-name': name }, payload: { enabled } });
  const sync = () =>
    app.inject({
      method: 'POST',
      url: '/ide-task-bridge/mission-workers/sync',
      headers,
      payload: {
        machine: 'MAC',
        workers: [
          { id: 'AG_MAC', enabled: true, ready: false },
          { id: 'CODEX_MAC', enabled: true, ready: true },
        ],
      },
    });
  const poll = () => app.inject({ method: 'GET', url: '/ag-task-bridge/provisioning/next', headers });
  assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401);
  assert.equal((await change('other', true)).statusCode, 403);
  assert.equal((await change('danhdo@gmail.com', 'false')).statusCode, 400);
  assert.equal((await sync()).statusCode, 200);
  assert.equal((await poll()).statusCode, 200);
  assert.equal(claim.mock.callCount(), 1);
  assert.equal(claim.mock.calls[0].arguments[2], false);
  db.set('MISSION_READY_CODEX_ZORIN', '1' + new Date().toISOString());
  db.set('MISSION_SWITCH_CODEX_ZORIN', 'off');
  db.set('MISSION_SWITCH_AG_ZORIN', 'on');
  db.set('MISSION_READY_AG_ZORIN', '1' + new Date().toISOString());
  assert.equal((await change('danhdo@gmail.com', false)).statusCode, 200);
  const rows = (await sync()).json().data;
  assert.equal(rows[0].enabled, false);
  assert.equal(rows[1].ready, false);
  await poll();
  assert.equal(claim.mock.callCount(), 1);
  assert.equal((await change('danhdo@gmail.com', true)).json().data.length, 4);
  db.set('MISSION_READY_CODEX_MAC', '1' + new Date(Date.now() - 60000).toISOString());
  await poll();
  assert.equal(claim.mock.callCount(), 1);
  await sync();
  await poll();
  assert.equal(claim.mock.callCount(), 2);
  assert.equal(claim.mock.calls[1].arguments[2], false);
  db.set('MISSION_SWITCH_CODEX_ZORIN', 'on');
  await poll();
  assert.equal(claim.mock.calls[2].arguments[2], true);
});

test('Mission preserves the approved model on retry and isolates both selection and lease by tool', async () => {
  for (const modelTier of INBOX_IMPLEMENTATION_MODEL_TIERS) {
    const codex = modelTier === 'codex';
    const filter = [
      {
        OR: [
          { progressLabel: null },
          { progressLabel: { not: { contains: codex ? '[model:gemini-' : '[model:codex]' } } },
        ],
      },
    ];
    const job = {
      id: 'test-job',
      ideProvisioningRequestId: 'test-request',
      reportId: 28,
      report: { id: 28, requestType: 'FEATURE', title: 'Test' },
      progressLabel: '',
    };
    const app = {
      prisma: {
        crm: {
          crmBugReportAudit: {
            findFirst: async () => ({ afterJson: JSON.stringify({ modelTier, executionOwner: 'AUTO' }) }),
          },
          crmInboxImplementationJob: {
            count: async () => 0,
            findFirst: async ({ where }: { where: { AND: unknown } }) => {
              assert.deepEqual(where.AND, filter);
              return job;
            },
            updateMany: async ({ where, data }: { where: { AND: unknown }; data: { progressLabel: string } }) => {
              assert.deepEqual(where.AND, filter);
              assert.equal(extractModelTierFromLabel(data.progressLabel), modelTier);
              assert.match(data.progressLabel, codex ? /Zorin Codex/ : /Zorin AG/);
              return { count: 1 };
            },
          },
        },
      },
    };
    const pending = await pendingMission(app as never, job.reportId);
    assert.equal(pending.executionOwner, 'AUTO');
    job.progressLabel = pending.progressLabel;
    assert.equal(stripModelTierMarker(job.progressLabel)?.includes('[model:'), false);
    const claim = await InboxImplementationService.claimAgTaskProvisioning(
      app as never,
      codex ? 'danny-zorin-codex' : 'danny-zorin-ag'
    );
    assert.equal(claim?.modelTier, modelTier);
  }
});

test('retired model selections are rejected before recording a new approval', async () => {
  await assert.rejects(
    InboxImplementationService.approve({} as never, 28, 1, undefined, 'AG_WIN', 'flash'),
    /không còn hỗ trợ/
  );
});

test('Mac and Zorin receive the same active plan and only matching review evidence', async (t) => {
  const intent = {
    title: 'Thêm tip',
    requestType: 'BUG',
    description: 'Kiểm tra tip',
    sourcePath: '/ios-app?token=private',
    clarificationStatus: 'READY',
    clarificationSummary: 'Thêm tip sau thanh toán',
    businessContext: null,
    triageNote: null,
    comments: [],
    priority: 'P1',
  };
  const sourceVersion = inboxImplementationSourceVersion(intent);
  const plan = {
    id: 'plan',
    sourceVersion,
    planVersion: 'v1:approved',
    status: 'COMPLETED',
    resultAction: 'POST_PLAN',
    reviewCommentId: 42,
  };
  const report = {
    ...intent,
    id: 12,
    status: 'APPROVED',
    implementationActiveJobId: 'job-1234',
    implementationApprovedAt: new Date(),
    implementationApprovalSourceVersion: sourceVersion,
    inboxPlanJobs: [plan],
  };
  const tests = [{ command: 'pnpm verify', status: 'PASSED' as const }];
  const changedFiles = ['apps/web/example.ts'];
  const job = {
    id: 'job-1234',
    reportId: report.id,
    sourceVersion,
    planVersion: plan.planVersion,
    retrySequence: 0,
    testsJson: JSON.stringify(tests),
    changedFilesJson: JSON.stringify(changedFiles),
    ideHandoffRevokedAt: null as Date | null,
    status: 'PENDING',
    executionOwner: 'AG_WIN',
    executionPhase: 'IDE_HANDOFF_READY',
    ideReceiptNonce: 'fixture',
    progressLabel: 'Zorin Codex đang tạo handoff cục bộ. [model:codex]',
  };
  const releaseManifest = makeReleaseManifest({
    reportId: report.id,
    jobId: job.id,
    sourceVersion,
    planVersion: job.planVersion,
    baseCommit: 'a'.repeat(40),
    patchHash: 'b'.repeat(64),
    tests,
    changedFiles,
  });
  const localReview = {
    url: 'http://localhost:4000/ios-app',
    screenshots: ['output/qa-390.png', 'output/../private.png'],
  };
  const crm = {
    $transaction: async (execute: (tx: unknown) => Promise<unknown>) => execute(crm),
    $queryRaw: async () => [],
    crmBugReport: { findUnique: async () => report },
    crmBugReportAudit: {
      findMany: async () => [{ action: 'DANNY_PLAN_CHANGES_REQUESTED', note: 'Tách QR', createdAt: new Date(0) }],
      findFirst: async () => ({ afterJson: JSON.stringify({ releaseManifest, localReview }) }),
    },
    crmBugReportComment: {
      findMany: async () => [{ id: 55, authorType: 'STAFF', body: 'v1:approved sai kế hoạch', createdAt: new Date(1) }],
      findFirst: async ({ where }: { where: { id: number; authorType: string } }) => {
        assert.equal(where.id, 42);
        assert.equal(where.authorType, 'AGENT');
        return { body: 'Kế hoạch gốc\n<!-- mos-inbox-plan source=' + sourceVersion + ' plan=v1:approved -->' };
      },
    },
    crmInboxImplementationJob: {
      findFirst: async () => job,
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        assert.deepEqual(where, {
          status: 'AWAITING_COMMIT_REVIEW',
          executionPhase: 'AWAITING_COMMIT_REVIEW',
          executionOwner: 'AG_WIN',
          progressLabel: { contains: '[model:codex]' },
          ideHandoffRevokedAt: null,
          ideTaskId: { not: null },
          ideReceiptNonce: null,
        });
        return [{ ...job, report }];
      },
      updateMany: async ({ data }: { data: { progressLabel: string } }) => {
        Object.assign(job, data);
        return { count: 1 };
      },
    },
  };
  const receive = () => InboxImplementationService.receiveIdeTaskHandoff({ prisma: { crm } } as never, 'thread-1234');
  const app = Fastify();
  const prior = process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
  const token = 'local-mission-handoff-fixture-12345678';
  process.env.MOS_IDE_TASK_BRIDGE_TOKEN = token;
  t.after(async () => {
    await app.close();
    if (prior === undefined) delete process.env.MOS_IDE_TASK_BRIDGE_TOKEN;
    else process.env.MOS_IDE_TASK_BRIDGE_TOKEN = prior;
  });
  app.decorate('prisma', { crm } as unknown as typeof app.prisma);
  await app.register(bugReportRoutes);
  const url = '/ide-task-bridge/tasks/thread-1234/handoff';
  const request = (machine: string) =>
    app.inject({
      method: 'GET',
      url,
      headers: {
        authorization: 'Bearer ' + token,
        'x-ide-provisioner-id': 'danny-' + machine + '-codex',
      },
    });
  assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401);
  const responses = await Promise.all([request('mac'), request('zorin')]);
  for (const response of responses) assert.equal(response.statusCode, 200);
  const [first, second] = responses.map((response) => response.json().data);
  assert.ok(first.missionContext);
  assert.deepEqual(first.missionContext, second.missionContext);
  assert.equal(first.missionContext?.intent.sourcePath, '/ios-app');
  assert.equal(first.missionContext?.approvedPlan, 'Kế hoạch gốc');
  assert.equal(first.missionContext?.requestedChanges[0]?.reason, 'Tách QR');
  assert.equal(first.missionContext?.review, null);
  assert.ok(!JSON.stringify(first.missionContext).includes(job.ideReceiptNonce));
  assert.equal(extractModelTierFromLabel(job.progressLabel), 'codex');
  assert.equal(stripModelTierMarker(job.progressLabel), 'Zorin Codex đang triển khai code và kiểm thử');
  const draft = { expectedOutcome: intent.title, steps: ['Kiểm tra lại phạm vi'] };
  const direct = {
    ...plan,
    eventKind: 'IMPLEMENTATION_APPROVAL',
    reviewCommentId: null,
    eventContextJson: JSON.stringify({ approvedPlan: draft }),
    planVersion: inboxImplementationPlanVersion(sourceVersion, draft),
  };
  const alternate = { ...report, inboxPlanJobs: [direct] };
  const directCrm = {
    ...crm,
    crmBugReport: { findUnique: async () => alternate },
    crmBugReportComment: { ...crm.crmBugReportComment, findFirst: async () => null },
    crmInboxImplementationJob: {
      ...crm.crmInboxImplementationJob,
      findFirst: async () => ({ ...job, planVersion: direct.planVersion }),
    },
    $transaction: async (execute: (tx: unknown) => Promise<unknown>) => execute(directCrm),
  };
  const directHandoff = () =>
    InboxImplementationService.receiveIdeTaskHandoff({ prisma: { crm: directCrm } } as never, 'thread-1234');
  assert.equal((await directHandoff()).missionContext?.approvedPlan, JSON.stringify(draft));
  direct.eventContextJson = JSON.stringify({ approvedPlan: { ...draft, steps: ['other'] } });
  assert.equal((await directHandoff()).missionContext?.approvedPlan, null);
  direct.eventContextJson = '{}';
  assert.equal((await directHandoff()).missionContext?.approvedPlan, null);

  const reviews = '/ide-task-bridge/mission-reviews';
  const pending = (machine = 'mac') =>
    app.inject({
      url: reviews,
      headers: { authorization: 'Bearer ' + token, 'x-ide-provisioner-id': 'danny-' + machine + '-codex' },
    });
  assert.equal((await app.inject({ url: reviews })).statusCode, 401);
  assert.equal((await pending('zorin')).statusCode, 403);
  const response = await pending();
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.json().data, [
    {
      reportId: report.id,
      jobId: job.id,
      sourceVersion,
      planVersion: job.planVersion,
      baseCommit: releaseManifest?.baseCommit,
      patchHash: releaseManifest?.patchHash,
      changedFiles,
    },
  ]);
  report.implementationActiveJobId = 'newer-job';
  assert.deepEqual((await pending()).json().data, []);
  report.implementationActiveJobId = job.id;
  job.executionPhase = 'IDE_COMMIT_HANDOFF';
  const commit = await receive();
  assert.equal(commit.missionContext?.nextAction, 'COMMIT_REVIEWED_PATCH');
  assert.deepEqual(commit.missionContext?.review?.tests, tests);
  assert.equal(commit.missionContext?.review?.localUrl, localReview.url);
  assert.deepEqual(commit.missionContext?.review?.screenshots, ['output/qa-390.png']);
  job.changedFilesJson = '[]';
  assert.deepEqual((await pending()).json().data, []);
  assert.equal((await request('mac')).statusCode, 409);
  job.changedFilesJson = JSON.stringify(changedFiles);
  job.testsJson = '[]';
  await assert.rejects(receive, { code: 'IDE_TASK_HANDOFF_UNAVAILABLE' });
  job.testsJson = JSON.stringify(tests);
  plan.status = 'SUPERSEDED';
  assert.deepEqual((await pending()).json().data, []);
  await assert.rejects(receive, { code: 'IDE_TASK_HANDOFF_UNAVAILABLE' });
  plan.status = 'COMPLETED';
  report.description = 'New scope';
  await assert.rejects(receive, { code: 'IDE_TASK_HANDOFF_UNAVAILABLE' });
  report.description = intent.description;
  job.ideHandoffRevokedAt = new Date();
  await assert.rejects(receive, { code: 'IDE_TASK_HANDOFF_UNAVAILABLE' });
});
