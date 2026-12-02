import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_FM_FLOOR_FARM_CONFIG,
  FM_SHOP_FUND_SPECS,
  canAccessFmMapsCockpit,
  canClaimFmMapsReview,
  canManageFmMapsAdmin,
  canReviewFmMapsAsCs,
  resolveFmMapsAttribution,
  type FmMapsClaimableOrderItem,
  type FmMapsIosOrderContext,
  type FmMapsOverviewResponse,
  type FmMapsPeriodLock,
  type FmMapsReviewRecord,
  type FmMapsRosterGroup,
  type FmMapsStoreConfig,
  type SaveFmMapsRosterRequest,
  type SaveFmMapsStoreConfigRequest,
  type SyncFmMapsExternalReviewsRequest,
  type ToggleFmMapsPeriodLockRequest,
} from '@mos-lab/shared';
import { getCareerConfig } from '../career/career-service/career-config.service.js';
import {
  FmMapsError,
  isActorInAnyActiveFmRoster,
  resolveActorLegacyStaffId,
  resolveBranchByStoreId,
  resolveBranchCode,
  type FmMapsActor,
} from './fm-maps.guards.js';
import {
  buildScoreboardsForBranch,
  mapDbReviewToDto,
  normalizeMonthKey,
  normalizePeriodLockDto,
} from './fm-maps.scoreboards.js';
import {
  getOrDefaultStoreConfig,
  listBranchStaffCandidates,
  loadBranchRosterGroups,
  lookupLegacyOrderById,
  searchLegacyOrdersForBranch,
} from './fm-maps.store.js';
import { GbpOAuthSyncAdapter, reconcileExternalReviews } from './fm-maps.sync-adapter.js';
import { getGbpOAuthPublicStatus, resolveValidGbpAccessToken, stripGbpResourceId } from './fm-maps.gbp-oauth.js';

export { FmMapsError, type FmMapsActor } from './fm-maps.guards.js';
export {
  buildGbpOAuthStartUrl,
  disconnectGbpOAuth,
  handleGbpOAuthCallback,
  listGbpAccountsAndLocations,
  saveGbpOAuthConfig,
} from './fm-maps.gbp-oauth.js';
export {
  claimFiveStarReview,
  logDarkCloudReview,
  markSpamExempt,
  matchOrganicReview,
  redeemRainbow,
  submitDarkCloudResolution,
  verifyFmMapsReview,
} from './fm-maps.reviews.service.js';

