import type {
  SocialWorkerConfigResponse,
  SocialWorkerDiscoveryJobDto,
  SocialWorkerDiscoveryResultRequest,
  SocialWorkerHeartbeatRequest,
  SocialWorkerIngestItem,
  SocialWorkerIngestResponse,
} from '@mos-lab/shared';
import type { CrawlerConfig } from './config.js';

export class MosSocialClient {
  constructor(private readonly config: CrawlerConfig) {}

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-social-worker-token': this.config.workerToken,
    };
  }

  async fetchConfig(): Promise<SocialWorkerConfigResponse> {
    const res = await fetch(`${this.config.mosApiBaseUrl}/academy-social/worker/config`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      throw new Error(`fetchConfig failed with HTTP ${res.status}`);
    }
    return (await res.json()) as SocialWorkerConfigResponse;
  }

  async ingestItems(items: SocialWorkerIngestItem[]): Promise<SocialWorkerIngestResponse> {
    const summary: SocialWorkerIngestResponse = {
      received: 0,
      created: 0,
      duplicatesSkipped: 0,
      noiseFiltered: 0,
      hotAutoAssigned: 0,
    };

    const chunkSize = 40;
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const res = await fetch(`${this.config.mosApiBaseUrl}/academy-social/worker/ingest`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          workerKey: this.config.workerKey,
          items: chunk,
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        throw new Error(`ingestItems failed with HTTP ${res.status}`);
      }
      const chunkRes = (await res.json()) as SocialWorkerIngestResponse;
      summary.received += chunkRes.received;
      summary.created += chunkRes.created;
      summary.duplicatesSkipped += chunkRes.duplicatesSkipped;
      summary.noiseFiltered += chunkRes.noiseFiltered;
      summary.hotAutoAssigned += chunkRes.hotAutoAssigned;
    }

    return summary;
  }

  async sendHeartbeat(payload: Omit<SocialWorkerHeartbeatRequest, 'workerKey' | 'displayName' | 'hostName'>) {
    const res = await fetch(`${this.config.mosApiBaseUrl}/academy-social/worker/heartbeat`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        workerKey: this.config.workerKey,
        displayName: this.config.workerDisplayName,
        hostName: this.config.hostName,
        ...payload,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`sendHeartbeat failed with HTTP ${res.status}`);
    }
  }

  async pollNextDiscoveryJob(): Promise<SocialWorkerDiscoveryJobDto | null> {
    const res = await fetch(`${this.config.mosApiBaseUrl}/academy-social/worker/discovery-jobs/next`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { job?: SocialWorkerDiscoveryJobDto | null };
    return data.job ?? null;
  }

  async submitDiscoveryJobResult(
    jobId: string,
    payload: Omit<SocialWorkerDiscoveryResultRequest, 'workerKey'>
  ): Promise<void> {
    const res = await fetch(
      `${this.config.mosApiBaseUrl}/academy-social/worker/discovery-jobs/${encodeURIComponent(jobId)}/result`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          workerKey: this.config.workerKey,
          ...payload,
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) {
      throw new Error(`submitDiscoveryJobResult failed with HTTP ${res.status}`);
    }
  }
}
