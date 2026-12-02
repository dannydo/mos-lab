import { isAdminOrSuperAdminRole } from './auth.js';
import type { FmBranchCode } from './fm-quests.js';

export type FmMapsReviewKind = 'FIVE_STAR' | 'FOUR_STAR' | 'DARK_CLOUD';
export type FmMapsReviewStatus = 'PENDING_VERIFY' | 'VERIFIED' | 'UNMATCHED_ORGANIC' | 'REJECTED' | 'SPAM_EXEMPT';
export type FmMapsReviewSource = 'IOS_CLAIM' | 'CAREER_CLAIM' | 'CS_MANUAL' | 'GBP_SYNC';
export type FmMapsRootCause = 'CONSULTATION' | 'TECH' | 'GENERAL';
export type FmMapsResolutionStatus = 'OPEN' | 'PENDING_CS_REVIEW' | 'RESOLVED' | 'REJECTED';
export type FmMapsSlaTier = 'ON_TIME' | 'LATE_24_48' | 'LATE_OVER_48';
export type FmMapsAttributionReason =
  'FM_CONSULTATION' | 'CV_GROUP_OWNER' | 'ROOT_CAUSE_CONSULT' | 'ROOT_CAUSE_TECH' | 'MANUAL_OVERRIDE' | 'UNASSIGNED';

