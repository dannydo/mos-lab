import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTargetCompletionPct,
  DEFAULT_WINGS_CHRISTMAS_PRESET,
  resolveCounterGiftTier,
  validateCounterGiftTiers,
} from './cc-campaign.js';
import { resolveMenuKeysForApiPath } from './menu-access.js';

describe('CC Campaign gift matrix and Zero-Trust guard', () => {
  it('applies HIGHEST_TIER_ONLY without stacking lower gift tiers', () => {
    const tiers = DEFAULT_WINGS_CHRISTMAS_PRESET.tiers;

    const belowMin = resolveCounterGiftTier(tiers, 1_900_000, 'EXISTING_PACKAGE');
    assert.equal(belowMin.matched, false);
    assert.equal(belowMin.matchedThreshold, 0);
    assert.equal(belowMin.buddyTicketCount, 0);

    // 5.5M matches 5M tier only (not 2M + 3M + 4M + 5M)
    const existing55 = resolveCounterGiftTier(tiers, 5_500_000, 'EXISTING_PACKAGE');
    assert.equal(existing55.matched, true);
    assert.equal(existing55.matchedThreshold, 5_000_000);
    assert.equal(existing55.giftCardTier, 'Thương Gia');
    assert.equal(existing55.buddyTicketCount, 1);
    assert.equal(existing55.voucherLabel, 'Yeppeum 390K');

    // Exact boundary 10M for walk-in
    const walkIn10 = resolveCounterGiftTier(tiers, 10_000_000, 'WALK_IN_NEW_PACKAGE');
    assert.equal(walkIn10.matched, true);
    assert.equal(walkIn10.matchedThreshold, 10_000_000);
    assert.equal(walkIn10.giftCardTier, 'Hạng Nhất');
    assert.equal(walkIn10.buddyTicketCount, 2);
    assert.equal(walkIn10.voucherLabel, 'Yeppeum 550K');
  });

  it('validates unique positive payment thresholds and required group labels', () => {
    assert.deepEqual(validateCounterGiftTiers(DEFAULT_WINGS_CHRISTMAS_PRESET.tiers), []);

    const errors = validateCounterGiftTiers([
      {
        tierOrder: 1,
        thresholdAmount: 2_000_000,
        existingPackageGiftLabel: 'Gift A',
        existingBuddyTicketCount: 0,
        walkInGiftLabel: '',
        walkInBuddyTicketCount: 0,
      },
      {
        tierOrder: 2,
        thresholdAmount: 2_000_000,
        existingPackageGiftLabel: 'Gift B',
        existingBuddyTicketCount: 0,
        walkInGiftLabel: 'Gift C',
        walkInBuddyTicketCount: 0,
      },
    ]);
    assert.equal(errors.length, 2);
  });

  it('computes safe target completion percentage', () => {
    assert.equal(computeTargetCompletionPct(325_000_000, 1_300_000_000), 25);
    assert.equal(computeTargetCompletionPct(100_000, 0), 0);
  });

  it('locks /api/cc/campaigns endpoints to __ADMIN_ONLY_DEFAULT__', () => {
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cc/campaigns'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cc/campaigns/report'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cc/campaigns/12/logs'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/kpi/cc-campaigns'), ['__ADMIN_ONLY_DEFAULT__']);
  });
});