export async function getFmMapsOverview(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  params: { branch?: string; monthKey?: string },
  apiOrigin?: string
): Promise<FmMapsOverviewResponse> {
  const branch = resolveBranchCode(params.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const monthKey = normalizeMonthKey(params.monthKey);

  const [
    careerCfg,
    storeConfig,
    periodLockRow,
    rosterGroups,
    rawReviews,
    staffCandidates,
    actorLegacyStaffId,
    gbpOAuthStatus,
  ] = await Promise.all([
    getCareerConfig(fastify),
    getOrDefaultStoreConfig(fastify, branch),
    fastify.prisma.crm.crmFmMapsPeriodLock.findUnique({
      where: { branchCode_monthKey: { branchCode: branch, monthKey } },
    }),
    loadBranchRosterGroups(fastify, branch, monthKey),
    fastify.prisma.crm.crmFmGoogleMapsReview.findMany({
      where: {
        branchCode: branch,
        OR: [{ monthKey }, { rainbowAppliedMonthKey: monthKey }],
      },
      orderBy: [{ reviewedAt: 'desc' }, { id: 'desc' }],
    }),
    listBranchStaffCandidates(fastify, spec.storeId, monthKey),
    resolveActorLegacyStaffId(fastify, actor.id),
    getGbpOAuthPublicStatus(fastify, apiOrigin),
  ]);

  const fmConfig = { ...DEFAULT_FM_FLOOR_FARM_CONFIG, ...(careerCfg.fmFloorFarm || {}) };
  const isInFmRoster = Boolean(
    actorLegacyStaffId && rosterGroups.some((g) => g.fmLegacyStaffId === actorLegacyStaffId)
  );
  if (!canAccessFmMapsCockpit(actor.role, isInFmRoster)) {
    throw new FmMapsError('Tài khoản chưa được cấp quyền truy cập Module Google Maps FM.', 403);
  }

  const reviews = rawReviews.map((r) => mapDbReviewToDto(r, fmConfig.mapsWormLate24hPenalty));
  const scoreboards = buildScoreboardsForBranch({ monthKey, rosterGroups, reviews, fmConfig });
  const adapter = new GbpOAuthSyncAdapter();

  return {
    branch,
    storeId: spec.storeId,
    monthKey,
    storeConfig,
    periodLock: normalizePeriodLockDto(branch, monthKey, periodLockRow),
    rosterGroups,
    scoreboards,
    branchSummary: {
      verified5StarCount: reviews.filter(
        (r) => r.monthKey === monthKey && r.kind === 'FIVE_STAR' && r.status === 'VERIFIED'
      ).length,
      pending5StarCount: reviews.filter(
        (r) => r.monthKey === monthKey && r.kind === 'FIVE_STAR' && r.status === 'PENDING_VERIFY'
      ).length,
      unmatchedOrganicCount: reviews.filter((r) => r.monthKey === monthKey && r.status === 'UNMATCHED_ORGANIC').length,
      darkCloudCount: reviews.filter(
        (r) =>
          r.monthKey === monthKey && r.kind === 'DARK_CLOUD' && r.status !== 'SPAM_EXEMPT' && r.status !== 'REJECTED'
      ).length,
      rainbowCount: reviews.filter((r) => r.isRainbowRedeemed && (r.rainbowAppliedMonthKey || r.monthKey) === monthKey)
        .length,
      spamExemptCount: reviews.filter((r) => r.monthKey === monthKey && r.status === 'SPAM_EXEMPT').length,
    },
    reviews,
    staffCandidates,
    permissions: {
      canAdminConfigure: canManageFmMapsAdmin(actor.role),
      canVerifyAsCs: canReviewFmMapsAsCs(actor.role),
      canClaimOrResolve: canClaimFmMapsReview(actor.role, isInFmRoster),
      canSpamExempt: canManageFmMapsAdmin(actor.role),
      canLockPeriod: canManageFmMapsAdmin(actor.role),
      isInFmRoster,
      actorFmStaffId: isInFmRoster ? actorLegacyStaffId : null,
    },
    gbpConfigured: adapter.isConfigured(storeConfig, gbpOAuthStatus.connected),
    gbpOAuthStatus,
  };
}

export async function getIosOrderMapsContext(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  orderId: number
): Promise<FmMapsIosOrderContext> {
  const actorLegacyId = await resolveActorLegacyStaffId(fastify, actor.id);
  const inAnyRoster = await isActorInAnyActiveFmRoster(fastify, actorLegacyId);
  if (!canClaimFmMapsReview(actor.role, inAnyRoster)) {
    throw new FmMapsError('Không có quyền xem thông tin Google Maps đơn hàng.', 403);
  }
  const order = await lookupLegacyOrderById(fastify, orderId);
  if (!order) {
    throw new FmMapsError(`Không tìm thấy đơn hàng #${orderId}.`, 404);
  }
  const branch = resolveBranchByStoreId(order.storeId);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const monthKey = normalizeMonthKey(order.completedAt ? order.completedAt.slice(0, 7) : undefined);

  const [storeConfig, rosterGroups, existingClaim] = await Promise.all([
    getOrDefaultStoreConfig(fastify, branch),
    loadBranchRosterGroups(fastify, branch, monthKey),
    fastify.prisma.crm.crmFmGoogleMapsReview.findFirst({
      where: { orderId, status: { not: 'REJECTED' } },
      orderBy: { id: 'desc' },
    }),
  ]);

  const attr = resolveFmMapsAttribution({
    kind: 'FIVE_STAR',
    ccInStaffId: order.ccInStaffId,
    ccOutStaffId: order.ccOutStaffId,
    technicianStaffId: order.technicianStaffId,
    rosterGroups: rosterGroups.map((g) => ({
      fmLegacyStaffId: g.fmLegacyStaffId,
      fmName: g.fmName,
      memberLegacyStaffIds: g.members.map((m) => m.legacyStaffId),
    })),
  });

  const eligible =
    order.orderState.toLowerCase() === 'completed' ||
    order.orderState.toLowerCase() === 'servicing' ||
    Boolean(order.completedAt);

  return {
    orderId,
    branchCode: branch,
    storeName: spec.storeName,
    eligible,
    ineligibleReason: eligible ? null : 'Đơn hàng chưa ở trạng thái hợp lệ để ghi nhận review.',
    googleReviewUrl: storeConfig.googleReviewUrl,
    attributedFmStaffId: attr.attributedFmStaffId,
    attributedFmName: attr.attributedFmName,
    attributionReason: attr.attributionReason,
    existingClaim: existingClaim
      ? {
          id: existingClaim.id,
          reviewerName: existingClaim.reviewerName,
          status: existingClaim.status as FmMapsReviewRecord['status'],
          createdAt: existingClaim.createdAt.toISOString(),
        }
      : null,
  };
}

export async function saveStoreMapsConfig(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: SaveFmMapsStoreConfigRequest
): Promise<FmMapsStoreConfig> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được cấu hình Google Maps chi nhánh.', 403);
  }
  const branch = resolveBranchCode(payload.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const reviewUrl = String(payload.googleReviewUrl || '').trim();
  if (!reviewUrl) {
    throw new FmMapsError('Vui lòng nhập link Google Review cho chi nhánh.', 400);
  }

  const normalizedAccountId = stripGbpResourceId(payload.gbpAccountId, 'accounts') || null;
  const normalizedLocationId = stripGbpResourceId(payload.gbpLocationId, 'locations') || null;

  await fastify.prisma.crm.crmFmMapsStoreConfig.upsert({
    where: { branchCode: branch },
    update: {
      googlePlaceId: payload.googlePlaceId?.trim() || null,
      googleReviewUrl: reviewUrl,
      gbpAccountId: normalizedAccountId,
      gbpLocationId: normalizedLocationId,
      autoSyncEnabled: Boolean(payload.autoSyncEnabled),
      updatedBy: actor.name,
    },
    create: {
      branchCode: branch,
      storeId: spec.storeId,
      googlePlaceId: payload.googlePlaceId?.trim() || null,
      googleReviewUrl: reviewUrl,
      gbpAccountId: normalizedAccountId,
      gbpLocationId: normalizedLocationId,
      autoSyncEnabled: Boolean(payload.autoSyncEnabled),
      updatedBy: actor.name,
    },
  });

  return getOrDefaultStoreConfig(fastify, branch);
}

