import type { FastifyInstance } from 'fastify';
import {
  FM_MAPS_REVIEW_VALID_DAYS,
  normalizeGoogleReviewerKey,
  type FmBranchCode,
  type FmMapsRootCause,
  type FmMapsStoreConfig,
  type SafeAny,
} from '@mos-lab/shared';
import { appendAuditEntry } from './fm-maps.store.js';
import { stripGbpResourceId } from './fm-maps.gbp-oauth.js';

export interface ExternalGoogleReviewInput {
  externalReviewId: string;
  reviewerName: string;
  rating: 1 | 2 | 3 | 4 | 5;
  reviewText?: string | null;
  reviewedAt: string;
  reviewExternalUrl?: string | null;
  rootCause?: FmMapsRootCause;
}

export interface GoogleMapsSyncAdapter {
  readonly name: string;
  isConfigured(config: FmMapsStoreConfig, hasResolvedToken?: boolean): boolean;
  fetchReviews(
    config: FmMapsStoreConfig,
    resolvedToken?: string | null,
    since?: Date
  ): Promise<{ configured: boolean; message: string; reviews: ExternalGoogleReviewInput[] }>;
}

function mapStarRatingEnum(starRating: unknown): 1 | 2 | 3 | 4 | 5 {
  switch (String(starRating || '').toUpperCase()) {
    case 'FIVE':
    case '5':
      return 5;
    case 'FOUR':
    case '4':
      return 4;
    case 'THREE':
    case '3':
      return 3;
    case 'TWO':
    case '2':
      return 2;
    default:
      return 1;
  }
}

export class GbpOAuthSyncAdapter implements GoogleMapsSyncAdapter {
  readonly name = 'GBP_OAUTH_V4';

  isConfigured(config: FmMapsStoreConfig, hasResolvedToken = false): boolean {
    const token = hasResolvedToken || Boolean(process.env.GBP_ACCESS_TOKEN?.trim());
    const accountId = stripGbpResourceId(config.gbpAccountId, 'accounts');
    const locationId = stripGbpResourceId(config.gbpLocationId, 'locations');
    return Boolean(token && accountId && locationId);
  }

  async fetchReviews(
    config: FmMapsStoreConfig,
    resolvedToken?: string | null
  ): Promise<{ configured: boolean; message: string; reviews: ExternalGoogleReviewInput[] }> {
    const token = resolvedToken?.trim() || process.env.GBP_ACCESS_TOKEN?.trim();
    const accountId = stripGbpResourceId(config.gbpAccountId, 'accounts');
    const locationId = stripGbpResourceId(config.gbpLocationId, 'locations');
    if (!token || !accountId || !locationId) {
      return {
        configured: false,
        message:
          'Chưa gắn OAuth Google Business Profile hoặc thiếu Account ID / Location ID. Vào "Cấu hình & Nhóm FM → QR & GBP Sync" để kết nối.',
        reviews: [],
      };
    }

    const url = `https://mybusiness.googleapis.com/v4/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId)}/reviews?pageSize=50`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        configured: true,
        message: `Google Business Profile API trả về lỗi ${res.status}: ${body.slice(0, 160)}`,
        reviews: [],
      };
    }

    const payload = (await res.json()) as { reviews?: SafeAny[] };
    const reviews: ExternalGoogleReviewInput[] = (payload.reviews || []).map((item) => ({
      externalReviewId: String(item.reviewId || item.name || ''),
      reviewerName: String(item.reviewer?.displayName || 'Khách hàng Google'),
      rating: mapStarRatingEnum(item.starRating),
      reviewText: item.comment ? String(item.comment) : null,
      reviewedAt: String(item.createTime || item.updateTime || new Date().toISOString()),
      reviewExternalUrl: config.googleReviewUrl,
    }));

    return {
      configured: true,
      message: `Đã đồng bộ ${reviews.length} review từ Google Business Profile API.`,
      reviews: reviews.filter((r) => Boolean(r.externalReviewId)),
    };
  }
}

export function resolveMonthKeyFromDate(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 7);
}

