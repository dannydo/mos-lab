import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_FM_FLOOR_FARM_CONFIG,
  FM_MAPS_REVIEW_VALID_DAYS,
  FM_SHOP_FUND_SPECS,
  canClaimFmMapsReview,
  canManageFmMapsAdmin,
  canReviewFmMapsAsCs,
  normalizeGoogleReviewerKey,
  resolveFmMapsAttribution,
  type ClaimFmMapsReviewRequest,
  type FmMapsReviewRecord,
  type LogDarkCloudReviewRequest,
  type MarkSpamExemptRequest,
  type MatchOrganicReviewRequest,
  type RedeemRainbowRequest,
  type SafeAny,
  type SubmitDarkCloudResolutionRequest,
  type VerifyFmMapsReviewRequest,
} from '@mos-lab/shared';
import {
  FmMapsError,
  ensurePeriodOpenOrThrow,
  resolveActorLegacyStaffId,
  resolveBranchByStoreId,
  resolveBranchCode,
  validateAntiFraudForOrder,
  type FmMapsActor,
} from './fm-maps.guards.js';
import { mapDbReviewToDto, normalizeMonthKey } from './fm-maps.scoreboards.js';
import { appendAuditEntry, loadBranchRosterGroups, lookupLegacyOrderById } from './fm-maps.store.js';
import { resolveMonthKeyFromDate } from './fm-maps.sync-adapter.js';

