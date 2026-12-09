import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
  resolveCounterGiftTier,
  type CcCampaignLogDto,
  type CcCampaignType,
  type CcCounterCustomerGroup,
  type CcPartnerActivityType,
  type CcPartnerOutreachConfig,
  type CreateCcCampaignLogDto,
} from '@mos-lab/shared';
import {
  buildDateFilter,
  CcCampaignError,
  mapLogRecord,
  mapTierRecord,
  parseDateOnly,
  safeJsonParse,
} from './cc-campaign.mappers.js';

const VALID_GROUPS = new Set<CcCounterCustomerGroup>(['EXISTING_PACKAGE', 'WALK_IN_NEW_PACKAGE']);
const VALID_PARTNER_ACTIVITIES = new Set<CcPartnerActivityType>([
  'EMAIL_SENT',
  'POSTER_SENT',
  'PARTNER_FOLLOWUP',
  'CUSTOMER_REDEEMED',
]);

export async function listCcCampaignLogsImpl(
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
    where: { campaignId, ...(occurredAtFilter ? { occurredAt: occurredAtFilter } : {}) },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
  });

  return logs.map((row) => mapLogRecord(row, campaign.name, campaign.campaignType as CcCampaignType));
}

export async function createCcCampaignLogImpl(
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

  const partnerActivityType = input.partnerActivityType || 'CUSTOMER_REDEEMED';
  if (!VALID_PARTNER_ACTIVITIES.has(partnerActivityType)) {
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

  return mapLogRecord(created, campaign.name, campaign.campaignType as CcCampaignType);
}

export async function deleteCcCampaignLogImpl(crm: PrismaClient, logId: number): Promise<void> {
  const existing = await crm.crmCcCampaignLog.findUnique({ where: { id: logId }, select: { id: true } });
  if (!existing) throw new CcCampaignError('Không tìm thấy bản ghi phát sinh.', 404);
  await crm.crmCcCampaignLog.delete({ where: { id: logId } });
}
