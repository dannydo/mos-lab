import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { autoDeploy } from './workers/mission/auto-deploy.js';
import {
  buildAgentPrompt,
  gatherTicketCodeAndMediaContext,
  buildAntigravityCascadeConfig,
  normalizeProvisionerModelTier,
  readManagedRuntimeConfig,
  readProvisioningLedger,
  resolveAgentApiModelArg,
  resolveAntigravityPlanModel,
  runProvisionerOnce,
  runClarificationWatcher,
  runPlanWatcher,
  findExistingSessionForTicket,
  writeTicketSessions,
  probeIsAntigravityPort,
  detectAntigravityLsEnv,
  resolveAgChatModel,
  DEFAULT_AG_CHAT_MODEL,
} from './ag-task-provisioner.js';

const mockRequest = {
  jobId: '11111111-1111-4111-8111-111111111111',
  requestId: '22222222-2222-4222-8222-222222222222',
  reportId: 23,
  ticketKey: 'MOS-FEAT-23',
  title: 'Track Agent execution time',
  branchName: 'task/mos-feat-23-agent-time',
  sourceVersion: 'source-v1',
  planVersion: 'plan-v1',
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
}

test('AutoDeploy submits verified metadata in the order required by older Mission APIs', async (t) => {
  const commitSha = 'a'.repeat(40);
  const metadata = {
    jobId: mockRequest.jobId,
    manifestDigest: 'b'.repeat(64),
    commitSha,
    apiRelease: commitSha,
    webRelease: commitSha,
  };
  const apiUrl = 'https://mission.invalid/api';
  let checkpoint: unknown;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    switch (url.slice(apiUrl.length)) {
      case '/ag-task-bridge/deploy/next':
        return jsonResponse({ ...mockRequest, commitSha, revision: 1 });
      case '/ag-task-bridge/deploy/claim':
        return jsonResponse({ token: 'lease' });
      case '/ag-task-bridge/reports/23/release-preview':
        return jsonResponse({ eligible: true, token: { ...metadata, approvalAuditIds: [1, 2, 3] } });
      case '/ag-task-bridge/deploy/current':
        return jsonResponse(true);
      case '/ide-release-checkpoints/23':
        checkpoint = init.body;
        return jsonResponse({ recorded: true });
      default:
        throw new Error('Unexpected request: ' + url);
    }
  });
  const result = await autoDeploy({ apiUrl, repository: '.', headers: {}, checkpointToken: () => 'publisher' });
  assert.equal(result, 'DEPLOYED');
  assert.equal(checkpoint, JSON.stringify(metadata));
});

test('AutoDeploy parks a verified Mission without a QA session before checkpoint or notification', async (t) => {
  const commitSha = 'a'.repeat(40);
  const apiUrl = 'https://mission.invalid/api/ag-task-bridge/';
  const calls: string[] = [];
  const previous = process.env.MOS_MISSION_QA_STORAGE_STATE;
  delete process.env.MOS_MISSION_QA_STORAGE_STATE;
  t.after(() => {
    if (previous !== undefined) process.env.MOS_MISSION_QA_STORAGE_STATE = previous;
  });
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = url.slice(apiUrl.length);
    calls.push(path);
    assert.equal(new Headers(init.headers).has('X-Mission-QA-Ready'), false);
    if (path === 'deploy/next') return jsonResponse({ ...mockRequest, commitSha, revision: 1 });
    if (path === 'deploy/claim') return jsonResponse({ token: 'lease' });
    if (path === 'reports/23/release-preview') {
      return jsonResponse({ eligible: true, acceptance: {}, token: { jobId: mockRequest.jobId, commitSha } });
    }
    assert.equal(path, 'deploy/wait-qa');
    assert.deepEqual(JSON.parse(String(init.body)), { jobId: mockRequest.jobId, commitSha, token: 'lease' });
    return jsonResponse(true);
  });
  const result = await autoDeploy({
    apiUrl: 'https://mission.invalid/api',
    repository: '.',
    headers: {},
    checkpointToken: () => assert.fail('unexpected checkpoint'),
    notifyVoice: async () => assert.fail('unexpected notification'),
  });
  assert.equal(result, 'IDLE');
  assert.deepEqual(calls, ['deploy/next', 'deploy/claim', 'reports/23/release-preview', 'deploy/wait-qa']);
});

