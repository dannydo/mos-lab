import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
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
  VALID_STATUSES,
  VALID_TYPES,
} from './cc-campaign.mappers.js';
import { buildCcCampaignReport } from './cc-campaign-report.service.js';

export { CcCampaignError };

const VALID_GROUPS = new Set<CcCounterCustomerGroup>(['EXISTING_PACKAGE', 'WALK_IN_NEW_PACKAGE']);
const VALID_PARTNER_ACTIVITIES = new Set<CcPartnerActivityType>([
  'EMAIL_SENT',
  'POSTER_SENT',
  'PARTNER_FOLLOWUP',
  'CUSTOMER_REDEEMED',
]);

export class CcCampaignService {
  static async listCampaigns(
    crm: PrismaClient,
    query: { type?: string; status?: string; dateFrom?: string; dateTo?: string; search?: string }
  ): Promise<CcCampaignDto[]> {
    const where: SafeAny = { deletedAt: null };
    if (query.type && VALID_TYPES.has(query.type as CcCampaignType)) {
      where.campaignType = query.type;
    }
    if (query.status && VALID_STATUSES.has(query.status as CcCampaignStatus)) {
      where.status = query.status;
    }
    const occurredAtFilter = buildDateFilter(query.dateFrom, query.dateTo);

    const rows = await crm.crmCcCampaign.findMany({
      where,
      include: {
        giftTiers: { orderBy: { thresholdAmount: 'asc' } },
        logs: occurredAtFilter ? { where: { occurredAt: occurredAtFilter } } : true,
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const mapped = rows.map((row) => mapCampaignRow(row, row.logs || []));
    const search = String(query.search || '').trim().toLowerCase();
    if (!search) return mapped;

    return mapped.filter((item) => {
      const partnerName = item.partnerConfig?.partnerName?.toLowerCase() || '';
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
    if (!VALID_TYPES.has(input.campaignType)) {
      throw new CcCampaignError('Loại chiến dịch phải là PARTNER_OUTREACH hoặc COUNTER_GIFT_MATRIX.');
    }

    const status: CcCampaignStatus =
      input.status && VALID_STATUSES.has(input.status) ? input.status : 'ACTIVE';
    const startDate = parseDateOnly(input.startDate, 'Ngày bắt đầu');
    const endDate = parseDateOnly(input.endDate, 'Ngày kết thúc');
    if (startDate && endDate && endDate < startDate) {
      throw new CcCampaignError('Ngày kết thúc không được nhỏ hơn ngày bắt đầu.');
    }

    const partnerConfig =
      input.campaignType === 'PARTNER_OUTREACH' ? normalizePartnerConfig(input.partnerConfig) : null;
    const counterConfig =
      input.campaignType === 'COUNTER_GIFT_MATRIX' ? normalizeCounterConfig(input.counterConfig) : null;
    const code = generateCampaignCode(input.campaignType, input.code);

    const existingCode = await crm.crmCcCampaign.findUnique({ where: { code }, select: { id: true } });
    const finalCode = existingCode ? `${code}-${Math.floor(Math.random() * 900 + 100)}` : code;

    const created = await crm.$transaction(async (tx) => {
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
          createdByStaffId: actor.id ?? null,
          createdByName: actor.displayName || actor.username || 'admin',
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

      return tx.crmCcCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
        include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } }, logs: true },
      });
    });

    return mapCampaignRow(created, created.logs);
  }

  static async updateCampaign(
    crm: PrismaClient,
    id: number,
    input: UpdateCcCampaignDto,
    actor: { id?: number }
  ): Promise<CcCampaignDto> {
    const existing = await crm.crmCcCampaign.findFirst({
      where: { id, deletedAt: null },
      include: { giftTiers: true },
    });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const campaignType = (input.campaignType || existing.campaignType) as CcCampaignType;
    if (!VALID_TYPES.has(campaignType)) {
      throw new CcCampaignError('Loại chiến dịch không hợp lệ.');
    }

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
      campaignType === 'PARTNER_OUTREACH'
        ? input.partnerConfig !== undefined
          ? normalizePartnerConfig(input.partnerConfig)
          : safeJsonParse<CcPartnerOutreachConfig>(existing.partnerConfigJson)
        : null;

    const counterConfig =
      campaignType === 'COUNTER_GIFT_MATRIX'
        ? input.counterConfig !== undefined
          ? normalizeCounterConfig(input.counterConfig)
          : safeJsonParse<CcCounterGiftMatrixConfig>(existing.counterConfigJson)
        : null;

    const updated = await crm.$transaction(async (tx) => {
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
          updatedByStaffId: actor.id ?? null,
        },
      });

