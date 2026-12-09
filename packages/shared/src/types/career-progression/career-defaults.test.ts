import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCvlHourlyWageDeltaPerHour,
  DEFAULT_CAREER_PROGRESSION_CONFIG,
  resolveStaffCareerHourlyWage,
} from './career-defaults.js';

describe('resolveStaffCareerHourlyWage & calculateCvlHourlyWageDeltaPerHour', () => {
  it('applies HânEmBé (47510) CVL (29,500) and CVLL (31,500) overrides even when config omits overrides', () => {
    assert.equal(
      resolveStaffCareerHourlyWage({
        legacyStaffId: 47510,
        tier: 'CVL',
        config: { hourlyWage: 27_500 },
      }),
      29_500
    );
    assert.equal(
      resolveStaffCareerHourlyWage({
        legacyStaffId: 47510,
        tier: 'CVLL',
        config: { hourlyWage: 29_500 },
      }),
      31_500
    );

    const deltaCvl = calculateCvlHourlyWageDeltaPerHour({
      legacyStaffId: 47510,
      contractHourlyRate: 27_500,
      tier: 'CVL',
      config: DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCvPlus,
    });
    assert.deepEqual(deltaCvl, {
      baseHourlyRate: 27_500,
      targetHourlyRate: 29_500,
      wageDiffPerHour: 2_000,
    });

    const deltaCvll = calculateCvlHourlyWageDeltaPerHour({
      legacyStaffId: 47510,
      contractHourlyRate: 27_500,
      tier: 'CVLL',
      config: DEFAULT_CAREER_PROGRESSION_CONFIG.cvPlusToCvPlusPlus,
    });
    assert.deepEqual(deltaCvll, {
      baseHourlyRate: 27_500,
      targetHourlyRate: 31_500,
      wageDiffPerHour: 4_000,
    });
  });

  it('keeps standard 27,500 ceiling for other CVL staff and 0 delta for non-override 27,500 staff', () => {
    const standardDelta = calculateCvlHourlyWageDeltaPerHour({
      legacyStaffId: 45515,
      contractHourlyRate: 25_500,
      tier: 'CVL',
      config: DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCvPlus,
    });
    assert.deepEqual(standardDelta, {
      baseHourlyRate: 25_500,
      targetHourlyRate: 27_500,
      wageDiffPerHour: 2_000,
    });

    const nonOverride27500 = calculateCvlHourlyWageDeltaPerHour({
      legacyStaffId: 99_999,
      contractHourlyRate: 27_500,
      tier: 'CVL',
      config: DEFAULT_CAREER_PROGRESSION_CONFIG.cvToCvPlus,
    });
    assert.deepEqual(nonOverride27500, {
      baseHourlyRate: 27_500,
      targetHourlyRate: 27_500,
      wageDiffPerHour: 0,
    });
  });

  it('prefers explicit DB config overrides over defaults', () => {
    assert.equal(
      resolveStaffCareerHourlyWage({
        legacyStaffId: 47510,
        tier: 'CVL',
        config: {
          hourlyWage: 27_500,
          hourlyWageOverrides: { '47510': 30_000 },
        },
      }),
      30_000
    );
  });
});
