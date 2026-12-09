import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
  DEFAULT_PROJECT_OWNER_NAME,
  resolveCounterGiftTier,
  type CcCampaignDto,
  type CcCampaignLogDto,
  type CcCampaignReportResponse,
  type CcCampaignStatus,
  type CcCampaignType,
  type CcCounterCustomerGroup,
  type CcCounterGiftMatrixConfig,
  type CcPartnerActivityType,
  type CcPartnerEmailStatus,
  type CcPartnerOutreachConfig,
  type CreateCcCampaignDto,
  type CreateCcCampaignLogDto,
  type MarketingCampaignDetailDto,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
  type SafeAny,
  type UpdateCcCampaignDto,
} from '@mos-lab/shared';
import {
  buildDateFilter,
  CcCampaignError,
  generateCampaignCode,
  mapCampaignRow,
  mapLogRecord,
  mapTierRecord,
  normalizeCounterConfig,
  normalizePartnerConfig,
  parseDateOnly,
  safeJsonParse,
  VALID_EMAIL_STATUSES,
  VALID_HEALTH_STATUSES,
  VALID_LIFECYCLES,
  VALID_STATUSES,
  VALID_TYPES,
} from './cc-campaign.mappers.js';
import { buildCcCampaignReport } from './cc-campaign-report.service.js';
import {
  cloneCampaignImpl,
  getCampaignDetailImpl,
  transitionCampaignLifecycleImpl,
} from './cc-campaign-lifecycle.service.js';
import {
  createCcCampaignLogImpl,
  deleteCcCampaignLogImpl,
  listCcCampaignLogsImpl,
} from './cc-campaign-logs.service.js';

export { CcCampaignError };

