import { describe, it, expect } from 'vitest';
import {
  getWingsComboCategory,
  getLashFamilyInfo,
  matchComboCategoryAndVolumeFromBooking,
  getComboPackagesForCategoryAndVolume,
  calculateComboRedemptionAccounting,
} from '@mos-lab/shared';

describe('Wings Combo Catalog Refactoring - Classic 1D, Volume 2D/3D, Mink 𝓜', () => {
  it('correctly provides Classic 1D category and family info', () => {
    const cat = getWingsComboCategory('Classic_1D');
    expect(cat.name).toBe('Classic 1D');
    expect(cat.theme).toBe('blue');

    const family = getLashFamilyInfo('Classic_1D');
    expect(family.familyKey).toBe('Classic');
    expect(family.siblings).toHaveLength(1);
    expect(family.siblings[0].shortLabel).toBe('1D');
  });

  it('correctly provides Volume 2D and 3D categories and family info', () => {
    const cat2D = getWingsComboCategory('Volume_2D');
    expect(cat2D.name).toBe('Volume 2D');
    expect(cat2D.theme).toBe('teal');

    const cat3D = getWingsComboCategory('Volume_3D');
    expect(cat3D.name).toBe('Volume 3D');
    expect(cat3D.theme).toBe('teal');

    const family2D = getLashFamilyInfo('Volume_2D');
    expect(family2D.familyKey).toBe('Volume');
    expect(family2D.siblings).toHaveLength(2);
    expect(family2D.siblings[0].shortLabel).toBe('2D');
    expect(family2D.siblings[1].shortLabel).toBe('3D');
  });

  it('correctly isolates Flawless Mink 𝓜 as a distinct 100% real mink fur luxury family', () => {
    const catMink = getWingsComboCategory('FlawlessMink');
    expect(catMink.name).toContain('Flawless Mink');

    const familyMink = getLashFamilyInfo('FlawlessMink');
    expect(familyMink.familyKey).toBe('Mink');
    expect(familyMink.siblings).toHaveLength(1);
    expect(familyMink.siblings[0].shortLabel).toBe('Mink 𝓜');
  });

  it('matches Classic vs Volume vs Mink correctly from booking details', () => {
    const classicMatch = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Classic 1D Tự Nhiên',
      volume: '1D',
    });
    expect(classicMatch.categoryId).toBe('Classic_1D');

    const volumeMatch = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Volume 3D Dày Đậm',
      volume: '3D',
    });
    expect(volumeMatch.categoryId).toBe('Volume_3D');

    const minkMatch = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Flawless Mink Cao Cấp',
    });
    expect(minkMatch.categoryId).toBe('FlawlessMink');

    const explicitClassicOverridesFallbackService = matchComboCategoryAndVolumeFromBooking({
      material: 'New Classic 1D',
      volume: '1D',
      count: '70 sợi',
      serviceName: 'New Flawless Mink 770',
      servicePrice: 770000,
    });
    expect(explicitClassicOverridesFallbackService.categoryId).toBe('Classic_1D');
    expect(explicitClassicOverridesFallbackService.volume).toBe(440);
  });

  it('generates combo packages with VIP 20 for all categories', () => {
    const classicPkgs = getComboPackagesForCategoryAndVolume({
      categoryId: 'Classic_1D',
      volume: 550,
      includeVvipPass: true,
    });
    expect(classicPkgs.some((p) => p.packageKind === 'vvip_pass')).toBe(true);

    const volumePkgs = getComboPackagesForCategoryAndVolume({
      categoryId: 'Volume_2D',
      volume: 660,
      includeVvipPass: true,
    });
    expect(volumePkgs.some((p) => p.packageKind === 'vvip_pass')).toBe(true);
  });

  it('matches Hyperlight 550 and Ultralight 550 sibling tiers without defaulting to 770', () => {
    const hyper550 = matchComboCategoryAndVolumeFromBooking({
      serviceName: '❖ Hyperlight 550 10+6',
      comboName: '❖ Hyperlight 550 10+6',
      serviceKey: 'hyperlight-550',
    });
    expect(hyper550.categoryId).toBe('HyperLight_3X');
    expect(hyper550.volume).toBe(550);

    const ultra550 = matchComboCategoryAndVolumeFromBooking({
      serviceName: '❖ Ultralight 550 4+1',
      comboName: '❖ Ultralight 550 4+1',
    });
    expect(ultra550.categoryId).toBe('UltraLight_3D');
    expect(ultra550.volume).toBe(550);

    const conv = calculateComboRedemptionAccounting({
      comboName: '❖ Hyperlight 550 10+6',
      baseCategoryId: hyper550.categoryId,
      baseVolume: hyper550.volume,
      targetCategoryId: hyper550.categoryId,
      targetVolume: hyper550.volume,
      requestedServiceType: 'Normal',
      daysSinceLastVisit: 50,
      paidNewRemaining: 0,
      paidRefillRemaining: 8,
      bonusNewRemaining: 0,
      bonusRefillRemaining: 0,
    });
    expect(conv.deductedBucket).toBe('CONVERTED_REFILL_TO_NEW');
    expect(conv.typeConversionSurcharge).toBe(210000);
  });

  it('preserves Retain slot when respectRequestedServiceType is true even past 25 days', () => {
    const retainKept = calculateComboRedemptionAccounting({
      comboName: '❖ Classic 1D 550',
      baseCategoryId: 'Classic_1D',
      baseVolume: 550,
      requestedServiceType: 'Retain',
      respectRequestedServiceType: true,
      daysSinceLastVisit: 40,
      paidNewRemaining: 3,
      paidRefillRemaining: 7,
      bonusNewRemaining: 0,
      bonusRefillRemaining: 0,
    });
    expect(retainKept.deductedBucket).toBe('PAID_REFILL');
    expect(retainKept.typeConversionSurcharge).toBe(0);
    expect(retainKept.totalCustomerPayToday).toBe(0);
  });

  it('matches Dặm Classic 1D 390K (110 sợi) and Dặm Classic 1D 390K to Classic_1D 660 (110 sợi), never 390 (60 sợi)', () => {
    const withCountInName = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Dặm Classic 1D 390K (110 sợi)',
      servicePrice: 390000,
      serviceType: 'Retain',
    });
    expect(withCountInName.categoryId).toBe('Classic_1D');
    expect(withCountInName.volume).toBe(660);
    expect(withCountInName.volumeMeta.countPerEye).toBe(110);

    const withoutCountInName = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Dặm Classic 1D 390K',
      servicePrice: 390000,
      serviceType: 'Retain',
    });
    expect(withoutCountInName.categoryId).toBe('Classic_1D');
    expect(withoutCountInName.volume).toBe(660);

    // Existing Classic 390 combo retains its 390 (60 sợi) identity
    const existingClassic390Combo = matchComboCategoryAndVolumeFromBooking({
      serviceName: '❖ Classic 390 4+1',
      comboName: '❖ Classic 390 4+1',
      serviceKey: 'new-classic-390',
      serviceType: 'Retain',
    });
    expect(existingClassic390Combo.categoryId).toBe('Classic_1D');
    expect(existingClassic390Combo.volume).toBe(390);
    expect(existingClassic390Combo.volumeMeta.countPerEye).toBe(60);
  });

  it('matches Classic 1D refill 390K (Classic 660 Refill) to 660 (110 sợi) instead of 390 (60 sợi)', () => {
    const classic660Refill = matchComboCategoryAndVolumeFromBooking({
      serviceName: 'Dặm Classic 1D',
      servicePrice: 390000,
    });
    expect(classic660Refill.categoryId).toBe('Classic_1D');
    expect(classic660Refill.volume).toBe(660);
    expect(classic660Refill.volumeMeta.countPerEye).toBe(110);
  });
});
