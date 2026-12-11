import { Redis } from 'ioredis';
import type { SocialCrawlSourceDto, SocialWorkerIngestItem, SocialWorkerProfileHealth } from '@mos-lab/shared';
import type { CrawlerConfig } from './config.js';
import { executeWorkerDiscoveryJob } from './crawlers/discovery.crawler.js';
import { crawlFacebookGroupSource } from './crawlers/facebook-group.crawler.js';
import { crawlThreadsSource } from './crawlers/threads.crawler.js';
import { crawlTikTokSource } from './crawlers/tiktok.crawler.js';
import { crawlWebOrRssSource } from './crawlers/web-rss.crawler.js';
import { crawlYouTubeSource } from './crawlers/youtube.crawler.js';
import { MosSocialClient } from './mos-client.js';

export class SocialCrawlerScheduler {
  private redis: Redis | null = null;
  private sources: SocialCrawlSourceDto[] = [];
  private localLastRun = new Map<number, number>();
  private profileHealth = new Map<string, SocialWorkerProfileHealth>();
  private running = false;
  private browserBusy = false;
  private stopped = false;

  constructor(
    private readonly config: CrawlerConfig,
    private readonly client: MosSocialClient
  ) {
    try {
      this.redis = new Redis(config.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
      });
      this.redis.on('error', () => {
        // Fallback smoothly to in-memory cooldowns if Redis is unavailable
      });
    } catch {
      this.redis = null;
    }
  }

  async start(): Promise<void> {
    if (this.redis) {
      await this.redis.connect().catch(() => {
        console.warn('[social-crawler] Redis unavailable — using in-memory cooldown scheduler.');
        this.redis = null;
      });
    }

    await this.syncConfig();
    await this.pushHeartbeat();
    await this.runDueSources();

    const configTimer = setInterval(() => void this.syncConfig(), this.config.configSyncIntervalMs);
    const heartbeatTimer = setInterval(() => void this.pushHeartbeat(), this.config.heartbeatIntervalMs);
    const tickTimer = setInterval(() => void this.runDueSources(), this.config.tickIntervalMs);
    const discoveryTimer = setInterval(() => void this.pollAndRunDiscoveryJob(), 3_000);

    const shutdown = async () => {
      if (this.stopped) return;
      this.stopped = true;
      clearInterval(configTimer);
      clearInterval(heartbeatTimer);
      clearInterval(tickTimer);
      clearInterval(discoveryTimer);
      if (this.redis) await this.redis.quit().catch(() => undefined);
      process.exit(0);
    };

    process.once('SIGINT', () => void shutdown());
    process.once('SIGTERM', () => void shutdown());
  }

  async syncConfig(): Promise<void> {
    try {
      const cfg = await this.client.fetchConfig();
      this.sources = cfg.sources;
      console.log(`[social-crawler] Synced ${this.sources.length} active crawl sources.`);
    } catch (err) {
      console.error('[social-crawler] Config sync error:', err);
    }
  }

  private async isSourceDue(source: SocialCrawlSourceDto): Promise<boolean> {
    const cooldownMs = Math.max(5, source.intervalMinutes) * 60_000;
    const now = Date.now();
    if (this.redis) {
      const key = `social_crawler:cooldown:${source.id}`;
      const existing = await this.redis.get(key).catch(() => null);
      return !existing;
    }
    const last = this.localLastRun.get(source.id) || 0;
    return now - last >= cooldownMs;
  }

  private async markSourceRan(source: SocialCrawlSourceDto): Promise<void> {
    const cooldownSec = Math.max(300, source.intervalMinutes * 60);
    if (this.redis) {
      await this.redis.set(`social_crawler:cooldown:${source.id}`, '1', 'EX', cooldownSec).catch(() => undefined);
    }
    this.localLastRun.set(source.id, Date.now());
  }

  private isProfilePaused(source: SocialCrawlSourceDto): boolean {
    if (
      source.sourceType !== 'FB_GROUP' &&
      source.sourceType !== 'TIKTOK_KEYWORD' &&
      source.sourceType !== 'THREADS_KEYWORD'
    ) {
      return false;
    }
    const defaultProfile =
      source.platform === 'FACEBOOK' ? 'fb-main' : source.platform === 'TIKTOK' ? 'tiktok-main' : 'threads-main';
    const profileKey = `${source.platform}:${source.browserProfileName || defaultProfile}`;
    const health = this.profileHealth.get(profileKey);
    return health?.status === 'CHECKPOINT_PAUSED' || health?.status === 'EXPIRED';
  }

  async pollAndRunDiscoveryJob(): Promise<void> {
    if (this.browserBusy || this.stopped) return;
    try {
      const job = await this.client.pollNextDiscoveryJob();
      if (!job) return;
      this.browserBusy = true;
      try {
        console.log(`[social-crawler] Running live discovery job ${job.jobId} for "${job.keywords.join(', ')}"`);
        const result = await executeWorkerDiscoveryJob(job, this.config);
        await this.client.submitDiscoveryJobResult(job.jobId, result);
        console.log(`[social-crawler] Completed discovery job ${job.jobId}: ${result.candidates.length} candidates`);
      } finally {
        this.browserBusy = false;
      }
    } catch (err) {
      console.error('[social-crawler] Discovery job poll error:', err);
    }
  }

  async runDueSources(): Promise<void> {
    if (this.running || this.browserBusy || this.stopped) return;
    this.running = true;
    this.browserBusy = true;

    try {
      for (const source of this.sources) {
        if (!source.isActive || this.stopped) continue;
        if (this.isProfilePaused(source)) continue;
        if (!(await this.isSourceDue(source))) continue;

        let items: SocialWorkerIngestItem[] = [];
        try {
          if (source.sourceType === 'YOUTUBE_QUERY') {
            items = await crawlYouTubeSource(source, this.config.youtubeApiKey);
          } else if (source.sourceType === 'WEB_RSS' || source.sourceType === 'WEB_SEARCH') {
            items = await crawlWebOrRssSource(source);
          } else if (
            source.sourceType === 'FB_GROUP' ||
            source.sourceType === 'TIKTOK_KEYWORD' ||
            source.sourceType === 'THREADS_KEYWORD'
          ) {
            const res =
              source.sourceType === 'FB_GROUP'
                ? await crawlFacebookGroupSource(source, this.config)
                : source.sourceType === 'TIKTOK_KEYWORD'
                  ? await crawlTikTokSource(source, this.config)
                  : await crawlThreadsSource(source, this.config);
            this.profileHealth.set(`${res.profileHealth.platform}:${res.profileHealth.profileName}`, res.profileHealth);
            items = res.items;
            if (res.profileHealth.status === 'CHECKPOINT_PAUSED' || res.profileHealth.status === 'EXPIRED') {
              await this.pushHeartbeat();
            }
          }

          await this.markSourceRan(source);
          if (items.length > 0) {
            const ingestRes = await this.client.ingestItems(items);
            console.log(
              `[social-crawler] Source #${source.id} (${source.platform}): pushed=${items.length}, created=${ingestRes.created}, hot=${ingestRes.hotAutoAssigned}`
            );
          }
        } catch (err) {
          console.error(`[social-crawler] Error crawling source #${source.id} (${source.name}):`, err);
        }
      }
    } finally {
      this.browserBusy = false;
      this.running = false;
    }
  }

  async pushHeartbeat(): Promise<void> {
    try {
      await this.client.sendHeartbeat({
        status: 'ONLINE',
        profiles: [...this.profileHealth.values()],
      });
    } catch (err) {
      console.error('[social-crawler] Heartbeat failed:', err);
    }
  }
}