export async function saveFmMapsRoster(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: SaveFmMapsRosterRequest
): Promise<FmMapsRosterGroup[]> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được phân nhóm CV cho FM.', 403);
  }
  const branch = resolveBranchCode(payload.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const groupsInput = Array.isArray(payload.groups) ? payload.groups : [];
  const candidates = await listBranchStaffCandidates(fastify, spec.storeId, normalizeMonthKey());
  const candidateMap = new Map(candidates.map((c) => [c.legacyStaffId, c]));

  await fastify.prisma.crm.$transaction(async (tx) => {
    const existingGroups = await tx.crmFmGroup.findMany({ where: { branchCode: branch } });
    const keepFmIds = new Set(groupsInput.map((g) => Number(g.fmLegacyStaffId)));

    for (const old of existingGroups) {
      if (!keepFmIds.has(old.fmLegacyStaffId)) {
        await tx.crmFmGroup.update({ where: { id: old.id }, data: { isActive: false } });
      }
    }

    for (let idx = 0; idx < groupsInput.length; idx++) {
      const g = groupsInput[idx];
      const fmId = Number(g.fmLegacyStaffId);
      if (!fmId) continue;

      const upserted = await tx.crmFmGroup.upsert({
        where: { storeId_fmLegacyStaffId: { storeId: spec.storeId, fmLegacyStaffId: fmId } },
        update: {
          fmName: String(g.fmName || candidateMap.get(fmId)?.displayName || `FM #${fmId}`),
          groupName: String(g.groupName || `Nhóm ${g.fmName || fmId}`),
          sortOrder: g.sortOrder ?? idx + 1,
          isActive: true,
        },
        create: {
          branchCode: branch,
          storeId: spec.storeId,
          fmLegacyStaffId: fmId,
          fmName: String(g.fmName || candidateMap.get(fmId)?.displayName || `FM #${fmId}`),
          groupName: String(g.groupName || `Nhóm ${g.fmName || fmId}`),
          sortOrder: g.sortOrder ?? idx + 1,
          isActive: true,
        },
      });

      await tx.crmFmGroupMember.deleteMany({ where: { groupId: upserted.id } });
      const uniqueMembers = Array.from(new Set((g.memberLegacyStaffIds || []).map(Number).filter((id) => id > 0)));
      if (uniqueMembers.length > 0) {
        await tx.crmFmGroupMember.createMany({
          data: uniqueMembers.map((memberId) => {
            const info = candidateMap.get(memberId);
            return {
              groupId: upserted.id,
              legacyStaffId: memberId,
              staffName: info?.displayName || `CV #${memberId}`,
              staffRole: info?.role || 'CV',
              isActive: true,
            };
          }),
        });
      }
    }
  });

  return loadBranchRosterGroups(fastify, branch, normalizeMonthKey());
}

