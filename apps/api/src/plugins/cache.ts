import fp from 'fastify-plugin';
import { FastifyInstance } from 'fastify';
import { OptionalRedisCache } from './cache-redis.js';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  staleUntil: number;
}

export interface GetOrComputeOptions {
  /** Additional window (ms) after `ttlMs` during which stale data is served while refreshing in background. */
  swrMs?: number;
}

export class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private inFlight = new Map<string, Promise<unknown>>();
  private lastExpiredSweepAt = 0;
  private redisAdapter: OptionalRedisCache | null = null;

  /**
   * Bounded in-memory LRU cache with singleflight request coalescing,
   * optional Stale-While-Revalidate (SWR), and optional L2 Redis backing.
   */
  constructor(private readonly maxEntries: number = 500) {}

  attachRedis(adapter: OptionalRedisCache): void {
    this.redisAdapter = adapter;
  }

  get size(): number {
    return this.store.size;
  }

  getStats(): { entries: number; inFlight: number; maxEntries: number; redisActive: boolean } {
    return {
      entries: this.store.size,
      inFlight: this.inFlight.size,
      maxEntries: this.maxEntries,
      redisActive: Boolean(this.redisAdapter?.isActive),
    };
  }

  sweepExpired(now: number = Date.now()): number {
    this.lastExpiredSweepAt = now;
    return this.deleteExpired(now);
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    const now = Date.now();
    if (now > entry.expiresAt) {
      if (now > entry.staleUntil) {
        this.store.delete(key);
      }
      return null;
    }

    // Refresh insertion order so frequently-read entries survive eviction.
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.data as T;
  }

  /** Reads from L1 MemoryCache and falls back to L2 Redis when active, hydrating L1 on hit. */
  async getAsync<T>(key: string): Promise<T | null> {
    const l1 = this.get<T>(key);
    if (l1 !== null) return l1;

    if (!this.redisAdapter?.isActive) return null;
    const l2 = await this.redisAdapter.getEnvelope<T>(key);
    if (!l2) return null;

    const now = Date.now();
    if (now > l2.staleUntil) return null;

    this.store.delete(key);
    this.store.set(key, l2);
    return l2.data;
  }

  set<T>(key: string, data: T, ttlMs: number = 15000, swrMs: number = 0): void {
    if (ttlMs <= 0 || this.maxEntries <= 0) return;

    const now = Date.now();
    // Sweep expired payloads periodically regardless of key count so heavy objects do not stay pinned in RAM.
    if (now - this.lastExpiredSweepAt > 60_000) {
      this.sweepExpired(now);
    }

    const safeSwrMs = Math.max(0, swrMs);
    const entry: CacheEntry<T> = {
      data,
      expiresAt: now + ttlMs,
      staleUntil: now + ttlMs + safeSwrMs,
    };

    this.store.delete(key);
    this.store.set(key, entry);

    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }

    if (this.redisAdapter?.isActive) {
      void this.redisAdapter.setEnvelope(key, entry, ttlMs + safeSwrMs);
    }
  }

  /**
   * Returns a fresh cached value, serves stale data while refreshing in background
   * when within `swrMs`, or coalesces concurrent misses via singleflight.
   */
  async getOrCompute<T>(
    key: string,
    ttlMs: number,
    compute: () => Promise<T>,
    options?: GetOrComputeOptions
  ): Promise<T> {
    const swrMs = Math.max(0, options?.swrMs ?? 0);
    const now = Date.now();
    const l1 = this.store.get(key);

    if (l1) {
      if (now <= l1.expiresAt) {
        this.store.delete(key);
        this.store.set(key, l1);
        return l1.data as T;
      }
      if (now <= l1.staleUntil) {
        this.triggerBackgroundRefresh(key, ttlMs, swrMs, compute);
        return l1.data as T;
      }
      this.store.delete(key);
    }

    if (this.redisAdapter?.isActive) {
      const l2 = await this.redisAdapter.getEnvelope<T>(key);
      if (l2) {
        if (now <= l2.expiresAt) {
          this.store.set(key, l2);
          return l2.data;
        }
        if (now <= l2.staleUntil) {
          this.store.set(key, l2);
          this.triggerBackgroundRefresh(key, ttlMs, swrMs, compute);
          return l2.data;
        }
      }
    }

    return this.runSingleflight(key, ttlMs, swrMs, compute);
  }

  private triggerBackgroundRefresh<T>(key: string, ttlMs: number, swrMs: number, compute: () => Promise<T>): void {
    if (this.inFlight.has(key)) return;
    void this.runSingleflight(key, ttlMs, swrMs, compute).catch(() => undefined);
  }

  private runSingleflight<T>(key: string, ttlMs: number, swrMs: number, compute: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    let promise!: Promise<T>;
    promise = (async () => {
      try {
        const result = await compute();
        if (ttlMs > 0) {
          this.set(key, result, ttlMs, swrMs);
        }
        return result;
      } finally {
        if (this.inFlight.get(key) === promise) {
          this.inFlight.delete(key);
        }
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  clear(): void {
    this.store.clear();
    if (this.redisAdapter?.isActive) {
      void this.redisAdapter.clear();
    }
  }

  invalidatePattern(pattern: string | RegExp): void {
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern;
    for (const key of this.store.keys()) {
      // Global/sticky regular expressions retain lastIndex between tests.
      regex.lastIndex = 0;
      if (regex.test(key)) {
        this.store.delete(key);
      }
    }
    if (this.redisAdapter?.isActive) {
      void this.redisAdapter.invalidatePattern(regex);
    }
  }

  private deleteExpired(now: number = Date.now()): number {
    let removed = 0;
    for (const [key, entry] of this.store) {
      if (now > entry.staleUntil) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }
}

export const memoryCache = new MemoryCache();

declare module 'fastify' {
  interface FastifyInstance {
    cache: MemoryCache;
  }
}

export default fp(async (fastify: FastifyInstance) => {
  const redisAdapter = new OptionalRedisCache(process.env.REDIS_URL, fastify.log);
  memoryCache.attachRedis(redisAdapter);
  fastify.decorate('cache', memoryCache);
  const sweepTimer = setInterval(() => {
    memoryCache.sweepExpired();
  }, 120_000);
  sweepTimer.unref();
  fastify.addHook('onClose', async () => {
    clearInterval(sweepTimer);
    await redisAdapter.close();
  });
});

/** Safe wrapper for routes/services that may execute under minimal Fastify test mocks without `fastify.cache`. */
export async function cachedOrCompute<T>(
  fastify: { cache?: MemoryCache } | undefined,
  key: string,
  ttlMs: number,
  compute: () => Promise<T>,
  options?: GetOrComputeOptions
): Promise<T> {
  if (fastify?.cache?.getOrCompute) {
    return fastify.cache.getOrCompute(key, ttlMs, compute, options);
  }
  return compute();
}