      if (campaignType === 'COUNTER_GIFT_MATRIX' && input.counterConfig) {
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

      return tx.crmCcCampaign.findUniqueOrThrow({
        where: { id },
        include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } }, logs: true },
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
      include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } }, logs: true },
    });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const data: SafeAny = { updatedByStaffId: actor.id ?? null };
    if (payload.status !== undefined) {
      if (!VALID_STATUSES.has(payload.status)) throw new CcCampaignError('Trạng thái chiến dịch không hợp lệ.');
      data.status = payload.status;
    }

    if (payload.emailStatus !== undefined) {
      if (existing.campaignType !== 'PARTNER_OUTREACH') {
        throw new CcCampaignError('Chỉ chiến dịch đối tác mới có trạng thái gửi mail.');
      }
      if (!VALID_EMAIL_STATUSES.has(payload.emailStatus)) {
        throw new CcCampaignError('Trạng thái gửi mail đối tác không hợp lệ.');
      }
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
      include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } }, logs: true },
    });
    return mapCampaignRow(updated, updated.logs);
  }

  static async softDeleteCampaign(crm: PrismaClient, id: number): Promise<void> {
    const existing = await crm.crmCcCampaign.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);
    await crm.crmCcCampaign.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  static async listLogs(
    crm: PrismaClient,
    campaignId: number,
    query: { dateFrom?: string; dateTo?: string }
  ): Promise<CcCampaignLogDto[]> {
    const campaign = await crm.crmCcCampaign.findFirst({
      where: { id: campaignId, deletedAt: null },
      select: { id: true, name: true, campaignType: true },
    });
    if (!campaign) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const occurredAtFilter = buildDateFilter(query.dateFrom, query.dateTo);
    const logs = await crm.crmCcCampaignLog.findMany({
      where: {
        campaignId,
        ...(occurredAtFilter ? { occurredAt: occurredAtFilter } : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });

    return logs.map((row) => mapLogRecord(row, campaign.name, campaign.campaignType as CcCampaignType));
  }

  static async createLog(
    crm: PrismaClient,
    campaignId: number,
    input: CreateCcCampaignLogDto,
    actor: { id?: number; displayName?: string; username?: string }
  ): Promise<CcCampaignLogDto> {
    const campaign = await crm.crmCcCampaign.findFirst({
      where: { id: campaignId, deletedAt: null },
      include: { giftTiers: { orderBy: { thresholdAmount: 'asc' } } },
    });
    if (!campaign) throw new CcCampaignError('Không tìm thấy chiến dịch.', 404);

    const occurredAt = parseDateOnly(input.occurredAt, 'Ngày phát sinh');
    if (!occurredAt) throw new CcCampaignError('Vui lòng chọn ngày phát sinh (YYYY-MM-DD).');

    if (campaign.campaignType === 'COUNTER_GIFT_MATRIX') {
      const customerGroup = input.customerGroup;
      if (!customerGroup || !VALID_GROUPS.has(customerGroup)) {
        throw new CcCampaignError('Vui lòng chọn nhóm khách hàng (Khách còn gói hoặc Khách lẻ).');
      }
      const paymentAmount = Number(input.paymentAmount);
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
        throw new CcCampaignError('Giá trị thực thanh toán phải lớn hơn 0đ.');
      }

      const tiers = campaign.giftTiers.map(mapTierRecord);
      const resolved = resolveCounterGiftTier(tiers, paymentAmount, customerGroup);

      const created = await crm.crmCcCampaignLog.create({
        data: {
          campaignId,
          logType: 'COUNTER_GIFT_ISSUE',
          occurredAt,
          customerName: input.customerName ? String(input.customerName).trim() : null,
          customerPhone: input.customerPhone ? String(input.customerPhone).trim() : null,
          invoiceCode: input.invoiceCode ? String(input.invoiceCode).trim() : null,
          customerGroup,
          paymentAmount,
          matchedTierId: resolved.tier?.id ?? null,
          matchedThreshold: resolved.matchedThreshold > 0 ? resolved.matchedThreshold : null,
          resolvedGiftSummary: resolved.giftSummary,
          resolvedGiftCardTier: resolved.giftCardTier,
          resolvedBuddyTicketCount: resolved.buddyTicketCount,
          resolvedVoucherLabel: resolved.voucherLabel,
          revenueAmount: paymentAmount,
          staffId: input.staffId ?? null,
          staffName: input.staffName ? String(input.staffName).trim() : null,
          note: input.note ? String(input.note).trim() : null,
          createdByStaffId: actor.id ?? null,
          createdByName: actor.displayName || actor.username || 'admin',
        },
      });
      return mapLogRecord(created, campaign.name, 'COUNTER_GIFT_MATRIX');
    }

    const partnerActivityType = input.partnerActivityType;
    if (!partnerActivityType || !VALID_PARTNER_ACTIVITIES.has(partnerActivityType)) {
      throw new CcCampaignError('Loại hoạt động đối tác không hợp lệ.');
    }
    const reachCount = Math.max(0, Math.trunc(Number(input.reachCount) || 0));
    const conversionCount = Math.max(0, Math.trunc(Number(input.conversionCount) || 0));
    const revenueAmount = Math.max(0, Number(input.revenueAmount) || 0);

    const created = await crm.$transaction(async (tx) => {
      const log = await tx.crmCcCampaignLog.create({
        data: {
          campaignId,
          logType: 'PARTNER_OUTREACH_ACTIVITY',
          occurredAt,
          customerName: input.customerName ? String(input.customerName).trim() : null,
          customerPhone: input.customerPhone ? String(input.customerPhone).trim() : null,
          invoiceCode: input.invoiceCode ? String(input.invoiceCode).trim() : null,
          partnerActivityType,
          reachCount,
          conversionCount,
          revenueAmount,
          staffId: input.staffId ?? null,
          staffName: input.staffName ? String(input.staffName).trim() : null,
          note: input.note ? String(input.note).trim() : null,
          createdByStaffId: actor.id ?? null,
          createdByName: actor.displayName || actor.username || 'admin',
        },
      });

      if (partnerActivityType === 'EMAIL_SENT') {
        const partnerConfig = safeJsonParse<CcPartnerOutreachConfig>(campaign.partnerConfigJson);
        if (partnerConfig && (partnerConfig.emailStatus === 'NOT_SENT' || partnerConfig.emailStatus === 'DRAFTED')) {
          await tx.crmCcCampaign.update({
            where: { id: campaignId },
            data: {
              partnerConfigJson: JSON.stringify({
                ...partnerConfig,
                emailStatus: 'SENT',
                emailSentAt: partnerConfig.emailSentAt || new Date().toISOString(),
              }),
            },
          });
        }
      }

      return log;
    });

    return mapLogRecord(created, campaign.name, 'PARTNER_OUTREACH');
  }

  static async deleteLog(crm: PrismaClient, logId: number): Promise<void> {
    const existing = await crm.crmCcCampaignLog.findUnique({ where: { id: logId }, select: { id: true } });
    if (!existing) throw new CcCampaignError('Không tìm thấy bản ghi phát sinh.', 404);
    await crm.crmCcCampaignLog.delete({ where: { id: logId } });
  }

  static async getReport(
    crm: PrismaClient,
    query: { dateFrom?: string; dateTo?: string; campaignId?: number }
  ): Promise<CcCampaignReportResponse> {
    return buildCcCampaignReport(crm, query);
  }
}
