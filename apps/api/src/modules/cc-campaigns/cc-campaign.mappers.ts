import {
  computeTargetCompletionPct,
  mapOperationalStatusToLifecycle,
  validateCounterGiftTiers,
  type CcCampaignDto,
  type CcCampaignLogDto,
  type CcCampaignMemberDto,
  type CcCampaignMetricsSummary,
  type CcCampaignStatus,
  type CcCampaignType,
  type CcCounterGiftMatrixConfig,
  type CcGiftMatrixTierDto,
  type CcPartnerEmailStatus,
  type CcPartnerOutreachConfig,
  type MarketingCampaignHealth,
  type MarketingCampaignLifecycleStage,
  type SafeAny,
} from '@mos-lab/shared';

export class CcCampaignError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
    this.name = 'CcCampaignError';
  }
}

export const VALID_TYPES = new Set<CcCampaignType>([
  'PARTNER_OUTREACH',
  'COUNTER_GIFT_MATRIX',
  'ACQUISITION',
  'REFERRAL',
  'RETENTION',
  'REACTIVATION',
  'UPSELL',
  'PRODUCT_LAUNCH',
]);
export const VALID_STATUSES = new Set<CcCampaignStatus>([
  'DRAFT',
  'ACTIVE',
  'PAUSED',
  'CANCELLED',
  'COMPLETED',
  'ARCHIVED',
]);
export const VALID_EMAIL_STATUSES = new Set<CcPartnerEmailStatus>(['NOT_SENT', 'DRAFTED', 'SENT', 'CONFIRMED']);
export const VALID_LIFECYCLES = new Set<MarketingCampaignLifecycleStage>([
  'IDEA',
  'PLANNING',
  'PRODUCTION',
  'APPROVAL',
  'READY_TO_LAUNCH',
  'LIVE',
  'REVIEW',
  'CLOSED',
]);
export const VALID_HEALTH_STATUSES = new Set<MarketingCampaignHealth>(['ON_TRACK', 'AT_RISK', 'BLOCKED']);

export function toIsoDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function parseDateOnly(value: string | null | undefined, label: string): Date | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new CcCampaignError(`${label} phải đúng định dạng YYYY-MM-DD.`);
  }
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new CcCampaignError(`${label} không hợp lệ.`);
  }
  return parsed;
}

export function buildDateFilter(dateFrom?: string, dateTo?: string) {
  const from = parseDateOnly(dateFrom, 'Từ ngày');
  const to = parseDateOnly(dateTo, 'Đến ngày');
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: from } : {}),
    ...(to ? { lte: to } : {}),
  };
}

export function generateCampaignCode(campaignType: CcCampaignType, rawCode?: string): string {
  const cleaned = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-');
  if (cleaned) return cleaned.slice(0, 58);
  const prefixMap: Record<CcCampaignType, string> = {
    PARTNER_OUTREACH: 'CC-PRT',
    COUNTER_GIFT_MATRIX: 'CC-GIFT',
    ACQUISITION: 'MKT-ACQ',
    REFERRAL: 'MKT-REF',
    RETENTION: 'MKT-RET',
    REACTIVATION: 'MKT-REA',
    UPSELL: 'MKT-UPS',
    PRODUCT_LAUNCH: 'MKT-NEW',
  };
  const prefix = prefixMap[campaignType] || 'MKT-CMP';
  const suffix = Date.now().toString(36).toUpperCase().slice(-5);
  return `${prefix}-${suffix}`;
}