export async function reconcileExternalReviews(
  fastify: FastifyInstance,
  actor: { id: number; name: string },
  storeId: number,
  branchCode: FmBranchCode,
  items: ExternalGoogleReviewInput[],
  source: 'GBP_SYNC' | 'CS_MANUAL'
): Promise<{
  createdCount: number;
  matchedClaimsCount: number;
  rainbowConvertedCount: number;
  skippedCount: number;
}> {
  let createdCount = 0;
  let matchedClaimsCount = 0;
  let rainbowConvertedCount = 0;
  let skippedCount = 0;

  for (const item of items) {
    const extId = String(item.externalReviewId || '').trim();
    const reviewerName = String(item.reviewerName || '').trim();
    if (!extId || !reviewerName) {
      skippedCount += 1;
      continue;
    }

    const reviewedDate = new Date(item.reviewedAt);
    const validReviewedAt = Number.isNaN(reviewedDate.getTime()) ? new Date() : reviewedDate;
    const monthKey = resolveMonthKeyFromDate(validReviewedAt);
    const reviewerKey = normalizeGoogleReviewerKey(reviewerName);

    const existingByExt = await fastify.prisma.crm.crmFmGoogleMapsReview.findUnique({
      where: { externalReviewId: extId },
    });

    if (existingByExt) {
      if (existingByExt.kind === 'DARK_CLOUD' && item.rating === 5 && !existingByExt.isRainbowRedeemed) {
        const redeemedAt = new Date();
        const redemptionMonthKey = resolveMonthKeyFromDate(redeemedAt);
        const origLock = await fastify.prisma.crm.crmFmMapsPeriodLock.findUnique({
          where: { branchCode_monthKey: { branchCode, monthKey: existingByExt.monthKey } },
        });
        const appliedMonthKey = origLock?.status === 'LOCKED' ? redemptionMonthKey : existingByExt.monthKey;

        await fastify.prisma.crm.crmFmGoogleMapsReview.update({
          where: { id: existingByExt.id },
          data: {
            rating: 5,
            isRainbowRedeemed: true,
            rainbowRedeemedAt: redeemedAt,
            rainbowAppliedMonthKey: appliedMonthKey,
            resolutionStatus: 'RESOLVED',
            resolutionSubmittedAt: existingByExt.resolutionSubmittedAt || redeemedAt,
            resolutionVerifiedBy: actor.name,
            resolutionVerifiedAt: redeemedAt,
            auditLogJson: appendAuditEntry(
              existingByExt.auditLogJson,
              actor,
              'AUTO_RAINBOW_DETECTED',
              `Khách sửa từ ${existingByExt.rating}★ lên 5★ (${appliedMonthKey})`
            ) as SafeAny,
          },
        });
        rainbowConvertedCount += 1;
      } else {
        skippedCount += 1;
      }
      continue;
    }

    // Try matching a PENDING_VERIFY 5★ claim by normalized reviewer name within ±48h
    if (item.rating === 5 && reviewerKey) {
      const windowStart = new Date(validReviewedAt.getTime() - 48 * 60 * 60 * 1000);
      const windowEnd = new Date(validReviewedAt.getTime() + 48 * 60 * 60 * 1000);
      const pendingClaim = await fastify.prisma.crm.crmFmGoogleMapsReview.findFirst({
        where: {
          storeId,
          kind: 'FIVE_STAR',
          status: 'PENDING_VERIFY',
          reviewerKeyNormalized: reviewerKey,
          reviewedAt: { gte: windowStart, lte: windowEnd },
        },
        orderBy: { createdAt: 'asc' },
      });

      if (pendingClaim) {
        await fastify.prisma.crm.crmFmGoogleMapsReview.update({
          where: { id: pendingClaim.id },
          data: {
            externalReviewId: extId,
            reviewExternalUrl: item.reviewExternalUrl || pendingClaim.reviewExternalUrl,
            reviewText: item.reviewText || pendingClaim.reviewText,
            status: 'VERIFIED',
            verifiedByName: `${actor.name} (${source})`,
            verifiedAt: new Date(),
            auditLogJson: appendAuditEntry(
              pendingClaim.auditLogJson,
              actor,
              'AUTO_VERIFIED_BY_SYNC',
              `Khớp tự động externalReviewId=${extId}`
            ) as SafeAny,
          },
        });
        matchedClaimsCount += 1;
        continue;
      }
    }

    const kind = item.rating === 5 ? 'FIVE_STAR' : item.rating === 4 ? 'FOUR_STAR' : 'DARK_CLOUD';
    const organicExpiresAt =
      kind === 'FIVE_STAR'
        ? new Date(validReviewedAt.getTime() + FM_MAPS_REVIEW_VALID_DAYS * 24 * 60 * 60 * 1000)
        : null;

    await fastify.prisma.crm.crmFmGoogleMapsReview.create({
      data: {
        branchCode,
        storeId,
        monthKey,
        rating: item.rating,
        kind,
        status: kind === 'FIVE_STAR' ? 'UNMATCHED_ORGANIC' : 'VERIFIED',
        source,
        reviewerName,
        reviewerKeyNormalized: reviewerKey || `anon-${Date.now()}`,
        reviewText: item.reviewText || null,
        reviewExternalUrl: item.reviewExternalUrl || null,
        externalReviewId: extId,
        reviewedAt: validReviewedAt,
        organicExpiresAt,
        attributionReason: 'UNASSIGNED',
        rootCause: kind === 'DARK_CLOUD' ? item.rootCause || 'GENERAL' : null,
        resolutionStatus: kind === 'DARK_CLOUD' ? 'OPEN' : null,
        claimedByStaffId: actor.id,
        claimedByName: actor.name,
        verifiedByName: kind === 'DARK_CLOUD' ? actor.name : null,
        verifiedAt: kind === 'DARK_CLOUD' ? new Date() : null,
        auditLogJson: appendAuditEntry([], actor, `INGESTED_${source}`, `${item.rating}★ từ Google Maps`) as SafeAny,
      },
    });
    createdCount += 1;
  }

  return { createdCount, matchedClaimsCount, rainbowConvertedCount, skippedCount };
}
