import api, { type ApiRequestOptions, stableCacheKey } from './base';

interface SwrCacheEntry<T> {
  data: T;
  freshUntil: number;
  staleUntil: number;
}

export interface SwrApiGetOptions extends ApiRequestOptions {
  /** Fresh window (ms) during which cached value is returned with no background fetch. Default: 15000. */
  ttlMs?: number;
  /** Additional stale-while-revalidate window (ms) after `ttlMs`. Default: 45000. */
  swrMs?: number;
}

const MAX_SWR_CACHE_ENTRIES = 300;
const swrStore = new Map<string, SwrCacheEntry<unknown>>();
const swrInFlight = new Map<string, Promise<unknown>>();

function pruneSwrStore(now: number): void {
  if (swrStore.size < MAX_SWR_CACHE_ENTRIES) return;
  for (const [key, entry] of swrStore) {
    if (entry.staleUntil <= now) swrStore.delete(key);
  }
  while (swrStore.size >= MAX_SWR_CACHE_ENTRIES) {
    const oldestKey = swrStore.keys().next().value;
    if (oldestKey === undefined) break;
    swrStore.delete(oldestKey);
  }
}

async function fetchAndStore<T>(
  cacheKey: string,
  url: string,
  params: Record<string, unknown> | undefined,
  ttlMs: number,
  swrMs: number,
  options?: SwrApiGetOptions
): Promise<T> {
  const existing = swrInFlight.get(cacheKey);
  if (existing) {
    return existing as Promise<T>;
  }

  let promise!: Promise<T>;
  promise = api
    .get<T>(url, {
      params,
      signal: options?.signal,
      isPolling: options?.isPolling,
      priority: options?.priority,
      timeout: options?.timeout,
    })
    .then((response) => {
      const now = Date.now();
      pruneSwrStore(now);
      swrStore.delete(cacheKey);
      swrStore.set(cacheKey, {
        data: response.data,
        freshUntil: now + Math.max(0, ttlMs),
        staleUntil: now + Math.max(0, ttlMs) + Math.max(0, swrMs),
      });
      return response.data;
    })
    .finally(() => {
      if (swrInFlight.get(cacheKey) === promise) {
        swrInFlight.delete(cacheKey);
      }
    });

  swrInFlight.set(cacheKey, promise);
  return promise;
}

/**
 * Tier-2 Stale-While-Revalidate GET helper for analytical dashboards and lookups.
 * - Fresh hit (`now <= freshUntil`): returns cached value immediately without network I/O.
 * - Stale hit (`freshUntil < now <= staleUntil`): returns cached value immediately and revalidates in background.
 * - Miss (`now > staleUntil`): coalesces via singleflight and awaits network response.
 */
export async function swrApiGet<T>(
  url: string,
  params?: Record<string, unknown>,
  options?: SwrApiGetOptions
): Promise<T> {
  const ttlMs = options?.ttlMs ?? 15_000;
  const swrMs = options?.swrMs ?? 45_000;
  const cacheKey = stableCacheKey(url, params);
  const now = Date.now();
  const entry = swrStore.get(cacheKey);

  if (entry) {
    if (now <= entry.freshUntil) {
      swrStore.delete(cacheKey);
      swrStore.set(cacheKey, entry);
      return entry.data as T;
    }
    if (now <= entry.staleUntil) {
      swrStore.delete(cacheKey);
      swrStore.set(cacheKey, entry);
      if (!swrInFlight.has(cacheKey)) {
        // Background refresh must not inherit a caller-specific short-lived AbortSignal.
        void fetchAndStore<T>(cacheKey, url, params, ttlMs, swrMs, {
          isPolling: true,
          priority: 'low',
          timeout: options?.timeout,
        }).catch(() => undefined);
      }
      return entry.data as T;
    }
    swrStore.delete(cacheKey);
  }

  return fetchAndStore<T>(cacheKey, url, params, ttlMs, swrMs, options);
}

export function invalidateSwrApiGetCache(urlPrefixes: readonly string[]): void {
  for (const cacheKey of swrStore.keys()) {
    if (urlPrefixes.some((prefix) => cacheKey.startsWith(prefix))) {
      swrStore.delete(cacheKey);
    }
  }
  for (const cacheKey of swrInFlight.keys()) {
    if (urlPrefixes.some((prefix) => cacheKey.startsWith(prefix))) {
      swrInFlight.delete(cacheKey);
    }
  }
}

export function clearSwrApiGetCache(): void {
  swrStore.clear();
  swrInFlight.clear();
}