export async function togglePeriodLock(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: ToggleFmMapsPeriodLockRequest
): Promise<FmMapsPeriodLock> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được khóa hoặc mở sổ kỳ Google Maps FM.', 403);
  }
  const branch = resolveBranchCode(payload.branch);
  const monthKey = normalizeMonthKey(payload.monthKey);
  const status = payload.status === 'LOCKED' ? 'LOCKED' : 'OPEN';

  const saved = await fastify.prisma.crm.crmFmMapsPeriodLock.upsert({
    where: { branchCode_monthKey: { branchCode: branch, monthKey } },
    update: {
      status,
      lockedByName: actor.name,
      lockedAt: status === 'LOCKED' ? new Date() : null,
      note: payload.note?.trim() || null,
    },
    create: {
      branchCode: branch,
      monthKey,
      status,
      lockedByName: actor.name,
      lockedAt: status === 'LOCKED' ? new Date() : null,
      note: payload.note?.trim() || null,
    },
  });

  return normalizePeriodLockDto(branch, monthKey, saved);
}

export async function searchClaimableOrders(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  params: { branch?: string; query?: string }
): Promise<FmMapsClaimableOrderItem[]> {
  const actorLegacyId = await resolveActorLegacyStaffId(fastify, actor.id);
  const inAnyRoster = await isActorInAnyActiveFmRoster(fastify, actorLegacyId);
  if (!canClaimFmMapsReview(actor.role, inAnyRoster)) {
    throw new FmMapsError('Không có quyền tra cứu đơn hàng để ghép review.', 403);
  }
  const branch = resolveBranchCode(params.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  return searchLegacyOrdersForBranch(fastify, spec.storeId, params.query || '', 14);
}

export async function triggerSyncOrImport(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: SyncFmMapsExternalReviewsRequest
) {
  if (!canReviewFmMapsAsCs(actor.role)) {
    throw new FmMapsError('Chỉ CS / HR / Admin mới được đồng bộ hoặc import review từ Google Maps.', 403);
  }
  const branch = resolveBranchCode(payload.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const storeConfig = await getOrDefaultStoreConfig(fastify, branch);

  if (payload.mode === 'BATCH_IMPORT') {
    const stats = await reconcileExternalReviews(
      fastify,
      actor,
      spec.storeId,
      branch,
      payload.items || [],
      'CS_MANUAL'
    );
    return { configured: true, message: 'Đã đối soát batch import review Google Maps.', ...stats };
  }

  const tokenInfo = await resolveValidGbpAccessToken(fastify);
  const adapter = new GbpOAuthSyncAdapter();
  const fetched = await adapter.fetchReviews(storeConfig, tokenInfo.token);
  const stats = fetched.reviews.length
    ? await reconcileExternalReviews(fastify, actor, spec.storeId, branch, fetched.reviews, 'GBP_SYNC')
    : { createdCount: 0, matchedClaimsCount: 0, rainbowConvertedCount: 0, skippedCount: 0 };

  await fastify.prisma.crm.crmFmMapsStoreConfig.upsert({
    where: { branchCode: branch },
    update: { lastSyncedAt: new Date(), lastSyncMessage: fetched.message },
    create: {
      branchCode: branch,
      storeId: spec.storeId,
      googleReviewUrl: storeConfig.googleReviewUrl,
      lastSyncedAt: new Date(),
      lastSyncMessage: fetched.message,
      updatedBy: actor.name,
    },
  });

  return { configured: fetched.configured, message: fetched.message, ...stats };
}
