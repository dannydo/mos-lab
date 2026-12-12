import { randomUUID } from 'node:crypto';
import { get as httpGet } from 'node:http';
import { spawn, execFile as execFileCallback, execSync } from 'node:child_process';
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  isAllowedAgModelId,
  type InboxIdeTaskProvisioningRequest,
  type InboxImplementationModelTier,
  type InboxFollowUpWorkerJob,
  type InboxPlanWorkerJob,
  type InboxPlanDraft,
} from '@mos-lab/shared';
import { AgChatBridgeService, type AgChatBridgeJob } from '../apps/api/src/modules/ai/ag-chat-bridge.service.ts';

const execFile = promisify(execFileCallback);
const REQUEST_TIMEOUT_MS = 20_000;
const AGENTAPI_TIMEOUT_MS = 90_000;
export const VPS_DEPLOY_TIMEOUT_MS = 360_000;

export type ProvisioningLedger = Record<string, { taskId: string; worktreePath: string }>;

export type ProvisionerDeps = {
  createTask: (
    request: InboxIdeTaskProvisioningRequest,
    worktreePath: string
  ) => Promise<string | { taskId: string; isNew: boolean }>;
  prepareWorktree: (request: InboxIdeTaskProvisioningRequest) => Promise<string>;
  notifyVoice?: (message: string) => Promise<void>;
  fetch: typeof fetch;
  ledgerPath: string;
  token: string;
  apiUrl: string;
  provisionerId: string;
};

export type AgTaskProvisionerRuntimeConfig = {
  apiUrl: string;
  provisionerId: string;
  repository: string;
  worktreeRoot: string;
};

function clean(value: unknown, limit: number): string {
  return String(value || '')
    .trim()
    .slice(0, limit);
}

export function resolveAgentApiCommand(env: NodeJS.ProcessEnv = process.env): string {
  const configured = clean(env.MOS_AG_AGENTAPI_COMMAND, 500);
  const candidates = [
    configured,
    resolve(homedir(), '.gemini/antigravity/bin/agentapi'),
    '/Applications/Antigravity.app/Contents/Resources/bin/language_server',
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Continue to next candidate
    }
  }
  return 'agentapi';
}

export function runtimePath(): string {
  return resolve(homedir(), '.gemini/antigravity/runtime/mos-ag-task-provisioner-state.json');
}

export type TicketSessionRecord = {
  ticketKey: string;
  reportId: number;
  conversationId: string;
  worktreePath: string;
  modelTier?: InboxImplementationModelTier | 'flash_lite' | 'pro';
  createdAt: string;
  updatedAt: string;
};

export function ticketSessionsPath(): string {
  return resolve(homedir(), '.gemini/antigravity/runtime/mos-ticket-sessions.json');
}

export function readTicketSessions(path = ticketSessionsPath()): Record<string, TicketSessionRecord> {
  if (!existsSync(path)) return {};
  try {
    const raw = readFileSync(path, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, TicketSessionRecord>;
    }
  } catch {
    // fallback
  }
  return {};
}

export function writeTicketSessions(sessions: Record<string, TicketSessionRecord>, path = ticketSessionsPath()) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(sessions, null, 2)}\n`, { mode: 0o600 });
  chmodSync(temporary, 0o600);
  renameSync(temporary, path);
  chmodSync(path, 0o600);
}

export function findExistingSessionForTicket(
  ticketKey: string,
  reportId: number,
  sessionsPath = ticketSessionsPath(),
  brainRoot = resolve(homedir(), '.gemini/antigravity/brain')
): TicketSessionRecord | null {
  const sessions = readTicketSessions(sessionsPath);
  const candidate = sessions[ticketKey] || sessions[String(reportId)];
  if (candidate && candidate.conversationId) {
    const brainDir = resolve(brainRoot, candidate.conversationId);
    if (existsSync(brainDir)) {
      return candidate;
    }
  }

  // Auto-discovery from brain logs: find conversation whose transcript contains ticketKey or reportId
  try {
    if (existsSync(brainRoot)) {
      const entries = readdirSync(brainRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const transcriptPath = resolve(brainRoot, entry.name, '.system_generated/logs/transcript.jsonl');
        if (existsSync(transcriptPath)) {
          const buffer = Buffer.alloc(4096);
          const fd = openSync(transcriptPath, 'r');
          const bytesRead = readSync(fd, buffer, 0, 4096, 0);
          closeSync(fd);
          const chunk = buffer.toString('utf8', 0, bytesRead);
          if (chunk.includes(`[${ticketKey}]`) || chunk.includes(`Ticket ID: ${reportId}`)) {
            const discovered: TicketSessionRecord = {
              ticketKey,
              reportId,
              conversationId: entry.name,
              worktreePath: candidate?.worktreePath || '',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            sessions[ticketKey] = discovered;
            sessions[String(reportId)] = discovered;
            writeTicketSessions(sessions, sessionsPath);
            return discovered;
          }
        }
      }
    }
  } catch {
    // fallback
  }

  return null;
}

export function tokenPath(): string {
  const custom = resolve(homedir(), '.gemini/antigravity/secrets/mos-ag-task-bridge.env');
  if (existsSync(custom)) return custom;
  return resolve(homedir(), '.codex/secrets/mos-ide-task-bridge.env');
}

export function runtimeConfigPath(): string {
  const custom = resolve(homedir(), '.gemini/antigravity/secrets/mos-ag-task-provisioner.env');
  if (existsSync(custom)) return custom;
  return resolve(homedir(), '.codex/secrets/mos-ide-task-provisioner.env');
}

export function readToken(): string {
  const secretFile = tokenPath();
  if (!existsSync(secretFile)) throw new Error('Task bridge token file does not exist.');
  const content = readFileSync(secretFile, 'utf8');
  const token =
    content.match(/^MOS_AG_TASK_BRIDGE_TOKEN=(.+)$/m)?.[1]?.trim() ||
    content.match(/^MOS_IDE_TASK_BRIDGE_TOKEN=(.+)$/m)?.[1]?.trim() ||
    '';
  if (token.length < 32) throw new Error('Antigravity task bridge token is unavailable or invalid.');
  return token;
}

function readRequiredConfigValue(values: Map<string, string>, primaryKey: string, fallbackKey?: string): string {
  const primary = clean(values.get(primaryKey), 500);
  if (primary) return primary;
  if (fallbackKey) {
    const fallback = clean(values.get(fallbackKey), 500);
    if (fallback) return fallback;
  }
  throw new Error(`Provisioner managed runtime config is missing ${primaryKey}.`);
}

export function readManagedRuntimeConfig(path = runtimeConfigPath()): AgTaskProvisionerRuntimeConfig {
  if (!existsSync(path)) throw new Error(`Provisioner managed runtime config does not exist at ${path}.`);
  const stats = lstatSync(path);
  if (!stats.isFile() || stats.isSymbolicLink())
    throw new Error('Provisioner managed runtime config must be a regular file.');
  if ((stats.mode & 0o077) !== 0)
    throw new Error('Provisioner managed runtime config must not be group/world-readable.');
  const values = new Map<string, string>();
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) values.set(match[1], match[2].trim());
  }
  const repository = readRequiredConfigValue(values, 'MOS_AG_PROVISIONER_REPOSITORY', 'MOS_IDE_PROVISIONER_REPOSITORY');
  const worktreeRoot = readRequiredConfigValue(
    values,
    'MOS_AG_PROVISIONER_WORKTREE_ROOT',
    'MOS_IDE_PROVISIONER_WORKTREE_ROOT'
  );
  const apiUrl = readRequiredConfigValue(values, 'MOS_AG_PROVISIONER_API_URL', 'MOS_IDE_PROVISIONER_API_URL').replace(
    /\/$/,
    ''
  );
  const provisionerId = clean(
    values.get('MOS_AG_PROVISIONER_ID') || values.get('MOS_IDE_PROVISIONER_ID') || 'danny-antigravity-desktop',
    100
  );
  if (!repository.startsWith('/') || !worktreeRoot.startsWith('/') || !/^https?:\/\//.test(apiUrl) || !provisionerId)
    throw new Error('Provisioner managed runtime config is invalid.');
  return { apiUrl, provisionerId, repository, worktreeRoot };
}

export function readProvisioningLedger(path: string): ProvisioningLedger {
  if (!existsSync(path)) return {};
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error('Antigravity provisioner ledger is invalid.');
  return Object.fromEntries(
    Object.entries(parsed).filter(
      ([requestId, value]) =>
        /^[a-f0-9-]{36}$/i.test(requestId) &&
        value &&
        typeof value === 'object' &&
        typeof (value as { taskId?: unknown }).taskId === 'string' &&
        typeof (value as { worktreePath?: unknown }).worktreePath === 'string'
    )
  ) as ProvisioningLedger;
}

export function writeProvisioningLedger(path: string, ledger: ProvisioningLedger) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(ledger)}\n`, { mode: 0o600 });
  chmodSync(temporary, 0o600);
  renameSync(temporary, path);
  chmodSync(path, 0o600);
}

function bridgeHeaders(token: string, provisionerId?: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'X-Execution-Engine': 'AG',
    ...(provisionerId ? { 'X-AG-Provisioner-ID': provisionerId, 'X-IDE-Provisioner-ID': provisionerId } : {}),
  };
}

async function bridgeJson(fetcher: typeof fetch, url: string, init: RequestInit) {
  const response = await fetcher(url, init);
  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(`Antigravity task bridge rejected request (${response.status}): ${errorBody}`);
  }
  return (await response.json()) as { data?: unknown };
}

export async function prepareAgWorktree(request: InboxIdeTaskProvisioningRequest): Promise<string> {
  const config = readManagedRuntimeConfig();
  const repository = resolve(config.repository);
  const root = resolve(config.worktreeRoot);
  if (!existsSync(repository)) throw new Error('Repository is unavailable for worktree creation.');
  if (!/^[A-Za-z0-9._/-]{1,160}$/.test(request.branchName) || request.branchName.includes('..'))
    throw new Error('Provisioning branch name is invalid.');

  const existingSession = findExistingSessionForTicket(request.ticketKey, request.reportId);
  if (existingSession?.worktreePath && existsSync(existingSession.worktreePath)) {
    return existingSession.worktreePath;
  }

  const worktreePath = resolve(root, `ag-${request.jobId}`);
  if (!worktreePath.startsWith(`${root}/`)) throw new Error('Provisioning worktree path escaped its root.');
  if (!existsSync(worktreePath)) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    await execFile('git', ['-C', repository, 'worktree', 'prune'], { timeout: REQUEST_TIMEOUT_MS }).catch(() => {});
    await execFile('git', ['-C', repository, 'fetch', 'origin', 'main'], { timeout: REQUEST_TIMEOUT_MS });

    let branchExists = false;
    try {
      await execFile('git', ['-C', repository, 'rev-parse', '--verify', `refs/heads/${request.branchName}`], {
        timeout: REQUEST_TIMEOUT_MS,
      });
      branchExists = true;
    } catch {
      branchExists = false;
    }

    if (branchExists) {
      await execFile('git', ['-C', repository, 'worktree', 'add', worktreePath, request.branchName], {
        timeout: REQUEST_TIMEOUT_MS,
      });
    } else {
      await execFile(
        'git',
        ['-C', repository, 'worktree', 'add', '-b', request.branchName, worktreePath, 'origin/main'],
        {
          timeout: REQUEST_TIMEOUT_MS,
        }
      );
    }
  }

  // Link node_modules and shared dist so worktree is instantly functional
  const linkTargets = [
    'node_modules',
    'apps/api/node_modules',
    'apps/web/node_modules',
    'packages/shared/node_modules',
    'packages/shared/dist',
  ];
  for (const rel of linkTargets) {
    const src = resolve(repository, rel);
    const dest = resolve(worktreePath, rel);
    if (existsSync(src) && !existsSync(dest)) {
      try {
        symlinkSync(src, dest);
      } catch {
        // non-blocking
      }
    }
  }
  // Copy env files if available
  const envFiles = ['apps/api/.env', 'apps/web/.env'];
  for (const rel of envFiles) {
    const src = resolve(repository, rel);
    const dest = resolve(worktreePath, rel);
    if (existsSync(src) && !existsSync(dest)) {
      try {
        copyFileSync(src, dest);
      } catch {
        // non-blocking
      }
    }
  }

  return worktreePath;
}

