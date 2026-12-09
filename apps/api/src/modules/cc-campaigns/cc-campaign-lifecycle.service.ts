import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
  evaluateCampaignLaunchReadiness,
  type CcCampaignDto,
  type CcCampaignStatus,
  type CcCampaignType,
  type MarketingCampaignDetailDto,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
} from '@mos-lab/shared';
import {
  CcCampaignError,
  generateCampaignCode,
  mapCampaignRow,
  mapLogRecord,
  VALID_HEALTH_STATUSES,
  VALID_LIFECYCLES,
  VALID_STATUSES,
} from './cc-campaign.mappers.js';
import {
  mapActivityRow,
  mapAssetRow,
  mapBudgetItemRow,
  mapPartnerRow,
  mapTaskRow,
  mapTemplateRow,
} from './marketing-hub.mappers.js';

export async function transitionCampaignLifecycleImpl(
  crm: PrismaClient,
  id: number,
  payload: {
    lifecycleStage?: MarketingCampaignLifecycleStage;
    healthStatus?: MarketingCampaignHealth;
    status?: CcCampaignStatus;
  },
  actor: { id?: number; displayName?: string; username?: string }
): Promise<CcCampaignDto> {
  const existing = await crm.crmCcCampaign.findFirst({
    where: { id, deletedAt: null },
    include: {
      partner: { select: { name: true } },
      giftTiers: { orderBy: { thresholdAmount: 'asc' } },
      logs: true,
      tasks: true,
      assets: true,
      budgetItems: true,
    },
  });
  if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

  const dto = mapCampaignRow(existing, existing.logs);
  const nextStage = payload.lifecycleStage ?? dto.lifecycleStage ?? 'PLANNING';
  if (!VALID_LIFECYCLES.has(nextStage)) throw new CcCampaignError('Giai đoạn lifecycle không hợp lệ.');

  if (nextStage === 'LIVE') {
    const readiness = evaluateCampaignLaunchReadiness({
      campaign: dto,
      tasks: existing.tasks.map(mapTaskRow),
      assets: existing.assets.map(mapAssetRow),
    });
    if (!readiness.ready) {
      throw new CcCampaignError(
        `Chưa đủ điều kiện chuyển sang LIVE: ${readiness.missingRequirements.join(' ')}`,
        400
      );
    }
  }

  const nextHealth = payload.healthStatus ?? dto.healthStatus ?? 'ON_TRACK';
  if (!VALID_HEALTH_STATUSES.has(nextHealth)) throw new CcCampaignError('Trạng thái sức khỏe không hợp lệ.');

  const derivedStatus: CcCampaignStatus =
    payload.status && VALID_STATUSES.has(payload.status)
      ? payload.status
      : nextStage === 'LIVE'
        ? 'ACTIVE'
        : nextStage === 'CLOSED'
          ? 'COMPLETED'
          : (existing.status as CcCampaignStatus);

  const actorName = actor.displayName || actor.username || 'admin';
  const updated = await crm.$transaction(async (tx) => {
    const row = await tx.crmCcCampaign.update({
      where: { id },
      data: {
        lifecycleStage: nextStage,
        healthStatus: nextHealth,
        status: derivedStatus,
        updatedByStaffId: actor.id ?? null,
      },
      include: {
        partner: { select: { name: true } },
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: true,
        tasks: true,
        assets: { select: { id: true } },
        budgetItems: true,
      },
    });
    await tx.crmMarketingCampaignActivity.create({
      data: {
        campaignId: id,
        action: 'LIFECYCLE_CHANGED',
        detail: `Chuyển lifecycle → ${nextStage} (${nextHealth})`,
        policyVersion: existing.policyVersion || 1,
        actorStaffId: actor.id ?? null,
        actorName,
      },
    });
    return row;
  });

  return mapCampaignRow(updated, updated.logs);
}