async function resolveOrCreatePartnerId(
  tx: SafeAny,
  partnerId: number | null | undefined,
  partnerConfig: CcPartnerOutreachConfig | null,
  actor: { id?: number; displayName?: string }
): Promise<number | null> {
  if (partnerId) return partnerId;
  if (!partnerConfig?.partnerName) return null;
  const existing = await tx.crmMarketingPartner.findFirst({
    where: { deletedAt: null, name: partnerConfig.partnerName },
    select: { id: true },
  });
  if (existing) return existing.id;
  const code = `PRT-${partnerConfig.partnerName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
  const created = await tx.crmMarketingPartner.create({
    data: {
      code,
      name: partnerConfig.partnerName,
      contactPerson: partnerConfig.contactPerson ?? null,
      contactChannel: partnerConfig.contactChannel ?? null,
      pipelineStage: 'ACTIVE',
      defaultOfferSummary: partnerConfig.offerSummary,
      ownerStaffId: actor.id ?? null,
      ownerName: actor.displayName || DEFAULT_PROJECT_OWNER_NAME,
    },
  });
  return created.id;
}

export class CcCampaignService {
  static async listCampaigns(
    crm: PrismaClient,
    query: {
      type?: string;
      status?: string;
      lifecycleStage?: string;
      healthStatus?: string;
      partnerId?: number;
      dateFrom?: string;
      dateTo?: string;
      search?: string;
    }
  ): Promise<CcCampaignDto[]> {
    const where: SafeAny = { deletedAt: null };
    if (query.type && VALID_TYPES.has(query.type as CcCampaignType)) where.campaignType = query.type;
    if (query.status && VALID_STATUSES.has(query.status as CcCampaignStatus)) where.status = query.status;
    if (query.lifecycleStage && VALID_LIFECYCLES.has(query.lifecycleStage as MarketingCampaignLifecycleStage)) {
      where.lifecycleStage = query.lifecycleStage;
    }
    if (query.healthStatus && VALID_HEALTH_STATUSES.has(query.healthStatus as MarketingCampaignHealth)) {
      where.healthStatus = query.healthStatus;
    }
    if (query.partnerId) where.partnerId = query.partnerId;

    const occurredAtFilter = buildDateFilter(query.dateFrom, query.dateTo);
    const rows = await crm.crmCcCampaign.findMany({
      where,
      include: {
        partner: { select: { name: true } },
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: occurredAtFilter ? { where: { occurredAt: occurredAtFilter } } : true,
        tasks: true,
        assets: { select: { id: true } },
        budgetItems: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const mapped = rows.map((row) => mapCampaignRow(row, row.logs || []));
    const search = String(query.search || '').trim().toLowerCase();
    if (!search) return mapped;

    return mapped.filter((item) => {
      const partnerName = (item.partnerName || item.partnerConfig?.partnerName || '').toLowerCase();
      const promoCode = item.partnerConfig?.promoCode?.toLowerCase() || '';
      return (
        item.name.toLowerCase().includes(search) ||
        item.code.toLowerCase().includes(search) ||
        partnerName.includes(search) ||
        promoCode.includes(search)
      );
    });
  }

  static async createCampaign(
    crm: PrismaClient,
    input: CreateCcCampaignDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignDto> {
    const name = String(input?.name || '').trim();
    if (!name) throw new CcCampaignError('Tên chiến dịch không được để trống.');
    if (!VALID_TYPES.has(input.campaignType)) throw new CcCampaignError('Loại chiến dịch không hợp lệ.');

    const status: CcCampaignStatus = input.status && VALID_STATUSES.has(input.status) ? input.status : 'ACTIVE';
    const startDate = parseDateOnly(input.startDate, 'Ngày bắt đầu');
    const endDate = parseDateOnly(input.endDate, 'Ngày kết thúc');
    if (startDate && endDate && endDate < startDate) {
      throw new CcCampaignError('Ngày kết thúc không được nhỏ hơn ngày bắt đầu.');
    }

    const partnerConfig =
      input.campaignType === 'PARTNER_OUTREACH'
        ? normalizePartnerConfig(input.partnerConfig)
        : input.partnerConfig
          ? normalizePartnerConfig(input.partnerConfig)
          : null;
    const counterConfig =
      input.campaignType === 'COUNTER_GIFT_MATRIX'
        ? normalizeCounterConfig(input.counterConfig)
        : input.counterConfig
          ? normalizeCounterConfig(input.counterConfig)
          : null;

    const code = generateCampaignCode(input.campaignType, input.code);
    const existingCode = await crm.crmCcCampaign.findUnique({ where: { code }, select: { id: true } });
    const finalCode = existingCode ? `${code}-${Math.floor(Math.random() * 900 + 100)}` : code;
    const requestedLifecycle: MarketingCampaignLifecycleStage =
      input.lifecycleStage && VALID_LIFECYCLES.has(input.lifecycleStage)
        ? input.lifecycleStage
        : status === 'ACTIVE'
          ? 'LIVE'
          : 'PLANNING';
    const healthStatus: MarketingCampaignHealth =
      input.healthStatus && VALID_HEALTH_STATUSES.has(input.healthStatus) ? input.healthStatus : 'ON_TRACK';
    const actorName = actor.displayName || actor.username || 'admin';
    const ownerName = String(input.ownerName || '').trim() || actorName || DEFAULT_PROJECT_OWNER_NAME;

    const created = await crm.$transaction(async (tx) => {
      const resolvedPartnerId = await resolveOrCreatePartnerId(tx, input.partnerId, partnerConfig, actor);
      const campaign = await tx.crmCcCampaign.create({
        data: {
          code: finalCode,
          name,
          campaignType: input.campaignType,
          status,
          periodMonth: input.periodMonth ? String(input.periodMonth).trim().slice(0, 7) : null,
          startDate,
          endDate,
          description: input.description ? String(input.description).trim() : null,
          partnerConfigJson: partnerConfig ? JSON.stringify(partnerConfig) : null,
          counterConfigJson: counterConfig ? JSON.stringify({ ...counterConfig, tiers: [] }) : null,
          templateId: input.templateId ?? null,
          partnerId: resolvedPartnerId,
          lifecycleStage: requestedLifecycle,
          healthStatus,
          ownerStaffId: input.ownerStaffId ?? actor.id ?? null,
          ownerName,
          businessGoal: input.businessGoal ? String(input.businessGoal).trim() : null,
          targetAudience: input.targetAudience ? String(input.targetAudience).trim() : null,
          branchCodesJson: input.branchCodes ? JSON.stringify(input.branchCodes) : null,
          channelsJson: input.channels ? JSON.stringify(input.channels) : null,
          membersJson: input.members ? JSON.stringify(input.members) : null,
          budgetPlanned: Math.max(0, Number(input.budgetPlanned) || 0),
          policyVersion: Math.max(1, Math.trunc(Number(input.policyVersion) || 1)),
          createdByStaffId: actor.id ?? null,
          createdByName: actorName,
          updatedByStaffId: actor.id ?? null,
        },
      });

      if (counterConfig) {
        await tx.crmCcCampaignGiftTier.createMany({
          data: counterConfig.tiers.map((tier) => ({
            campaignId: campaign.id,
            tierOrder: tier.tierOrder,
            thresholdAmount: tier.thresholdAmount,
            thresholdLabel: tier.thresholdLabel || null,
            existingPackageGiftLabel: tier.existingPackageGiftLabel,
            existingGiftCardTier: tier.existingGiftCardTier || null,
            existingBuddyTicketCount: tier.existingBuddyTicketCount,
            existingVoucherLabel: tier.existingVoucherLabel || null,
            walkInGiftLabel: tier.walkInGiftLabel,
            walkInGiftCardTier: tier.walkInGiftCardTier || null,
            walkInBuddyTicketCount: tier.walkInBuddyTicketCount,
            walkInVoucherLabel: tier.walkInVoucherLabel || null,
          })),
        });
      }

      if (input.templateId) {
        const tpl = await tx.crmCcCampaignTemplate.findUnique({ where: { id: input.templateId } });
        const checklist = safeJsonParse<Array<{ title: string; isMilestone?: boolean; isLaunchBlocker?: boolean }>>(
          tpl?.defaultChecklistJson
        );
        if (Array.isArray(checklist) && checklist.length > 0) {
          await tx.crmMarketingCampaignTask.createMany({
            data: checklist.map((item) => ({
              campaignId: campaign.id,
              title: item.title,
              status: 'TODO',
              priority: item.isLaunchBlocker ? 'HIGH' : 'MEDIUM',
              assigneeName: ownerName,
              isMilestone: Boolean(item.isMilestone),
              isLaunchBlocker: Boolean(item.isLaunchBlocker),
              createdByStaffId: actor.id ?? null,
              createdByName: actorName,
            })),
          });
        }
      }

      if (partnerConfig?.posterUrl) {
        await tx.crmMarketingCampaignAsset.create({
          data: {
            campaignId: campaign.id,
            partnerId: resolvedPartnerId,
            title: `Poster: ${name}`,
            assetType: 'POSTER',
            fileName: partnerConfig.posterFileName ?? null,
            assetUrl: partnerConfig.posterUrl,
            mimeType: partnerConfig.posterMimeType ?? null,
            sizeBytes: partnerConfig.posterSizeBytes ?? null,
            approvalStatus: 'APPROVED',
            uploadedByStaffId: actor.id ?? null,
            uploadedByName: actorName,
          },
        });
      }

      await tx.crmMarketingCampaignActivity.create({
        data: {
          campaignId: campaign.id,
          action: 'CAMPAIGN_CREATED',
          detail: `Khởi tạo chiến dịch ${name} (${input.campaignType})`,
          policyVersion: 1,
          actorStaffId: actor.id ?? null,
          actorName,
        },
      });

      return tx.crmCcCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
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

    return mapCampaignRow(created, created.logs);
  }

  static async updateCampaign(
    crm: PrismaClient,
    id: number,
    input: UpdateCcCampaignDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignDto> {
    const existing = await crm.crmCcCampaign.findFirst({ where: { id, deletedAt: null }, include: { giftTiers: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const campaignType = (input.campaignType || existing.campaignType) as CcCampaignType;
    if (!VALID_TYPES.has(campaignType)) throw new CcCampaignError('Loại chiến dịch không hợp lệ.');

    const name = input.name !== undefined ? String(input.name).trim() : existing.name;
    if (!name) throw new CcCampaignError('Tên chiến dịch không được để trống.');

    const status =
      input.status !== undefined
        ? VALID_STATUSES.has(input.status)
          ? input.status
          : (() => {
              throw new CcCampaignError('Trạng thái chiến dịch không hợp lệ.');
            })()
        : (existing.status as CcCampaignStatus);

    const startDate =
      input.startDate !== undefined ? parseDateOnly(input.startDate, 'Ngày bắt đầu') : existing.startDate;
    const endDate = input.endDate !== undefined ? parseDateOnly(input.endDate, 'Ngày kết thúc') : existing.endDate;
    if (startDate && endDate && endDate < startDate) {
      throw new CcCampaignError('Ngày kết thúc không được nhỏ hơn ngày bắt đầu.');
    }

    const partnerConfig =
      input.partnerConfig !== undefined
        ? input.partnerConfig
          ? normalizePartnerConfig(input.partnerConfig)
          : null
        : safeJsonParse<CcPartnerOutreachConfig>(existing.partnerConfigJson);

    const counterConfig =
      input.counterConfig !== undefined
        ? input.counterConfig
          ? normalizeCounterConfig(input.counterConfig)
          : null
        : safeJsonParse<CcCounterGiftMatrixConfig>(existing.counterConfigJson);

    const policyChanged = Boolean(input.counterConfig || input.partnerConfig);
    const nextPolicyVersion = (existing.policyVersion || 1) + (policyChanged ? 1 : 0);
    const actorName = actor.displayName || actor.username || 'admin';

    const updated = await crm.$transaction(async (tx) => {
      const resolvedPartnerId =
        input.partnerId !== undefined
          ? input.partnerId
          : await resolveOrCreatePartnerId(tx, existing.partnerId, partnerConfig, actor);

      await tx.crmCcCampaign.update({
        where: { id },
        data: {
          name,
          campaignType,
          status,
          periodMonth:
            input.periodMonth !== undefined
              ? input.periodMonth
                ? String(input.periodMonth).trim().slice(0, 7)
                : null
              : existing.periodMonth,
          startDate,
          endDate,
          description:
            input.description !== undefined
              ? input.description
                ? String(input.description).trim()
                : null
              : existing.description,
          partnerConfigJson: partnerConfig ? JSON.stringify(partnerConfig) : null,
          counterConfigJson: counterConfig ? JSON.stringify({ ...counterConfig, tiers: [] }) : null,
          partnerId: resolvedPartnerId,
          lifecycleStage:
            input.lifecycleStage && VALID_LIFECYCLES.has(input.lifecycleStage)
              ? input.lifecycleStage
              : existing.lifecycleStage,
          healthStatus:
            input.healthStatus && VALID_HEALTH_STATUSES.has(input.healthStatus)
              ? input.healthStatus
              : existing.healthStatus,
          ownerStaffId: input.ownerStaffId !== undefined ? input.ownerStaffId : existing.ownerStaffId,
          ownerName: input.ownerName !== undefined ? input.ownerName : existing.ownerName,
          businessGoal: input.businessGoal !== undefined ? input.businessGoal : existing.businessGoal,
          targetAudience: input.targetAudience !== undefined ? input.targetAudience : existing.targetAudience,
          branchCodesJson: input.branchCodes !== undefined ? JSON.stringify(input.branchCodes) : existing.branchCodesJson,
          channelsJson: input.channels !== undefined ? JSON.stringify(input.channels) : existing.channelsJson,
          membersJson: input.members !== undefined ? JSON.stringify(input.members) : existing.membersJson,
          budgetPlanned:
            input.budgetPlanned !== undefined ? Math.max(0, Number(input.budgetPlanned) || 0) : existing.budgetPlanned,
          policyVersion: nextPolicyVersion,
          updatedByStaffId: actor.id ?? null,
        },
      });

      if (input.counterConfig) {
        await tx.crmCcCampaignGiftTier.deleteMany({ where: { campaignId: id } });
        if (counterConfig && counterConfig.tiers.length > 0) {
          await tx.crmCcCampaignGiftTier.createMany({
            data: counterConfig.tiers.map((tier) => ({
              campaignId: id,
              tierOrder: tier.tierOrder,
              thresholdAmount: tier.thresholdAmount,
              thresholdLabel: tier.thresholdLabel || null,
              existingPackageGiftLabel: tier.existingPackageGiftLabel,
              existingGiftCardTier: tier.existingGiftCardTier || null,
              existingBuddyTicketCount: tier.existingBuddyTicketCount,
              existingVoucherLabel: tier.existingVoucherLabel || null,
              walkInGiftLabel: tier.walkInGiftLabel,
              walkInGiftCardTier: tier.walkInGiftCardTier || null,
              walkInBuddyTicketCount: tier.walkInBuddyTicketCount,
              walkInVoucherLabel: tier.walkInVoucherLabel || null,
            })),
          });
        }
      }

      await tx.crmMarketingCampaignActivity.create({
        data: {
          campaignId: id,
          action: policyChanged ? 'POLICY_UPDATED' : 'PLAN_UPDATED',
          detail: policyChanged ? `Cập nhật Plan & chính sách (v${nextPolicyVersion})` : 'Cập nhật thông tin chiến dịch',
          policyVersion: nextPolicyVersion,
          actorStaffId: actor.id ?? null,
          actorName,
        },
      });

      return tx.crmCcCampaign.findUniqueOrThrow({
        where: { id },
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

    return mapCampaignRow(updated, updated.logs);
  }

  static async updateCampaignStatus(
    crm: PrismaClient,
    id: number,
    payload: { status?: CcCampaignStatus; emailStatus?: CcPartnerEmailStatus },
    actor: { id?: number }
  ): Promise<CcCampaignDto> {
    const existing = await crm.crmCcCampaign.findFirst({
      where: { id, deletedAt: null },
      include: {
        partner: { select: { name: true } },
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: true,
        tasks: true,
        assets: { select: { id: true } },
        budgetItems: true,
      },
    });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const data: SafeAny = { updatedByStaffId: actor.id ?? null };
    if (payload.status !== undefined) {
      if (!VALID_STATUSES.has(payload.status)) throw new CcCampaignError('Trạng thái chiến dịch không hợp lệ.');
      data.status = payload.status;
    }

    if (payload.emailStatus !== undefined) {
      if (!VALID_EMAIL_STATUSES.has(payload.emailStatus)) throw new CcCampaignError('Trạng thái gửi mail đối tác không hợp lệ.');
      const currentPartner = safeJsonParse<CcPartnerOutreachConfig>(existing.partnerConfigJson);
      if (currentPartner) {
        data.partnerConfigJson = JSON.stringify({
          ...currentPartner,
          emailStatus: payload.emailStatus,
          emailSentAt:
            payload.emailStatus === 'SENT' || payload.emailStatus === 'CONFIRMED'
              ? currentPartner.emailSentAt || new Date().toISOString()
              : currentPartner.emailSentAt,
        });
      }
    }

    const updated = await crm.crmCcCampaign.update({
      where: { id },
      data,
      include: {
        partner: { select: { name: true } },
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: true,
        tasks: true,
        assets: { select: { id: true } },
        budgetItems: true,
      },
    });
    return mapCampaignRow(updated, updated.logs);
  }

  static transitionLifecycle(
    crm: PrismaClient,
    id: number,
    payload: {
      lifecycleStage?: MarketingCampaignLifecycleStage;
      healthStatus?: MarketingCampaignHealth;
      status?: CcCampaignStatus;
    },
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignDto> {
    return transitionCampaignLifecycleImpl(crm, id, payload, actor);
  }

  static cloneCampaign(
    crm: PrismaClient,
    id: number,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignDto> {
    return cloneCampaignImpl(crm, id, actor);
  }

  static getCampaignDetail(crm: PrismaClient, id: number): Promise<MarketingCampaignDetailDto> {
    return getCampaignDetailImpl(crm, id);
  }

  static async softDeleteCampaign(crm: PrismaClient, id: number): Promise<void> {
    const existing = await crm.crmCcCampaign.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);
    await crm.crmCcCampaign.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  static listLogs(
    crm: PrismaClient,
    campaignId: number,
    query: { dateFrom?: string; dateTo?: string }
  ): Promise<CcCampaignLogDto[]> {
    return listCcCampaignLogsImpl(crm, campaignId, query);
  }

  static createLog(
    crm: PrismaClient,
    campaignId: number,
    input: CreateCcCampaignLogDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignLogDto> {
    return createCcCampaignLogImpl(crm, campaignId, input, actor);
  }

  static deleteLog(crm: PrismaClient, logId: number): Promise<void> {
    return deleteCcCampaignLogImpl(crm, logId);
  }

  static async getReport(
    crm: PrismaClient,
    query: { dateFrom?: string; dateTo?: string; campaignId?: number }
  ): Promise<CcCampaignReportResponse> {
    return buildCcCampaignReport(crm, query);
  }
}
