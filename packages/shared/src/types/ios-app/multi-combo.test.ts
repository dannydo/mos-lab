import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMultiComboTierBonus,
  countSelectedComboUnits,
  expandSelectedCombosToUnits,
  formatSelectedCombosSummary,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  sumSelectedCombosPrice,
} from './multi-combo.js';

describe('Multi-combo shared helpers & combined CVL/CVLL bonus', () => {
  it('normalizes legacy single selectedCombo alongside selectedCombos array', () => {
    const legacy = normalizeSelectedUpperCombos({
      selectedCombo: {
        id: 'FlawlessMink:4_tặng_1:770',
        name: 'Mink 770',
        price: 2_600_000,
        bonus: 100_000,
        sessions: 5,
      },
    });
    assert.equal(legacy.length, 1);
    assert.equal(legacy[0]?.quantity, 1);

    const multi = normalizeSelectedUpperCombos({
      selectedCombos: [
        { id: 'FlawlessMink:4_tặng_1:770', name: 'Mink 770', price: 2_600_000, quantity: 2, bonus: 0, sessions: 5 },
        { id: 'Classic_1D:4_tặng_1:100', name: 'Classic 1D', price: 1_500_000, quantity: 1, bonus: 0, sessions: 5 },
      ],
    });
    assert.equal(multi.length, 2);
    assert.equal(countSelectedComboUnits(multi), 3);
    assert.equal(sumSelectedCombosPrice(multi), 6_700_000);
    assert.equal(formatSelectedCombosSummary(multi), 'Mink 770 ×2 + Classic 1D');
    assert.equal(expandSelectedCombosToUnits(multi).length, 3);
  });

  it('normalizes under combos and calculates combined CVL/CVLL bonus ONCE across all upper + under combos', () => {
    const upper = normalizeSelectedUpperCombos({
      selectedCombos: [
        { id: 'A', name: 'Gói A', price: 2_304_400, quantity: 2, bonus: 0, sessions: 5 },
        { id: 'B', name: 'Gói B', price: 1_500_000, quantity: 1, bonus: 0, sessions: 4 },
      ],
    });
    const under = normalizeSelectedUnderCombos({
      selectedUnderCombos: [{ id: 'U1', name: 'Mi Dưới', price: 1_684_800, quantity: 1, bonus: 0, sessions: 5 }],
    });

    // Total = 2,304,400 * 2 + 1,500,000 + 1,684,800 = 7,793,600 (7M-<8M bracket -> 350,000đ)
    const bonus = calculateMultiComboTierBonus(upper, under);
    assert.equal(bonus.combinedPrice, 7_793_600);
    assert.equal(bonus.upperComboCount, 3);
    assert.equal(bonus.underComboCount, 1);
    assert.equal(bonus.totalComboCount, 4);
    assert.equal(bonus.totalBonus, 350_000);
    assert.equal(bonus.upperBonus, 350_000);
    assert.equal(bonus.underBonus, 0);
  });
});