export interface FmMapsStoreConfig {
  branchCode: FmBranchCode;
  storeId: number;
  storeName: string;
  googlePlaceId: string | null;
  googleReviewUrl: string;
  gbpAccountId: string | null;
  gbpLocationId: string | null;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
  lastSyncMessage: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface FmMapsRosterMember {
  id: number;
  groupId: number;
  legacyStaffId: number;
  staffName: string;
  staffRole: string;
  startDate: string | null;
  isRookie45Days: boolean;
  isActive: boolean;
}

export interface FmMapsRosterGroup {
  id: number;
  branchCode: FmBranchCode;
  storeId: number;
  fmLegacyStaffId: number;
  fmName: string;
  groupName: string;
  sortOrder: number;
  isActive: boolean;
  members: FmMapsRosterMember[];
  totalCvs: number;
  rookieCvs: number;
  matureCvs: number;
}

export interface FmMapsAuditEntry {
  at: string;
  actorId: number;
  actorName: string;
  action: string;
  note?: string | null;
}

export interface FmMapsReviewRecord {
  id: number;
  branchCode: FmBranchCode;
  storeId: number;
  monthKey: string;
  orderId: number | null;
  customerId: number | null;
  customerName: string | null;
  rating: number;
  kind: FmMapsReviewKind;
  status: FmMapsReviewStatus;
  source: FmMapsReviewSource;
  reviewerName: string;
  reviewerKeyNormalized: string;
  reviewText: string | null;
  proofImageUrl: string | null;
  reviewExternalUrl: string | null;
  externalReviewId: string | null;
  reviewedAt: string;
  orderCompletedAt: string | null;
  organicExpiresAt: string | null;
  attributedFmStaffId: number | null;
  attributedFmName: string | null;
  attributionReason: FmMapsAttributionReason;
  consultantStaffId: number | null;
  technicianStaffId: number | null;
  rootCause: FmMapsRootCause | null;
  resolutionStatus: FmMapsResolutionStatus | null;
  resolutionNote: string | null;
  publicReplyUrl: string | null;
  resolutionSubmittedAt: string | null;
  resolutionVerifiedBy: string | null;
  resolutionVerifiedAt: string | null;
  slaElapsedHours: number | null;
  slaTier: FmMapsSlaTier | null;
  slaPenaltyVnd: number;
  slaShieldLost: boolean;
  isRainbowRedeemed: boolean;
  rainbowRedeemedAt: string | null;
  rainbowAppliedMonthKey: string | null;
  spamExemptReason: string | null;
  spamExemptBy: string | null;
  claimedByStaffId: number | null;
  claimedByName: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectedReason: string | null;
  auditLog: FmMapsAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface FmMapsPeriodLock {
  branchCode: FmBranchCode;
  monthKey: string;
  status: 'OPEN' | 'LOCKED';
  lockedByName: string | null;
  lockedAt: string | null;
  note: string | null;
}

export interface FmMapsFmScoreboard {
  fmStaffId: number;
  fmName: string;
  groupId: number;
  groupName: string;
  totalCvs: number;
  rookieCvs: number;
  matureCvs: number;
  targets: readonly [number, number, number, number];
  verified5StarCount: number;
  pending5StarCount: number;
  fourStarCount: number;
  darkCloudCount: number;
  rainbowCount: number;
  netDarkClouds: number;
  maxStarCap: 0 | 1 | 2 | 3;
  rawStarFromReviews: 0 | 1 | 2 | 3;
  effectiveStar: 0 | 1 | 2 | 3;
  estimatedBonusVnd: number;
  openDarkCloudCount: number;
  pendingCsReviewCount: number;
  late24To48Count: number;
  lateOver48Count: number;
  latePenaltyVnd: number;
  shieldsLostFromMaps: number;
  wheelLocked: boolean;
}

export interface FmMapsStaffCandidate {
  legacyStaffId: number;
  displayName: string;
  role: string;
  startDate: string | null;
  isRookie45Days: boolean;
}

export interface FmMapsClaimableOrderItem {
  orderId: number;
  customerId: number;
  customerName: string;
  completedAt: string;
  ccInStaffId: number | null;
  ccOutStaffId: number | null;
  technicianStaffId: number | null;
  technicianName: string | null;
  alreadyClaimed: boolean;
}

export interface FmMapsOverviewResponse {
  branch: FmBranchCode;
  storeId: number;
  monthKey: string;
  storeConfig: FmMapsStoreConfig;
  periodLock: FmMapsPeriodLock;
  rosterGroups: FmMapsRosterGroup[];
  scoreboards: FmMapsFmScoreboard[];
  branchSummary: {
    verified5StarCount: number;
    pending5StarCount: number;
    unmatchedOrganicCount: number;
    darkCloudCount: number;
    rainbowCount: number;
    spamExemptCount: number;
  };
  reviews: FmMapsReviewRecord[];
  staffCandidates: FmMapsStaffCandidate[];
  permissions: {
    canAdminConfigure: boolean;
    canVerifyAsCs: boolean;
    canClaimOrResolve: boolean;
    canSpamExempt: boolean;
    canLockPeriod: boolean;
    isInFmRoster: boolean;
    actorFmStaffId: number | null;
  };
  gbpConfigured: boolean;
  gbpOAuthStatus?: FmMapsGbpOAuthStatus;
}

export interface FmMapsGbpOAuthStatus {
  hasClientCredentials: boolean;
  clientId: string | null;
  clientIdMasked: string | null;
  connected: boolean;
  connectedEmail: string | null;
  connectedAt: string | null;
  connectedBy: string | null;
  hasRefreshToken: boolean;
  tokenSource: 'OAUTH_DB' | 'ENV_REFRESH' | 'ENV_ACCESS' | 'NONE';
  redirectUri: string;
}

export interface SaveFmMapsGbpOAuthConfigRequest {
  clientId: string;
  clientSecret?: string;
}

export interface FmMapsGbpLocationCandidate {
  accountId: string;
  accountName: string;
  locationId: string;
  locationTitle: string;
  storeCode: string | null;
  placeId: string | null;
  newReviewUri: string | null;
  address: string | null;
}

export interface FmMapsIosOrderContext {
  orderId: number;
  branchCode: FmBranchCode;
  storeName: string;
  eligible: boolean;
  ineligibleReason: string | null;
  googleReviewUrl: string;
  attributedFmStaffId: number | null;
  attributedFmName: string | null;
  attributionReason: FmMapsAttributionReason;
  existingClaim: {
    id: number;
    reviewerName: string;
    status: FmMapsReviewStatus;
    createdAt: string;
  } | null;
}

export interface SaveFmMapsStoreConfigRequest {
  branch: FmBranchCode;
  googlePlaceId?: string | null;
  googleReviewUrl: string;
  gbpAccountId?: string | null;
  gbpLocationId?: string | null;
  autoSyncEnabled: boolean;
}

export interface SaveFmMapsRosterRequest {
  branch: FmBranchCode;
  groups: Array<{
    id?: number;
    fmLegacyStaffId: number;
    fmName: string;
    groupName: string;
    sortOrder?: number;
    memberLegacyStaffIds: number[];
  }>;
}

export interface ClaimFmMapsReviewRequest {
  branch?: FmBranchCode;
  orderId: number;
  source: 'IOS_CLAIM' | 'CAREER_CLAIM';
  reviewerName: string;
  reviewText?: string | null;
  proofImageUrl?: string | null;
  reviewExternalUrl?: string | null;
  reviewedAt?: string | null;
}

export interface LogDarkCloudReviewRequest {
  branch: FmBranchCode;
  monthKey?: string;
  orderId?: number | null;
  rating: 1 | 2 | 3;
  reviewerName: string;
  reviewText?: string | null;
  reviewExternalUrl?: string | null;
  externalReviewId?: string | null;
  reviewedAt: string;
  rootCause: FmMapsRootCause;
  attributedFmStaffId?: number | null;
}

export interface MatchOrganicReviewRequest {
  orderId: number;
}

export interface SubmitDarkCloudResolutionRequest {
  resolutionNote: string;
  publicReplyUrl: string;
  proofImageUrl?: string | null;
}

export interface VerifyFmMapsReviewRequest {
  target: 'REVIEW_CLAIM' | 'DARK_CLOUD_RESOLUTION';
  decision: 'APPROVE' | 'REJECT';
  note?: string | null;
  attributedFmStaffId?: number | null;
}

export interface RedeemRainbowRequest {
  note?: string | null;
  redeemedAt?: string | null;
}

export interface MarkSpamExemptRequest {
  reason: string;
}

export interface ToggleFmMapsPeriodLockRequest {
  branch: FmBranchCode;
  monthKey: string;
  status: 'OPEN' | 'LOCKED';
  note?: string | null;
}

export interface SyncFmMapsExternalReviewsRequest {
  branch: FmBranchCode;
  mode: 'GBP_API' | 'BATCH_IMPORT';
  items?: Array<{
    externalReviewId: string;
    reviewerName: string;
    rating: 1 | 2 | 3 | 4 | 5;
    reviewText?: string | null;
    reviewedAt: string;
    reviewExternalUrl?: string | null;
    rootCause?: FmMapsRootCause;
  }>;
}

export const FM_MAPS_REVIEW_VALID_DAYS = 7;
export const FM_MAPS_REVIEWER_COOLDOWN_DAYS = 30;
export const FM_MAPS_SLA_FREE_HOURS = 24;
export const FM_MAPS_SLA_SEVERE_HOURS = 48;

export function normalizeGoogleReviewerKey(name: string): string {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function resolveMonthEndUtcMs(monthKey: string): number {
  const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) {
    const now = new Date();
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59);
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  return Date.UTC(year, month, 0, 23, 59, 59);
}

/**
 * Exempts newly onboarded CVs within `graceDays` (default 45 days) as of month-end,
 * strictly capped at 2 calendar payroll months (never spilling into month 3).
 */
export function isCvRookieForMonth(startDateIso: string | null | undefined, monthKey: string, graceDays = 45): boolean {
  if (!startDateIso) return false;
  const startMs = Date.parse(startDateIso);
  if (!Number.isFinite(startMs)) return false;

  const monthMatch = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
  if (!monthMatch) return false;

  const targetYear = Number(monthMatch[1]);
  const targetMonth = Number(monthMatch[2]);
  const startDate = new Date(startMs);
  const startYear = startDate.getUTCFullYear();
  const startMonth = startDate.getUTCMonth() + 1;
  const monthSpan = (targetYear - startYear) * 12 + (targetMonth - startMonth) + 1;
  if (monthSpan < 1 || monthSpan > 2) return false;

  const monthEndMs = resolveMonthEndUtcMs(monthKey);
  if (startMs > monthEndMs) return false;
  const ageDays = (monthEndMs - startMs) / (24 * 60 * 60 * 1000);
  return ageDays <= graceDays;
}

export interface FmMapsAttributionInput {
  kind: FmMapsReviewKind;
  rootCause?: FmMapsRootCause | null;
  ccInStaffId?: number | null;
  ccOutStaffId?: number | null;
  technicianStaffId?: number | null;
  rosterGroups: Array<{
    fmLegacyStaffId: number;
    fmName: string;
    memberLegacyStaffIds: number[];
  }>;
}

export interface FmMapsAttributionOutput {
  attributedFmStaffId: number | null;
  attributedFmName: string | null;
  attributionReason: FmMapsAttributionReason;
}

export function resolveFmMapsAttribution(input: FmMapsAttributionInput): FmMapsAttributionOutput {
  const fmById = new Map(input.rosterGroups.map((g) => [g.fmLegacyStaffId, g]));
  const fmByMember = new Map<number, { fmLegacyStaffId: number; fmName: string }>();
  for (const group of input.rosterGroups) {
    fmByMember.set(group.fmLegacyStaffId, group);
    for (const memberId of group.memberLegacyStaffIds) {
      if (!fmByMember.has(memberId)) {
        fmByMember.set(memberId, group);
      }
    }
  }

  const consultFm =
    (input.ccOutStaffId && fmById.get(input.ccOutStaffId)) ||
    (input.ccInStaffId && fmById.get(input.ccInStaffId)) ||
    null;
  const techFm = (input.technicianStaffId && fmByMember.get(input.technicianStaffId)) || null;

  if (input.kind === 'DARK_CLOUD') {
    if (input.rootCause === 'CONSULTATION' && consultFm) {
      return {
        attributedFmStaffId: consultFm.fmLegacyStaffId,
        attributedFmName: consultFm.fmName,
        attributionReason: 'ROOT_CAUSE_CONSULT',
      };
    }
    if (input.rootCause === 'TECH' && techFm) {
      return {
        attributedFmStaffId: techFm.fmLegacyStaffId,
        attributedFmName: techFm.fmName,
        attributionReason: 'ROOT_CAUSE_TECH',
      };
    }
    if (consultFm) {
      return {
        attributedFmStaffId: consultFm.fmLegacyStaffId,
        attributedFmName: consultFm.fmName,
        attributionReason: 'ROOT_CAUSE_CONSULT',
      };
    }
    if (techFm) {
      return {
        attributedFmStaffId: techFm.fmLegacyStaffId,
        attributedFmName: techFm.fmName,
        attributionReason: 'ROOT_CAUSE_TECH',
      };
    }
    return { attributedFmStaffId: null, attributedFmName: null, attributionReason: 'UNASSIGNED' };
  }

  if (consultFm) {
    return {
      attributedFmStaffId: consultFm.fmLegacyStaffId,
      attributedFmName: consultFm.fmName,
      attributionReason: 'FM_CONSULTATION',
    };
  }
  if (techFm) {
    return {
      attributedFmStaffId: techFm.fmLegacyStaffId,
      attributedFmName: techFm.fmName,
      attributionReason: 'CV_GROUP_OWNER',
    };
  }
  return { attributedFmStaffId: null, attributedFmName: null, attributionReason: 'UNASSIGNED' };
}

export function evaluateDarkCloudSla(params: {
  reviewedAtIso: string;
  resolutionStatus: FmMapsResolutionStatus | null;
  resolutionSubmittedAtIso?: string | null;
  status: FmMapsReviewStatus;
  late24hPenaltyVnd?: number;
  nowMs?: number;
}): {
  elapsedHours: number;
  slaTier: FmMapsSlaTier;
  penaltyVnd: number;
  shieldLost: boolean;
  wheelLocked: boolean;
} {
  if (params.status === 'SPAM_EXEMPT' || params.status === 'REJECTED') {
    return { elapsedHours: 0, slaTier: 'ON_TIME', penaltyVnd: 0, shieldLost: false, wheelLocked: false };
  }
  const startMs = Date.parse(params.reviewedAtIso);
  if (!Number.isFinite(startMs)) {
    return { elapsedHours: 0, slaTier: 'ON_TIME', penaltyVnd: 0, shieldLost: false, wheelLocked: false };
  }
  const clockPaused = params.resolutionStatus === 'PENDING_CS_REVIEW' || params.resolutionStatus === 'RESOLVED';
  const submittedMs = params.resolutionSubmittedAtIso ? Date.parse(params.resolutionSubmittedAtIso) : NaN;
  const endMs = clockPaused && Number.isFinite(submittedMs) ? submittedMs : (params.nowMs ?? Date.now());
  const elapsedHours = Math.max(0, Number(((endMs - startMs) / (60 * 60 * 1000)).toFixed(1)));
  const penalty24h = Math.max(0, Math.round(params.late24hPenaltyVnd ?? 200_000));

  if (elapsedHours > FM_MAPS_SLA_SEVERE_HOURS) {
    return {
      elapsedHours,
      slaTier: 'LATE_OVER_48',
      penaltyVnd: 0,
      shieldLost: true,
      wheelLocked: true,
    };
  }
  if (elapsedHours > FM_MAPS_SLA_FREE_HOURS) {
    return {
      elapsedHours,
      slaTier: 'LATE_24_48',
      penaltyVnd: penalty24h,
      shieldLost: false,
      wheelLocked: false,
    };
  }
  return { elapsedHours, slaTier: 'ON_TIME', penaltyVnd: 0, shieldLost: false, wheelLocked: false };
}

export function computeFmMapsScore(params: {
  matureCvs: number;
  verified5StarCount: number;
  darkCloudCount: number;
  rainbowCount: number;
  late24To48Count: number;
  lateOver48Count: number;
  reviewsPerCv1Star?: number;
  reviewsPerCv2Star?: number;
  reviewsPerCv3Star?: number;
  bonus1StarVnd?: number;
  bonus2StarVnd?: number;
  bonus3StarVnd?: number;
  twoCloudsMaxStar?: 0 | 1 | 2;
  zeroBonusThreshold?: number;
  allowRainbowRedemption?: boolean;
  late24hPenaltyVnd?: number;
}): {
  targets: readonly [number, number, number, number];
  netDarkClouds: number;
  maxStarCap: 0 | 1 | 2 | 3;
  rawStarFromReviews: 0 | 1 | 2 | 3;
  effectiveStar: 0 | 1 | 2 | 3;
  estimatedBonusVnd: number;
  latePenaltyVnd: number;
  shieldsLostFromMaps: number;
  wheelLocked: boolean;
} {
  const safeMatureCvs = Math.max(1, Math.round(params.matureCvs));
  const r1 = Math.max(1, Math.round(params.reviewsPerCv1Star ?? 2));
  const r2 = Math.max(r1, Math.round(params.reviewsPerCv2Star ?? 3));
  const r3 = Math.max(r2, Math.round(params.reviewsPerCv3Star ?? 4));
  const targets: readonly [number, number, number, number] = [
    0,
    safeMatureCvs * r1,
    safeMatureCvs * r2,
    safeMatureCvs * r3,
  ];

  const b1 = Math.max(0, Math.round(params.bonus1StarVnd ?? 400_000));
  const b2 = Math.max(0, Math.round(params.bonus2StarVnd ?? 800_000));
  const b3 = Math.max(0, Math.round(params.bonus3StarVnd ?? 1_200_000));
  const bonuses = [0, b1, b2, b3] as const;

  let rawStarFromReviews: 0 | 1 | 2 | 3 = 0;
  if (params.verified5StarCount >= targets[3]) rawStarFromReviews = 3;
  else if (params.verified5StarCount >= targets[2]) rawStarFromReviews = 2;
  else if (params.verified5StarCount >= targets[1]) rawStarFromReviews = 1;

  const allowRainbow = params.allowRainbowRedemption !== false;
  const effectiveRainbows = allowRainbow ? Math.max(0, params.rainbowCount) : 0;
  const darkClouds = Math.max(0, params.darkCloudCount);
  const netDarkClouds = Math.max(0, darkClouds - effectiveRainbows);
  const zeroThreshold = Math.max(2, Math.round(params.zeroBonusThreshold ?? 3));
  const twoCloudsCap = Math.min(2, Math.max(0, Math.round(params.twoCloudsMaxStar ?? 1))) as 0 | 1 | 2;

  let maxStarCap: 0 | 1 | 2 | 3 = 3;
  if (netDarkClouds >= zeroThreshold) maxStarCap = 0;
  else if (netDarkClouds === 2) maxStarCap = twoCloudsCap;
  else if (netDarkClouds === 1) maxStarCap = 2;

  const withRainbowBonus = Math.min(
    3,
    rawStarFromReviews + (allowRainbow && effectiveRainbows > 0 && darkClouds === 0 ? 1 : 0)
  ) as 0 | 1 | 2 | 3;
  const effectiveStar = Math.min(withRainbowBonus, maxStarCap) as 0 | 1 | 2 | 3;

  const late24 = Math.max(0, Math.round(params.late24To48Count));
  const late48 = Math.max(0, Math.round(params.lateOver48Count));
  const latePenaltyVnd = late24 * Math.max(0, Math.round(params.late24hPenaltyVnd ?? 200_000));
  const wheelLocked = netDarkClouds >= 2 || late48 > 0;

  return {
    targets,
    netDarkClouds,
    maxStarCap,
    rawStarFromReviews,
    effectiveStar,
    estimatedBonusVnd: bonuses[effectiveStar],
    latePenaltyVnd,
    shieldsLostFromMaps: late48,
    wheelLocked,
  };
}

function normalizedRole(role?: string | null): string {
  return String(role || '')
    .trim()
    .toLowerCase();
}

export function canManageFmMapsAdmin(role?: string | null): boolean {
  return isAdminOrSuperAdminRole(role);
}

export function canReviewFmMapsAsCs(role?: string | null): boolean {
  if (isAdminOrSuperAdminRole(role)) return true;
  const r = normalizedRole(role);
  return r === 'cs' || r === 'hr' || r === 'manager';
}

export function canAccessFmMapsCockpit(role?: string | null, isInRoster = false): boolean {
  if (canReviewFmMapsAsCs(role)) return true;
  if (isInRoster) return true;
  const r = normalizedRole(role);
  return ['fm', 'cho', 'boss', 'cvl', 'cvll', 'cv+', 'cv++', 'cv_plus', 'cv_plus_plus'].includes(r);
}

export function canClaimFmMapsReview(role?: string | null, isInRoster = false): boolean {
  if (canReviewFmMapsAsCs(role) || isInRoster) return true;
  const r = normalizedRole(role);
  return ['fm', 'cc', 'cvl', 'cvll', 'cv+', 'cv++', 'cv_plus', 'cv_plus_plus', 'cho', 'boss'].includes(r);
}
