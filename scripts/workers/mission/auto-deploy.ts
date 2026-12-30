import type { MissionAcceptance } from '@mos-lab/shared';
import { liveChecks } from './mission-probes.js';
import { execFile as execFileCallback } from 'node:child_process';
import { access, constants, mkdir, mkdtemp, rmdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const execFile = promisify(execFileCallback);
const sha = /^[0-9a-f]{40}$/;

export type AutoDeployJob = {
  jobId: string;
  reportId: number;
  ticketKey: string;
  title: string;
  commitSha: string;
  branchName: string;
  revision?: number;
};

type Dependencies = {
  apiUrl: string;
  repository: string;
  headers: Record<string, string>;
  checkpointToken: () => string;
  notifyVoice?: (message: string) => Promise<void>;
};

type Preview = {
  acceptance?: MissionAcceptance;
  eligible: boolean;
  code: string | null;
  token: null | {
    jobId: string;
    commitSha: string;
    manifestDigest: string;
    apiRelease: string;
    webRelease: string | null;
  };
};

async function git(cwd: string, ...args: string[]) {
  const result = await execFile('git', args, {
    cwd,
    timeout: 45_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return result.stdout.trim();
}

export async function publishCommit(repository: string, job: AutoDeployJob, checkLease: () => Promise<void>) {
  if (!sha.test(job.commitSha)) throw new Error('Invalid commit');
  await git(repository, 'fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  const base = await git(repository, 'rev-parse', '--verify', 'refs/remotes/origin/main');
  try {
    await git(repository, 'cat-file', '-e', job.commitSha + '^{commit}');
  } catch {
    await git(repository, 'check-ref-format', 'refs/heads/' + job.branchName);
    await git(repository, 'fetch', '--no-tags', 'origin', 'refs/heads/' + job.branchName);
  }
  if ((await git(repository, 'merge-base', job.commitSha, base)) === job.commitSha) return base;

  const parent = await mkdtemp(join(tmpdir(), 'mos-release-'));
  const worktree = join(parent, 'release');
  try {
    await git(repository, 'worktree', 'add', '--detach', worktree, base);
    try {
      await git(worktree, 'merge', '--no-edit', '-m', 'deploy(inbox): merge ' + job.ticketKey, job.commitSha);
      const merged = await git(worktree, 'rev-parse', 'HEAD');
      await checkLease();
      await git(worktree, 'push', 'origin', 'HEAD:refs/heads/main');
      return merged;
    } finally {
      await git(repository, 'worktree', 'remove', '--force', worktree);
    }
  } finally {
    await rmdir(parent).catch(() => undefined);
  }
}

async function request<T>(deps: Dependencies, path: string, body?: object): Promise<T> {
  const response = await fetch(deps.apiUrl + '/ag-task-bridge/' + path, {
    headers: { ...deps.headers, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Bridge HTTP ' + response.status);
  return (await response.json()).data;
}

// During a rolling upgrade older bridges expose only the approved queue.
// Reserve each attempt atomically in the shared Git directory across restarts.
async function legacyClaim(deps: Dependencies, job: AutoDeployJob) {
  if (!/^[0-9a-f-]{36}$/.test(job.jobId)) return null;
  const common = await git(deps.repository, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const dir = join(common, 'mission-deploy', job.jobId + '-' + job.commitSha);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  for (let attempt = 1; attempt <= 3; attempt++) {
    const slot = join(dir, String(attempt));
    try {
      await mkdir(slot);
      return async () => {
        const next = await request<AutoDeployJob | null>(deps, 'deploy/next');
        if (next?.jobId !== job.jobId || next.commitSha !== job.commitSha || next.revision !== undefined) {
          throw new Error('Deployment approval changed');
        }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (Date.now() - (await stat(slot)).mtimeMs < attempt * 120_000) return null;
    }
  }
  return null;
}

let running = false;

export async function autoDeploy(config: Dependencies): Promise<'IDLE' | 'DEPLOYED'> {
  if (running) return 'IDLE';
  running = true;
  try {
    const state = process.env.MOS_MISSION_QA_STORAGE_STATE;
    const qaReady =
      state &&
      (await access(state, constants.R_OK).then(
        () => true,
        () => false
      ));
    const deps = qaReady ? { ...config, headers: { ...config.headers, 'X-Mission-QA-Ready': '1' } } : config;
    const job = await request<AutoDeployJob | null>(deps, 'deploy/next');
    if (!job || !sha.test(job.commitSha)) return 'IDLE';
    // The bridge owns leases and retry limits across hosts and service restarts.
    const { jobId, commitSha, revision } = job;
    const lease =
      revision === undefined
        ? null
        : await request<{ token: string } | null>(deps, 'deploy/claim', { jobId, commitSha, revision });
    const identity = { jobId, commitSha, token: lease?.token };
    const checkLease =
      revision === undefined
        ? await legacyClaim(deps, job)
        : async () => {
            if (!(await request<boolean>(deps, 'deploy/current', identity))) throw new Error('Stale deployment');
          };
    if (!checkLease || (revision !== undefined && !lease)) return 'IDLE';
    const preview = () => request<Preview>(deps, 'reports/' + job.reportId + '/release-preview');
    let stage = 'VERIFY';
    try {
      let release = await preview();
      if (!release.eligible) {
        if (
          !['IDE_RELEASE_UNVERIFIED', 'IDE_WEB_RELEASE_UNAVAILABLE', 'IDE_RELEASE_MARKER_MISSING'].includes(
            release.code ?? ''
          )
        ) {
          throw new Error('Invalid approval or release evidence');
        }
        stage = 'GIT';
        const target = await publishCommit(deps.repository, job, checkLease);
        await checkLease();
        stage = 'VPS';
        if (!sha.test(target)) throw new Error('Invalid target');
        await execFile(
          'ssh',
          [
            '-o',
            'BatchMode=yes',
            '-o',
            'ConnectTimeout=10',
            'live-wings',
            'EXPECTED_DEPLOY_COMMIT=' + target + ' bash /home/web/mos-lab/scripts/deploy-production.sh',
          ],
          { timeout: 300_000 }
        );
        stage = 'VERIFY';
        const deadline = Date.now() + 300_000;
        do {
          release = await preview();
          if (release.eligible) break;
          await delay(5_000);
        } while (Date.now() < deadline);
      }
      if (!release.eligible || release.token?.jobId !== jobId || release.token.commitSha !== commitSha) {
        throw new Error('Unverified release');
      }
      stage = 'LIVE_QA';
      if (release.acceptance && !qaReady) {
        if (lease) await request(deps, 'deploy/wait-qa', identity);
        return 'IDLE';
      }
      const live = release.acceptance ? await liveChecks(release.acceptance, release.token.manifestDigest) : undefined;
      stage = 'CHECKPOINT';
      await checkLease();
      const { manifestDigest, apiRelease, webRelease } = release.token;
      const response = await fetch(deps.apiUrl + '/ide-release-checkpoints/' + job.reportId, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + deps.checkpointToken(), 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        // Older APIs compare the serialized receipt in this exact key order.
        body: JSON.stringify({ jobId, manifestDigest, commitSha, apiRelease, webRelease, live }),
      });
      if (!response.ok) throw new Error('Checkpoint HTTP ' + response.status);
    } catch (error) {
      if (stage === 'GIT' && error instanceof Error && 'stdout' in error && String(error.stdout).includes('CONFLICT')) {
        stage = 'CONFLICT';
      }
      console.error('[AutoDeploy]', job.ticketKey, stage, commitSha.slice(0, 8));
      if (lease) await request(deps, 'deploy/failure', { ...identity, stage });
      return 'IDLE';
    }
    console.log('[AutoDeploy]', job.ticketKey, 'release verified');
    await deps.notifyVoice?.('Đã triển khai ' + job.ticketKey + ', đang chờ người báo nghiệm thu.');
    return 'DEPLOYED';
  } finally {
    running = false;
  }
}