export async function claimFiveStarReview(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: ClaimFmMapsReviewRequest
): Promise<FmMapsReviewRecord> {
  const actorLegacyId = await resolveActorLegacyStaffId(fastify, actor.id);
  const order = await lookupLegacyOrderById(fastify, payload.orderId);
  if (!order) {
    throw new FmMapsError(`Không tìm thấy đơn hàng #${payload.orderId}.`, 404);
  }
  const branch = resolveBranchByStoreId(order.storeId);
  if (payload.branch && resolveBranchCode(payload.branch) !== branch) {
    throw new FmMapsError(`Đơn hàng #${order.orderId} thuộc chi nhánh khác (${branch.toUpperCase()}).`, 400);
  }

  const reviewedAt = payload.reviewedAt ? new Date(payload.reviewedAt) : new Date();
  if (Number.isNaN(reviewedAt.getTime())) {
    throw new FmMapsError('Thời điểm đánh giá không hợp lệ.', 400);
  }
  const monthKey = resolveMonthKeyFromDate(reviewedAt);

  const rosterGroups = await loadBranchRosterGroups(fastify, branch, monthKey);
  const isInRoster = Boolean(actorLegacyId && rosterGroups.some((g) => g.fmLegacyStaffId === actorLegacyId));
  if (!canClaimFmMapsReview(actor.role, isInRoster)) {
    throw new FmMapsError('Tài khoản không có quyền ghi nhận review 5★.', 403);
  }
  if (order.orderState.toLowerCase() !== 'completed') {
    throw new FmMapsError(`Đơn hàng #${order.orderId} chưa hoàn thành (trạng thái: ${order.orderState}).`, 400);
  }

  if (order.completedAt) {
    const completedMs = Date.parse(order.completedAt);
    const diffDays = (reviewedAt.getTime() - completedMs) / (24 * 60 * 60 * 1000);
    if (diffDays > FM_MAPS_REVIEW_VALID_DAYS || diffDays < -1) {
      throw new FmMapsError(
        `Review 5★ chỉ hợp lệ trong vòng ${FM_MAPS_REVIEW_VALID_DAYS} ngày kể từ khi đơn hoàn thành.`,
        400
      );
    }
  }

  const reviewerName = String(payload.reviewerName || '').trim();
  if (!reviewerName) {
    throw new FmMapsError('Vui lòng nhập tên tài khoản Google đã đăng review.', 400);
  }
  const reviewerKey = normalizeGoogleReviewerKey(reviewerName);
  await ensurePeriodOpenOrThrow(fastify, branch, monthKey);
  await validateAntiFraudForOrder(fastify, {
    storeId: order.storeId,
    orderId: order.orderId,
    reviewerKeyNormalized: reviewerKey,
    reviewedAt,
  });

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

  const created = await fastify.prisma.crm.crmFmGoogleMapsReview.create({
    data: {
      branchCode: branch,
      storeId: order.storeId,
      monthKey,
      orderId: order.orderId,
      customerId: order.customerId,
      customerName: order.customerName,
      rating: 5,
      kind: 'FIVE_STAR',
      status: 'PENDING_VERIFY',
      source: payload.source,
      reviewerName,
      reviewerKeyNormalized: reviewerKey || `reviewer-${Date.now()}`,
      reviewText: payload.reviewText?.trim() || null,
      proofImageUrl: payload.proofImageUrl?.trim() || null,
      reviewExternalUrl: payload.reviewExternalUrl?.trim() || null,
      reviewedAt,
      orderCompletedAt: order.completedAt ? new Date(order.completedAt) : null,
      attributedFmStaffId: attr.attributedFmStaffId,
      attributedFmName: attr.attributedFmName,
      attributionReason: attr.attributionReason,
      consultantStaffId: order.ccOutStaffId || order.ccInStaffId,
      technicianStaffId: order.technicianStaffId,
      claimedByStaffId: actor.id,
      claimedByName: actor.name,
      auditLogJson: appendAuditEntry(
        [],
        actor,
        `CLAIMED_${payload.source}`,
        `Gắn đơn #${order.orderId} -> ${attr.attributedFmName || 'Chưa gán FM'} (${attr.attributionReason})`
      ) as SafeAny,
    },
  });

  return mapDbReviewToDto(created, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function logDarkCloudReview(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: LogDarkCloudReviewRequest
): Promise<FmMapsReviewRecord> {
  if (!canReviewFmMapsAsCs(actor.role)) {
    throw new FmMapsError('Chỉ CS / HR / Admin mới được ghi nhận Mây Đen (1–3★).', 403);
  }
  const branch = resolveBranchCode(payload.branch);
  const spec = FM_SHOP_FUND_SPECS[branch];
  const rating = Number(payload.rating);
  if (![1, 2, 3].includes(rating)) {
    throw new FmMapsError('Mây Đen chỉ áp dụng cho review 1★, 2★ hoặc 3★.', 400);
  }
  const reviewedAt = new Date(payload.reviewedAt);
  if (Number.isNaN(reviewedAt.getTime())) {
    throw new FmMapsError('Thời điểm đánh giá Mây Đen không hợp lệ.', 400);
  }
  const monthKey = payload.monthKey ? normalizeMonthKey(payload.monthKey) : resolveMonthKeyFromDate(reviewedAt);
  await ensurePeriodOpenOrThrow(fastify, branch, monthKey);

  const reviewerName = String(payload.reviewerName || '').trim();
  if (!reviewerName) {
    throw new FmMapsError('Vui lòng nhập tên tài khoản Google của khách.', 400);
  }

  const rosterGroups = await loadBranchRosterGroups(fastify, branch, monthKey);
  const order = payload.orderId ? await lookupLegacyOrderById(fastify, payload.orderId) : null;
  if (order && order.storeId !== spec.storeId) {
    throw new FmMapsError(`Đơn #${order.orderId} không thuộc chi nhánh ${spec.storeName}.`, 400);
  }

  let attributedFmStaffId = payload.attributedFmStaffId ?? null;
  let attributedFmName = attributedFmStaffId
    ? rosterGroups.find((g) => g.fmLegacyStaffId === attributedFmStaffId)?.fmName || null
    : null;
  let attributionReason = attributedFmStaffId ? 'MANUAL_OVERRIDE' : 'UNASSIGNED';

  if (!attributedFmStaffId && order) {
    const attr = resolveFmMapsAttribution({
      kind: 'DARK_CLOUD',
      rootCause: payload.rootCause,
      ccInStaffId: order.ccInStaffId,
      ccOutStaffId: order.ccOutStaffId,
      technicianStaffId: order.technicianStaffId,
      rosterGroups: rosterGroups.map((g) => ({
        fmLegacyStaffId: g.fmLegacyStaffId,
        fmName: g.fmName,
        memberLegacyStaffIds: g.members.map((m) => m.legacyStaffId),
      })),
    });
    attributedFmStaffId = attr.attributedFmStaffId;
    attributedFmName = attr.attributedFmName;
    attributionReason = attr.attributionReason;
  }

  const created = await fastify.prisma.crm.crmFmGoogleMapsReview.create({
    data: {
      branchCode: branch,
      storeId: spec.storeId,
      monthKey,
      orderId: order?.orderId || null,
      customerId: order?.customerId || null,
      customerName: order?.customerName || null,
      rating,
      kind: 'DARK_CLOUD',
      status: 'VERIFIED',
      source: 'CS_MANUAL',
      reviewerName,
      reviewerKeyNormalized: normalizeGoogleReviewerKey(reviewerName) || `dc-${Date.now()}`,
      reviewText: payload.reviewText?.trim() || null,
      reviewExternalUrl: payload.reviewExternalUrl?.trim() || null,
      externalReviewId: payload.externalReviewId?.trim() || null,
      reviewedAt,
      orderCompletedAt: order?.completedAt ? new Date(order.completedAt) : null,
      attributedFmStaffId,
      attributedFmName,
      attributionReason,
      consultantStaffId: order ? order.ccOutStaffId || order.ccInStaffId : null,
      technicianStaffId: order?.technicianStaffId || null,
      rootCause: payload.rootCause,
      resolutionStatus: 'OPEN',
      claimedByStaffId: actor.id,
      claimedByName: actor.name,
      verifiedByName: actor.name,
      verifiedAt: new Date(),
      auditLogJson: appendAuditEntry(
        [],
        actor,
        'LOGGED_DARK_CLOUD',
        `${rating}★ (${payload.rootCause}) -> ${attributedFmName || 'Chưa gán FM'}`
      ) as SafeAny,
    },
  });

  return mapDbReviewToDto(created, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function matchOrganicReview(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  reviewId: number,
  payload: MatchOrganicReviewRequest
): Promise<FmMapsReviewRecord> {
  const row = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({ where: { id: reviewId } });
  if (!row) throw new FmMapsError('Không tìm thấy review.', 404);
  if (row.status !== 'UNMATCHED_ORGANIC') {
    throw new FmMapsError('Review này không nằm trong hàng đợi Chờ ghép đơn.', 400);
  }
  const branch = resolveBranchCode(row.branchCode);
  await ensurePeriodOpenOrThrow(fastify, branch, row.monthKey);

  const rosterGroups = await loadBranchRosterGroups(fastify, branch, row.monthKey);
  const actorLegacyId = await resolveActorLegacyStaffId(fastify, actor.id);
  const isInRoster = Boolean(actorLegacyId && rosterGroups.some((g) => g.fmLegacyStaffId === actorLegacyId));
  if (!canClaimFmMapsReview(actor.role, isInRoster)) {
    throw new FmMapsError('Không có quyền ghép đơn cho review organic.', 403);
  }

  if (row.organicExpiresAt && Date.now() > row.organicExpiresAt.getTime()) {
    throw new FmMapsError('Review đã quá hạn 7 ngày ghép đơn. Chỉ tính vào thống kê chung chi nhánh.', 400);
  }

  const order = await lookupLegacyOrderById(fastify, payload.orderId);
  if (!order || order.storeId !== row.storeId || order.orderState.toLowerCase() !== 'completed') {
    throw new FmMapsError('Đơn hàng không tồn tại, khác chi nhánh hoặc chưa Completed.', 400);
  }

  await validateAntiFraudForOrder(fastify, {
    storeId: row.storeId,
    orderId: order.orderId,
    reviewerKeyNormalized: row.reviewerKeyNormalized,
    reviewedAt: row.reviewedAt,
    excludeReviewId: row.id,
  });

  const attr = resolveFmMapsAttribution({
    kind: row.kind as FmMapsReviewRecord['kind'],
    rootCause: (row.rootCause as FmMapsReviewRecord['rootCause']) || 'GENERAL',
    ccInStaffId: order.ccInStaffId,
    ccOutStaffId: order.ccOutStaffId,
    technicianStaffId: order.technicianStaffId,
    rosterGroups: rosterGroups.map((g) => ({
      fmLegacyStaffId: g.fmLegacyStaffId,
      fmName: g.fmName,
      memberLegacyStaffIds: g.members.map((m) => m.legacyStaffId),
    })),
  });

  const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
    where: { id: row.id },
    data: {
      orderId: order.orderId,
      customerId: order.customerId,
      customerName: order.customerName,
      orderCompletedAt: order.completedAt ? new Date(order.completedAt) : null,
      status: 'VERIFIED',
      attributedFmStaffId: attr.attributedFmStaffId,
      attributedFmName: attr.attributedFmName,
      attributionReason: attr.attributionReason,
      consultantStaffId: order.ccOutStaffId || order.ccInStaffId,
      technicianStaffId: order.technicianStaffId,
      verifiedByName: actor.name,
      verifiedAt: new Date(),
      auditLogJson: appendAuditEntry(
        row.auditLogJson,
        actor,
        'MATCHED_ORGANIC_ORDER',
        `Ghép đơn #${order.orderId} -> ${attr.attributedFmName || 'Chưa gán FM'}`
      ) as SafeAny,
    },
  });

  return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function submitDarkCloudResolution(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  reviewId: number,
  payload: SubmitDarkCloudResolutionRequest
): Promise<FmMapsReviewRecord> {
  const row = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({ where: { id: reviewId } });
  if (!row) throw new FmMapsError('Không tìm thấy Mây Đen.', 404);
  if (row.kind !== 'DARK_CLOUD') throw new FmMapsError('Chỉ áp dụng cho Mây Đen (1–3★).', 400);

  const branch = resolveBranchCode(row.branchCode);
  await ensurePeriodOpenOrThrow(fastify, branch, row.monthKey);

  const rosterGroups = await loadBranchRosterGroups(fastify, branch, row.monthKey);
  const actorLegacyId = await resolveActorLegacyStaffId(fastify, actor.id);
  const isInRoster = Boolean(actorLegacyId && rosterGroups.some((g) => g.fmLegacyStaffId === actorLegacyId));
  if (!canReviewFmMapsAsCs(actor.role) && !isInRoster) {
    throw new FmMapsError('Chỉ FM hoặc CS/Admin mới được nộp minh chứng xử lý Mây Đen.', 403);
  }

  const note = String(payload.resolutionNote || '').trim();
  const replyUrl = String(payload.publicReplyUrl || '').trim();
  if (!note || !replyUrl) {
    throw new FmMapsError('Bắt buộc có cả ghi chú chăm sóc khách hàng VÀ link/minh chứng reply trên Maps.', 400);
  }

  const submittedAt = new Date();
  const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
    where: { id: row.id },
    data: {
      resolutionStatus: 'PENDING_CS_REVIEW',
      resolutionNote: note,
      publicReplyUrl: replyUrl,
      proofImageUrl: payload.proofImageUrl?.trim() || row.proofImageUrl,
      resolutionSubmittedAt: submittedAt,
      auditLogJson: appendAuditEntry(
        row.auditLogJson,
        actor,
        'SUBMITTED_DARK_CLOUD_RESOLUTION',
        `Tạm dừng đồng hồ SLA lúc ${submittedAt.toISOString()}`
      ) as SafeAny,
    },
  });

  return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function verifyFmMapsReview(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  reviewId: number,
  payload: VerifyFmMapsReviewRequest
): Promise<FmMapsReviewRecord> {
  if (!canReviewFmMapsAsCs(actor.role)) {
    throw new FmMapsError('Chỉ CS / HR / Admin mới có quyền duyệt minh chứng.', 403);
  }
  const row = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({ where: { id: reviewId } });
  if (!row) throw new FmMapsError('Không tìm thấy review.', 404);
  const branch = resolveBranchCode(row.branchCode);
  await ensurePeriodOpenOrThrow(fastify, branch, row.monthKey);

  const rosterGroups = await loadBranchRosterGroups(fastify, branch, row.monthKey);
  const overrideFm = payload.attributedFmStaffId
    ? rosterGroups.find((g) => g.fmLegacyStaffId === Number(payload.attributedFmStaffId))
    : null;

  if (payload.target === 'DARK_CLOUD_RESOLUTION') {
    const nextResStatus = payload.decision === 'APPROVE' ? 'RESOLVED' : 'REJECTED';
    const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
      where: { id: row.id },
      data: {
        resolutionStatus: nextResStatus,
        resolutionVerifiedBy: actor.name,
        resolutionVerifiedAt: new Date(),
        ...(overrideFm
          ? {
              attributedFmStaffId: overrideFm.fmLegacyStaffId,
              attributedFmName: overrideFm.fmName,
              attributionReason: 'MANUAL_OVERRIDE',
            }
          : {}),
        auditLogJson: appendAuditEntry(
          row.auditLogJson,
          actor,
          `CS_${payload.decision}_RESOLUTION`,
          payload.note || (nextResStatus === 'REJECTED' ? 'Mở lại đồng hồ SLA' : 'Đã xác nhận xử lý đạt chuẩn')
        ) as SafeAny,
      },
    });
    return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
  }

  const nextStatus = payload.decision === 'APPROVE' ? 'VERIFIED' : 'REJECTED';
  const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
    where: { id: row.id },
    data: {
      status: nextStatus,
      verifiedByName: actor.name,
      verifiedAt: new Date(),
      rejectedReason: payload.decision === 'REJECT' ? payload.note?.trim() || 'Không đạt đối soát' : null,
      ...(overrideFm
        ? {
            attributedFmStaffId: overrideFm.fmLegacyStaffId,
            attributedFmName: overrideFm.fmName,
            attributionReason: 'MANUAL_OVERRIDE',
          }
        : {}),
      auditLogJson: appendAuditEntry(row.auditLogJson, actor, `CS_${payload.decision}_CLAIM`, payload.note) as SafeAny,
    },
  });
  return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function redeemRainbow(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  reviewId: number,
  payload: RedeemRainbowRequest
): Promise<FmMapsReviewRecord> {
  if (!canReviewFmMapsAsCs(actor.role)) {
    throw new FmMapsError('Chỉ CS / HR / Admin mới có quyền xác nhận Cầu Vồng.', 403);
  }
  const row = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({ where: { id: reviewId } });
  if (!row) throw new FmMapsError('Không tìm thấy Mây Đen.', 404);
  if (row.kind !== 'DARK_CLOUD') throw new FmMapsError('Chỉ Mây Đen (1–3★) mới kích hoạt Cầu Vồng.', 400);

  const branch = resolveBranchCode(row.branchCode);
  const redeemedAt = payload.redeemedAt ? new Date(payload.redeemedAt) : new Date();
  const redemptionMonthKey = resolveMonthKeyFromDate(redeemedAt);

  const origLock = await fastify.prisma.crm.crmFmMapsPeriodLock.findUnique({
    where: { branchCode_monthKey: { branchCode: branch, monthKey: row.monthKey } },
  });
  const appliedMonthKey = origLock?.status === 'LOCKED' ? redemptionMonthKey : row.monthKey;
  await ensurePeriodOpenOrThrow(fastify, branch, appliedMonthKey);

  const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
    where: { id: row.id },
    data: {
      rating: 5,
      isRainbowRedeemed: true,
      rainbowRedeemedAt: redeemedAt,
      rainbowAppliedMonthKey: appliedMonthKey,
      resolutionStatus: 'RESOLVED',
      resolutionSubmittedAt: row.resolutionSubmittedAt || redeemedAt,
      resolutionVerifiedBy: actor.name,
      resolutionVerifiedAt: redeemedAt,
      auditLogJson: appendAuditEntry(
        row.auditLogJson,
        actor,
        'REDEEMED_RAINBOW',
        `Cầu Vồng áp dụng vào tháng ${appliedMonthKey}${payload.note ? ` · ${payload.note}` : ''}`
      ) as SafeAny,
    },
  });

  return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}

export async function markSpamExempt(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  reviewId: number,
  payload: MarkSpamExemptRequest
): Promise<FmMapsReviewRecord> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới có quyền Miễn trừ Spam / Đối thủ.', 403);
  }
  const reason = String(payload.reason || '').trim();
  if (!reason) {
    throw new FmMapsError('Bắt buộc ghi rõ lý do Miễn trừ Spam / Đối thủ.', 400);
  }
  const row = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({ where: { id: reviewId } });
  if (!row) throw new FmMapsError('Không tìm thấy review.', 404);
  const branch = resolveBranchCode(row.branchCode);
  await ensurePeriodOpenOrThrow(fastify, branch, row.monthKey);

  const updated = await fastify.prisma.crm.crmFmGoogleMapsReview.update({
    where: { id: row.id },
    data: {
      status: 'SPAM_EXEMPT',
      spamExemptReason: reason,
      spamExemptBy: actor.name,
      auditLogJson: appendAuditEntry(row.auditLogJson, actor, 'ADMIN_SPAM_EXEMPT', reason) as SafeAny,
    },
  });
  return mapDbReviewToDto(updated, DEFAULT_FM_FLOOR_FARM_CONFIG.mapsWormLate24hPenalty);
}
