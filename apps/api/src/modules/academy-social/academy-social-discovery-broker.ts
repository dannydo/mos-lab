import { randomUUID } from 'node:crypto';
import type { SocialPlatform, SocialWorkerDiscoveryJobDto, SocialWorkerDiscoveryResultRequest } from '@mos-lab/shared';

interface PendingDiscoveryJob {
  job: SocialWorkerDiscoveryJobDto;
  claimedAt: number | null;
  resolve: (result: SocialWorkerDiscoveryResultRequest | null) => void;
  timer: NodeJS.Timeout;
}

const DEFAULT_DISCOVERY_TIMEOUT_MS = 28_000;
const pendingJobs = new Map<string, PendingDiscoveryJob>();

export function enqueueDiscoveryJob(
  input: {
    keywords: string[];
    platforms: SocialPlatform[];
    marketSegment: 'ALL' | 'DOMESTIC' | 'OVERSEAS_VIET';
    limitPerPlatform: number;
  },
  timeoutMs = DEFAULT_DISCOVERY_TIMEOUT_MS
): { jobId: string; promise: Promise<SocialWorkerDiscoveryResultRequest | null> } {
  const jobId = `disc-${Date.now()}-${randomUUID().slice(0, 6)}`;
  const job: SocialWorkerDiscoveryJobDto = {
    jobId,
    keywords: input.keywords,
    platforms: input.platforms,
    marketSegment: input.marketSegment,
    limitPerPlatform: input.limitPerPlatform,
    createdAt: new Date().toISOString(),
  };

  const promise = new Promise<SocialWorkerDiscoveryResultRequest | null>((resolve) => {
    const timer = setTimeout(() => {
      const entry = pendingJobs.get(jobId);
      if (!entry) return;
      pendingJobs.delete(jobId);
      entry.resolve(null);
    }, timeoutMs);
    timer.unref();

    pendingJobs.set(jobId, {
      job,
      claimedAt: null,
      resolve,
      timer,
    });
  });

  return { jobId, promise };
}

export function claimPendingDiscoveryJob(): SocialWorkerDiscoveryJobDto | null {
  const now = Date.now();
  for (const entry of pendingJobs.values()) {
    if (entry.claimedAt === null || now - entry.claimedAt > 30_000) {
      entry.claimedAt = now;
      return entry.job;
    }
  }
  return null;
}

export function completeDiscoveryJob(jobId: string, result: SocialWorkerDiscoveryResultRequest): boolean {
  const entry = pendingJobs.get(jobId);
  if (!entry) return false;
  clearTimeout(entry.timer);
  pendingJobs.delete(jobId);
  entry.resolve(result);
  return true;
}

export function clearPendingDiscoveryJobsForTest(): void {
  for (const entry of pendingJobs.values()) {
    clearTimeout(entry.timer);
  }
  pendingJobs.clear();
}
