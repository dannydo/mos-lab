import { FastifyInstance } from 'fastify';
import type { CustomerOwnershipInfo } from '@mos-lab/shared';
import { CustomerAccessService } from './customer-access.service.js';

type AssignmentRow = {
  legacyUserId: number;
  staffId: number | null;
  assignedAt: Date | null;
  staff: {
    id: number;
    displayName: string;
    username: string;
  } | null;
};

type BatchItemRow = {
  customerId: number;
  status: string;
  createdAt: Date;
  batch: {
    status: string;
    booker: {
      id: number;
      displayName: string;
      username: string;
    } | null;
  } | null;
};

type CampaignCustomerRow = {
  legacyUserId: number;
  campaignId: number;
  batchNumber: number;
  poolStatus: string;
  claimedByStaffId: number | null;
  claimedByStaffName: string | null;
  claimExpiresAt: Date | null;
  campaign: {
    id: number;
    name: string;
    slug: string;
    currentBatchNumber: number | null;
    assignedStaffIds: string | null;
  };
};

function formatDateVi(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

export class CustomerOwnershipService {
  static canStaffOpenSharedPoolCampaign(
    campaign: { assignedStaffIds?: string | null; currentBatchNumber?: number | null },
    batchNumber: number,
    staffId: number
  ): boolean {
    if (batchNumber > (campaign.currentBatchNumber || 1)) return false;

    const raw = campaign.assignedStaffIds;
    if (!raw || raw.trim() === '' || raw === '[]') {
      return true;
    }

    try {
      const allowedIds = JSON.parse(raw);
      return Array.isArray(allowedIds) && (allowedIds.length === 0 || allowedIds.map(Number).includes(Number(staffId)));
    } catch {
      return false;
    }
  }

  static async resolveOwnershipMap(
    fastify: FastifyInstance,
    legacyUserIds: number[],
    now: Date = new Date()
  ): Promise<Map<number, CustomerOwnershipInfo>> {
    const uniqueIds = Array.from(new Set(legacyUserIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)));
    const result = new Map<number, CustomerOwnershipInfo>();
    if (uniqueIds.length === 0) return result;

    const crm = fastify.prisma?.crm;

    const [assignments, pendingItems, campaignCustomers] = await Promise.all([
      crm?.crmCustomerAssignment?.findMany
        ? crm.crmCustomerAssignment.findMany({
            where: { legacyUserId: { in: uniqueIds } },
            select: {
              legacyUserId: true,
              staffId: true,
              assignedAt: true,
              staff: { select: { id: true, displayName: true, username: true } },
            },
          })
        : Promise.resolve<AssignmentRow[]>([]),
      crm?.crmAllocationBatchItem?.findMany
        ? crm.crmAllocationBatchItem.findMany({
            where: {
              customerId: { in: uniqueIds },
              status: 'PENDING_ACCEPT',
              batch: { status: 'PENDING_ACCEPT' },
            },
            select: {
              customerId: true,
              status: true,
              createdAt: true,
              batch: {
                select: {
                  status: true,
                  booker: { select: { id: true, displayName: true, username: true } },
                },
              },
            },
            orderBy: { id: 'desc' },
          })
        : Promise.resolve<BatchItemRow[]>([]),
      crm?.crmCampaignCustomer?.findMany
        ? crm.crmCampaignCustomer.findMany({
            where: {
              legacyUserId: { in: uniqueIds },
              removedAt: null,
              poolStatus: { not: 'EXCLUDED' },
              campaign: {
                operationMode: 'SHARED_POOL',
                status: 'ACTIVE',
                deletedAt: null,
              },
            },
            select: {
              legacyUserId: true,
              campaignId: true,
              batchNumber: true,
              poolStatus: true,
              claimedByStaffId: true,
              claimedByStaffName: true,
              claimExpiresAt: true,
              campaign: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  currentBatchNumber: true,
                  assignedStaffIds: true,
                },
              },
            },
            orderBy: { id: 'desc' },
          })
        : Promise.resolve<CampaignCustomerRow[]>([]),
    ]);

    const assignmentByUser = new Map<number, AssignmentRow>();
    for (const row of assignments) {
      if ((row.staffId !== null || row.staff !== null) && !assignmentByUser.has(row.legacyUserId)) {
        assignmentByUser.set(row.legacyUserId, row);
      }
    }

    const pendingByUser = new Map<number, BatchItemRow>();
    for (const item of pendingItems) {
      if (
        CustomerAccessService.isPendingAllocationOwner(item) &&
        item.batch?.booker &&
        !pendingByUser.has(item.customerId)
      ) {
        pendingByUser.set(item.customerId, item);
      }
    }

    const campaignRowsByUser = new Map<number, CampaignCustomerRow[]>();
    for (const row of campaignCustomers) {
      const existing = campaignRowsByUser.get(row.legacyUserId);
      if (existing) {
        existing.push(row);
      } else {
        campaignRowsByUser.set(row.legacyUserId, [row]);
      }
    }

    for (const userId of uniqueIds) {
      const assignment = assignmentByUser.get(userId);
      if (assignment && (assignment.staff || assignment.staffId)) {
        result.set(userId, {
          status: 'ASSIGNED',
          staffId: assignment.staff?.id ?? assignment.staffId,
          staffName: assignment.staff?.displayName || null,
          staffUsername: assignment.staff?.username || null,
          assignedAt: assignment.assignedAt ? assignment.assignedAt.toISOString() : null,
        });
        continue;
      }

      const pending = pendingByUser.get(userId);
      if (pending?.batch?.booker) {
        result.set(userId, {
          status: 'PENDING_ACCEPT',
          staffId: pending.batch.booker.id,
          staffName: pending.batch.booker.displayName,
          staffUsername: pending.batch.booker.username,
          assignedAt: pending.createdAt ? pending.createdAt.toISOString() : null,
        });
        continue;
      }

      const poolRows = campaignRowsByUser.get(userId) || [];
      const activeClaimed = poolRows.find(
        (r) => r.poolStatus === 'CLAIMED' && Boolean(r.claimExpiresAt && r.claimExpiresAt > now)
      );
      if (activeClaimed) {
        result.set(userId, {
          status: 'SHARED_POOL_CLAIMED',
          staffId: activeClaimed.claimedByStaffId,
          staffName: activeClaimed.claimedByStaffName || null,
          campaignId: activeClaimed.campaignId,
          campaignName: activeClaimed.campaign?.name || null,
          campaignSlug: activeClaimed.campaign?.slug || null,
          claimExpiresAt: activeClaimed.claimExpiresAt ? activeClaimed.claimExpiresAt.toISOString() : null,
        });
        continue;
      }

      const activeAvailable = poolRows.find((r) => r.batchNumber <= (r.campaign?.currentBatchNumber || 1));
      if (activeAvailable) {
        result.set(userId, {
          status: 'SHARED_POOL_AVAILABLE',
          campaignId: activeAvailable.campaignId,
          campaignName: activeAvailable.campaign?.name || null,
          campaignSlug: activeAvailable.campaign?.slug || null,
        });
        continue;
      }

      result.set(userId, { status: 'UNASSIGNED' });
    }

    return result;
  }

  static async resolveSingleOwnership(
    fastify: FastifyInstance,
    legacyUserId: number,
    now: Date = new Date()
  ): Promise<CustomerOwnershipInfo> {
    const map = await this.resolveOwnershipMap(fastify, [legacyUserId], now);
    return map.get(Number(legacyUserId)) || { status: 'UNASSIGNED' };
  }

  static formatOwnershipForbiddenMessage(ownership: CustomerOwnershipInfo): string {
    switch (ownership.status) {
      case 'ASSIGNED': {
        const staffLabel = ownership.staffName || 'BK khác';
        const dateLabel = formatDateVi(ownership.assignedAt);
        return dateLabel
          ? `Khách hàng này đang được phân bổ chính thức cho BK ${staffLabel} (từ ${dateLabel}). Bạn không có quyền mở hồ sơ này.`
          : `Khách hàng này đang được phân bổ chính thức cho BK ${staffLabel}. Bạn không có quyền mở hồ sơ này.`;
      }
      case 'PENDING_ACCEPT': {
        const staffLabel = ownership.staffName || 'BK khác';
        return `Khách hàng này đang trong đợt phân bổ chờ BK ${staffLabel} xác nhận nhận data. Bạn không có quyền mở hồ sơ này.`;
      }
      case 'SHARED_POOL_CLAIMED': {
        const staffLabel = ownership.staffName || 'BK khác';
        const campLabel = ownership.campaignName ? ` trong chiến dịch ${ownership.campaignName}` : '';
        return `Khách hàng này đang được BK ${staffLabel} Claim chăm sóc${campLabel}. Bạn không có quyền mở hồ sơ này.`;
      }
      case 'SHARED_POOL_AVAILABLE': {
        const campLabel = ownership.campaignName ? ` (${ownership.campaignName})` : '';
        return `Khách hàng này đang thuộc Shared Pool${campLabel} và chưa có người Claim. Vui lòng vào chiến dịch để Claim trước khi xem hồ sơ.`;
      }
      case 'UNASSIGNED':
      default:
        return 'Khách hàng này hiện đang Chưa phân bổ (Pool chung). Vui lòng liên hệ Leader hoặc Control để được phân bổ trước khi xem hồ sơ.';
    }
  }
}