export async function cloneCampaignImpl(
  crm: PrismaClient,
  id: number,
  actor: { id?: number; displayName?: string; username?: string }
): Promise<CcCampaignDto> {
  const existing = await crm.crmCcCampaign.findFirst({
    where: { id, deletedAt: null },
    include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } }, tasks: true },
  });
  if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch để nhân bản.', 404);

  const actorName = actor.displayName || actor.username || 'admin';
  const cloneCode = generateCampaignCode(existing.campaignType as CcCampaignType);

  const cloned = await crm.$transaction(async (tx) => {
    const created = await tx.crmCcCampaign.create({
      data: {
        code: cloneCode,
        name: `${existing.name} (Bản sao)`,
        campaignType: existing.campaignType,
        status: 'DRAFT',
        periodMonth: existing.periodMonth,
        startDate: existing.startDate,
        endDate: existing.endDate,
        description: existing.description,
        partnerConfigJson: existing.partnerConfigJson,
        counterConfigJson: existing.counterConfigJson,
        templateId: existing.templateId,
        partnerId: existing.partnerId,
        lifecycleStage: 'PLANNING',
        healthStatus: 'ON_TRACK',
        ownerStaffId: existing.ownerStaffId ?? actor.id ?? null,
        ownerName: existing.ownerName || actorName,
        businessGoal: existing.businessGoal,
        targetAudience: existing.targetAudience,
        branchCodesJson: existing.branchCodesJson,
        channelsJson: existing.channelsJson,
        membersJson: existing.membersJson,
        budgetPlanned: existing.budgetPlanned,
        policyVersion: 1,
        clonedFromId: existing.id,
        createdByStaffId: actor.id ?? null,
        createdByName: actorName,
      },
    });

    if (existing.giftTiers.length > 0) {
      await tx.crmCcCampaignGiftTier.createMany({
        data: existing.giftTiers.map((t) => ({
          campaignId: created.id,
          tierOrder: t.tierOrder,
          thresholdAmount: t.thresholdAmount,
          thresholdLabel: t.thresholdLabel,
          existingPackageGiftLabel: t.existingPackageGiftLabel,
          existingGiftCardTier: t.existingGiftCardTier,
          existingBuddyTicketCount: t.existingBuddyTicketCount,
          existingVoucherLabel: t.existingVoucherLabel,
          walkInGiftLabel: t.walkInGiftLabel,
          walkInGiftCardTier: t.walkInGiftCardTier,
          walkInBuddyTicketCount: t.walkInBuddyTicketCount,
          walkInVoucherLabel: t.walkInVoucherLabel,
        })),
      });
    }

    if (existing.tasks.length > 0) {
      await tx.crmMarketingCampaignTask.createMany({
        data: existing.tasks.map((task) => ({
          campaignId: created.id,
          title: task.title,
          description: task.description,
          status: 'TODO',
          priority: task.priority,
          assigneeName: task.assigneeName,
          isMilestone: task.isMilestone,
          isLaunchBlocker: task.isLaunchBlocker,
          createdByStaffId: actor.id ?? null,
          createdByName: actorName,
        })),
      });
    }

    await tx.crmMarketingCampaignActivity.create({
      data: {
        campaignId: created.id,
        action: 'CAMPAIGN_CLONED',
        detail: `Nhân bản từ chiến dịch #${existing.id} (${existing.code})`,
        policyVersion: 1,
        actorStaffId: actor.id ?? null,
        actorName,
      },
    });

    return tx.crmCcCampaign.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        partner: { select: { name: true } },
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: true,
        tasks: true,
        assets: { select: { id: true } },
        budgetItems: true,
      },
    });
  });

  return mapCampaignRow(cloned, cloned.logs);
}

export async function getCampaignDetailImpl(crm: PrismaClient, id: number): Promise<MarketingCampaignDetailDto> {
  const row = await crm.crmCcCampaign.findFirst({
    where: { id, deletedAt: null },
    include: {
      partner: { include: { campaigns: { where: { deletedAt: null }, include: { logs: true } } } },
      template: true,
      giftTiers: { orderBy: { thresholdAmount: 'asc' } },
      logs: { orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }] },
      tasks: { orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { id: 'desc' }] },
      assets: { orderBy: [{ createdAt: 'desc' }] },
      budgetItems: { orderBy: [{ createdAt: 'desc' }] },
      activities: { orderBy: [{ createdAt: 'desc' }], take: 50 },
    },
  });
  if (!row) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

  const campaign = mapCampaignRow(row, row.logs);
  const tasks = row.tasks.map(mapTaskRow);
  const assets = row.assets.map(mapAssetRow);
  return {
    campaign,
    partner: row.partner ? mapPartnerRow(row.partner) : null,
    template: row.template ? mapTemplateRow(row.template) : null,
    tasks,
    assets,
    budgetItems: row.budgetItems.map(mapBudgetItemRow),
    logs: row.logs.map((l) => mapLogRecord(l, row.name, row.campaignType as CcCampaignType)),
    activities: row.activities.map(mapActivityRow),
    launchReadiness: evaluateCampaignLaunchReadiness({ campaign, tasks, assets }),
  };
}