export function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function normalizePartnerConfig(input?: CcPartnerOutreachConfig | null): CcPartnerOutreachConfig {
  const partnerName = String(input?.partnerName || '').trim();
  const offerSummary = String(input?.offerSummary || '').trim();
  if (!partnerName) throw new CcCampaignError('Tên đối tác không được để trống.');
  if (!offerSummary) throw new CcCampaignError('Mức ưu đãi đối tác không được để trống.');

  const emailStatus: CcPartnerEmailStatus =
    input?.emailStatus && VALID_EMAIL_STATUSES.has(input.emailStatus) ? input.emailStatus : 'NOT_SENT';

  return {
    partnerName,
    offerSummary,
    discountPercent: input?.discountPercent != null ? Number(input.discountPercent) : null,
    promoCode: input?.promoCode ? String(input.promoCode).trim() : null,
    targetAudience: input?.targetAudience ? String(input.targetAudience).trim() : null,
    emailSubject: input?.emailSubject ? String(input.emailSubject).trim() : null,
    emailContent: input?.emailContent ? String(input.emailContent).trim() : null,
    emailStatus,
    emailSentAt: input?.emailSentAt || (emailStatus === 'SENT' ? new Date().toISOString() : null),
    posterFileName: input?.posterFileName ? String(input.posterFileName).trim() : null,
    posterUrl: input?.posterUrl ? String(input.posterUrl).trim() : null,
    posterMimeType: input?.posterMimeType ? String(input.posterMimeType).trim() : null,
    posterSizeBytes: input?.posterSizeBytes != null ? Number(input.posterSizeBytes) : null,
    targetReach: Math.max(0, Math.trunc(Number(input?.targetReach) || 0)),
    targetConversions: Math.max(0, Math.trunc(Number(input?.targetConversions) || 0)),
    targetRevenue: Math.max(0, Number(input?.targetRevenue) || 0),
    contactPerson: input?.contactPerson ? String(input.contactPerson).trim() : null,
    contactChannel: input?.contactChannel ? String(input.contactChannel).trim() : null,
    notes: input?.notes ? String(input.notes).trim() : null,
  };
}

export function normalizeCounterConfig(input?: CcCounterGiftMatrixConfig | null): CcCounterGiftMatrixConfig {
  if (!input) {
    throw new CcCampaignError('Thiếu cấu hình ma trận quà tặng & target KPI.');
  }
  const rawTiers = Array.isArray(input.tiers) ? input.tiers : [];
  const tierErrors = validateCounterGiftTiers(rawTiers);
  if (tierErrors.length > 0) {
    throw new CcCampaignError(tierErrors[0]);
  }

  const sortedTiers: CcGiftMatrixTierDto[] = [...rawTiers]
    .sort((a, b) => Number(a.thresholdAmount) - Number(b.thresholdAmount))
    .map((tier, idx) => ({
      tierOrder: idx + 1,
      thresholdAmount: Number(tier.thresholdAmount),
      thresholdLabel:
        String(tier.thresholdLabel || '').trim() ||
        `${Math.round(Number(tier.thresholdAmount) / 1_000_000)}tr`,
      existingPackageGiftLabel: String(tier.existingPackageGiftLabel).trim(),
      existingGiftCardTier: tier.existingGiftCardTier ? String(tier.existingGiftCardTier).trim() : null,
      existingBuddyTicketCount: Math.max(0, Math.trunc(Number(tier.existingBuddyTicketCount) || 0)),
      existingVoucherLabel: tier.existingVoucherLabel ? String(tier.existingVoucherLabel).trim() : null,
      walkInGiftLabel: String(tier.walkInGiftLabel).trim(),
      walkInGiftCardTier: tier.walkInGiftCardTier ? String(tier.walkInGiftCardTier).trim() : null,
      walkInBuddyTicketCount: Math.max(0, Math.trunc(Number(tier.walkInBuddyTicketCount) || 0)),
      walkInVoucherLabel: tier.walkInVoucherLabel ? String(tier.walkInVoucherLabel).trim() : null,
    }));

  const workingDays = Math.max(1, Math.trunc(Number(input.workingDays) || 26));
  const teamSize = Math.max(1, Math.trunc(Number(input.teamSize) || 4));
  const dailyPerCcTarget = Math.max(0, Number(input.dailyPerCcTarget) || 0);
  const monthlyPerCcTarget = Math.max(0, Number(input.monthlyPerCcTarget) || dailyPerCcTarget * workingDays);
  const teamDailyTarget = Math.max(0, Number(input.teamDailyTarget) || dailyPerCcTarget * teamSize);
  const monthlyTotalTarget = Math.max(0, Number(input.monthlyTotalTarget) || teamDailyTarget * workingDays);

  return {
    ruleMode: 'HIGHEST_TIER_ONLY',
    existingGroupLabel:
      String(input.existingGroupLabel || '').trim() || 'Khách còn gói / còn lần / còn hạn → Renew sớm',
    walkInGroupLabel: String(input.walkInGroupLabel || '').trim() || 'Khách lẻ → Mở gói mới',
    campaignMessage: String(input.campaignMessage || '').trim(),
    dailyPerCcTarget,
    monthlyPerCcTarget,
    teamDailyTarget,
    teamSize,
    workingDays,
    monthlyTotalTarget,
    tiers: sortedTiers,
  };
}

