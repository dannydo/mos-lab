import {
  computeFmMapsScore,
  evaluateDarkCloudSla,
  type FmBranchCode,
  type FmFloorFarmConfig,
  type FmMapsAttributionReason,
  type FmMapsFmScoreboard,
  type FmMapsPeriodLock,
  type FmMapsResolutionStatus,
  type FmMapsReviewKind,
  type FmMapsReviewRecord,
  type FmMapsReviewSource,
  type FmMapsReviewStatus,
  type FmMapsRootCause,
  type FmMapsRosterGroup,
  type SafeAny,
} from '@mos-lab/shared';
import { parseAuditLogJson } from './fm-maps.store.js';

export function mapDbReviewToDto(row: SafeAny, late24hPenaltyVnd: number, nowMs = Date.now()): FmMapsReviewRecord {
  const kind = row.kind as FmMapsReviewKind;
  const status = row.status as FmMapsReviewStatus;
  const resolutionStatus = (row.resolutionStatus as FmMapsResolutionStatus | null) || null;
  const reviewedAtIso = row.reviewedAt instanceof Date ? row.reviewedAt.toISOString() : String(row.reviewedAt);
  const resSubmittedIso =
    row.resolutionSubmittedAt instanceof Date
      ? row.resolutionSubmittedAt.toISOString()
      : row.resolutionSubmittedAt
        ? String(row.resolutionSubmittedAt)
        : null;

  const sla =
    kind === 'DARK_CLOUD'
      ? evaluateDarkCloudSla({
          reviewedAtIso,
          resolutionStatus,
          resolutionSubmittedAtIso: resSubmittedIso,
          status,
          late24hPenaltyVnd,
          nowMs,
        })
      : { elapsedHours: null, slaTier: null, penaltyVnd: 0, shieldLost: false, wheelLocked: false };

  return {
    id: Number(row.id),
    branchCode: row.branchCode as FmBranchCode,
    storeId: Number(row.storeId),
    monthKey: String(row.monthKey),
    orderId: row.orderId != null ? Number(row.orderId) : null,
    customerId: row.customerId != null ? Number(row.customerId) : null,
    customerName: row.customerName || null,
    rating: Number(row.rating),
    kind,
    status,
    source: row.source as FmMapsReviewSource,
    reviewerName: String(row.reviewerName),
    reviewerKeyNormalized: String(row.reviewerKeyNormalized),
    reviewText: row.reviewText || null,
    proofImageUrl: row.proofImageUrl || null,
    reviewExternalUrl: row.reviewExternalUrl || null,
    externalReviewId: row.externalReviewId || null,
    reviewedAt: reviewedAtIso,
    orderCompletedAt:
      row.orderCompletedAt instanceof Date ? row.orderCompletedAt.toISOString() : row.orderCompletedAt || null,
    organicExpiresAt:
      row.organicExpiresAt instanceof Date ? row.organicExpiresAt.toISOString() : row.organicExpiresAt || null,
    attributedFmStaffId: row.attributedFmStaffId != null ? Number(row.attributedFmStaffId) : null,
    attributedFmName: row.attributedFmName || null,
    attributionReason: (row.attributionReason || 'UNASSIGNED') as FmMapsAttributionReason,
    consultantStaffId: row.consultantStaffId != null ? Number(row.consultantStaffId) : null,
    technicianStaffId: row.technicianStaffId != null ? Number(row.technicianStaffId) : null,
    rootCause: (row.rootCause as FmMapsRootCause | null) || null,
    resolutionStatus,
    resolutionNote: row.resolutionNote || null,
    publicReplyUrl: row.publicReplyUrl || null,
    resolutionSubmittedAt: resSubmittedIso,
    resolutionVerifiedBy: row.resolutionVerifiedBy || null,
    resolutionVerifiedAt:
      row.resolutionVerifiedAt instanceof Date
        ? row.resolutionVerifiedAt.toISOString()
        : row.resolutionVerifiedAt || null,
    slaElapsedHours: sla.elapsedHours,
    slaTier: sla.slaTier,
    slaPenaltyVnd: sla.penaltyVnd,
    slaShieldLost: sla.shieldLost,
    isRainbowRedeemed: Boolean(row.isRainbowRedeemed),
    rainbowRedeemedAt:
      row.rainbowRedeemedAt instanceof Date ? row.rainbowRedeemedAt.toISOString() : row.rainbowRedeemedAt || null,
    rainbowAppliedMonthKey: row.rainbowAppliedMonthKey || null,
    spamExemptReason: row.spamExemptReason || null,
    spamExemptBy: row.spamExemptBy || null,
    claimedByStaffId: row.claimedByStaffId != null ? Number(row.claimedByStaffId) : null,
    claimedByName: row.claimedByName || null,
    verifiedByName: row.verifiedByName || null,
    verifiedAt: row.verifiedAt instanceof Date ? row.verifiedAt.toISOString() : row.verifiedAt || null,
    rejectedReason: row.rejectedReason || null,
    auditLog: parseAuditLogJson(row.auditLogJson),
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function buildScoreboardsForBranch(params: {
  monthKey: string;
  rosterGroups: FmMapsRosterGroup[];
  reviews: FmMapsReviewRecord[];
  fmConfig: FmFloorFarmConfig;
}): FmMapsFmScoreboard[] {
  const { monthKey, rosterGroups, reviews, fmConfig } = params;

  return rosterGroups.map((group) => {
    const fmReviews = reviews.filter((r) => r.attributedFmStaffId === group.fmLegacyStaffId);

    const verified5StarCount = fmReviews.filter(
      (r) => r.monthKey === monthKey && r.kind === 'FIVE_STAR' && r.status === 'VERIFIED'
    ).length;
    const pending5StarCount = fmReviews.filter(
      (r) => r.monthKey === monthKey && r.kind === 'FIVE_STAR' && r.status === 'PENDING_VERIFY'
    ).length;
    const fourStarCount = fmReviews.filter(
      (r) => r.monthKey === monthKey && r.kind === 'FOUR_STAR' && r.status !== 'REJECTED' && r.status !== 'SPAM_EXEMPT'
    ).length;

    const darkCloudsInMonth = fmReviews.filter(
      (r) => r.monthKey === monthKey && r.kind === 'DARK_CLOUD' && r.status !== 'SPAM_EXEMPT' && r.status !== 'REJECTED'
    );
    const darkCloudCount = darkCloudsInMonth.length;

    // Cầu Vồng applies to this month if its appliedMonthKey matches monthKey
    const rainbowCount = fmReviews.filter(
      (r) =>
        r.isRainbowRedeemed &&
        r.status !== 'SPAM_EXEMPT' &&
        r.status !== 'REJECTED' &&
        (r.rainbowAppliedMonthKey || r.monthKey) === monthKey
    ).length;

    const openDarkCloudCount = darkCloudsInMonth.filter(
      (r) => !r.isRainbowRedeemed && (r.resolutionStatus === 'OPEN' || r.resolutionStatus === 'REJECTED')
    ).length;
    const pendingCsReviewCount = darkCloudsInMonth.filter(
      (r) => !r.isRainbowRedeemed && r.resolutionStatus === 'PENDING_CS_REVIEW'
    ).length;

    const late24To48Count = darkCloudsInMonth.filter((r) => r.slaTier === 'LATE_24_48').length;
    const lateOver48Count = darkCloudsInMonth.filter((r) => r.slaTier === 'LATE_OVER_48').length;

    const score = computeFmMapsScore({
      matureCvs: group.matureCvs,
      verified5StarCount,
      darkCloudCount,
      rainbowCount,
      late24To48Count,
      lateOver48Count,
      reviewsPerCv1Star: fmConfig.gmaps1StarReviewsPerCv,
      reviewsPerCv2Star: fmConfig.gmaps2StarReviewsPerCv,
      reviewsPerCv3Star: fmConfig.gmaps3StarReviewsPerCv,
      bonus1StarVnd: fmConfig.gmaps1StarBonus,
      bonus2StarVnd: fmConfig.gmaps2StarBonus,
      bonus3StarVnd: fmConfig.gmaps3StarBonus,
      twoCloudsMaxStar: Math.min(2, Math.max(0, fmConfig.gmapsTwoWormsMaxStar)) as 0 | 1 | 2,
      zeroBonusThreshold: fmConfig.gmapsZeroBonusWormsThreshold,
      allowRainbowRedemption: fmConfig.gmapsAllowButterflyRedemption,
      late24hPenaltyVnd: fmConfig.mapsWormLate24hPenalty,
    });

    return {
      fmStaffId: group.fmLegacyStaffId,
      fmName: group.fmName,
      groupId: group.id,
      groupName: group.groupName,
      totalCvs: group.totalCvs,
      rookieCvs: group.rookieCvs,
      matureCvs: group.matureCvs,
      targets: score.targets,
      verified5StarCount,
      pending5StarCount,
      fourStarCount,
      darkCloudCount,
      rainbowCount,
      netDarkClouds: score.netDarkClouds,
      maxStarCap: score.maxStarCap,
      rawStarFromReviews: score.rawStarFromReviews,
      effectiveStar: score.effectiveStar,
      estimatedBonusVnd: score.estimatedBonusVnd,
      openDarkCloudCount,
      pendingCsReviewCount,
      late24To48Count,
      lateOver48Count,
      latePenaltyVnd: score.latePenaltyVnd,
      shieldsLostFromMaps: score.shieldsLostFromMaps,
      wheelLocked: score.wheelLocked,
    };
  });
}

export function normalizeMonthKey(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (/^\d{4}-\d{2}$/.test(trimmed)) return trimmed;
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return vnNow.toISOString().slice(0, 7);
}

export function normalizePeriodLockDto(
  branchCode: FmBranchCode,
  monthKey: string,
  row: SafeAny | null | undefined
): FmMapsPeriodLock {
  return {
    branchCode,
    monthKey,
    status: row?.status === 'LOCKED' ? 'LOCKED' : 'OPEN',
    lockedByName: row?.lockedByName || null,
    lockedAt: row?.lockedAt instanceof Date ? row.lockedAt.toISOString() : row?.lockedAt || null,
    note: row?.note || null,
  };
}
