import type { FastifyInstance } from 'fastify';
import { FM_MAPS_REVIEWER_COOLDOWN_DAYS, FM_SHOP_FUND_SPECS, type FmBranchCode } from '@mos-lab/shared';

export interface FmMapsActor {
  id: number;
  name: string;
  role: string;
}

export class FmMapsError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'FmMapsError';
    this.statusCode = statusCode;
  }
}

export function resolveBranchCode(raw?: string | null): FmBranchCode {
  return String(raw || '').toLowerCase() === 'ep' ? 'ep' : 'dt';
}

export function resolveBranchByStoreId(storeId: number): FmBranchCode {
  if (Number(storeId) === FM_SHOP_FUND_SPECS.ep.storeId) return 'ep';
  if (Number(storeId) === FM_SHOP_FUND_SPECS.dt.storeId) return 'dt';
  throw new FmMapsError(`Chi nhánh storeId=${storeId} chưa bật pilot Google Maps FM (chỉ hỗ trợ ĐT & EP).`, 400);
}

export async function resolveActorLegacyStaffId(fastify: FastifyInstance, actorId: number): Promise<number | null> {
  if (!actorId) return null;
  try {
    const staff = await fastify.prisma.crm.crmStaff.findUnique({
      where: { id: actorId },
      select: { legacyStaffId: true },
    });
    return staff?.legacyStaffId ?? actorId;
  } catch {
    return actorId;
  }
}

export async function isActorInAnyActiveFmRoster(
  fastify: FastifyInstance,
  actorLegacyId: number | null
): Promise<boolean> {
  if (!actorLegacyId) return false;
  try {
    const match = await fastify.prisma.crm.crmFmGroup.findFirst({
      where: { fmLegacyStaffId: actorLegacyId, isActive: true },
      select: { id: true },
    });
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function ensurePeriodOpenOrThrow(
  fastify: FastifyInstance,
  branch: FmBranchCode,
  monthKey: string
): Promise<void> {
  const lock = await fastify.prisma.crm.crmFmMapsPeriodLock.findUnique({
    where: { branchCode_monthKey: { branchCode: branch, monthKey } },
  });
  if (lock?.status === 'LOCKED') {
    throw new FmMapsError(`Kỳ tháng ${monthKey} của chi nhánh đã khóa sổ. Admin cần mở khóa trước khi chỉnh sửa.`, 409);
  }
}

export async function validateAntiFraudForOrder(
  fastify: FastifyInstance,
  params: {
    storeId: number;
    orderId: number;
    reviewerKeyNormalized: string;
    reviewedAt: Date;
    excludeReviewId?: number;
  }
) {
  const existingOrderClaim = await fastify.prisma.crm.crmFmGoogleMapsReview.findFirst({
    where: {
      orderId: params.orderId,
      status: { not: 'REJECTED' },
      ...(params.excludeReviewId ? { id: { not: params.excludeReviewId } } : {}),
    },
  });
  if (existingOrderClaim) {
    throw new FmMapsError(`Đơn hàng #${params.orderId} đã được ghi nhận review (#${existingOrderClaim.id}).`, 409);
  }

  if (params.reviewerKeyNormalized) {
    const cooldownStart = new Date(params.reviewedAt.getTime() - FM_MAPS_REVIEWER_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
    const cooldownEnd = new Date(params.reviewedAt.getTime() + FM_MAPS_REVIEWER_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
    const duplicateAccount = await fastify.prisma.crm.crmFmGoogleMapsReview.findFirst({
      where: {
        storeId: params.storeId,
        reviewerKeyNormalized: params.reviewerKeyNormalized,
        status: { in: ['PENDING_VERIFY', 'VERIFIED'] },
        reviewedAt: { gte: cooldownStart, lte: cooldownEnd },
        ...(params.excludeReviewId ? { id: { not: params.excludeReviewId } } : {}),
      },
    });
    if (duplicateAccount) {
      throw new FmMapsError(
        `Tài khoản Google "${duplicateAccount.reviewerName}" đã được tính review trong vòng ${FM_MAPS_REVIEWER_COOLDOWN_DAYS} ngày gần đây.`,
        409
      );
    }
  }
}
