import { afterEach, expect, it, vi } from 'vitest';
import { saveCall } from './save-call';

const post = vi.hoisted(() => vi.fn());
vi.mock('./base', () => ({ api: { post } }));
vi.mock('../safe-storage', () => ({ safeStorage: { getItem: () => null } }));
const data = { legacyUserId: 5, callType: 'OUTBOUND', callResult: 'ANSWERED', requestId: 'test' } as const;

afterEach(() => {
  vi.useRealTimers();
  post.mockReset();
});

it('reuses one payload throughout a gateway outage', async () => {
  vi.useFakeTimers();
  post
    .mockRejectedValueOnce({ response: { status: 502 } })
    .mockRejectedValueOnce({ code: 'ERR_NETWORK' })
    .mockResolvedValueOnce({ data: { id: 15 } });
  const result = saveCall(data);
  await vi.advanceTimersByTimeAsync(2550);
  expect(await result).toEqual({ id: 15 });
  expect(post.mock.calls).toEqual(Array(3).fill(['/calls', data]));
});

it('stops on a failed permission check', async () => {
  post.mockRejectedValueOnce({ response: { status: 403 } });
  await expect(saveCall(data)).rejects.toMatchObject({ response: { status: 403 } });
  expect(post).toHaveBeenCalledTimes(1);
});