export function mapTierRecord(row: SafeAny): CcGiftMatrixTierDto {
  return {
    id: Number(row.id),
    tierOrder: Number(row.tierOrder),
    thresholdAmount: Number(row.thresholdAmount),
    thresholdLabel: row.thresholdLabel ?? null,
    existingPackageGiftLabel: row.existingPackageGiftLabel,
    existingGiftCardTier: row.existingGiftCardTier ?? null,
    existingBuddyTicketCount: Number(row.existingBuddyTicketCount || 0),
    existingVoucherLabel: row.existingVoucherLabel ?? null,
    walkInGiftLabel: row.walkInGiftLabel,
    walkInGiftCardTier: row.walkInGiftCardTier ?? null,
    walkInBuddyTicketCount: Number(row.walkInBuddyTicketCount || 0),
    walkInVoucherLabel: row.walkInVoucherLabel ?? null,
  };
}

export function mapLogRecord(row: SafeAny, campaignName?: string, campaignType?: CcCampaignType): CcCampaignLogDto {
  return {
    id: Number(row.id),
    campaignId: Number(row.campaignId),
    campaignName: campaignName || row.campaign?.name || '',
    campaignType: (campaignType || row.campaign?.campaignType || 'COUNTER_GIFT_MATRIX') as CcCampaignType,
    logType: row.logType,
    occurredAt: toIsoDate(row.occurredAt) || '',
    customerName: row.customerName ?? null,
    customerPhone: row.customerPhone ?? null,
    invoiceCode: row.invoiceCode ?? null,
    customerGroup: row.customerGroup ?? null,
    paymentAmount: Number(row.paymentAmount || 0),
    matchedTierId: row.matchedTierId != null ? Number(row.matchedTierId) : null,
    matchedThreshold: row.matchedThreshold != null ? Number(row.matchedThreshold) : null,
    resolvedGiftSummary: row.resolvedGiftSummary ?? null,
    resolvedGiftCardTier: row.resolvedGiftCardTier ?? null,
    resolvedBuddyTicketCount: Number(row.resolvedBuddyTicketCount || 0),
    resolvedVoucherLabel: row.resolvedVoucherLabel ?? null,
    partnerActivityType: row.partnerActivityType ?? null,
    reachCount: Number(row.reachCount || 0),
    conversionCount: Number(row.conversionCount || 0),
    revenueAmount: Number(row.revenueAmount || 0),
    staffId: row.staffId != null ? Number(row.staffId) : null,
    staffName: row.staffName ?? null,
    note: row.note ?? null,
    createdByStaffId: row.createdByStaffId != null ? Number(row.createdByStaffId) : null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export function buildMetricsSummary(
  campaign: SafeAny,
  logs: SafeAny[],
  counterConfig: CcCounterGiftMatrixConfig | null,
  partnerConfig: CcPartnerOutreachConfig | null
): CcCampaignMetricsSummary {
  let totalRevenue = 0;
  let totalGiftsIssued = 0;
  let totalBuddyTicketsIssued = 0;
  let totalVouchersIssued = 0;
  let totalReach = 0;
  let totalConversions = 0;

  for (const log of logs) {
    totalRevenue += Number(log.revenueAmount || 0);
    if (log.logType === 'COUNTER_GIFT_ISSUE') {
      if (log.matchedThreshold && Number(log.matchedThreshold) > 0) totalGiftsIssued += 1;
      totalBuddyTicketsIssued += Number(log.resolvedBuddyTicketCount || 0);
      if (log.resolvedVoucherLabel) totalVouchersIssued += 1;
    } else {
      totalReach += Number(log.reachCount || 0);
      totalConversions += Number(log.conversionCount || 0);
    }
  }

  const targetRevenue =
    campaign.campaignType === 'COUNTER_GIFT_MATRIX'
      ? Number(counterConfig?.monthlyTotalTarget || 0)
      : Number(partnerConfig?.targetRevenue || 0);

  return {
    logCount: logs.length,
    totalRevenue,
    totalGiftsIssued,
    totalBuddyTicketsIssued,
    totalVouchersIssued,
    totalReach,
    totalConversions,
    targetRevenue,
    targetCompletionPct: computeTargetCompletionPct(totalRevenue, targetRevenue),
  };
}

export function mapCampaignRow(row: SafeAny, logs: SafeAny[] = []): CcCampaignDto {
  const campaignType = row.campaignType as CcCampaignType;
  const partnerConfig =
    campaignType === 'PARTNER_OUTREACH' || row.partnerConfigJson
      ? safeJsonParse<CcPartnerOutreachConfig>(row.partnerConfigJson)
      : null;
  const parsedCounter =
    campaignType === 'COUNTER_GIFT_MATRIX' || row.counterConfigJson
      ? safeJsonParse<CcCounterGiftMatrixConfig>(row.counterConfigJson)
      : null;
  const tiers = Array.isArray(row.giftTiers)
    ? [...row.giftTiers].sort((a, b) => Number(a.thresholdAmount) - Number(b.thresholdAmount)).map(mapTierRecord)
    : parsedCounter?.tiers || [];
  const counterConfig = parsedCounter ? { ...parsedCounter, ruleMode: 'HIGHEST_TIER_ONLY' as const, tiers } : null;

  const tasks = Array.isArray(row.tasks) ? row.tasks : [];
  const todayStr = new Date().toISOString().slice(0, 10);
  const taskStats = {
    total: tasks.length,
    done: tasks.filter((t: SafeAny) => t.status === 'DONE').length,
    overdue: tasks.filter((t: SafeAny) => t.status !== 'DONE' && t.dueDate && toIsoDate(t.dueDate)! < todayStr).length,
  };
  const budgetItems = Array.isArray(row.budgetItems) ? row.budgetItems : [];
  const budgetSpent = budgetItems.reduce((acc: number, item: SafeAny) => acc + Number(item.actualAmount || 0), 0);

  const rawLifecycle = String(row.lifecycleStage || '').trim();
  const lifecycleStage: MarketingCampaignLifecycleStage = VALID_LIFECYCLES.has(
    rawLifecycle as MarketingCampaignLifecycleStage
  )
    ? (rawLifecycle as MarketingCampaignLifecycleStage)
    : mapOperationalStatusToLifecycle(row.status);
  const rawHealth = String(row.healthStatus || 'ON_TRACK').trim();
  const healthStatus: MarketingCampaignHealth = VALID_HEALTH_STATUSES.has(rawHealth as MarketingCampaignHealth)
    ? (rawHealth as MarketingCampaignHealth)
    : 'ON_TRACK';

  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    campaignType,
    status: row.status as CcCampaignStatus,
    periodMonth: row.periodMonth ?? null,
    startDate: toIsoDate(row.startDate),
    endDate: toIsoDate(row.endDate),
    description: row.description ?? null,
    partnerConfig,
    counterConfig,
    createdByStaffId: row.createdByStaffId != null ? Number(row.createdByStaffId) : null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
    templateId: row.templateId != null ? Number(row.templateId) : null,
    partnerId: row.partnerId != null ? Number(row.partnerId) : null,
    partnerName: row.partner?.name ?? partnerConfig?.partnerName ?? null,
    lifecycleStage,
    healthStatus,
    ownerStaffId: row.ownerStaffId != null ? Number(row.ownerStaffId) : null,
    ownerName: row.ownerName ?? row.createdByName ?? null,
    businessGoal: row.businessGoal ?? null,
    targetAudience: row.targetAudience ?? null,
    branchCodes: safeJsonParse<string[]>(row.branchCodesJson) || [],
    channels: safeJsonParse<string[]>(row.channelsJson) || [],
    members: safeJsonParse<CcCampaignMemberDto[]>(row.membersJson) || [],
    budgetPlanned: Number(row.budgetPlanned || 0),
    budgetSpent,
    policyVersion: Number(row.policyVersion || 1),
    clonedFromId: row.clonedFromId != null ? Number(row.clonedFromId) : null,
    taskStats,
    assetCount: Array.isArray(row.assets) ? row.assets.length : 0,
    metrics: buildMetricsSummary(row, logs, counterConfig, partnerConfig),
  };
}