export function buildAgentPrompt(request: InboxIdeTaskProvisioningRequest, worktreePath: string): string {
  let commentsSection = '';
  if (request.recentComments && request.recentComments.length > 0) {
    commentsSection = `\n## 💬 Lịch sử Trao đổi & Bình luận Mới nhất trong Subthread:\n`;
    for (const c of [...request.recentComments].reverse()) {
      const author = c.authorName || 'Người dùng';
      const time = new Date(c.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      commentsSection += `> **[${author} @ ${time}]**: ${c.content.trim()}\n>\n`;
    }
  }

  return `# 🎯 Nhiệm vụ mOS Inbox: [${request.ticketKey}] ${request.title}

- **Ticket ID**: ${request.reportId} (${request.ticketKey})
- **Worktree**: ${worktreePath}
- **Branch**: ${request.branchName}
- **Job ID**: ${request.jobId}
- **Request ID**: ${request.requestId}
- **Source Version**: ${request.sourceVersion}
- **Plan Version**: ${request.planVersion}
${commentsSection}
## 📌 Quy trình Thực thi Chuẩn mOS Inbox Flow (Kinh Thánh mOS Điều răn UI-007):
- **Bất biến cốt lõi**: TUYỆT ĐỐI KHÔNG commit vào nhánh main trực tiếp; chỉ làm việc trong worktree và nộp receipt qua bridge.
1. **Chuyển thư mục công việc**: Làm việc trực tiếp bên trong worktree riêng biệt này:
   \`cd ${worktreePath}\`
2. **Tiếp nhận Handoff ngay khi bắt đầu (Gate 1 Handshake)**:
   \`npx tsx scripts/ide-task-bridge.ts receive --task-id ${request.jobId} --out /tmp/handoff-${request.reportId}.json\`
3. **Đọc kỹ bình luận trong Subthread**: BẮT BUỘC đọc kỹ các bình luận và phản hồi mới nhất của anh Danny / người dùng trong subthread ở trên (và trong tệp handoff) để hiểu chính xác vấn đề trước khi code.
4. **Triển khai code và test**: Viết code và bổ sung các bài kiểm thử tương ứng theo đúng phương án đã duyệt và chỉ đạo thực tế.
5. **Chạy kiểm chứng toàn diện**: Chạy \`pnpm verify:quick\`, \`pnpm check:ui-contract\` để đảm bảo không phát sinh regression.
6. **Nộp Code/Test Receipt để kích hoạt Cổng 2 (Gate 2 Activation)**:
   - Thu thập \`changedFiles\`, \`diffStat\`, \`baseCommit\`, \`patchHash\` từ worktree.
   - Chuẩn bị tệp biên nhận \`/tmp/receipt-${request.reportId}.json\` gồm \`handoff\` (lấy từ tệp handoff ở bước 2), \`result\` (summary, tests - lưu ý cần có test Playwright visual QA PASSED nếu sửa \`apps/web/\`, risksAndRollback), \`changedFiles\`, \`diffStat\`, \`baseCommit\`, \`patchHash\`.
   - Nộp biên nhận: \`npx tsx scripts/ide-task-bridge.ts submit --task-id ${request.jobId} --receipt /tmp/receipt-${request.reportId}.json\`
   - Sau lệnh này, trạng thái ticket trên mOS Inbox tự động chuyển sang **\`AWAITING_DANNY_COMMIT_REVIEW\`** ("Chờ Danny duyệt commit") và hiển thị nút "Duyệt commit" trên web.
7. **Lắng nghe Duyệt Web & Tự Động Toàn Bộ (Single-Approval Web Workflow)**:
   - Danny CHỈ DUYỆT TRÊN WEB (Duyệt commit & Duyệt deploy), tuyệt đối không yêu cầu Danny duyệt thêm trong chat.
   - Ngay sau khi nộp receipt, chạy lệnh lắng nghe nền kèm cờ \`--auto-deploy\`:
     \`npx tsx scripts/ide-task-bridge.ts wait-and-commit --task-id ${request.jobId} --worktree ${worktreePath} --message "feat(${request.ticketKey.toLowerCase()}): ${request.title.replace(/"/g, '')}" --auto-deploy\`
   - Báo cáo trên chat và phát giọng nói qua \`/Users/dannydo/.gemini/antigravity/bin/speak\`.
   - Ngay khi Danny bấm "Duyệt commit" trên web, lệnh tự động commit và nộp commit receipt.
   - Ngay khi Danny bấm "Duyệt deploy" trên web, lệnh tự động merge vào main, push lên origin, deploy lên VPS, kiểm chứng release markers và nộp checkpoint đóng ticket hoàn tất! Danny không cần mở AG can thiệp bất kỳ thao tác nào.
`;
}

export function detectAntigravityProjectId(): string {
  if (process.env.ANTIGRAVITY_PROJECT_ID) return process.env.ANTIGRAVITY_PROJECT_ID;
  try {
    const glob = execSync(
      'ls -t ~/.gemini/antigravity/brain/*/.system_generated/terminals/*.env 2>/dev/null | head -n 1',
      { encoding: 'utf8', shell: '/bin/bash' }
    ).trim();
    if (glob && existsSync(glob)) {
      const content = readFileSync(glob, 'utf8');
      const m = content.match(/export ANTIGRAVITY_PROJECT_ID=([a-f0-9-]+)/);
      if (m && m[1]) return m[1];
    }
  } catch {
    // fallback
  }
  return 'd11eea1e-9cc3-4836-8438-73472d18e72f';
}

export function probeIsAntigravityPort(port: number): Promise<{ ok: boolean; csrfToken?: string } | null> {
  return new Promise((resolve) => {
    const req = httpGet({ host: '127.0.0.1', port, path: '/' }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 4096) {
          req.destroy();
        }
      });
      const check = () => {
        if (body.includes('__APP_CONFIG__') || body.includes('productName":"antigravity"')) {
          const match = body.match(/"csrfToken"\s*:\s*"([^"]+)"/i);
          resolve({ ok: true, csrfToken: match ? match[1] : undefined });
        } else {
          resolve(null);
        }
      };
      res.on('end', check);
      res.on('close', check);
    });
    req.on('error', () => resolve(null));
    req.setTimeout(500, () => {
      req.destroy();
      resolve(null);
    });
  });
}

export async function detectAntigravityLsEnv(options?: {
  env?: NodeJS.ProcessEnv;
  daemonDir?: string;
  verifyEndpoint?: (address: string, csrfToken: string) => Promise<boolean>;
  isPidAlive?: (pid: number) => boolean;
  probePort?: (port: number) => Promise<{ ok: boolean; csrfToken?: string } | null>;
}): Promise<Record<string, string>> {
  return AgChatBridgeService.detectAntigravityLsEnv({
    probePort: probeIsAntigravityPort,
    ...options,
  });
}

function buildAgentApiProcessEnv(detectedEnv: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...detectedEnv,
  };
  if (!detectedEnv.ANTIGRAVITY_LS_ADDRESS) delete env.ANTIGRAVITY_LS_ADDRESS;
  if (!detectedEnv.ANTIGRAVITY_CSRF_TOKEN) delete env.ANTIGRAVITY_CSRF_TOKEN;
  return env;
}

const AGENTAPI_MODEL_ID_BY_TIER: Record<InboxImplementationModelTier, string> = {
  hydrogen: 'gemini-4-hydrogen-high',
  orchestrator_neon: 'gemini-pro-orchestrator-neon',
  orchestrator_carbon: 'gemini-pro-orchestrator',
  orchestrator_argon: 'gemini-pro-orchestrator-argon',
  flash: 'gemini-3.8-flash-high',
};

const DEFAULT_AG_MODEL_ENUM_BY_TIER: Record<InboxImplementationModelTier, string> = {
  hydrogen: 'gemini-4-hydrogen-high', // Gemini 4 Hydrogen (High)
  orchestrator_neon: 'gemini-pro-orchestrator-neon', // Orchestrator (Neon)
  orchestrator_carbon: 'gemini-pro-orchestrator', // Orchestrator (Carbon)
  orchestrator_argon: 'gemini-pro-orchestrator-argon', // Orchestrator (Argon)
  flash: 'MODEL_PLACEHOLDER_M318', // Gemini 3.8 Flash (High)
};

export function normalizeProvisionerModelTier(modelTier?: string | null): InboxImplementationModelTier {
  const normalized = (modelTier || '').trim().toLowerCase();
  if (normalized === 'hydrogen' || normalized === 'gemini-4-hydrogen-high') return 'hydrogen';
  if (normalized === 'orchestrator_neon' || normalized === 'gemini-pro-orchestrator-neon') {
    return 'orchestrator_neon';
  }
  if (normalized === 'orchestrator_carbon' || normalized === 'gemini-pro-orchestrator') {
    return 'orchestrator_carbon';
  }
  if (normalized === 'orchestrator_argon' || normalized === 'gemini-pro-orchestrator-argon' || normalized === 'pro') {
    return 'orchestrator_argon';
  }
  if (normalized === 'flash' || normalized === 'gemini-3.8-flash-high' || normalized === 'flash_lite') {
    return 'flash';
  }
  return 'hydrogen';
}

export function resolveAgentApiModelArg(modelTier?: string | null): string {
  const trimmed = (modelTier || '').trim();
  if (
    trimmed.startsWith('gemini-') ||
    trimmed.startsWith('claude-') ||
    trimmed.startsWith('gpt-oss-') ||
    trimmed.startsWith('MODEL_PLACEHOLDER_') ||
    trimmed.startsWith('MODEL_OPENAI_') ||
    isAllowedAgModelId(trimmed)
  ) {
    return trimmed;
  }
  return AGENTAPI_MODEL_ID_BY_TIER[normalizeProvisionerModelTier(trimmed || process.env.MOS_AG_MODEL)];
}

export async function resolveAntigravityPlanModel(
  modelTier: string | undefined,
  lsAddress?: string,
  csrfToken?: string,
  fetcher: typeof fetch = fetch
): Promise<string> {
  const raw = (modelTier || process.env.MOS_AG_MODEL?.trim() || 'hydrogen').trim();
  const normalized = raw.toLowerCase();
  if (normalized.startsWith('model_placeholder_')) {
    return normalized.toUpperCase();
  }
  const tier = normalizeProvisionerModelTier(normalized);
  const fallbackEnum = DEFAULT_AG_MODEL_ENUM_BY_TIER[tier];

  if (!lsAddress || !csrfToken) {
    return fallbackEnum;
  }

  try {
    const res = await fetcher(
      `http://${lsAddress}/exa.language_server_pb.LanguageServerService/GetCascadeModelConfigData`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-codeium-csrf-token': csrfToken,
        },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(3_000),
      }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        clientModelConfigs?: Array<{
          label?: string;
          disabled?: boolean;
          modelOrAlias?: { model?: string; alias?: string };
        }>;
      };
      const configs = (data.clientModelConfigs || []).filter((c) => !c.disabled && c.modelOrAlias?.model);
      const match =
        tier === 'hydrogen'
          ? configs.find((c) => /Hydrogen.*\(High\)/i.test(c.label || '')) ||
            configs.find((c) => /Hydrogen/i.test(c.label || '')) ||
            configs.find((c) => c.modelOrAlias?.model === 'gemini-4-hydrogen-high')
          : tier === 'orchestrator_neon'
            ? configs.find((c) => /Orchestrator.*Neon/i.test(c.label || '')) ||
              configs.find((c) => c.modelOrAlias?.model === 'gemini-pro-orchestrator-neon')
            : tier === 'orchestrator_carbon'
              ? configs.find((c) => /Orchestrator.*Carbon/i.test(c.label || '')) ||
                configs.find((c) => c.modelOrAlias?.model === 'gemini-pro-orchestrator')
              : tier === 'orchestrator_argon'
                ? configs.find((c) => /Orchestrator.*Argon/i.test(c.label || '')) ||
                  configs.find((c) => c.modelOrAlias?.model === 'gemini-pro-orchestrator-argon')
                : configs.find((c) => /Flash.*\(High\)/i.test(c.label || '')) ||
                  configs.find((c) => /Flash/i.test(c.label || '')) ||
                  configs.find((c) => c.modelOrAlias?.model === 'gemini-3.8-flash-high');
      if (match?.modelOrAlias?.model) {
        return match.modelOrAlias.model;
      }
    }
  } catch {
    // Fallback to static enum mapping
  }

  return fallbackEnum;
}

