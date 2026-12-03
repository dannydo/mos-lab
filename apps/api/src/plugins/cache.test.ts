import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryCache } from './cache.js';
import { OptionalRedisCache } from './cache-redis.js';

test('keeps the in-memory request cache bounded and preserves recently read entries', () => {
  const cache = new MemoryCache(2);
  cache.set('first', 1);
  cache.set('second', 2);

  assert.equal(cache.get('first'), 1);
  cache.set('third', 3);

  assert.equal(cache.get('first'), 1);
  assert.equal(cache.get('second'), null);
  assert.equal(cache.get('third'), 3);
  assert.equal(cache.size, 2);
});

test('does not retain non-positive TTL entries and supports global regex invalidation', () => {
  const cache = new MemoryCache();
  cache.set('expired', 'value', 0);
  cache.set('dashboard:one', 1);
  cache.set('dashboard:two', 2);

  cache.invalidatePattern(/^dashboard:/g);

  assert.equal(cache.get('expired'), null);
  assert.equal(cache.get('dashboard:one'), null);
  assert.equal(cache.get('dashboard:two'), null);
});

test('getOrCompute coalesces concurrent cold misses via singleflight', async () => {
  const cache = new MemoryCache();
  let computeCount = 0;

  const compute = async () => {
    computeCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 25));
    return { value: 42 };
  };

  const results = await Promise.all([
    cache.getOrCompute('sf:key', 5000, compute),
    cache.getOrCompute('sf:key', 5000, compute),
    cache.getOrCompute('sf:key', 5000, compute),
  ]);

  assert.equal(computeCount, 1);
  assert.deepEqual(results, [{ value: 42 }, { value: 42 }, { value: 42 }]);
});

test('getOrCompute serves stale data within swrMs while refreshing in background', async () => {
  const cache = new MemoryCache();
  let version = 1;

  const first = await cache.getOrCompute('swr:key', 20, async () => ({ version }), { swrMs: 500 });
  assert.deepEqual(first, { version: 1 });

  await new Promise((resolve) => setTimeout(resolve, 35));
  version = 2;

  const stale = await cache.getOrCompute('swr:key', 20, async () => ({ version }), { swrMs: 500 });
  assert.deepEqual(stale, { version: 1 });

  await new Promise((resolve) => setTimeout(resolve, 25));
  const refreshed = await cache.getOrCompute('swr:key', 20, async () => ({ version }), { swrMs: 500 });
  assert.deepEqual(refreshed, { version: 2 });
});

test('OptionalRedisCache degrades gracefully when REDIS_URL is unset or unreachable', async () => {
  const disabled = new OptionalRedisCache(undefined);
  assert.equal(disabled.isActive, false);
  assert.equal(await disabled.getEnvelope('k'), null);
  await disabled.setEnvelope('k', { data: 1, expiresAt: 1, staleUntil: 1 }, 1000);
  await disabled.close();
});

test('getAsync returns L1 hits and hydrates L1 from active L2 Redis adapter on miss', async () => {
  const cache = new MemoryCache();
  cache.set('l1:key', { ok: true }, 5000);
  assert.deepEqual(await cache.getAsync('l1:key'), { ok: true });

  const now = Date.now();
  const mockAdapter = {
    isActive: true,
    async getEnvelope<T>(key: string) {
      if (key !== 'l2:key') return null;
      return {
        data: { source: 'redis' } as unknown as T,
        expiresAt: now + 5000,
        staleUntil: now + 10000,
      };
    },
    async setEnvelope() {},
    async clear() {},
    async invalidatePattern() {},
    async close() {},
  } as unknown as OptionalRedisCache;

  cache.attachRedis(mockAdapter);
  assert.deepEqual(await cache.getAsync('l2:key'), { source: 'redis' });
  assert.deepEqual(cache.get('l2:key'), { source: 'redis' });
  assert.equal(await cache.getAsync('l2:missing'), null);
});

test('sweepExpired frees stale entries even below capacity and getStats reports cache metrics', async () => {
  const cache = new MemoryCache(500);
  cache.set('short', 'gone', 15, 0);
  cache.set('long', 'keep', 5000, 0);

  await new Promise((resolve) => setTimeout(resolve, 25));

  const removed = cache.sweepExpired();
  assert.equal(removed, 1);
  assert.equal(cache.get('short'), null);
  assert.equal(cache.get('long'), 'keep');
  assert.deepEqual(cache.getStats(), {
    entries: 1,
    inFlight: 0,
    maxEntries: 500,
    redisActive: false,
  });
});
