import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGetMock = vi.fn();

vi.mock('../api', () => ({
  default: {
    get: (...args: unknown[]) => apiGetMock(...args),
  },
  resolveApiBaseUrl: () => '',
  resolveMediaUrl: (u: string) => u,
}));

import { clearSwrApiGetCache, invalidateSwrApiGetCache, swrApiGet } from './swr-cache';

describe('swrApiGet', () => {
  beforeEach(() => {
    clearSwrApiGetCache();
    apiGetMock.mockReset();
  });

  it('coalesces concurrent cold requests via singleflight', async () => {
    let resolveFn!: (v: { data: { ok: number } }) => void;
    apiGetMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFn = resolve;
        })
    );

    const p1 = swrApiGet<{ ok: number }>('/kpi/summary', { startDate: '2026-11-01' });
    const p2 = swrApiGet<{ ok: number }>('/kpi/summary', { startDate: '2026-11-01' });
    resolveFn({ data: { ok: 1 } });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual({ ok: 1 });
    expect(r2).toEqual({ ok: 1 });
    expect(apiGetMock).toHaveBeenCalledTimes(1);
  });

  it('returns stale data immediately within swrMs and refreshes in background', async () => {
    vi.useFakeTimers();
    try {
      apiGetMock.mockResolvedValueOnce({ data: { v: 1 } }).mockResolvedValueOnce({ data: { v: 2 } });

      const first = await swrApiGet<{ v: number }>('/kpi/trends', undefined, { ttlMs: 100, swrMs: 1000 });
      expect(first).toEqual({ v: 1 });

      vi.advanceTimersByTime(150);

      const stale = await swrApiGet<{ v: number }>('/kpi/trends', undefined, { ttlMs: 100, swrMs: 1000 });
      expect(stale).toEqual({ v: 1 });

      await Promise.resolve();
      await Promise.resolve();

      const fresh = await swrApiGet<{ v: number }>('/kpi/trends', undefined, { ttlMs: 100, swrMs: 1000 });
      expect(fresh).toEqual({ v: 2 });
      expect(apiGetMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalidates cached entries by prefix', async () => {
    apiGetMock.mockResolvedValueOnce({ data: { v: 1 } }).mockResolvedValueOnce({ data: { v: 2 } });

    expect(await swrApiGet<{ v: number }>('/cash-float/admin/overview')).toEqual({ v: 1 });
    invalidateSwrApiGetCache(['/cash-float/']);
    expect(await swrApiGet<{ v: number }>('/cash-float/admin/overview')).toEqual({ v: 2 });
    expect(apiGetMock).toHaveBeenCalledTimes(2);
  });
});
