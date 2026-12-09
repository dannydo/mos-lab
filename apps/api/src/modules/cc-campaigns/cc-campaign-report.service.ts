import type { PrismaClient } from '../../generated/crm-client/index.js';
import {
  computeTargetCompletionPct,
  type CcCampaignLogDto,
  type CcCampaignReportResponse,
  type CcCampaignTierBreakdownItem,
  type CcCampaignType,
  type CcCounterMatrixCampaignReportItem,
  type CcPartnerOutreachCampaignReportItem,
} from '@mos-lab/shared';
import { buildDateFilter, mapCampaignRow, mapLogRecord } from './cc-campaign.mappers.js';

export async function buildCcCampaignReport(
  crm: PrismaClient,
  query: { dateFrom?: string; dateTo?: string; campaignId?: number }
): Promise<CcCampaignReportResponse> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const dateFrom = query.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(query.dateFrom) ? query.dateFrom : `${todayIso.slice(0, 7)}-01`;
  const dateTo = query.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(query.dateTo) ? query.dateTo : todayIso;
  const occurredAtFilter = buildDateFilter(dateFrom, dateTo);

  const campaigns = await crm.crmCcCampaign.findMany({
    where: {
      deletedAt: null,
      ...(query.campaignId ? { id: query.campaignId } : {}),
    },
    include: {
      giftTiers: { orderBy: { thresholdAmount: 'asc' } },
      logs: {
        where: occurredAtFilter ? { occurredAt: occurredAtFilter } : undefined,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  const counterMatrixSummary: CcCounterMatrixCampaignReportItem[] = [];
  const partnerOutreachSummary: CcPartnerOutreachCampaignReportItem[] = [];
  const recentLogs: CcCampaignLogDto[] = [];

  let totalTargetRevenue = 0;
  let totalActualRevenue = 0;
  let totalCounterRevenue = 0;
  let totalPartnerRevenue = 0;
  let totalGiftsIssued = 0;
  let totalBuddyTicketsIssued = 0;
  let totalVouchersIssued = 0;
  let totalPartnerReach = 0;
  let totalPartnerConversions = 0;
  let activeCampaigns = 0;
  let partnerCampaignCount = 0;
  let counterCampaignCount = 0;

  for (const row of campaigns) {
    if (row.status === 'ACTIVE') activeCampaigns += 1;
    const dto = mapCampaignRow(row, row.logs);

    for (const log of row.logs) {
      recentLogs.push(mapLogRecord(log, row.name, row.campaignType as CcCampaignType));
    }

    if (dto.campaignType === 'COUNTER_GIFT_MATRIX' && dto.counterConfig) {
      counterCampaignCount += 1;
      const cfg = dto.counterConfig;
      const tierMap = new Map<number, CcCampaignTierBreakdownItem>();
      for (const tier of cfg.tiers) {
        tierMap.set(Number(tier.thresholdAmount), {
          thresholdAmount: Number(tier.thresholdAmount),
          thresholdLabel: tier.thresholdLabel || `${Math.round(Number(tier.thresholdAmount) / 1_000_000)}tr`,
          totalCount: 0,
          existingCount: 0,
          walkInCount: 0,
          giftCardCount: 0,
          buddyTicketCount: 0,
          voucherCount: 0,
          totalPaymentAmount: 0,
        });
      }

      let campActualRevenue = 0;
      let campGifts = 0;
      let campExisting = 0;
      let campWalkIn = 0;
      let campBuddy = 0;
      let campVouchers = 0;

      for (const log of row.logs) {
        if (log.logType !== 'COUNTER_GIFT_ISSUE') continue;
        const pay = Number(log.paymentAmount || 0);
        campActualRevenue += pay;
        if (log.customerGroup === 'EXISTING_PACKAGE') campExisting += 1;
        if (log.customerGroup === 'WALK_IN_NEW_PACKAGE') campWalkIn += 1;

        const matched = Number(log.matchedThreshold || 0);
        if (matched > 0) {
          campGifts += 1;
          const buddy = Number(log.resolvedBuddyTicketCount || 0);
          const hasVoucher = Boolean(log.resolvedVoucherLabel);
          const hasGiftCard = Boolean(log.resolvedGiftCardTier);
          campBuddy += buddy;
          if (hasVoucher) campVouchers += 1;

          const bucket = tierMap.get(matched) || {
            thresholdAmount: matched,
            thresholdLabel: `${Math.round(matched / 1_000_000)}tr`,
            totalCount: 0,
            existingCount: 0,
            walkInCount: 0,
            giftCardCount: 0,
            buddyTicketCount: 0,
            voucherCount: 0,
            totalPaymentAmount: 0,
          };
          bucket.totalCount += 1;
          if (log.customerGroup === 'EXISTING_PACKAGE') bucket.existingCount += 1;
          if (log.customerGroup === 'WALK_IN_NEW_PACKAGE') bucket.walkInCount += 1;
          if (hasGiftCard) bucket.giftCardCount += 1;
          bucket.buddyTicketCount += buddy;
          if (hasVoucher) bucket.voucherCount += 1;
          bucket.totalPaymentAmount += pay;
          tierMap.set(matched, bucket);
        }
      }

      totalTargetRevenue += cfg.monthlyTotalTarget;
      totalActualRevenue += campActualRevenue;
      totalCounterRevenue += campActualRevenue;
      totalGiftsIssued += campGifts;
      totalBuddyTicketsIssued += campBuddy;
      totalVouchersIssued += campVouchers;

      counterMatrixSummary.push({
        campaignId: dto.id,
        campaignCode: dto.code,
        campaignName: dto.name,
        status: dto.status,
        dailyPerCcTarget: cfg.dailyPerCcTarget,
        monthlyPerCcTarget: cfg.monthlyPerCcTarget,
        teamDailyTarget: cfg.teamDailyTarget,
        teamSize: cfg.teamSize,
        workingDays: cfg.workingDays,
        monthlyTotalTarget: cfg.monthlyTotalTarget,
        actualRevenue: campActualRevenue,
        remainingRevenue: Math.max(0, cfg.monthlyTotalTarget - campActualRevenue),
        completionPct: computeTargetCompletionPct(campActualRevenue, cfg.monthlyTotalTarget),
        totalGiftsIssued: campGifts,
        existingGroupCount: campExisting,
        walkInGroupCount: campWalkIn,
        totalBuddyTicketsIssued: campBuddy,
        totalVouchersIssued: campVouchers,
        tierBreakdown: [...tierMap.values()].sort((a, b) => a.thresholdAmount - b.thresholdAmount),
      });
    } else if (dto.campaignType === 'PARTNER_OUTREACH' && dto.partnerConfig) {
      partnerCampaignCount += 1;
      const cfg = dto.partnerConfig;
      let reach = 0;
      let conversions = 0;
      let rev = 0;

      for (const log of row.logs) {
        reach += Number(log.reachCount || 0);
        conversions += Number(log.conversionCount || 0);
        rev += Number(log.revenueAmount || 0);
      }

      totalTargetRevenue += cfg.targetRevenue;
      totalActualRevenue += rev;
      totalPartnerRevenue += rev;
      totalPartnerReach += reach;
      totalPartnerConversions += conversions;

      partnerOutreachSummary.push({
        campaignId: dto.id,
        campaignCode: dto.code,
        campaignName: dto.name,
        status: dto.status,
        partnerName: cfg.partnerName,
        offerSummary: cfg.offerSummary,
        promoCode: cfg.promoCode ?? null,
        emailStatus: cfg.emailStatus,
        hasPoster: Boolean(cfg.posterUrl || cfg.posterFileName),
        posterUrl: cfg.posterUrl ?? null,
        posterFileName: cfg.posterFileName ?? null,
        targetReach: cfg.targetReach,
        actualReach: reach,
        targetConversions: cfg.targetConversions,
        actualConversions: conversions,
        conversionRatePct: computeTargetCompletionPct(conversions, reach),
        targetRevenue: cfg.targetRevenue,
        actualRevenue: rev,
        completionPct: computeTargetCompletionPct(rev, cfg.targetRevenue),
        activityCount: row.logs.length,
      });
    }
  }

  recentLogs.sort((a, b) => {
    if (a.occurredAt !== b.occurredAt) return b.occurredAt.localeCompare(a.occurredAt);
    return b.id - a.id;
  });

  return {
    period: { dateFrom, dateTo },
    overview: {
      totalCampaigns: campaigns.length,
      activeCampaigns,
      partnerCampaignCount,
      counterCampaignCount,
      totalTargetRevenue,
      totalActualRevenue,
      remainingTargetRevenue: Math.max(0, totalTargetRevenue - totalActualRevenue),
      targetCompletionPct: computeTargetCompletionPct(totalActualRevenue, totalTargetRevenue),
      totalCounterRevenue,
      totalPartnerRevenue,
      totalGiftsIssued,
      totalBuddyTicketsIssued,
      totalVouchersIssued,
      totalPartnerReach,
      totalPartnerConversions,
      partnerConversionRatePct: computeTargetCompletionPct(totalPartnerConversions, totalPartnerReach),
    },
    counterMatrixSummary,
    partnerOutreachSummary,
    recentLogs: recentLogs.slice(0, 100),
  };
}
