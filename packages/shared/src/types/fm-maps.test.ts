import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canClaimFmMapsReview,
  canManageFmMapsAdmin,
  canReviewFmMapsAsCs,
  computeFmMapsScore,
  evaluateDarkCloudSla,
  isCvRookieForMonth,
  normalizeGoogleReviewerKey,
  resolveFmMapsAttribution,
} from './fm-maps.js';

describe('fm-maps shared domain helpers', () => {
  it('normalizes Google reviewer names consistently for 30-day deduplication', () => {
    assert.equal(normalizeGoogleReviewerKey('  Nguyễn Thị   Ánh Tuyết! '), 'nguyen thi anh tuyet');
    assert.equal(normalizeGoogleReviewerKey('Đặng Minh-Thư'), 'dang minh thu');
  });

  it('exempts rookies within 45 days at month-end and caps at 2 payroll periods', () => {
    assert.equal(isCvRookieForMonth('2026-11-20', '2026-12', 45), true);
    assert.equal(isCvRookieForMonth('2026-10-01', '2026-12', 45), false);
    assert.equal(isCvRookieForMonth('2026-10-31', '2026-12', 45), false);
    assert.equal(isCvRookieForMonth('2026-11-01', '2026-11', 45), true);
  });

  it('routes 5-star attribution to consulting FM first, then CV group FM', () => {
    const groups = [
      { fmLegacyStaffId: 101, fmName: 'FM Lan', memberLegacyStaffIds: [201, 202] },
      { fmLegacyStaffId: 102, fmName: 'FM Mai', memberLegacyStaffIds: [203, 204] },
    ];

    const consultPriority = resolveFmMapsAttribution({
      kind: 'FIVE_STAR',
      ccInStaffId: 101,
      technicianStaffId: 203,
      rosterGroups: groups,
    });
    assert.equal(consultPriority.attributedFmStaffId, 101);
    assert.equal(consultPriority.attributionReason, 'FM_CONSULTATION');

    const groupFallback = resolveFmMapsAttribution({
      kind: 'FIVE_STAR',
      ccInStaffId: 999, // CC or CVL not an FM
      technicianStaffId: 204,
      rosterGroups: groups,
    });
    assert.equal(groupFallback.attributedFmStaffId, 102);
    assert.equal(groupFallback.attributionReason, 'CV_GROUP_OWNER');
  });

  it('routes Dark Cloud (1-3 star) by root cause', () => {
    const groups = [
      { fmLegacyStaffId: 101, fmName: 'FM Lan', memberLegacyStaffIds: [201] },
      { fmLegacyStaffId: 102, fmName: 'FM Mai', memberLegacyStaffIds: [203] },
    ];

    const techFault = resolveFmMapsAttribution({
      kind: 'DARK_CLOUD',
      rootCause: 'TECH',
      ccInStaffId: 101,
      technicianStaffId: 203,
      rosterGroups: groups,
    });
    assert.equal(techFault.attributedFmStaffId, 102);
    assert.equal(techFault.attributionReason, 'ROOT_CAUSE_TECH');

    const consultFault = resolveFmMapsAttribution({
      kind: 'DARK_CLOUD',
      rootCause: 'CONSULTATION',
      ccInStaffId: 101,
      technicianStaffId: 203,
      rosterGroups: groups,
    });
    assert.equal(consultFault.attributedFmStaffId, 101);
    assert.equal(consultFault.attributionReason, 'ROOT_CAUSE_CONSULT');
  });

  it('pauses Dark Cloud SLA clock upon FM submission and resumes if rejected', () => {
    const reviewedAt = '2026-12-01T08:00:00.000Z';
    const submittedAt = '2026-12-01T20:00:00.000Z'; // 12h
    const nowAfter50h = Date.parse('2026-12-03T10:00:00.000Z');

    const paused = evaluateDarkCloudSla({
      reviewedAtIso: reviewedAt,
      resolutionStatus: 'PENDING_CS_REVIEW',
      resolutionSubmittedAtIso: submittedAt,
      status: 'VERIFIED',
      nowMs: nowAfter50h,
    });
    assert.equal(paused.elapsedHours, 12);
    assert.equal(paused.slaTier, 'ON_TIME');
    assert.equal(paused.penaltyVnd, 0);

    const rejectedResumed = evaluateDarkCloudSla({
      reviewedAtIso: reviewedAt,
      resolutionStatus: 'REJECTED',
      resolutionSubmittedAtIso: submittedAt,
      status: 'VERIFIED',
      nowMs: nowAfter50h,
    });
    assert.equal(rejectedResumed.elapsedHours, 50);
    assert.equal(rejectedResumed.slaTier, 'LATE_OVER_48');
    assert.equal(rejectedResumed.shieldLost, true);
    assert.equal(rejectedResumed.wheelLocked, true);
  });

  it('computes independent FM scoreboards with Mây Đen caps and Cầu Vồng redemption', () => {
    const clean = computeFmMapsScore({
      matureCvs: 7,
      verified5StarCount: 28,
      darkCloudCount: 0,
      rainbowCount: 0,
      late24To48Count: 0,
      lateOver48Count: 0,
    });
    assert.deepEqual(clean.targets, [0, 14, 21, 28]);
    assert.equal(clean.effectiveStar, 3);
    assert.equal(clean.estimatedBonusVnd, 1_200_000);

    const cappedByOneCloud = computeFmMapsScore({
      matureCvs: 7,
      verified5StarCount: 28,
      darkCloudCount: 1,
      rainbowCount: 0,
      late24To48Count: 1,
      lateOver48Count: 0,
    });
    assert.equal(cappedByOneCloud.maxStarCap, 2);
    assert.equal(cappedByOneCloud.effectiveStar, 2);
    assert.equal(cappedByOneCloud.estimatedBonusVnd, 800_000);
    assert.equal(cappedByOneCloud.latePenaltyVnd, 200_000);

    const redeemedByRainbow = computeFmMapsScore({
      matureCvs: 7,
      verified5StarCount: 28,
      darkCloudCount: 1,
      rainbowCount: 1,
      late24To48Count: 0,
      lateOver48Count: 0,
    });
    assert.equal(redeemedByRainbow.netDarkClouds, 0);
    assert.equal(redeemedByRainbow.maxStarCap, 3);
    assert.equal(redeemedByRainbow.effectiveStar, 3);
  });

  it('enforces Zero-Trust RBAC helpers', () => {
    assert.equal(canManageFmMapsAdmin('admin'), true);
    assert.equal(canManageFmMapsAdmin('cs'), false);
    assert.equal(canReviewFmMapsAsCs('cs'), true);
    assert.equal(canReviewFmMapsAsCs('fm'), false);
    assert.equal(canClaimFmMapsReview('cvl', false), true);
    assert.equal(canClaimFmMapsReview('cv', false), false);
    assert.equal(canClaimFmMapsReview('cv', true), true);
  });
});