export function buildAntigravityCascadeConfig(planModel: string) {
  return {
    plannerConfig: {
      planModel,
      supportsLatexRendering: true,
      useAiCredits: false,
      toolConfig: {
        runCommand: {
          autoCommandConfig: {
            autoExecutionPolicy: 'CASCADE_COMMANDS_AUTO_EXECUTION_EAGER',
          },
        },
        notifyUser: {
          artifactReviewMode: 'ARTIFACT_REVIEW_MODE_ALWAYS',
        },
      },
    },
    executorConfig: {
      useCoreDirect: true,
    },
    conversationHistoryConfig: {},
  };
}

export function buildAntigravityCustomAgentSpec() {
  return {
    builtinAgent: {
      defaultAgent: {
        isGoogle: false,
        isInteractive: true,
        surface: 'AGENT_SURFACE_HUB',
      },
    },
  };
}

export async function spawnAntigravitySession(
  request: InboxIdeTaskProvisioningRequest,
  worktreePath: string,
  fetcher: typeof fetch = fetch
): Promise<string> {
  const prompt = buildAgentPrompt(request, worktreePath);
  const title = `[${request.ticketKey}] ${request.title.slice(0, 80)}`;
  const modelTier = normalizeProvisionerModelTier(request.modelTier || process.env.MOS_AG_MODEL?.trim());
  const detectedEnv = await detectAntigravityLsEnv();
  const lsAddress = detectedEnv.ANTIGRAVITY_LS_ADDRESS;
  const csrfToken = detectedEnv.ANTIGRAVITY_CSRF_TOKEN;
  const projectId = detectedEnv.ANTIGRAVITY_PROJECT_ID || detectAntigravityProjectId();

  if (lsAddress && csrfToken) {
    try {
      const planModel = await resolveAntigravityPlanModel(modelTier, lsAddress, csrfToken, fetcher);
      const requestedCascadeId = randomUUID();
      const repoPath = (() => {
        try {
          return readManagedRuntimeConfig().repository;
        } catch {
          return resolve(homedir(), 'projects/mos-lab');
        }
      })();
      const workspaceUri = `file://${repoPath}`;
      const rpcHeaders = {
        'Content-Type': 'application/json',
        'x-codeium-csrf-token': csrfToken,
      };

      const startRes = await fetcher(`http://${lsAddress}/exa.language_server_pb.LanguageServerService/StartCascade`, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify({
          source: 'CORTEX_TRAJECTORY_SOURCE_CASCADE_CLIENT',
          cascadeId: requestedCascadeId,
          requestedModel: planModel,
          workspaceUris: [workspaceUri],
          projectEnvConfig: {
            projectId,
            defaultProjectEnvironment: {},
          },
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!startRes.ok) {
        throw new Error(`StartCascade HTTP ${startRes.status}: ${await startRes.text()}`);
      }

      const startPayload = (await startRes.json()) as { cascadeId?: string };
      const cascadeId = startPayload.cascadeId || requestedCascadeId;

      await fetcher(`http://${lsAddress}/exa.language_server_pb.LanguageServerService/UpdateConversationAnnotations`, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify({
          cascadeId,
          annotations: {
            title,
            lastUserViewTime: new Date().toISOString(),
          },
          mergeAnnotations: true,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }).catch(() => {});

      const sendRes = await fetcher(
        `http://${lsAddress}/exa.language_server_pb.LanguageServerService/SendUserCascadeMessage`,
        {
          method: 'POST',
          headers: rpcHeaders,
          body: JSON.stringify({
            cascadeId,
            items: [{ text: prompt }],
            cascadeConfig: buildAntigravityCascadeConfig(planModel),
            customAgentSpec: buildAntigravityCustomAgentSpec(),
          }),
          signal: AbortSignal.timeout(AGENTAPI_TIMEOUT_MS),
        }
      );

      if (!sendRes.ok) {
        throw new Error(`SendUserCascadeMessage HTTP ${sendRes.status}: ${await sendRes.text()}`);
      }

      process.stdout.write(
        `[Provisioner] Spawned Antigravity Cascade ${cascadeId} for ${request.ticketKey} with modelTier=${modelTier} (planModel=${planModel})\n`
      );
      return cascadeId;
    } catch (rpcErr) {
      process.stderr.write(
        `[Provisioner] Direct StartCascade RPC failed (${rpcErr instanceof Error ? rpcErr.message : String(rpcErr)}), falling back to agentapi CLI...\n`
      );
    }
  }

  const command = resolveAgentApiCommand();
  const modelArg = [`--model=${resolveAgentApiModelArg(modelTier)}`];
  const args = command.endsWith('language_server')
    ? ['agentapi', 'new-conversation', ...modelArg, `--title=${title}`, prompt]
    : ['new-conversation', ...modelArg, `--title=${title}`, prompt];

  const env = buildAgentApiProcessEnv(detectedEnv);

  let stdout = '';
  try {
    const result = await execFile(command, args, { timeout: AGENTAPI_TIMEOUT_MS, env });
    stdout = result.stdout;
  } catch (err: unknown) {
    const execErr = err as { message?: string; stdout?: string; stderr?: string };
    const stdoutInfo = execErr?.stdout ? ` (stdout: ${execErr.stdout.trim()})` : '';
    const stderrInfo = execErr?.stderr ? ` (stderr: ${execErr.stderr.trim()})` : '';
    throw new Error(`Command failed: ${execErr?.message || String(err)}${stdoutInfo}${stderrInfo}`);
  }

  try {
    const parsed = JSON.parse(stdout) as {
      response?: {
        newConversation?: {
          conversationId?: string;
        };
      };
    };
    const conversationId = parsed?.response?.newConversation?.conversationId;
    if (!conversationId) {
      throw new Error(`agentapi did not return conversationId. Raw stdout: ${stdout.slice(0, 200)}`);
    }
    return conversationId;
  } catch (err) {
    throw new Error(`Failed to parse agentapi output: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function sendMessageToAntigravitySession(
  conversationId: string,
  content: string,
  title?: string,
  modelTier?: InboxImplementationModelTier | 'flash_lite' | 'pro',
  fetcher: typeof fetch = fetch
): Promise<void> {
  const detectedEnv = await detectAntigravityLsEnv();
  const lsAddress = detectedEnv.ANTIGRAVITY_LS_ADDRESS;
  const csrfToken = detectedEnv.ANTIGRAVITY_CSRF_TOKEN;

  if (lsAddress && csrfToken) {
    try {
      const planModel = await resolveAntigravityPlanModel(modelTier, lsAddress, csrfToken, fetcher);
      const rpcHeaders = {
        'Content-Type': 'application/json',
        'x-codeium-csrf-token': csrfToken,
      };
      if (title) {
        await fetcher(
          `http://${lsAddress}/exa.language_server_pb.LanguageServerService/UpdateConversationAnnotations`,
          {
            method: 'POST',
            headers: rpcHeaders,
            body: JSON.stringify({
              cascadeId: conversationId,
              annotations: {
                title,
                lastUserViewTime: new Date().toISOString(),
              },
              mergeAnnotations: true,
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          }
        ).catch(() => {});
      }

      const sendRes = await fetcher(
        `http://${lsAddress}/exa.language_server_pb.LanguageServerService/SendUserCascadeMessage`,
        {
          method: 'POST',
          headers: rpcHeaders,
          body: JSON.stringify({
            cascadeId: conversationId,
            items: [{ text: content }],
            cascadeConfig: buildAntigravityCascadeConfig(planModel),
            customAgentSpec: buildAntigravityCustomAgentSpec(),
          }),
          signal: AbortSignal.timeout(AGENTAPI_TIMEOUT_MS),
        }
      );

      if (sendRes.ok) {
        return;
      }
    } catch {
      // Fallback to agentapi CLI
    }
  }

  const command = resolveAgentApiCommand();
  const titleArg = title ? [`--title=${title}`] : [];
  const args = command.endsWith('language_server')
    ? ['agentapi', 'send-message', ...titleArg, conversationId, content]
    : ['send-message', ...titleArg, conversationId, content];

  const env = buildAgentApiProcessEnv(detectedEnv);

  await execFile(command, args, { timeout: AGENTAPI_TIMEOUT_MS, env });
}

export async function getOrCreateAntigravitySession(
  request: InboxIdeTaskProvisioningRequest,
  worktreePath: string
): Promise<{ taskId: string; isNew: boolean }> {
  const existing = findExistingSessionForTicket(request.ticketKey, request.reportId);
  const resolvedTier = normalizeProvisionerModelTier(
    request.modelTier || existing?.modelTier || process.env.MOS_AG_MODEL?.trim()
  );
  if (existing) {
    process.stdout.write(
      `[Provisioner] Ticket ${request.ticketKey} already has active session ${existing.conversationId}. Reusing session (1 ticket -> 1 session) with modelTier=${resolvedTier}.\n`
    );
    const prompt = buildAgentPrompt(request, worktreePath);
    try {
      await sendMessageToAntigravitySession(
        existing.conversationId,
        `🔔 [mOS Inbox Cập nhật]: Ticket ${request.ticketKey} có yêu cầu thực thi mới (Job: ${request.jobId}):\n\n${prompt}`,
        `Cập nhật [${request.ticketKey}]`,
        resolvedTier
      );
    } catch (err) {
      process.stderr.write(
        `[Provisioner] Failed to notify existing session ${existing.conversationId}: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }
    if ((worktreePath && worktreePath !== existing.worktreePath) || existing.modelTier !== resolvedTier) {
      if (worktreePath) existing.worktreePath = worktreePath;
      existing.modelTier = resolvedTier;
      existing.updatedAt = new Date().toISOString();
      const sessions = readTicketSessions();
      sessions[request.ticketKey] = existing;
      sessions[String(request.reportId)] = existing;
      writeTicketSessions(sessions);
    }
    return { taskId: existing.conversationId, isNew: false };
  }

  const conversationId = await spawnAntigravitySession({ ...request, modelTier: resolvedTier }, worktreePath);
  const record: TicketSessionRecord = {
    ticketKey: request.ticketKey,
    reportId: request.reportId,
    conversationId,
    worktreePath,
    modelTier: resolvedTier,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const sessions = readTicketSessions();
  sessions[request.ticketKey] = record;
  sessions[String(request.reportId)] = record;
  writeTicketSessions(sessions);
  return { taskId: conversationId, isNew: true };
}

export async function notifyVoice(message: string): Promise<void> {
  const speakBin = resolve(homedir(), '.gemini/antigravity/bin/speak');
  if (existsSync(speakBin)) {
    try {
      await execFile(speakBin, [message], { timeout: 10_000 });
    } catch {
      // Voice feedback failure should never abort provisioning
    }
  }
}

export async function runProvisionerOnce(deps: ProvisionerDeps): Promise<'IDLE' | 'BOUND'> {
  const next = await bridgeJson(deps.fetch, `${deps.apiUrl}/ag-task-bridge/provisioning/next`, {
    headers: bridgeHeaders(deps.token, deps.provisionerId),
  });
  const request = next.data as InboxIdeTaskProvisioningRequest | null;
  if (!request) return 'IDLE';
  if (!/^[a-f0-9-]{36}$/i.test(request.jobId) || !/^[a-f0-9-]{36}$/i.test(request.requestId))
    throw new Error('Antigravity task bridge returned an invalid provisioning request.');

  const ledger = readProvisioningLedger(deps.ledgerPath);
  let existing = ledger[request.requestId];
  let isNewSession = false;
  try {
    if (!existing) {
      const worktreePath = await deps.prepareWorktree(request);
      const sessionResult = await deps.createTask(request, worktreePath);
      const taskId = typeof sessionResult === 'string' ? sessionResult : sessionResult.taskId;
      isNewSession = typeof sessionResult === 'object' ? sessionResult.isNew : false;
      existing = { taskId, worktreePath };
      ledger[request.requestId] = existing;
      writeProvisioningLedger(deps.ledgerPath, ledger);
    }

    await bridgeJson(
      deps.fetch,
      `${deps.apiUrl}/ide-task-bridge/provisioning/${encodeURIComponent(request.jobId)}/complete`,
      {
        method: 'POST',
        headers: { ...bridgeHeaders(deps.token, deps.provisionerId), 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: request.requestId, taskId: existing.taskId }),
      }
    );

    delete ledger[request.requestId];
    writeProvisioningLedger(deps.ledgerPath, ledger);

    if (deps.notifyVoice) {
      const voiceMessage = isNewSession
        ? `Antigravity đã nhận ticket ${request.ticketKey} và mở session để code và test cho anh.`
        : `Antigravity đã nhận cập nhật cho ticket ${request.ticketKey} và tiếp tục xử lý trong session hiện tại của anh.`;
      await deps.notifyVoice(voiceMessage);
    }

    return 'BOUND';
  } catch (error) {
    if (!existing) {
      try {
        await bridgeJson(
          deps.fetch,
          `${deps.apiUrl}/ide-task-bridge/provisioning/${encodeURIComponent(request.jobId)}/defer`,
          {
            method: 'POST',
            headers: { ...bridgeHeaders(deps.token, deps.provisionerId), 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestId: request.requestId, failureCode: 'AGENTAPI_UNAVAILABLE' }),
          }
        );
      } catch {
        // Defer attempt is best-effort
      }
    }
    throw error;
  }
}

export function readCheckpointToken(): string {
  if (process.env.MOS_IDE_RELEASE_CHECKPOINT_TOKEN) return process.env.MOS_IDE_RELEASE_CHECKPOINT_TOKEN.trim();
  const envFiles = [resolve(homedir(), 'projects/mos-lab/apps/api/.env'), resolve(process.cwd(), 'apps/api/.env')];
  for (const file of envFiles) {
    if (existsSync(file)) {
      const content = readFileSync(file, 'utf8');
      const match = content.match(/^MOS_IDE_RELEASE_CHECKPOINT_TOKEN=(.+)$/m);
      if (match && match[1]?.trim()) return match[1].trim();
    }
  }
  return readToken();
}

export type AutoDeployJob = {
  jobId: string;
  reportId: number;
  ticketKey: string;
  title: string;
  commitSha: string;
  branchName: string;
};

let isAutoDeployRunning = false;

export async function runAutoDeployWatcher(deps: {
  apiUrl: string;
  token: string;
  repository: string;
  provisionerId?: string;
  notifyVoice?: (message: string) => Promise<void>;
}): Promise<'IDLE' | 'DEPLOYED'> {
  if (isAutoDeployRunning) {
    return 'IDLE';
  }
  isAutoDeployRunning = true;
  try {
    return await runAutoDeployWatcherInternal(deps);
  } finally {
    isAutoDeployRunning = false;
  }
}

async function runAutoDeployWatcherInternal(deps: {
  apiUrl: string;
  token: string;
  repository: string;
  provisionerId?: string;
  notifyVoice?: (message: string) => Promise<void>;
}): Promise<'IDLE' | 'DEPLOYED'> {
  let res: Response;
  try {
    res = await fetch(`${deps.apiUrl}/ag-task-bridge/deploy/next`, {
      headers: bridgeHeaders(deps.token, deps.provisionerId),
    });
  } catch {
    return 'IDLE';
  }
  if (!res.ok) return 'IDLE';

  const payload = (await res.json()) as { data?: AutoDeployJob | null };
  const deployJob = payload?.data;
  if (!deployJob || !deployJob.commitSha) return 'IDLE';

  const mainRepo = resolve(deps.repository);
  process.stdout.write(
    `[${new Date().toISOString()}] [AutoDeploy] Danny deploy approval detected for ${deployJob.ticketKey} (${deployJob.commitSha.slice(0, 8)}). Starting pipeline...\n`
  );

  // Ensure commitSha is available locally (supports cross-machine failover Win AG <-> Mac AG)
  const hasCommitLocally = await execFile('git', ['-C', mainRepo, 'cat-file', '-e', `${deployJob.commitSha}^{commit}`])
    .then(() => true)
    .catch(() => false);
  if (!hasCommitLocally) {
    process.stdout.write(`[AutoDeploy] Fetching remote commit ${deployJob.commitSha.slice(0, 8)} from origin...\n`);
    if (deployJob.branchName) {
      await execFile('git', ['-C', mainRepo, 'fetch', 'origin', deployJob.branchName]).catch(() =>
        execFile('git', ['-C', mainRepo, 'fetch', 'origin'])
      );
    } else {
      await execFile('git', ['-C', mainRepo, 'fetch', 'origin']);
    }
  }

  // 1. Merge into main if not already an ancestor
  const isAncestor = await execFile('git', ['-C', mainRepo, 'merge-base', '--is-ancestor', deployJob.commitSha, 'main'])
    .then(() => true)
    .catch(() => false);

  if (!isAncestor) {
    process.stdout.write(`[AutoDeploy] Merging ${deployJob.commitSha.slice(0, 8)} into main...\n`);
    await execFile('git', ['-C', mainRepo, 'checkout', 'main']);
    await execFile('git', ['-C', mainRepo, 'pull', '--ff-only', 'origin', 'main']);
    await execFile('git', [
      '-C',
      mainRepo,
      'merge',
      deployJob.commitSha,
      '-m',
      `deploy(inbox): merge ${deployJob.ticketKey} ${deployJob.title.replace(/"/g, '')}`,
    ]);
    await execFile('git', ['-C', mainRepo, 'push', 'origin', 'main']);
  }

  // 2. Deploy to VPS
  process.stdout.write('[AutoDeploy] Deploying backend to VPS live-wings...\n');
  await execFile('ssh', ['-o', 'BatchMode=yes', 'live-wings', 'bash /home/web/mos-lab/scripts/deploy-production.sh'], {
    timeout: VPS_DEPLOY_TIMEOUT_MS,
  });

  // 3. Poll release preview until eligible
  process.stdout.write(`[AutoDeploy] Waiting for release verification for ticket ${deployJob.reportId}...\n`);
  const verifyStart = Date.now();
  let releaseToken: unknown = null;
  while (Date.now() - verifyStart < 5 * 60 * 1000) {
    try {
      const previewRes = await fetch(`${deps.apiUrl}/ag-task-bridge/reports/${deployJob.reportId}/release-preview`, {
        headers: { Authorization: `Bearer ${deps.token}`, Accept: 'application/json' },
      });
      if (previewRes.ok) {
        const previewPayload = (await previewRes.json()) as {
          data?: { eligible: boolean; token?: unknown };
        };
        if (previewPayload?.data?.eligible && previewPayload.data.token) {
          releaseToken = previewPayload.data.token;
          break;
        }
      }
    } catch {
      // Retry transient error
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }

  if (!releaseToken) {
    throw new Error(`Production release verification timed out for ticket ${deployJob.reportId}.`);
  }

  // 4. Post release checkpoint
  process.stdout.write(`[AutoDeploy] Posting release checkpoint for ticket ${deployJob.reportId}...\n`);
  const checkpointToken = readCheckpointToken();
  const rawToken = releaseToken as {
    jobId: string;
    manifestDigest: string;
    commitSha: string;
    apiRelease: string;
    webRelease: string | null;
  };
  const checkpointPayload = {
    jobId: rawToken.jobId,
    manifestDigest: rawToken.manifestDigest,
    commitSha: rawToken.commitSha,
    apiRelease: rawToken.apiRelease,
    webRelease: rawToken.webRelease,
  };
  const checkpointRes = await fetch(`${deps.apiUrl}/ide-release-checkpoints/${deployJob.reportId}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${checkpointToken}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(checkpointPayload),
  });

  if (!checkpointRes.ok) {
    throw new Error(`Release checkpoint failed (${checkpointRes.status}): ${await checkpointRes.text()}`);
  }

  process.stdout.write(
    `[${new Date().toISOString()}] [AutoDeploy] Ticket ${deployJob.ticketKey} released and closed successfully!\n`
  );

  if (deps.notifyVoice) {
    await deps.notifyVoice(
      `Anh Danny ơi, em đã tự động deploy xong ticket ${deployJob.ticketKey} lên production và đóng ticket rồi ạ.`
    );
  }

  return 'DEPLOYED';
}

export function readGeminiApiKey(): string {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  const envFiles = [
    resolve(homedir(), '.gemini/antigravity/secrets/mos-ag-task-provisioner.env'),
    resolve(homedir(), 'projects/mos-lab/apps/api/.env'),
    resolve(process.cwd(), 'apps/api/.env'),
  ];
  for (const file of envFiles) {
    if (existsSync(file)) {
      const content = readFileSync(file, 'utf8');
      const match = content.match(/^GEMINI_API_KEY=(.+)$/m);
      if (match && match[1]?.trim()) return match[1].trim();
    }
  }
  return '';
}

export function readBugAgentToken(): string {
  if (process.env.MOS_BUG_AGENT_TOKEN) return process.env.MOS_BUG_AGENT_TOKEN.trim();
  const envFiles = [
    resolve(homedir(), '.gemini/antigravity/secrets/mos-ag-task-provisioner.env'),
    resolve(homedir(), 'projects/mos-lab/apps/api/.env'),
    resolve(process.cwd(), 'apps/api/.env'),
  ];
  for (const file of envFiles) {
    if (existsSync(file)) {
      const content = readFileSync(file, 'utf8');
      const match = content.match(/^MOS_BUG_AGENT_TOKEN=(.+)$/m);
      if (match && match[1]?.trim()) return match[1].trim();
    }
  }
  return '';
}

export function readClassifierToken(defaultToken: string): string {
  if (process.env.MOS_REQUEST_CLASSIFIER_WORKER_TOKEN) return process.env.MOS_REQUEST_CLASSIFIER_WORKER_TOKEN.trim();
  const candidateFiles = [
    resolve(homedir(), '.config/masteros/request-classifier-worker.env'),
    resolve(homedir(), '.gemini/antigravity/secrets/mos-ag-task-provisioner.env'),
    resolve(homedir(), 'projects/mos-lab/apps/api/.env'),
    resolve(process.cwd(), 'apps/api/.env'),
  ];
  for (const file of candidateFiles) {
    if (existsSync(file)) {
      const content = readFileSync(file, 'utf8');
      const match = content.match(/^MOS_REQUEST_CLASSIFIER_WORKER_TOKEN=(.+)$/m);
      if (match && match[1]?.trim()) return match[1].trim();
    }
  }
  return defaultToken;
}

const CLARIFICATION_KEYWORD_FILES: Array<{ pattern: RegExp; files: string[] }> = [
  {
    pattern: /\b(sđt|sdt|phone|copy|6 số|che số|mất nút)\b/i,
    files: ['packages/shared/src/utils/phone.ts', 'apps/web/components/ui/CopyPhoneButton.tsx'],
  },
  {
    pattern: /\b(omi|omicall|gọi|đầu số|hotline|sip|mic)\b/i,
    files: [
      'apps/web/context/omicall/omicallStorage.ts',
      'apps/web/context/omicall/useOmiCallActions.ts',
      'apps/web/components/omicall-widget/components/WidgetDialpad.tsx',
    ],
  },
  {
    pattern: /\b(quyền|phân quyền|403|role|chức năng mới|không truy cập)\b/i,
    files: ['packages/shared/src/types/auth.ts'],
  },
];

export type ClarificationCodeSnippet = { path: string; excerpt: string };

export function readClarificationCodeExcerpts(
  repository: string,
  job: InboxFollowUpWorkerJob,
  discoveredFiles: string[]
): ClarificationCodeSnippet[] {
  const repoRoot = resolve(repository);
  if (!existsSync(repoRoot)) return [];

  const text = `${job.context.title || ''} ${job.context.description || ''} ${job.context.sourcePath || ''}`;
  const candidateFiles: string[] = [];
  for (const rule of CLARIFICATION_KEYWORD_FILES) {
    if (rule.pattern.test(text)) {
      for (const filePath of rule.files) {
        if (!candidateFiles.includes(filePath)) candidateFiles.push(filePath);
      }
    }
  }
  for (const filePath of discoveredFiles) {
    if (!candidateFiles.includes(filePath)) candidateFiles.push(filePath);
  }

  const excerpts: ClarificationCodeSnippet[] = [];
  let totalChars = 0;
  for (const relPath of candidateFiles) {
    if (excerpts.length >= 6 || totalChars >= 16_000) break;
    const absPath = resolve(repoRoot, relPath);
    if (!absPath.startsWith(repoRoot) || !existsSync(absPath)) continue;
    try {
      const content = readFileSync(absPath, 'utf8');
      const clipped = content.slice(0, 2_800);
      if (!clipped.trim()) continue;
      excerpts.push({ path: relPath, excerpt: clipped });
      totalChars += clipped.length;
    } catch {
      // Non-blocking
    }
  }
  return excerpts;
}

const GEMINI_ACTIVE_FLASH_MODELS = ['gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'] as const;

export async function callGeminiClarifier(
  apiKey: string,
  job: InboxFollowUpWorkerJob,
  fetcher: typeof fetch = fetch,
  clarifyContext?: TicketPlanCodeAndMediaContext & { codeExcerpts?: ClarificationCodeSnippet[] }
): Promise<{ decision: 'READY_FOR_TRIAGE' | 'ASK_REPORTER'; note: string; question?: string } | null> {
  const models = GEMINI_ACTIVE_FLASH_MODELS;
  const reporterLabel = job.context.reporter
    ? `${job.context.reporter.displayName} (role: ${job.context.reporter.role}, id: ${job.context.reporter.id})`
    : 'Chưa rõ';
  const codeFilesSection = clarifyContext?.codeFiles?.length
    ? `\n- File liên quan quanh ${job.context.sourcePath || 'route'}: ${clarifyContext.codeFiles.slice(0, 15).join(', ')}`
    : '';
  const codeExcerptsSection = clarifyContext?.codeExcerpts?.length
    ? `\n\nMã nguồn thực tế đã đọc từ repo:\n${clarifyContext.codeExcerpts
        .map((item) => `--- ${item.path} ---\n${item.excerpt}`)
        .join('\n\n')}`
    : '';
  const telemetrySection = [
    job.context.recentApiFailures?.length
      ? `- API failures gần đây: ${JSON.stringify(job.context.recentApiFailures)}`
      : '',
    job.context.recentClientErrors?.length
      ? `- Client errors gần đây: ${JSON.stringify(job.context.recentClientErrors)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const priorComments = Array.from(
    new Set([...(job.context.reporterMessages || []), ...(clarifyContext?.extraComments || [])])
  );

  const prompt = `Bạn là trợ lý kỹ thuật AI cấp cao của hệ thống mOS (Wings Lashes CRM), tích hợp trực tiếp trong IDE Antigravity.
Nhiệm vụ: Đối chiếu báo cáo lỗi với mã nguồn thực tế, vai trò người báo (${reporterLabel}), telemetry và ảnh đính kèm để làm rõ bản chất vấn đề cho người báo và Danny.

Thông tin ticket:
- Mã ticket: ${job.ticketKey} (ID: ${job.ticketId})
- Loại yêu cầu: ${job.context.requestType}
- Người báo: ${reporterLabel}
- Tiêu đề: "${job.context.title}"
- Mô tả: "${job.context.description}"
- Màn hình thao tác: ${job.context.sourcePath || 'Chưa xác định'}
- Trạng thái: ${job.context.status} / ${job.context.clarificationStatus}${codeFilesSection}
${telemetrySection ? `${telemetrySection}\n` : ''}${priorComments.length ? `- Lịch sử trao đổi gần đây: ${JSON.stringify(priorComments)}\n` : ''}${job.context.reopen ? `- Bối cảnh reopen: ${JSON.stringify(job.context.reopen)}\n` : ''}${clarifyContext?.imageDescriptions?.length ? `- Ảnh đính kèm (${clarifyContext.imageDescriptions.join(', ')}): ĐÃ GỬI KÈM BÊN DƯỚI.\n` : ''}${codeExcerptsSection}

Quy tắc phân tích BẮT BUỘC:
1. Kiểm tra trước trong "Mã nguồn thực tế", "Người báo (role)", "API/Client errors" và ảnh đính kèm:
   - Nếu mã nguồn hoặc role đã giải thích rõ nguyên nhân (ví dụ: rule che SĐT \`shouldMaskCustomerPhone\` cho role \`manager\`, guard phân quyền 403, nút copy/call ẩn theo điều kiện trong component, hay bug logic thấy rõ trong code):
     * Trả về decision: "READY_FOR_TRIAGE".
     * Trong "note": nêu rõ file/hàm/rule cụ thể (ví dụ đường dẫn file + hàm kiểm tra role/điều kiện) và kết luận kỹ thuật ngắn gọn để Danny duyệt.
2. CHỈ trả về decision: "ASK_REPORTER" khi thật sự còn thiếu đúng 1 dữ kiện nghiệp vụ/hiện trường không thể suy ra từ mã nguồn, role người báo, telemetry hay ảnh đính kèm.
   - TUYỆT ĐỐI KHÔNG hỏi lại tài khoản/role (đã có ở Người báo), trình duyệt, hoặc xin ảnh nếu ticket đang lỗi phân quyền/logic đã rõ trong code, hoặc đã hỏi câu tương tự trước đó.
3. Không dùng từ "thợ" hoặc "CV+"/"CV++".

Trả về JSON thuần túy (không dùng markdown code blocks):
{
  "decision": "READY_FOR_TRIAGE" | "ASK_REPORTER",
  "note": "Tóm tắt phân tích kỹ thuật (kèm file/rule nếu có) cho quản lý",
  "question": "Câu hỏi tiếng Việt ngắn gọn nếu decision là ASK_REPORTER (ngược lại để null)"
}`;

  const parts: Array<{ text: string } | GeminiInlineImagePart> = [
    { text: prompt },
    ...(clarifyContext?.mediaParts || []),
  ];

  let lastError: unknown = null;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    try {
      const res = await fetcher(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        lastError = new Error(`Gemini API ${model} HTTP ${res.status}: ${await res.text()}`);
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      return JSON.parse(text);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini models failed for clarification');
}

export async function callAgClarifier(
  job: InboxFollowUpWorkerJob
): Promise<{ decision: 'READY_FOR_TRIAGE' | 'ASK_REPORTER'; note: string; question?: string } | null> {
  const prompt = `Bạn là trợ lý kỹ thuật AI Agent (AG) cấp cao của hệ thống mOS (Wings Lashes CRM), tích hợp trực tiếp trong IDE Antigravity.
Nhiệm vụ: Phân tích báo cáo lỗi và làm rõ yêu cầu (Clarification Review) để người báo (nhân viên vận hành) và quản lý (Danny) nắm bắt chính xác bối cảnh.

Thông tin ticket:
- Mã ticket: ${job.ticketKey} (ID: ${job.ticketId})
- Loại yêu cầu: ${job.context.requestType}
- Tiêu đề: "${job.context.title}"
- Mô tả: "${job.context.description}"
- Màn hình thao tác: ${job.context.sourcePath || 'Chưa xác định'}
- Trạng thái: ${job.context.status} / ${job.context.clarificationStatus}
${job.context.reporterMessages?.length ? `- Tin nhắn từ người báo: ${JSON.stringify(job.context.reporterMessages)}` : ''}
${job.context.reopen ? `- Bối cảnh reopen: ${JSON.stringify(job.context.reopen)}` : ''}

Quy tắc làm rõ (Clarification Rule):
1. Đánh giá tính đầy đủ của thông tin.
2. Nếu mô tả lỗi còn quá ngắn, chưa có thông báo lỗi cụ thể (ví dụ chỉ nói 'bị lỗi', 'không được' mà không có mã lỗi/thông báo popup), hoặc thiếu ảnh chụp màn hình/thao tác tái hiện:
   - Đặt 1 câu hỏi tiếng Việt ngắn gọn, thân thiện, lịch sự gửi người báo để họ cung cấp thêm ảnh hoặc thông báo lỗi cụ thể.
   - Trả về JSON: {"decision": "ASK_REPORTER", "note": "AI Agent (AG): Cần người báo cung cấp thêm thông tin...", "question": "..."}
3. Nếu thông tin đã đủ rõ ràng để kỹ sư định vị và xử lý:
   - Trả về JSON: {"decision": "READY_FOR_TRIAGE", "note": "AI Agent (AG): Đã rà soát đủ thông tin kỹ thuật...", "question": null}

Chỉ trả về JSON thuần túy (không dùng markdown code blocks):
{"decision": "READY_FOR_TRIAGE" | "ASK_REPORTER", "note": "...", "question": "..." | null}`;

  try {
    const sessionKey = `clarify:${job.ticketKey}`;
    const sessions = readTicketSessions();
    const existingConvId = sessions[sessionKey]?.conversationId;
    const res = await AgChatBridgeService.executeLocalAgPrompt(existingConvId, prompt, `Clarify [${job.ticketKey}]`, {
      model: 'gemini-3.8-flash-high',
    });
    if (res.conversationId && res.conversationId !== existingConvId) {
      sessions[sessionKey] = {
        conversationId: res.conversationId,
        ticketKey: job.ticketKey,
        reportId: job.reportId,
        worktreePath: '',
        updatedAt: new Date().toISOString(),
      };
      writeTicketSessions(sessions);
    }
    const content = res.response.content.trim();
    const cleaned = content
      .replace(/^```json\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]);
    }
  } catch (err) {
    process.stderr.write(
      `[AutoClarify] AG clarifier execution failed: ${err instanceof Error ? err.message : String(err)}\n`
    );
  }
  return null;
}

export type ClarificationWatcherDeps = {
  apiUrl: string;
  token: string;
  provisionerId: string;
  repository: string;
  notifyVoice?: (message: string) => Promise<void>;
  fetch?: typeof fetch;
  geminiApiKey?: string;
  bugAgentToken?: string;
};

export async function runClarificationWatcher(deps: ClarificationWatcherDeps): Promise<'IDLE' | 'CLARIFIED'> {
  const fetcher = deps.fetch || fetch;
  const token = readClassifierToken(deps.token);
  const claimUrl = `${deps.apiUrl}/request-classifier/inbox-follow-ups/claim`;

  let claimRes: { data?: unknown };
  try {
    claimRes = await bridgeJson(fetcher, claimUrl, {
      method: 'POST',
      headers: {
        ...bridgeHeaders(token, deps.provisionerId),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ workerId: 'antigravity' }),
    });
  } catch {
    return 'IDLE';
  }

  const job = claimRes?.data as InboxFollowUpWorkerJob | null;
  if (!job || !job.id || !job.leaseToken) return 'IDLE';

  process.stdout.write(
    `[${new Date().toISOString()}] [AutoClarify] Claimed follow-up job for ${job.ticketKey} (${job.id})\n`
  );

  const geminiApiKey = deps.geminiApiKey !== undefined ? deps.geminiApiKey : deps.fetch ? '' : readGeminiApiKey();
  const bugAgentToken = deps.bugAgentToken !== undefined ? deps.bugAgentToken : deps.fetch ? '' : readBugAgentToken();
  const defaultAction = job.eventKind === 'REPORTER_REOPENED' ? 'REANALYSIS_CONFIRMED' : 'PROGRESS_REVIEWED';
  let action: 'PROGRESS_REVIEWED' | 'REANALYSIS_CONFIRMED' | 'ASK_REPORTER' | 'NO_OP' = defaultAction;
  let clarifierEngine: 'AG' | 'G2.5' = 'AG';
  let note = `AI Agent (AG): Đã tự động rà soát bối cảnh mã nguồn cho ${job.ticketKey} qua Antigravity IDE.`;
  let question: string | null = null;

  // 1. Thu thập mã nguồn thực tế quanh sourcePath + từ khóa, ảnh chụp và comment trước đó
  const codeAndMedia = await gatherTicketCodeAndMediaContext({
    apiUrl: deps.apiUrl,
    bugAgentToken,
    ticketKey: job.ticketKey,
    sourcePath: job.context.sourcePath,
    repository: deps.repository,
    fetcher,
  });
  const codeExcerpts = readClarificationCodeExcerpts(deps.repository, job, codeAndMedia.codeFiles);

  // 2. Phân tích làm rõ bằng Gemini multimodal kèm mã nguồn thực tế + reporter.role + telemetry
  if (action === defaultAction && !question && geminiApiKey) {
    try {
      const geminiResult = await callGeminiClarifier(geminiApiKey, job, fetcher, { ...codeAndMedia, codeExcerpts });
      if (geminiResult) {
        clarifierEngine = 'G2.5';
        if (geminiResult.decision === 'ASK_REPORTER' && geminiResult.question) {
          action = 'ASK_REPORTER';
          question = `<!-- agent-model: G2.5 -->\n${geminiResult.question}`;
          note = geminiResult.note || 'AI Agent (G2.5): Cần người báo cung cấp thêm thông tin.';
        } else {
          action = defaultAction;
          note = geminiResult.note || 'AI Agent (G2.5): Đã rà soát mã nguồn và làm rõ bối cảnh kỹ thuật.';
          question = null;
        }
      }
    } catch (geminiErr) {
      process.stderr.write(
        `[${new Date().toISOString()}] [AutoClarify] Gemini analysis failed: ${geminiErr instanceof Error ? geminiErr.message : String(geminiErr)}\n`
      );
    }
  }

  // 3. Fallback làm rõ: Nếu mô tả còn quá ngắn và thiếu cả màn hình thao tác, hỏi người báo
  if (action === defaultAction && !question) {
    const desc = (job.context.description || '').trim();
    const hasErrorKeyword = /lỗi|báo lỗi|không được|crash|failed|error|hỏng/i.test(desc);
    const isLackingDetail = (desc.length < 25 && !job.context.sourcePath) || (hasErrorKeyword && desc.length < 15);
    if (isLackingDetail && job.eventKind !== 'REPORTER_REOPENED') {
      action = 'ASK_REPORTER';
      question = `<!-- agent-model: AG -->\nChào bạn, để kỹ thuật hỗ trợ xử lý chính xác nhất, bạn có thể cho mình biết cụ thể khi thao tác thì hệ thống hiển thị thông báo lỗi gì (hoặc gửi ảnh chụp màn hình lỗi) được không ạ?`;
      note = `Antigravity IDE: Cần người báo bổ sung ảnh chụp hoặc thông báo lỗi cụ thể khi thao tác.`;
    }
  }

  const completeUrl = `${deps.apiUrl}/request-classifier/inbox-follow-ups/${encodeURIComponent(job.id)}/complete`;
  await bridgeJson(fetcher, completeUrl, {
    method: 'POST',
    headers: {
      ...bridgeHeaders(token, deps.provisionerId),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      leaseToken: job.leaseToken,
      result: { action, note, question },
    }),
  });

  process.stdout.write(
    `[${new Date().toISOString()}] [AutoClarify] Successfully completed clarification for ${job.ticketKey} with action=${action}\n`
  );

  if (deps.notifyVoice) {
    await deps.notifyVoice(
      `AI Agent (${clarifierEngine}) đã tự động làm rõ yêu cầu cho ticket ${job.ticketKey} và cập nhật lên mOS Inbox rồi ạ.`
    );
  }

  return 'CLARIFIED';
}

type GeminiInlineImagePart = {
  inlineData: {
    mimeType: string;
    data: string;
  };
};

export type TicketPlanCodeAndMediaContext = {
  codeFiles: string[];
  mediaParts: GeminiInlineImagePart[];
  imageDescriptions: string[];
  extraComments: string[];
};

function collectFilesBounded(rootDir: string, repoRoot: string, maxFiles: number, out: string[] = []): string[] {
  if (out.length >= maxFiles || !existsSync(rootDir)) return out;
  try {
    const entries = readdirSync(rootDir, { withFileTypes: true }).filter(
      (entry) => !entry.name.startsWith('.') && entry.name !== 'node_modules'
    );
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (
        !entry.isDirectory() &&
        /\.(ts|tsx|css)$/.test(entry.name) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx')
      ) {
        out.push(relative(repoRoot, resolve(rootDir, entry.name)));
      }
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (entry.isDirectory()) {
        collectFilesBounded(resolve(rootDir, entry.name), repoRoot, maxFiles, out);
      }
    }
  } catch {
    // Non-blocking
  }
  return out;
}

export async function gatherTicketCodeAndMediaContext(params: {
  apiUrl: string;
  bugAgentToken: string;
  ticketKey: string;
  sourcePath: string | null | undefined;
  repository: string;
  fetcher?: typeof fetch;
}): Promise<TicketPlanCodeAndMediaContext> {
  const codeFiles: string[] = [];
  const mediaParts: GeminiInlineImagePart[] = [];
  const imageDescriptions: string[] = [];
  const extraComments: string[] = [];
  const repoRoot = resolve(params.repository);

  // 1. Discover real source files around sourcePath
  if (existsSync(repoRoot)) {
    const cleanRoute = String(params.sourcePath || '')
      .split('?')[0]
      .replace(/^\/+/, '');
    const webAppRoot = resolve(repoRoot, 'apps/web/app');
    const routeDir = cleanRoute ? resolve(webAppRoot, cleanRoute) : webAppRoot;
    if (routeDir.startsWith(webAppRoot) && existsSync(routeDir)) {
      collectFilesBounded(routeDir, repoRoot, 25, codeFiles);
    }

    const apiModulesRoot = resolve(repoRoot, 'apps/api/src/modules');
    if (existsSync(apiModulesRoot)) {
      const slugParts = cleanRoute
        .replace(/^dashboard\/?/, '')
        .split(/[-/]/)
        .map((p) => p.toLowerCase())
        .filter((p) => p.length >= 2);
      try {
        const modDirs = readdirSync(apiModulesRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
        for (const mod of modDirs) {
          if (codeFiles.length >= 40) break;
          const modName = mod.name.toLowerCase();
          if (slugParts.some((part) => modName.includes(part) || part.includes(modName))) {
            collectFilesBounded(resolve(apiModulesRoot, mod.name), repoRoot, 40, codeFiles);
          }
        }
      } catch {
        // Non-blocking
      }
    }
  }

  // 2. Fetch ticket attachments & comments using bug-agent endpoint when token is available
  const fetcher = params.fetcher || fetch;
  if (params.bugAgentToken && params.bugAgentToken.length >= 32) {
    try {
      const bundleRes = await fetcher(`${params.apiUrl}/agent/bug-reports/${encodeURIComponent(params.ticketKey)}`, {
        headers: { Authorization: `Bearer ${params.bugAgentToken}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (bundleRes.ok) {
        const bundlePayload = (await bundleRes.json()) as {
          data?: {
            attachments?: Array<{ id: number; fileName?: string; mimeType?: string; sizeBytes?: number }>;
            report?: {
              comments?: Array<{
                authorType?: string;
                authorName?: string;
                body?: string;
                attachments?: Array<{ id: number; fileName?: string; mimeType?: string; sizeBytes?: number }>;
              }>;
            };
          };
        };

        const seenIds = new Set<number>();
        const allAttachments: Array<{ id: number; fileName?: string; mimeType?: string; sizeBytes?: number }> = [];
        for (const comment of [...(bundlePayload?.data?.report?.comments || [])].reverse()) {
          if (comment.authorType === 'STAFF' && comment.body) {
            extraComments.push(`[${comment.authorName || 'Nhân viên'}]: ${comment.body.slice(0, 600)}`);
          }
          for (const att of comment.attachments || []) {
            if (!seenIds.has(att.id)) {
              seenIds.add(att.id);
              allAttachments.push(att);
            }
          }
        }
        for (const att of bundlePayload?.data?.attachments || []) {
          if (!seenIds.has(att.id)) {
            seenIds.add(att.id);
            allAttachments.push(att);
          }
        }

        const imageAttachments = allAttachments
          .filter((a) => String(a.mimeType || '').startsWith('image/') && Number(a.sizeBytes || 0) <= 4 * 1024 * 1024)
          .slice(0, 3);

        for (const att of imageAttachments) {
          try {
            const attRes = await fetcher(
              `${params.apiUrl}/agent/bug-reports/${encodeURIComponent(params.ticketKey)}/attachments/${att.id}`,
              {
                headers: { Authorization: `Bearer ${params.bugAgentToken}` },
                signal: AbortSignal.timeout(10_000),
              }
            );
            if (attRes.ok) {
              const buffer = Buffer.from(await attRes.arrayBuffer());
              if (buffer.length > 0 && buffer.length <= 4 * 1024 * 1024) {
                mediaParts.push({
                  inlineData: {
                    mimeType: att.mimeType || 'image/png',
                    data: buffer.toString('base64'),
                  },
                });
                imageDescriptions.push(`#${att.id} (${att.fileName || 'screenshot'}, ${att.mimeType || 'image'})`);
              }
            }
          } catch {
            // Skip unreachable attachment
          }
        }
      }
    } catch {
      // Non-blocking fallback
    }
  }

  return { codeFiles, mediaParts, imageDescriptions, extraComments };
}

export function buildTicketPlanningPrompt(
  job: InboxPlanWorkerJob,
  contextData?: TicketPlanCodeAndMediaContext,
  options?: { engineLabel?: string; savedImagePaths?: string[]; speedConstraints?: string }
): string {
  const allDirectives = Array.from(
    new Set([...(job.context.reporterMessages || []), ...(contextData?.extraComments || [])])
  );
  const hasReporterFeedback = allDirectives.length > 0;
  const codeFilesSection = contextData?.codeFiles?.length
    ? `\n- Các file mã nguồn thực tế liên quan trong repo:\n${contextData.codeFiles.map((f) => `  * ${f}`).join('\n')}`
    : '';
  const imagesSection = options?.savedImagePaths?.length
    ? `\n- Ảnh chụp màn hình đính kèm đã tải sẵn (dùng \`read_file\` nếu cần xem chi tiết UI):\n${options.savedImagePaths.map((p, idx) => `  * ${contextData?.imageDescriptions?.[idx] || `screenshot-${idx + 1}`}: ${p}`).join('\n')}`
    : contextData?.imageDescriptions?.length
      ? `\n- Ảnh chụp màn hình đính kèm (${contextData.imageDescriptions.join(', ')}): ĐÃ ĐÍNH KÈM TRỰC TIẾP BÊN DƯỚI — BẮT BUỘC quan sát kỹ ảnh để mô tả chính xác phần UI/lỗi người báo chỉ vào.`
      : '';

  return `Bạn là kỹ sư phần mềm ${options?.engineLabel || 'AI'} cấp cao của hệ thống mOS (Wings Lashes CRM), tích hợp trong IDE Antigravity.
Nhiệm vụ: Đọc kỹ tiêu đề, mô tả, chỉ đạo của Danny/nhân viên, danh sách file mã nguồn thực tế và ảnh chụp màn hình đính kèm (nếu có) để lập kế hoạch triển khai (Implementation Plan) CỤ THỂ, CHÍNH XÁC cho ticket sau:
- Mã ticket: ${job.ticketKey} (ID: ${job.ticketId})
- Loại yêu cầu: ${job.context.requestType}
- Tiêu đề: "${job.context.title}"
- Mô tả: "${job.context.description}"
- Màn hình thao tác: ${job.context.sourcePath || 'Chưa xác định'}${codeFilesSection}${imagesSection}
${job.context.clarificationSummary ? `- Tóm tắt làm rõ: "${job.context.clarificationSummary}"` : ''}
${job.context.businessContext ? `- Bối cảnh nghiệp vụ: "${job.context.businessContext}"` : ''}
${job.context.reopen ? `- Lý do reopen: "${job.context.reopen.reason}"` : ''}
${hasReporterFeedback ? `- BẮT BUỘC TUÂN THỦ CHỈ ĐẠO / PHẢN HỒI TỪ DANNY & NHÂN VIÊN:\n${allDirectives.map((m) => `  * "${m}"`).join('\n')}` : ''}

QUY TẮC BẮT BUỘC:
1. TUYỆT ĐỐI KHÔNG dùng văn mẫu chung chung ("Phân tích logic API và giao diện tương ứng", "Định vị chính xác điểm lỗi", "Xử lý triệt để yêu cầu", "Triển khai chỉnh sửa tối thiểu"). Phải nêu đích danh tên component/endpoint/logic nghi ngờ từ màn hình ${job.context.sourcePath || 'liên quan'} và nội dung quan sát được từ ảnh chụp (nếu có ảnh).
2. Chỉ liệt kê các đường dẫn file có thật trong danh sách trên hoặc đã xác minh trong repo (apps/web dùng Next.js 16 + Ant Design 5, apps/api dùng Fastify 5 + Prisma); không bịa tên file không chắc chắn.
3. TUYỆT ĐỐI KHÔNG dùng từ "thợ" hay "CV+"/"CV++" trong bất kỳ câu chữ nào (dùng Chuyên Viên, CV🪶 hoặc CVL).
${hasReporterFeedback ? '4. QUY TẮC TỐI CAO: Danny / người báo đã có comment chỉ đạo hoặc lý do reopen trực tiếp. Kế hoạch PHẢI bám sát 100% phản hồi đó.' : ''}
${options?.speedConstraints ? `\n${options.speedConstraints}` : ''}

Chỉ trả về JSON thuần túy theo đúng schema sau:
{
  "evidence": "Mô tả cụ thể bằng chứng từ ảnh chụp / mô tả / component hoặc API tại ${job.context.sourcePath || 'module liên quan'}",
  "expectedOutcome": "Hành vi chính xác của hệ thống sau khi sửa xong",
  "scope": "Danh sách đường dẫn file hoặc module cụ thể cần sửa",
  "steps": ["Bước 1 cụ thể...", "Bước 2 cụ thể...", "Bước 3 cụ thể..."],
  "verification": "Lệnh kiểm thử cụ thể (unit tests, pnpm verify:quick, pnpm check:ui-contract, Playwright visual QA)",
  "risksAndRollback": "Rủi ro tiềm ẩn cụ thể và cách rollback an toàn",
  "approvalRequest": "Tóm tắt rõ giải pháp cụ thể để Danny bấm Duyệt triển khai"
}`;
}

export async function callGeminiPlanner(
  apiKey: string,
  job: InboxPlanWorkerJob,
  fetcher: typeof fetch = fetch,
  contextData?: TicketPlanCodeAndMediaContext
): Promise<{ plan: InboxPlanDraft; modelUsed: string } | null> {
  const prompt = buildTicketPlanningPrompt(job, contextData, { engineLabel: 'AI' });
  const parts: Array<{ text: string } | GeminiInlineImagePart> = [{ text: prompt }, ...(contextData?.mediaParts || [])];

  let lastError: unknown = null;
  for (const model of GEMINI_ACTIVE_FLASH_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    try {
      const res = await fetcher(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        lastError = new Error(`Gemini API ${model} HTTP ${res.status}: ${await res.text()}`);
        continue;
      }

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return { plan: JSON.parse(text) as InboxPlanDraft, modelUsed: model };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini models failed for planning');
}

export async function callAgPlanner(
  job: InboxPlanWorkerJob,
  contextData?: TicketPlanCodeAndMediaContext
): Promise<InboxPlanDraft | null> {
  const tempMediaDir =
    contextData?.mediaParts?.length && !process.env.VITEST
      ? resolve(tmpdir(), 'mos-plan-media', `${job.ticketKey}-${randomUUID().slice(0, 8)}`)
      : null;
  const savedImagePaths: string[] = [];

  try {
    if (tempMediaDir && contextData?.mediaParts?.length) {
      mkdirSync(tempMediaDir, { recursive: true });
      contextData.mediaParts.forEach((part, idx) => {
        const mime = part.inlineData?.mimeType || 'image/png';
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
        const imgPath = resolve(tempMediaDir, `screenshot-${idx + 1}.${ext}`);
        writeFileSync(imgPath, Buffer.from(part.inlineData.data, 'base64'));
        savedImagePaths.push(imgPath);
      });
    }

    const prompt = buildTicketPlanningPrompt(job, contextData, {
      engineLabel: 'AI Agent (AG)',
      savedImagePaths,
      speedConstraints:
        'GIỚI HẠN THỜI GIAN BẮT BUỘC: Chỉ đọc tối đa 2-3 file/ảnh liên quan trực tiếp bằng `read_file`; TUYỆT ĐỐI KHÔNG chạy lệnh tìm kiếm quét toàn repo (`grep`/`rg` không loại trừ `node_modules`). Hoàn tất và trả JSON thuần túy trong vòng dưới 60 giây.',
    });

    const sessionKey = `plan:${job.ticketKey}`;
    const sessions = readTicketSessions();
    const existingConvId = sessions[sessionKey]?.conversationId;
    const res = await AgChatBridgeService.executeLocalAgPrompt(existingConvId, prompt, `Plan [${job.ticketKey}]`, {
      timeoutMs: 120_000,
    });
    if (res.conversationId && res.conversationId !== existingConvId) {
      sessions[sessionKey] = {
        conversationId: res.conversationId,
        ticketKey: job.ticketKey,
        reportId: job.reportId,
        worktreePath: '',
        updatedAt: new Date().toISOString(),
      };
      writeTicketSessions(sessions);
    }
    const content = res.response.content.trim();
    const cleaned = content
      .replace(/^```json\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned) as InboxPlanDraft;
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]) as InboxPlanDraft;
    }
  } catch (err) {
    process.stderr.write(
      `[AutoPlan] AG planner execution failed: ${err instanceof Error ? err.message : String(err)}\n`
    );
  } finally {
    if (tempMediaDir) {
      try {
        rmSync(tempMediaDir, { recursive: true, force: true });
      } catch {
        // Non-blocking cleanup
      }
    }
  }
  return null;
}

export async function runPlanWatcher(deps: {
  apiUrl: string;
  token: string;
  provisionerId: string;
  repository: string;
  fetch?: typeof fetch;
  geminiApiKey?: string;
  bugAgentToken?: string;
  agPlanner?: (job: InboxPlanWorkerJob, contextData?: TicketPlanCodeAndMediaContext) => Promise<InboxPlanDraft | null>;
  notifyVoice?: (message: string) => Promise<void>;
}): Promise<'IDLE' | 'PLANNED'> {
  const fetcher = deps.fetch || fetch;
  const token = deps.token;
  const claimUrl = `${deps.apiUrl}/request-classifier/inbox-plans/claim`;

  let claimRes: { data?: unknown };
  try {
    claimRes = await bridgeJson(fetcher, claimUrl, {
      method: 'POST',
      headers: {
        ...bridgeHeaders(token, deps.provisionerId),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ workerId: 'antigravity' }),
    });
  } catch {
    return 'IDLE';
  }

  const job = claimRes?.data as InboxPlanWorkerJob | null;
  if (!job || !job.id || !job.leaseToken) return 'IDLE';

  process.stdout.write(`[${new Date().toISOString()}] [AutoPlan] Claimed plan job for ${job.ticketKey} (${job.id})\n`);

  const geminiApiKey = deps.geminiApiKey !== undefined ? deps.geminiApiKey : deps.fetch ? '' : readGeminiApiKey();
  const bugAgentToken = deps.bugAgentToken !== undefined ? deps.bugAgentToken : deps.fetch ? '' : readBugAgentToken();
  const agPlannerFn = deps.agPlanner !== undefined ? deps.agPlanner : deps.fetch ? undefined : callAgPlanner;
  const action: 'POST_PLAN' | 'NO_OP' | 'INSUFFICIENT_INFORMATION' = 'POST_PLAN';

  const contextData = await gatherTicketCodeAndMediaContext({
    apiUrl: deps.apiUrl,
    bugAgentToken,
    ticketKey: job.ticketKey,
    sourcePath: job.context.sourcePath,
    repository: deps.repository,
    fetcher,
  });

  let planEngine: 'AG' | 'G2.5' | 'G2.0' = 'AG';
  let plan: InboxPlanDraft | null = null;
  let note = '';

  // 1. Primary: Multimodal Gemini Planner (with real codebase files + screenshot attachments + Danny/reporter directives)
  if (geminiApiKey) {
    try {
      const geminiResult = await callGeminiPlanner(geminiApiKey, job, fetcher, contextData);
      if (geminiResult) {
        plan = geminiResult.plan;
        planEngine = geminiResult.modelUsed.includes('2.0') ? 'G2.0' : 'G2.5';
        note = `AI Agent (${planEngine}): Đã phân tích mã nguồn & ảnh chụp để lập kế hoạch cho ${job.ticketKey}.`;
      }
    } catch (geminiErr) {
      process.stderr.write(
        `[${new Date().toISOString()}] [AutoPlan] Gemini planning failed: ${geminiErr instanceof Error ? geminiErr.message : String(geminiErr)}\n`
      );
    }
  }

  // 2. Secondary: Local Antigravity Language Server planner
  if (!plan && agPlannerFn) {
    try {
      const agPlan = await agPlannerFn(job, contextData);
      if (agPlan) {
        plan = agPlan;
        planEngine = 'AG';
        note = `AI Agent (AG): Đã lập kế hoạch kỹ thuật chi tiết cho ${job.ticketKey}.`;
      }
    } catch (agErr) {
      process.stderr.write(
        `[${new Date().toISOString()}] [AutoPlan] AG planner fallback failed: ${agErr instanceof Error ? agErr.message : String(agErr)}\n`
      );
    }
  }

  // 3. Last-resort offline fallback (grounded with discovered files & directives if available)
  if (!plan) {
    planEngine = 'AG';
    const targetModule = job.context.sourcePath || 'Hệ thống mOS';
    const actionDesc = job.context.description || job.context.title;
    const latestDirective = job.context.reporterMessages?.[job.context.reporterMessages.length - 1];
    const discoveredScope = contextData.codeFiles.slice(0, 6).join(', ');
    plan = {
      evidence:
        job.context.clarificationSummary ||
        (latestDirective
          ? `Chỉ đạo / phản hồi: "${latestDirective}". Màn hình ghi nhận: ${targetModule}.`
          : `Báo cáo sự cố: "${actionDesc}". Màn hình ghi nhận: ${targetModule}.`),
      expectedOutcome: `Khắc phục vấn đề "${actionDesc.slice(0, 120)}" tại ${targetModule} theo đúng phản hồi thực tế và không phát sinh regression.`,
      scope: discoveredScope || (targetModule.startsWith('/') ? `apps/web/app${targetModule}, apps/api` : targetModule),
      steps: [
        `Kiểm tra luồng xử lý tại ${discoveredScope || targetModule} đối chiếu với báo cáo "${actionDesc.slice(0, 100)}".`,
        `Sửa điểm lỗi kỹ thuật tại frontend/backend liên quan và cập nhật xử lý biên tương ứng.`,
        `Viết unit tests và kiểm thử Playwright visual QA (nếu thay đổi apps/web) đảm bảo hoạt động ổn định.`,
        `Nộp receipt kiểm chứng và trình Danny duyệt commit / deploy.`,
      ],
      verification: 'pnpm verify:quick && pnpm check:ui-contract',
      risksAndRollback: 'Rủi ro thấp, cô lập an toàn trong worktree riêng của nhánh ticket.',
      approvalRequest: `Duyệt triển khai xử lý ${job.ticketKey}: "${actionDesc.slice(0, 80)}".`,
    };
    note = `AI Agent (AG): Kế hoạch dự phòng cho ${job.ticketKey} (thiếu Gemini/AG runtime).`;
  }

  // Gắn thẻ ẩn để UI nhận biết chính xác động cơ AI đã xử lý
  if (plan && !plan.evidence.includes('<!-- agent-model:')) {
    plan.evidence = `<!-- agent-model: ${planEngine} -->\n${plan.evidence}`;
  }

  const completeUrl = `${deps.apiUrl}/request-classifier/inbox-plans/${encodeURIComponent(job.id)}/complete`;
  await bridgeJson(fetcher, completeUrl, {
    method: 'POST',
    headers: {
      ...bridgeHeaders(token, deps.provisionerId),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      leaseToken: job.leaseToken,
      result: { action, note, plan },
    }),
  });

  process.stdout.write(`[${new Date().toISOString()}] [AutoPlan] Successfully completed plan for ${job.ticketKey}\n`);

  if (deps.notifyVoice) {
    await deps.notifyVoice(
      `AI Agent (${planEngine}) đã tự động lập kế hoạch triển khai cho ticket ${job.ticketKey} và cập nhật lên mOS Inbox rồi ạ.`
    );
  }

  return 'PLANNED';
}

export const DEFAULT_AG_CHAT_MODEL = 'gemini-3.8-flash-high';

export function resolveAgChatModel(env: NodeJS.ProcessEnv = process.env): string {
  return resolveAgentApiModelArg(clean(env.MOS_AG_CHAT_MODEL, 120) || DEFAULT_AG_CHAT_MODEL);
}

const MAX_CONCURRENT_AG_CHAT_JOBS = 2;
const MODEL_SYNC_INTERVAL_MS = 5 * 60 * 1000;
let isPollingChatNext = false;
let activeChatJobCount = 0;
let lastModelsSyncedAt = 0;

export async function syncLiveAgModelsToBridge(deps: {
  apiUrl: string;
  token: string;
  provisionerId?: string;
}): Promise<boolean> {
  try {
    const lsEnv = await AgChatBridgeService.detectAntigravityLsEnv();
    const address = lsEnv.ANTIGRAVITY_LS_ADDRESS?.trim();
    const csrfToken = lsEnv.ANTIGRAVITY_CSRF_TOKEN?.trim();
    if (!address || !csrfToken) return false;

    const baseUrl = /^https?:\/\//i.test(address) ? address.replace(/\/$/, '') : `http://${address}`;
    const res = await fetch(`${baseUrl}/exa.language_server_pb.LanguageServerService/GetCascadeModelConfigData`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-codeium-csrf-token': csrfToken,
      },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      clientModelConfigs?: Array<{
        label?: string;
        modelId?: string;
        disabled?: boolean;
        tagTitle?: string;
        tagDescription?: string;
        modelOrAlias?: { model?: string };
      }>;
    };
    const models = (data.clientModelConfigs || []).map((c) => ({
      label: c.label,
      modelId: c.modelId,
      model: c.modelOrAlias?.model,
      tagTitle: c.tagTitle,
      tagDescription: c.tagDescription,
      disabled: c.disabled,
    }));
    if (models.length === 0) return false;

    const syncRes = await fetch(`${deps.apiUrl}/ag-task-bridge/models`, {
      method: 'POST',
      headers: {
        ...bridgeHeaders(deps.token, deps.provisionerId),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ models }),
      signal: AbortSignal.timeout(8_000),
    });
    return syncRes.ok;
  } catch {
    return false;
  }
}

async function executeClaimedChatJob(
  deps: { apiUrl: string; token: string; provisionerId?: string },
  job: AgChatBridgeJob
): Promise<void> {
  activeChatJobCount += 1;
  try {
    const resolvedModel = job.model ? resolveAgentApiModelArg(job.model) : resolveAgChatModel();
    const resolvedTimeoutMs = job.timeoutMs || (job.debugMode ? 420_000 : 240_000);
    process.stdout.write(
      `[${new Date().toISOString()}] [AgChatBridge] Executing chat request (${job.id}) model=${resolvedModel} debug=${Boolean(job.debugMode)}...\n`
    );

    const agResult = await AgChatBridgeService.executeLocalAgPrompt(job.conversationId, job.prompt, job.title, {
      model: resolvedModel,
      timeoutMs: resolvedTimeoutMs,
    });

    await fetch(`${deps.apiUrl}/ag-task-bridge/chat/${encodeURIComponent(job.id)}/complete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${deps.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(agResult),
    });

    process.stdout.write(
      `[${new Date().toISOString()}] [AgChatBridge] Successfully completed chat request (${job.id})\n`
    );
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[${new Date().toISOString()}] [AgChatBridge] Error executing chat (${job.id}): ${reason}\n`);
    await fetch(`${deps.apiUrl}/ag-task-bridge/chat/${encodeURIComponent(job.id)}/fail`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${deps.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reason }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  } finally {
    activeChatJobCount = Math.max(0, activeChatJobCount - 1);
  }
}

export async function runAgChatWatcher(deps: {
  apiUrl: string;
  token: string;
  provisionerId?: string;
}): Promise<'IDLE' | 'ANSWERED'> {
  if (Date.now() - lastModelsSyncedAt > MODEL_SYNC_INTERVAL_MS) {
    lastModelsSyncedAt = Date.now();
    void syncLiveAgModelsToBridge(deps);
  }
  if (isPollingChatNext || activeChatJobCount >= MAX_CONCURRENT_AG_CHAT_JOBS) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return 'IDLE';
  }
  isPollingChatNext = true;

  let job: AgChatBridgeJob | null = null;
  try {
    const res = await fetch(`${deps.apiUrl}/ag-task-bridge/chat/next`, {
      headers: bridgeHeaders(deps.token, deps.provisionerId),
    });
    if (!res.ok) return 'IDLE';
    const payload = (await res.json()) as { success?: boolean; data?: AgChatBridgeJob | null };
    if (payload?.data?.id && payload?.data?.prompt) {
      job = payload.data;
    }
  } catch {
    return 'IDLE';
  } finally {
    isPollingChatNext = false;
  }

  if (!job) return 'IDLE';

  // Run claimed job concurrently (up to MAX_CONCURRENT_AG_CHAT_JOBS) so a long Debug session
  // never blocks quick normal @MAI questions.
  void executeClaimedChatJob(deps, job);
  return 'ANSWERED';
}

export async function main() {
  const isDaemon = process.argv.includes('--daemon');
  const token = readToken();
  const config = readManagedRuntimeConfig();
  const ledger = runtimePath();

  const run = async () => {
    try {
      const result = await runProvisionerOnce({
        createTask: getOrCreateAntigravitySession,
        prepareWorktree: prepareAgWorktree,
        notifyVoice,
        fetch,
        ledgerPath: ledger,
        token,
        apiUrl: config.apiUrl,
        provisionerId: config.provisionerId,
      });
      if (result === 'BOUND') {
        process.stdout.write(`[${new Date().toISOString()}] Antigravity task provisioned successfully.\n`);
      }
    } catch (err) {
      process.stderr.write(
        `[${new Date().toISOString()}] Provisioner error: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }

    try {
      const deployResult = await runAutoDeployWatcher({
        apiUrl: config.apiUrl,
        token,
        repository: config.repository,
        provisionerId: config.provisionerId,
        notifyVoice,
      });
      if (deployResult === 'DEPLOYED') {
        process.stdout.write(`[${new Date().toISOString()}] AutoDeploy completed successfully.\n`);
      }
    } catch (err) {
      process.stderr.write(
        `[${new Date().toISOString()}] AutoDeploy error: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }

    try {
      const clarifyResult = await runClarificationWatcher({
        apiUrl: config.apiUrl,
        token,
        provisionerId: config.provisionerId,
        repository: config.repository,
        notifyVoice,
      });
      if (clarifyResult === 'CLARIFIED') {
        process.stdout.write(`[${new Date().toISOString()}] AutoClarify completed successfully.\n`);
      }
    } catch (err) {
      process.stderr.write(
        `[${new Date().toISOString()}] AutoClarify error: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }

    try {
      const planResult = await runPlanWatcher({
        apiUrl: config.apiUrl,
        token,
        provisionerId: config.provisionerId,
        repository: config.repository,
        notifyVoice,
      });
      if (planResult === 'PLANNED') {
        process.stdout.write(`[${new Date().toISOString()}] AutoPlan completed successfully.\n`);
      }
    } catch (err) {
      process.stderr.write(
        `[${new Date().toISOString()}] AutoPlan error: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }
  };

  if (!isDaemon) {
    await run();
    return;
  }

  // Start low-latency continuous chat bridge listener in background
  (async () => {
    while (true) {
      try {
        await runAgChatWatcher({ apiUrl: config.apiUrl, token, provisionerId: config.provisionerId });
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
      }
    }
  })();

  // Dedicated unblockable heartbeat loop for AG (Every 15s)
  // Ensures AG is ALWAYS ONLINE (Green) on mOS Inbox, completely isolated from worker blocking
  (async () => {
    while (true) {
      try {
        await bridgeJson(fetch, `${config.apiUrl}/ag-task-bridge/deploy/next`, {
          headers: {
            ...bridgeHeaders(token, config.provisionerId),
            'x-execution-engine': 'AG',
            'x-ag-provisioner-id': config.provisionerId,
          },
        });
      } catch {
        // Ignore network blips
      }
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  })();

  process.stdout.write(
    `[${new Date().toISOString()}] Antigravity inbox provisioner daemon started. Polling every 15s...\n`
  );
  while (true) {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
}

if (process.argv[1] && basename(process.argv[1]) === 'ag-task-provisioner.ts') {
  void main();
}
