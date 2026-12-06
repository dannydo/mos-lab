import assert from 'node:assert/strict';
import test from 'node:test';
import { computePeriodDraftTarget } from './bk-review-scheduler.service.js';

test('computePeriodDraftTarget resolves yesterday for DAILY, last Sunday for WEEKLY, and prev month end for MONTHLY', () => {
  // Monday 2026-12-07 morning in VN
  assert.deepEqual(computePeriodDraftTarget('DAILY', '2026-12-07'), {
    cutoffDate: '2026-12-06',
    month: '2026-12',
  });

  assert.deepEqual(computePeriodDraftTarget('WEEKLY', '2026-12-07'), {
    cutoffDate: '2026-12-06',
    month: '2026-12',
  });

  // Sunday 2026-12-06 -> previous Sunday 2026-11-29
  assert.deepEqual(computePeriodDraftTarget('WEEKLY', '2026-12-06'), {
    cutoffDate: '2026-11-29',
    month: '2026-11',
  });

  // 1st of December -> 2026-11-30
  assert.deepEqual(computePeriodDraftTarget('MONTHLY', '2026-12-01'), {
    cutoffDate: '2026-11-30',
    month: '2026-11',
  });
});