test('buildAgentPrompt formats clear instructions with worktree and UI-007 invariants', () => {
  const prompt = buildAgentPrompt(mockRequest, '/tmp/worktree/ag-job-1');
  assert.match(prompt, /MOS-FEAT-23/);
  assert.match(prompt, /Track Agent execution time/);
  assert.match(prompt, /cd \/tmp\/worktree\/ag-job-1/);
  assert.match(prompt, /Điều răn UI-007/);
  assert.match(prompt, /TUYỆT ĐỐI KHÔNG commit vào nhánh main/);
});

test('ag-task-provisioner returns IDLE when no pending AG task is available', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ag-prov-test-'));
  const ledgerPath = join(temporary, 'ledger.json');
  try {
    const result = await runProvisionerOnce({
      apiUrl: 'http://127.0.0.1:4001/api',
      createTask: async () => {
        throw new Error('Must not call createTask');
      },
      fetch: async () => jsonResponse(null),
      ledgerPath,
      prepareWorktree: async () => {
        throw new Error('Must not call prepareWorktree');
      },
      provisionerId: 'test-ag-provisioner',
      token: 'test-token-over-thirty-two-chars-long-example',
    });
    assert.equal(result, 'IDLE');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('ag-task-provisioner persists created session and completes task successfully', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ag-prov-test-'));
  const ledgerPath = join(temporary, 'ledger.json');
  let creates = 0;
  let worktrees = 0;
  let completions = 0;
  let voices = 0;

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/ag-task-bridge/provisioning/next')) {
      return jsonResponse(mockRequest);
    }
    if (url.endsWith('/complete')) {
      completions += 1;
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body.requestId, mockRequest.requestId);
      assert.equal(body.taskId, 'ag-conv-uuid-1234');
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const deps = {
    apiUrl: 'http://127.0.0.1:4001/api',
    createTask: async () => {
      creates += 1;
      return 'ag-conv-uuid-1234';
    },
    prepareWorktree: async () => {
      worktrees += 1;
      return join(temporary, 'worktree');
    },
    notifyVoice: async (msg: string) => {
      voices += 1;
      assert.match(msg, /MOS-FEAT-23/);
    },
    fetch: fetcher,
    ledgerPath,
    provisionerId: 'test-ag-provisioner',
    token: 'test-token-over-thirty-two-chars-long-example',
  };

  try {
    const outcome = await runProvisionerOnce(deps);
    assert.equal(outcome, 'BOUND');
    assert.equal(creates, 1);
    assert.equal(worktrees, 1);
    assert.equal(completions, 1);
    assert.equal(voices, 1);
    assert.deepEqual(readProvisioningLedger(ledgerPath), {});
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('ag-task-provisioner recovers idempotently if completion callback is interrupted', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ag-prov-test-'));
  const ledgerPath = join(temporary, 'ledger.json');
  let creates = 0;
  let worktrees = 0;
  let completions = 0;

  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/ag-task-bridge/provisioning/next')) {
      return jsonResponse(mockRequest);
    }
    if (url.endsWith('/complete')) {
      completions += 1;
      if (completions === 1) {
        return jsonResponse({ error: 'temporary network failure' }, 503);
      }
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const deps = {
    apiUrl: 'http://127.0.0.1:4001/api',
    createTask: async () => {
      creates += 1;
      return 'ag-conv-uuid-1234';
    },
    prepareWorktree: async () => {
      worktrees += 1;
      return join(temporary, 'worktree');
    },
    fetch: fetcher,
    ledgerPath,
    provisionerId: 'test-ag-provisioner',
    token: 'test-token-over-thirty-two-chars-long-example',
  };

  try {
    // First run fails at completion
    await assert.rejects(() => runProvisionerOnce(deps), /rejected request \(503\)/);
    assert.equal(creates, 1);
    assert.equal(worktrees, 1);
    // Ledger has saved the session
    const saved = readProvisioningLedger(ledgerPath);
    assert.equal(saved[mockRequest.requestId]?.taskId, 'ag-conv-uuid-1234');

    // Second run reuses the saved session without re-creating worktree or session
    const outcome = await runProvisionerOnce(deps);
    assert.equal(outcome, 'BOUND');
    assert.equal(creates, 1, 'createTask must not be called a second time');
    assert.equal(worktrees, 1, 'prepareWorktree must not be called a second time');
    assert.equal(completions, 2);
    assert.deepEqual(readProvisioningLedger(ledgerPath), {});
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('ag-task-provisioner defers task when session creation fails before ledger write', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ag-prov-test-'));
  const ledgerPath = join(temporary, 'ledger.json');
  let defers = 0;

  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/ag-task-bridge/provisioning/next')) return jsonResponse(mockRequest);
    if (url.endsWith('/defer')) {
      defers += 1;
      return jsonResponse({ deferred: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const deps = {
    apiUrl: 'http://127.0.0.1:4001/api',
    createTask: async () => {
      throw new Error('agentapi binary crashed');
    },
    prepareWorktree: async () => join(temporary, 'worktree'),
    fetch: fetcher,
    ledgerPath,
    provisionerId: 'test-ag-provisioner',
    token: 'test-token-over-thirty-two-chars-long-example',
  };

  try {
    await assert.rejects(() => runProvisionerOnce(deps), /agentapi binary crashed/);
    assert.equal(defers, 1);
    assert.deepEqual(readProvisioningLedger(ledgerPath), {});
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('managed runtime config enforces 0600 permissions and parses keys', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ag-prov-test-'));
  const envPath = join(temporary, 'config.env');
  try {
    await writeFile(
      envPath,
      [
        'MOS_AG_PROVISIONER_REPOSITORY=/tmp/repo',
        'MOS_AG_PROVISIONER_WORKTREE_ROOT=/tmp/worktrees',
        'MOS_AG_PROVISIONER_API_URL=https://api.lab.masteros.app/api',
        'MOS_AG_PROVISIONER_ID=test-ag-desktop',
      ].join('\n')
    );
    await chmod(envPath, 0o600);
    const config = readManagedRuntimeConfig(envPath);
    assert.equal(config.repository, '/tmp/repo');
    assert.equal(config.worktreeRoot, '/tmp/worktrees');
    assert.equal(config.apiUrl, 'https://api.lab.masteros.app/api');
    assert.equal(config.provisionerId, 'test-ag-desktop');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('runClarificationWatcher returns IDLE when no follow-up job is available', async () => {
  const result = await runClarificationWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    provisionerId: 'test-ag-desktop',
    repository: '/tmp/repo',
    fetch: async () => jsonResponse(null),
  });
  assert.equal(result, 'IDLE');
});

test('runClarificationWatcher claims and completes follow-up job successfully', async () => {
  let completed = false;
  let voiceNotified = false;

  const mockJob = {
    id: 'follow-up-uuid-1',
    ticketId: 34,
    ticketKey: 'MOS-BUG-34',
    eventKind: 'CREATED',
    leaseToken: 'lease-token-123',
    context: {
      requestType: 'BUG',
      title: 'em không đổi lịch đặt sẵn được',
      description: 'em không đổi lịch đặt sẵn được ở trên này',
      status: 'NEW',
      clarificationStatus: 'PENDING_AGENT',
      sourcePath: '/dashboard/loca',
    },
  };

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-follow-ups/claim')) {
      return jsonResponse(mockJob);
    }
    if (url.includes('/complete')) {
      completed = true;
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body.leaseToken, 'lease-token-123');
      assert.equal(body.result.action, 'PROGRESS_REVIEWED');
      assert.match(body.result.note, /Antigravity IDE/);
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await runClarificationWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    provisionerId: 'test-ag-desktop',
    repository: '/tmp/repo',
    fetch: fetcher,
    notifyVoice: async (msg: string) => {
      voiceNotified = true;
      assert.match(msg, /MOS-BUG-34/);
    },
  });

  assert.equal(result, 'CLARIFIED');
  assert.equal(completed, true);
  assert.equal(voiceNotified, true);
});

test('runClarificationWatcher submits REANALYSIS_CONFIRMED for REPORTER_REOPENED events', async () => {
  let completed = false;

  const mockJob = {
    id: 'follow-up-uuid-reopen',
    ticketId: 9,
    ticketKey: 'MOS-BUG-9',
    eventKind: 'REPORTER_REOPENED',
    leaseToken: 'lease-token-reopen',
    context: {
      requestType: 'BUG',
      title: 'Lỗi vẫn chưa hết',
      description: 'Em đã thử lại nhưng vẫn bị văng lỗi',
      status: 'IN_PROGRESS',
      clarificationStatus: 'PENDING_AGENT',
      sourcePath: '/dashboard/salary',
    },
  };

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-follow-ups/claim')) {
      return jsonResponse(mockJob);
    }
    if (url.includes('/complete')) {
      completed = true;
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body.leaseToken, 'lease-token-reopen');
      assert.equal(body.result.action, 'REANALYSIS_CONFIRMED');
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await runClarificationWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    provisionerId: 'test-ag-desktop',
    repository: '/tmp/repo',
    fetch: fetcher,
  });

  assert.equal(result, 'CLARIFIED');
  assert.equal(completed, true);
});

test('runClarificationWatcher sends reporter role and real repo code excerpts to Gemini clarifier', async () => {
  let capturedPrompt = '';
  let completedBody: Record<string, unknown> | null = null;

  const mockJob = {
    id: 'follow-up-uuid-284',
    ticketId: 284,
    ticketKey: 'MOS-BUG-284',
    eventKind: 'CREATED',
    leaseToken: 'lease-token-284',
    context: {
      requestType: 'BUG',
      title: 'em bi loi dau so khong goi duoc vi chi hien thi 6 so omi khong cho goi',
      description: 'chi hien thi 6 so omi khong cho goi va em mat nut copy so',
      status: 'NEW',
      clarificationStatus: 'PENDING_AGENT',
      sourcePath: '/dashboard/cs',
      reporter: { id: 47, displayName: 'Phương Giao', role: 'manager' },
      recentApiFailures: [
        { method: 'GET', url: '/omicall/logs/latest', status: 404, message: 'No recent call log found' },
      ],
      reporterMessages: [],
    },
  };

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-follow-ups/claim')) {
      return jsonResponse(mockJob);
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      const payload = JSON.parse(String(init?.body || '{}'));
      capturedPrompt = payload?.contents?.[0]?.parts?.[0]?.text || '';
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    decision: 'READY_FOR_TRIAGE',
                    note: 'Role manager dang bi mask SĐT theo phone.ts va CopyPhoneButton.tsx.',
                    question: null,
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    if (url.includes('/complete')) {
      completedBody = JSON.parse(String(init?.body || '{}'));
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await runClarificationWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    provisionerId: 'test-ag-desktop',
    repository: process.cwd(),
    geminiApiKey: 'test-gemini-key',
    fetch: fetcher,
  });

  assert.equal(result, 'CLARIFIED');
  assert.match(capturedPrompt, /role: manager/);
  assert.match(capturedPrompt, /packages\/shared\/src\/utils\/phone\.ts/);
  assert.match(capturedPrompt, /CopyPhoneButton\.tsx/);
  assert.equal((completedBody as { result?: { action?: string } } | null)?.result?.action, 'PROGRESS_REVIEWED');
});

test('runPlanWatcher claims and completes plan job successfully', async () => {
  let completed = false;
  let voiceNotified = false;

  const mockJob = {
    id: 'plan-job-uuid-1',
    ticketId: 34,
    ticketKey: 'MOS-BUG-34',
    eventKind: 'IMPLEMENTATION_APPROVAL',
    eventVersion: 'v1:abc',
    leaseToken: 'lease-token-plan-1',
    context: {
      requestType: 'BUG',
      title: 'em không đổi lịch đặt sẵn được ở trên này',
      description: 'em không đổi lịch đặt sẵn được ở trên này',
      status: 'APPROVED',
      clarificationSummary: 'Đã phân tích 403 do role Manager.',
      businessContext: 'Manager can reschedule.',
      sourcePath: '/dashboard/loca',
      reporterMessages: [],
      reopen: null,
    },
  };

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-plans/claim')) {
      return jsonResponse(mockJob);
    }
    if (url.includes('/complete')) {
      completed = true;
      const body = JSON.parse(String(init?.body || '{}'));
      assert.equal(body.leaseToken, 'lease-token-plan-1');
      assert.equal(body.result.action, 'POST_PLAN');
      assert.ok(body.result.plan);
      assert.ok(body.result.plan.steps.length > 0);
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected request: ${url}`);
  };

  const result = await runPlanWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    provisionerId: 'test-ag-desktop',
    repository: '/tmp/repo',
    fetch: fetcher,
    notifyVoice: async (msg: string) => {
      voiceNotified = true;
      assert.match(msg, /MOS-BUG-34/);
    },
  });

  assert.equal(result, 'PLANNED');
  assert.equal(completed, true);
  assert.equal(voiceNotified, true);
});

test('1 ticket -> 1 session: findExistingSessionForTicket finds existing session and reuses it', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'ag-sessions-test-'));
  const sessionsFile = join(tempRoot, 'sessions.json');
  const brainRoot = join(tempRoot, 'brain');
  try {
    await mkdir(join(brainRoot, 'a3a66163-9b9a-4df4-90c8-d6ed866be2ed'), { recursive: true });
    const sessions = {
      'MOS-BUG-34': {
        ticketKey: 'MOS-BUG-34',
        reportId: 34,
        conversationId: 'a3a66163-9b9a-4df4-90c8-d6ed866be2ed',
        worktreePath: '/tmp/worktree-34',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
    writeTicketSessions(sessions, sessionsFile);
    const found = findExistingSessionForTicket('MOS-BUG-34', 34, sessionsFile, brainRoot);
    assert.equal(found?.conversationId, 'a3a66163-9b9a-4df4-90c8-d6ed866be2ed');
    assert.equal(found?.worktreePath, '/tmp/worktree-34');
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('probeIsAntigravityPort identifies genuine Antigravity port and extracts csrfToken', async () => {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<!doctype html><html><head><script>window.__APP_CONFIG__ = {"productName":"antigravity","csrfToken":"mock-csrf-token-1234"};</script></head><body></body></html>'
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    const probe = await probeIsAntigravityPort(port);
    assert.equal(probe?.ok, true);
    assert.equal(probe?.csrfToken, 'mock-csrf-token-1234');
  } finally {
    server.close();
  }
});

test('probeIsAntigravityPort rejects non-antigravity HTTP ports', async () => {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('This is an explicit proxy server. Does not respond to relative URIs.');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    const probe = await probeIsAntigravityPort(port);
    assert.equal(probe, null);
  } finally {
    server.close();
  }
});

test('Mission resolves the exact enabled model on the host and refuses unavailable selections', async () => {
  const fetcher: typeof fetch = async () =>
    Response.json({
      clientModelConfigs: [
        { modelId: 'gemini-4-hydrogen-high', modelOrAlias: { model: 'M525' } },
        { modelId: 'gemini-helium-high', modelOrAlias: { model: 'M556' } },
        { modelId: 'gemini-helium-low', disabled: true, modelOrAlias: { model: 'M558' } },
      ],
    });
  const resolveModel = (id: string) => resolveAntigravityPlanModel(id, 'localhost:1234', 'test', fetcher);
  assert.equal(await resolveModel('gemini-helium-high'), 'M556');
  assert.equal(await resolveModel('gemini-4-hydrogen-high'), 'M525');
  await assert.rejects(resolveModel('gemini-helium-low'), /unavailable/);
  await assert.rejects(resolveModel('gemini-helium-medium'), /unavailable/);
  await assert.rejects(resolveModel('codex'), /Codex worker/);
  await assert.rejects(resolveAntigravityPlanModel('gemini-helium-high'), /unavailable/);
});

test('resolveAntigravityPlanModel and resolveAgentApiModelArg map hydrogen, orchestrator_neon, orchestrator_carbon, orchestrator_argon, and flash cleanly', async () => {
  assert.equal(normalizeProvisionerModelTier(undefined), 'hydrogen');
  assert.equal(await resolveAntigravityPlanModel(undefined), 'gemini-4-hydrogen-high');
  assert.equal(await resolveAntigravityPlanModel('hydrogen'), 'gemini-4-hydrogen-high');
  assert.equal(await resolveAntigravityPlanModel('orchestrator_neon'), 'gemini-pro-orchestrator-neon');
  assert.equal(await resolveAntigravityPlanModel('orchestrator_carbon'), 'gemini-pro-orchestrator');
  assert.equal(await resolveAntigravityPlanModel('orchestrator_argon'), 'gemini-pro-orchestrator-argon');
  assert.equal(await resolveAntigravityPlanModel('flash'), 'MODEL_PLACEHOLDER_M318');
  // Legacy tier compatibility
  assert.equal(await resolveAntigravityPlanModel('pro'), 'gemini-pro-orchestrator-argon');
  assert.equal(await resolveAntigravityPlanModel('flash_lite'), 'MODEL_PLACEHOLDER_M318');

  assert.equal(resolveAgentApiModelArg(undefined), 'gemini-4-hydrogen-high');
  assert.equal(resolveAgentApiModelArg('hydrogen'), 'gemini-4-hydrogen-high');
  assert.equal(resolveAgentApiModelArg('orchestrator_neon'), 'gemini-pro-orchestrator-neon');
  assert.equal(resolveAgentApiModelArg('orchestrator_carbon'), 'gemini-pro-orchestrator');
  assert.equal(resolveAgentApiModelArg('orchestrator_argon'), 'gemini-pro-orchestrator-argon');
  assert.equal(resolveAgentApiModelArg('flash'), 'gemini-3.8-flash-high');
  assert.equal(resolveAgentApiModelArg('gemini-4-neon-high'), 'gemini-4-neon-high');
  assert.equal(resolveAgentApiModelArg('gemini-4-carbon-medium'), 'gemini-4-carbon-medium');
  assert.equal(resolveAgentApiModelArg('gemini-4-hydrogen-xhigh'), 'gemini-4-hydrogen-xhigh');
  assert.equal(resolveAgentApiModelArg('gemini-pro-orchestrator-neon'), 'gemini-pro-orchestrator-neon');
  assert.equal(resolveAgentApiModelArg('claude-opus-5-5-high'), 'claude-opus-5-5-high');
  assert.equal(resolveAgentApiModelArg('claude-sonnet-5-5-medium'), 'claude-sonnet-5-5-medium');
  assert.equal(resolveAgentApiModelArg('gpt-oss-120b-medium'), 'gpt-oss-120b-medium');

  const mockFetcher: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        clientModelConfigs: [
          { label: 'Gemini 4 Hydrogen (High)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_H_HIGH' } },
          { label: 'Orchestrator (Neon)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_ON' } },
          { label: 'Orchestrator (Carbon)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_OC' } },
          { label: 'Orchestrator (Argon)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_OA' } },
          { label: 'Gemini 3.8 Flash (High)', modelOrAlias: { model: 'MODEL_PLACEHOLDER_M318' } },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  assert.equal(
    await resolveAntigravityPlanModel('hydrogen', 'localhost:1234', 'csrf-1', mockFetcher),
    'MODEL_PLACEHOLDER_H_HIGH'
  );
  assert.equal(
    await resolveAntigravityPlanModel('orchestrator_neon', 'localhost:1234', 'csrf-1', mockFetcher),
    'MODEL_PLACEHOLDER_ON'
  );
  assert.equal(
    await resolveAntigravityPlanModel('orchestrator_carbon', 'localhost:1234', 'csrf-1', mockFetcher),
    'MODEL_PLACEHOLDER_OC'
  );
  assert.equal(
    await resolveAntigravityPlanModel('orchestrator_argon', 'localhost:1234', 'csrf-1', mockFetcher),
    'MODEL_PLACEHOLDER_OA'
  );
  assert.equal(
    await resolveAntigravityPlanModel('flash', 'localhost:1234', 'csrf-1', mockFetcher),
    'MODEL_PLACEHOLDER_M318'
  );

  const cascadeConfig = buildAntigravityCascadeConfig('MODEL_PLACEHOLDER_H_HIGH');
  assert.equal(cascadeConfig.plannerConfig.planModel, 'MODEL_PLACEHOLDER_H_HIGH');
  assert.equal(
    cascadeConfig.plannerConfig.toolConfig.runCommand.autoCommandConfig.autoExecutionPolicy,
    'CASCADE_COMMANDS_AUTO_EXECUTION_EAGER'
  );
});

test('runPlanWatcher sends codebase paths, reporter directives, and multimodal screenshot inlineData to Gemini planner', async () => {
  let completedPayload: { leaseToken?: string; result?: { action?: string; plan?: { scope?: string } } } | null = null;
  let geminiParts: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }> = [];

  const mockJob = {
    id: 'plan-job-multimodal-1',
    ticketId: 246,
    ticketKey: 'MOS-BUG-246',
    eventKind: 'CLARITY_READY',
    eventVersion: 'v1:multi',
    leaseToken: 'lease-multi-1',
    context: {
      requestType: 'BUG',
      title: 'chỗ này đang không hoạt động',
      description: 'Bấm nút cập nhật không chạy',
      status: 'NEW',
      clarificationSummary: null,
      businessContext: null,
      sourcePath: '/dashboard/bug-reports',
      reporterMessages: ['[Danny Do]: Kiểm tra ảnh đính kèm và sửa nút đóng'],
      reopen: null,
    },
  };

  const geminiModelsRequested: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-plans/claim')) {
      return jsonResponse(mockJob);
    }
    if (url.endsWith('/agent/bug-reports/MOS-BUG-246')) {
      return jsonResponse({
        attachments: [{ id: 901, fileName: 'shot.png', mimeType: 'image/png', sizeBytes: 128 }],
        report: { comments: [] },
      });
    }
    if (url.endsWith('/agent/bug-reports/MOS-BUG-246/attachments/901')) {
      return new Response(Uint8Array.from([137, 80, 78, 71]), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      geminiModelsRequested.push(url);
      if (url.includes('gemini-3.8-flash')) {
        return new Response(JSON.stringify({ error: { code: 503, message: 'High demand' } }), { status: 503 });
      }
      const body = JSON.parse(String(init?.body || '{}')) as {
        contents?: Array<{ parts?: typeof geminiParts }>;
      };
      geminiParts = body.contents?.[0]?.parts || [];
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      evidence: 'Ảnh chụp cho thấy nút đóng modal bị disabled.',
                      expectedOutcome: 'Nút đóng hoạt động đúng.',
                      scope: 'apps/web/app/dashboard/bug-reports/page.tsx',
                      steps: ['Kiểm tra state modal đóng trong BugReportDetailDrawer.tsx'],
                      verification: 'pnpm verify:quick',
                      risksAndRollback: 'Low risk',
                      approvalRequest: 'Duyệt sửa nút đóng.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/complete')) {
      completedPayload = JSON.parse(String(init?.body || '{}'));
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await runPlanWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    bugAgentToken: 'agent-token-over-thirty-two-chars-long-example',
    geminiApiKey: 'fake-gemini-key',
    provisionerId: 'danny-win-ag',
    repository: process.cwd(),
    fetch: fetcher,
  });

  assert.equal(result, 'PLANNED');
  assert.ok(geminiModelsRequested.some((u) => u.includes('gemini-3.8-flash')));
  assert.ok(geminiModelsRequested.some((u) => u.includes('gemini-3.1-flash-lite')));
  assert.equal(geminiParts.length, 2);
  assert.match(geminiParts[0]?.text || '', /apps\/web\/app\/dashboard\/bug-reports\/page\.tsx/);
  assert.match(geminiParts[0]?.text || '', /Kiểm tra ảnh đính kèm/);
  assert.equal(geminiParts[1]?.inlineData?.mimeType, 'image/png');
  assert.equal(completedPayload?.result?.action, 'POST_PLAN');
  assert.equal(completedPayload?.result?.plan?.scope, 'apps/web/app/dashboard/bug-reports/page.tsx');
});

test('runPlanWatcher forwards discovered codeFiles and context to agPlanner fallback when Gemini is unavailable', async () => {
  let receivedCodeFiles: string[] = [];
  let completedPayload: any = null;

  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/request-classifier/inbox-plans/claim')) {
      return jsonResponse({
        id: 'plan-job-ag-1',
        ticketKey: 'MOS-BUG-241',
        ticketId: 241,
        reportId: 241,
        leaseToken: 'lease-ag-1',
        eventKind: 'NEW_REPORT',
        context: {
          requestType: 'BUG',
          title: 'Lỗi tải trang bug-reports',
          description: 'Trang bug-reports hiển thị sai badge',
          sourcePath: '/dashboard/bug-reports',
          clarificationSummary: null,
          businessContext: null,
          reporterMessages: ['Ưu tiên sửa trong hôm nay'],
          reopen: null,
        },
      });
    }
    if (url.includes('/complete')) {
      completedPayload = JSON.parse(String(init?.body || '{}'));
      return jsonResponse({ success: true });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await runPlanWatcher({
    apiUrl: 'http://127.0.0.1:4001/api',
    token: 'test-token-over-thirty-two-chars-long-example',
    geminiApiKey: '',
    provisionerId: 'danny-win-ag',
    repository: process.cwd(),
    fetch: fetcher,
    agPlanner: async (_job, ctx) => {
      receivedCodeFiles = ctx?.codeFiles || [];
      return {
        evidence: 'Xác minh BugReportDetailDrawer.tsx',
        expectedOutcome: 'Hiển thị badge chuẩn',
        scope: 'apps/web/app/dashboard/bug-reports/components/BugReportDetailDrawer.tsx',
        steps: ['Kiểm tra BugReportDetailDrawer.tsx'],
        verification: 'pnpm verify:quick',
        risksAndRollback: 'Low',
        approvalRequest: 'Duyệt sửa',
      };
    },
  });

  assert.equal(result, 'PLANNED');
  assert.ok(receivedCodeFiles.some((f) => f.includes('bug-reports')));
  assert.match(completedPayload?.result?.plan?.evidence || '', /<!-- agent-model: AG -->/);
});

test('MAI chat uses a fast model by default and honours MOS_AG_CHAT_MODEL', () => {
  assert.equal(DEFAULT_AG_CHAT_MODEL, 'gemini-3.8-flash-high');
  assert.equal(resolveAgChatModel({} as NodeJS.ProcessEnv), 'gemini-3.8-flash-high');
  assert.equal(
    resolveAgChatModel({ MOS_AG_CHAT_MODEL: 'hydrogen' } as unknown as NodeJS.ProcessEnv),
    'gemini-4-hydrogen-high'
  );
  assert.equal(
    resolveAgChatModel({ MOS_AG_CHAT_MODEL: 'gemini-3.8-flash-high' } as unknown as NodeJS.ProcessEnv),
    'gemini-3.8-flash-high'
  );
  // MOS_AG_MODEL (used for inbox planning) must NOT leak into the chat model choice.
  assert.equal(
    resolveAgChatModel({ MOS_AG_MODEL: 'hydrogen' } as unknown as NodeJS.ProcessEnv),
    'gemini-3.8-flash-high'
  );
});

test('probeIsAntigravityPort + readAntigravityDaemonHubEnv supports Antigravity 2.34+ empty HTML csrfToken with hub_*.json', async () => {
  const { createServer } = await import('node:http');
  const { AgChatBridgeService } = await import('../apps/api/src/modules/ai/ag-chat-bridge.service.js');
  const daemonDir = await mkdtemp(join(tmpdir(), 'ag-provisioner-hub-'));
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<!doctype html><html><head><script>window.__APP_CONFIG__ = {"productName":"antigravity","csrfToken":"","appVersion":"2.34.0"};</script></head><body></body></html>'
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await writeFile(
      join(daemonDir, `hub_${port}.json`),
      JSON.stringify({ pid: process.pid, httpPort: port, csrfToken: 'hub-json-csrf-uuid' })
    );
    const detected = await AgChatBridgeService.readAntigravityDaemonHubEnv({
      daemonDir,
      projectId: 'proj-test',
      probePort: probeIsAntigravityPort,
    });
    assert.deepEqual(detected, {
      ANTIGRAVITY_LS_ADDRESS: `127.0.0.1:${port}`,
      ANTIGRAVITY_CSRF_TOKEN: 'hub-json-csrf-uuid',
      ANTIGRAVITY_PROJECT_ID: 'proj-test',
    });
  } finally {
    server.close();
    await rm(daemonDir, { recursive: true, force: true });
  }
});

test('detectAntigravityLsEnv ignores unreachable ANTIGRAVITY_LS_ADDRESS env override and falls back to live hub_*.json', async () => {
  const { createServer } = await import('node:http');
  const daemonDir = await mkdtemp(join(tmpdir(), 'ag-provisioner-stale-'));
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<!doctype html><html><head><script>window.__APP_CONFIG__ = {"productName":"antigravity","csrfToken":"","appVersion":"2.34.0"};</script></head><body></body></html>'
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  try {
    await writeFile(
      join(daemonDir, `hub_${port}.json`),
      JSON.stringify({ pid: process.pid, httpPort: port, csrfToken: 'fresh-hub-csrf' })
    );
    const detected = await detectAntigravityLsEnv({
      env: {
        ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:45281',
        ANTIGRAVITY_CSRF_TOKEN: 'stale-csrf-token',
      },
      daemonDir,
      verifyEndpoint: async () => false,
    });
    assert.equal(detected.ANTIGRAVITY_LS_ADDRESS, `127.0.0.1:${port}`);
    assert.equal(detected.ANTIGRAVITY_CSRF_TOKEN, 'fresh-hub-csrf');
  } finally {
    server.close();
    await rm(daemonDir, { recursive: true, force: true });
  }
});

test('Inbox resolves nested screens, reporter actions and latest comments with the CLI registry', async () => {
  const base = { repository: process.cwd(), apiUrl: 'http://localhost', ticketKey: 'LOCAL', bugAgentToken: '' };
  const care = await gatherTicketCodeAndMediaContext({ ...base, sourcePath: '/dashboard/loca/ban-cham-soc?view=PLAN' });
  assert.ok(care.codeFiles.some((file) => file.endsWith('/loca-care-report.service.ts')));
  assert.ok(!care.codeFiles.some((file) => file.includes('/academy-social/') || file.includes('/allocation/')));
  const calls = await gatherTicketCodeAndMediaContext({
    ...base,
    sourcePath: '/dashboard/bk',
    description: 'BK bấm lưu cuộc gọi bị chậm',
  });
  assert.equal(calls.codeFiles.filter((file) => file.endsWith('/save-call.test.ts')).length, 2);
  const cv = await gatherTicketCodeAndMediaContext({
    ...base,
    sourcePath: '/dashboard/cv',
    bugAgentToken: 'test'.repeat(8),
    fetcher: async () => jsonResponse({ report: { comments: [{ authorType: 'STAFF', body: 'xem phiếu lương' }] } }),
  });
  assert.match(cv.registryNotes?.join(' ') ?? '', /pnpm feature:test cv-paystub/);
  assert.ok(cv.codeFiles.some((file) => file.endsWith('cv-paystub.calculator.test.ts')));
  assert.equal(cv.extraComments.length, 1);
});
