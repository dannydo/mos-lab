import { Redis } from 'ioredis';

export interface RedisCacheEnvelope<T = unknown> {
  data: T;
  expiresAt: number;
  staleUntil: number;
}

export interface RedisCacheLogger {
  info?: (...args: unknown[]) => void;
  warn?: (...args: unknown[]) => void;
}

/**
 * Optional L2 Redis cache adapter.
 * When `REDIS_URL` is unset or Redis is unreachable, all methods degrade
 * gracefully to no-ops so callers fall back transparently to L1 `MemoryCache`.
 */
export class OptionalRedisCache {
  private client: Redis | null = null;
  private disabled = false;
  private readonly prefix = 'mos:cache:';

  constructor(
    redisUrl: string | undefined = process.env.REDIS_URL,
    private readonly log?: RedisCacheLogger
  ) {
    const trimmed = redisUrl?.trim();
    if (!trimmed) {
      this.disabled = true;
      return;
    }

    try {
      const client = new Redis(trimmed, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 1500,
        commandTimeout: 800,
        enableOfflineQueue: false,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 500, 2000)),
      });

      client.on('error', (err) => {
        this.log?.warn?.({ err: err?.message || String(err) }, '[Cache] Redis error (falling back to MemoryCache)');
      });

      this.client = client;
      void client.connect().catch((err) => {
        this.log?.warn?.(
          { err: err?.message || String(err) },
          '[Cache] Initial Redis connect failed; using MemoryCache'
        );
      });
    } catch (err) {
      this.disabled = true;
      this.log?.warn?.({ err }, '[Cache] Invalid REDIS_URL; using MemoryCache');
    }
  }

  get isActive(): boolean {
    return !this.disabled && this.client !== null && this.client.status === 'ready';
  }

  private fullKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  async getEnvelope<T>(key: string): Promise<RedisCacheEnvelope<T> | null> {
    if (!this.isActive || !this.client) return null;
    try {
      const raw = await this.client.get(this.fullKey(key));
      if (!raw) return null;
      return JSON.parse(raw) as RedisCacheEnvelope<T>;
    } catch {
      return null;
    }
  }

  async setEnvelope<T>(key: string, envelope: RedisCacheEnvelope<T>, totalTtlMs: number): Promise<void> {
    if (!this.isActive || !this.client || totalTtlMs <= 0) return;
    try {
      const serialized = JSON.stringify(envelope);
      await this.client.set(this.fullKey(key), serialized, 'PX', Math.max(100, Math.round(totalTtlMs)));
    } catch {
      // Non-fatal: L1 MemoryCache already holds the entry.
    }
  }

  async clear(): Promise<void> {
    if (!this.isActive || !this.client) return;
    await this.deleteMatching(() => true);
  }

  async invalidatePattern(pattern: string | RegExp): Promise<void> {
    if (!this.isActive || !this.client) return;
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern;
    await this.deleteMatching((rawKey) => {
      regex.lastIndex = 0;
      return regex.test(rawKey);
    });
  }

  private async deleteMatching(predicate: (rawKey: string) => boolean): Promise<void> {
    if (!this.isActive || !this.client) return;
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(cursor, 'MATCH', `${this.prefix}*`, 'COUNT', 200);
        cursor = nextCursor;
        const matched = keys.filter((fullKey) => predicate(fullKey.slice(this.prefix.length)));
        if (matched.length > 0) {
          await this.client.del(...matched);
        }
      } while (cursor !== '0');
    } catch {
      // Best-effort L2 invalidation
    }
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.disabled = true;
    if (client) {
      await client.quit().catch(() => client.disconnect());
    }
  }
}
