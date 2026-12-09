export type CcCampaignType =
  | 'PARTNER_OUTREACH'
  | 'COUNTER_GIFT_MATRIX'
  | 'ACQUISITION'
  | 'REFERRAL'
  | 'RETENTION'
  | 'REACTIVATION'
  | 'UPSELL'
  | 'PRODUCT_LAUNCH';

export type CcCampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CANCELLED' | 'COMPLETED' | 'ARCHIVED';

export type CcPartnerEmailStatus = 'NOT_SENT' | 'DRAFTED' | 'SENT' | 'CONFIRMED';

export type CcCounterCustomerGroup = 'EXISTING_PACKAGE' | 'WALK_IN_NEW_PACKAGE';

export type CcGiftMatrixRule = 'HIGHEST_TIER_ONLY';

export type CcCampaignLogType = 'COUNTER_GIFT_ISSUE' | 'PARTNER_OUTREACH_ACTIVITY';

export type CcPartnerActivityType = 'EMAIL_SENT' | 'POSTER_SENT' | 'PARTNER_FOLLOWUP' | 'CUSTOMER_REDEEMED';

export interface CcPartnerOutreachConfig {
  partnerName: string;
  offerSummary: string;
  discountPercent?: number | null;
  promoCode?: string | null;
  targetAudience?: string | null;
  emailSubject?: string | null;
  emailContent?: string | null;
  emailStatus: CcPartnerEmailStatus;
  emailSentAt?: string | null;
  posterFileName?: string | null;
  posterUrl?: string | null;
  posterMimeType?: string | null;
  posterSizeBytes?: number | null;
  targetReach: number;
  targetConversions: number;
  targetRevenue: number;
  contactPerson?: string | null;
  contactChannel?: string | null;
  notes?: string | null;
}

export interface CcGiftMatrixTierDto {
  id?: number;
  tierOrder: number;
  thresholdAmount: number;
  thresholdLabel?: string | null;
  existingPackageGiftLabel: string;
  existingGiftCardTier?: string | null;
  existingBuddyTicketCount: number;
  existingVoucherLabel?: string | null;
  walkInGiftLabel: string;
  walkInGiftCardTier?: string | null;
  walkInBuddyTicketCount: number;
  walkInVoucherLabel?: string | null;
}

export interface CcCounterGiftMatrixConfig {
  ruleMode: CcGiftMatrixRule;
  existingGroupLabel: string;
  walkInGroupLabel: string;
  campaignMessage: string;
  dailyPerCcTarget: number;
  monthlyPerCcTarget: number;
  teamDailyTarget: number;
  teamSize: number;
  workingDays: number;
  monthlyTotalTarget: number;
  tiers: CcGiftMatrixTierDto[];
}

export interface CcCampaignMetricsSummary {
  logCount: number;
  totalRevenue: number;
  totalGiftsIssued: number;
  totalBuddyTicketsIssued: number;
  totalVouchersIssued: number;
  totalReach: number;
  totalConversions: number;
  targetRevenue: number;
  targetCompletionPct: number;
}

export interface CcCampaignDto {
  id: number;
  code: string;
  name: string;
  campaignType: CcCampaignType;
  status: CcCampaignStatus;
  periodMonth?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
  partnerConfig?: CcPartnerOutreachConfig | null;
  counterConfig?: CcCounterGiftMatrixConfig | null;
  createdByStaffId?: number | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  templateId?: number | null;
  partnerId?: number | null;
  partnerName?: string | null;
  lifecycleStage?:
    | 'IDEA'
    | 'PLANNING'
    | 'PRODUCTION'
    | 'APPROVAL'
    | 'READY_TO_LAUNCH'
    | 'LIVE'
    | 'REVIEW'
    | 'CLOSED';
  healthStatus?: 'ON_TRACK' | 'AT_RISK' | 'BLOCKED';
  ownerStaffId?: number | null;
  ownerName?: string | null;
  businessGoal?: string | null;
  targetAudience?: string | null;
  branchCodes?: string[];
  channels?: string[];
  members?: Array<{ staffId?: number | null; name: string; role: string }>;
  budgetPlanned?: number;
  budgetSpent?: number;
  policyVersion?: number;
  clonedFromId?: number | null;
  taskStats?: { total: number; done: number; overdue: number };
  assetCount?: number;
  metrics: CcCampaignMetricsSummary;
}

export interface CcCampaignLogDto {
  id: number;
  campaignId: number;
  campaignName: string;
  campaignType: CcCampaignType;
  logType: CcCampaignLogType;
  occurredAt: string;
  customerName?: string | null;
  customerPhone?: string | null;
  invoiceCode?: string | null;
  customerGroup?: CcCounterCustomerGroup | null;
  paymentAmount: number;
  matchedTierId?: number | null;
  matchedThreshold?: number | null;
  resolvedGiftSummary?: string | null;
  resolvedGiftCardTier?: string | null;
  resolvedBuddyTicketCount: number;
  resolvedVoucherLabel?: string | null;
  partnerActivityType?: CcPartnerActivityType | null;
  reachCount: number;
  conversionCount: number;
  revenueAmount: number;
  staffId?: number | null;
  staffName?: string | null;
  note?: string | null;
  createdByStaffId?: number | null;
  createdByName?: string | null;
  createdAt: string;
}

export interface CreateCcCampaignDto {
  code?: string;
  name: string;
  campaignType: CcCampaignType;
  status?: CcCampaignStatus;
  periodMonth?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
  partnerConfig?: CcPartnerOutreachConfig | null;
  counterConfig?: CcCounterGiftMatrixConfig | null;
  templateId?: number | null;
  partnerId?: number | null;
  lifecycleStage?:
    | 'IDEA'
    | 'PLANNING'
    | 'PRODUCTION'
    | 'APPROVAL'
    | 'READY_TO_LAUNCH'
    | 'LIVE'
    | 'REVIEW'
    | 'CLOSED';
  healthStatus?: 'ON_TRACK' | 'AT_RISK' | 'BLOCKED';
  ownerStaffId?: number | null;
  ownerName?: string | null;
  businessGoal?: string | null;
  targetAudience?: string | null;
  branchCodes?: string[];
  channels?: string[];
  members?: Array<{ staffId?: number | null; name: string; role: string }>;
  budgetPlanned?: number;
  policyVersion?: number;
}

export type UpdateCcCampaignDto = Partial<CreateCcCampaignDto>;

export interface CreateCcCampaignLogDto {
  occurredAt: string;
  customerName?: string | null;
  customerPhone?: string | null;
  invoiceCode?: string | null;
  customerGroup?: CcCounterCustomerGroup | null;
  paymentAmount?: number;
  partnerActivityType?: CcPartnerActivityType | null;
  reachCount?: number;
  conversionCount?: number;
  revenueAmount?: number;
  staffId?: number | null;
  staffName?: string | null;
  note?: string | null;
}

export interface CcCampaignTierBreakdownItem {
  thresholdAmount: number;
  thresholdLabel: string;
  totalCount: number;
  existingCount: number;
  walkInCount: number;
  giftCardCount: number;
  buddyTicketCount: number;
  voucherCount: number;
  totalPaymentAmount: number;
}

export interface CcCounterMatrixCampaignReportItem {
  campaignId: number;
  campaignCode: string;
  campaignName: string;
  status: CcCampaignStatus;
  dailyPerCcTarget: number;
  monthlyPerCcTarget: number;
  teamDailyTarget: number;
  teamSize: number;
  workingDays: number;
  monthlyTotalTarget: number;
  actualRevenue: number;
  remainingRevenue: number;
  completionPct: number;
  totalGiftsIssued: number;
  existingGroupCount: number;
  walkInGroupCount: number;
  totalBuddyTicketsIssued: number;
  totalVouchersIssued: number;
  tierBreakdown: CcCampaignTierBreakdownItem[];
}

export interface CcPartnerOutreachCampaignReportItem {
  campaignId: number;
  campaignCode: string;
  campaignName: string;
  status: CcCampaignStatus;
  partnerName: string;
  offerSummary: string;
  promoCode?: string | null;
  emailStatus: CcPartnerEmailStatus;
  hasPoster: boolean;
  posterUrl?: string | null;
  posterFileName?: string | null;
  targetReach: number;
  actualReach: number;
  targetConversions: number;
  actualConversions: number;
  conversionRatePct: number;
  targetRevenue: number;
  actualRevenue: number;
  completionPct: number;
  activityCount: number;
}

export interface CcCampaignReportOverview {
  totalCampaigns: number;
  activeCampaigns: number;
  partnerCampaignCount: number;
  counterCampaignCount: number;
  totalTargetRevenue: number;
  totalActualRevenue: number;
  remainingTargetRevenue: number;
  targetCompletionPct: number;
  totalCounterRevenue: number;
  totalPartnerRevenue: number;
  totalGiftsIssued: number;
  totalBuddyTicketsIssued: number;
  totalVouchersIssued: number;
  totalPartnerReach: number;
  totalPartnerConversions: number;
  partnerConversionRatePct: number;
}

export interface CcCampaignReportResponse {
  period: {
    dateFrom: string;
    dateTo: string;
  };
  overview: CcCampaignReportOverview;
  counterMatrixSummary: CcCounterMatrixCampaignReportItem[];
  partnerOutreachSummary: CcPartnerOutreachCampaignReportItem[];
  recentLogs: CcCampaignLogDto[];
}

export interface ResolvedCounterGiftMatch {
  matched: boolean;
  tier: CcGiftMatrixTierDto | null;
  matchedThreshold: number;
  giftSummary: string;
  giftCardTier: string | null;
  buddyTicketCount: number;
  voucherLabel: string | null;
}

export const CC_CAMPAIGN_TYPE_LABELS: Record<CcCampaignType, string> = {
  COUNTER_GIFT_MATRIX: 'Tặng quà & mở gói tại quầy',
  PARTNER_OUTREACH: 'Đối tác bên ngoài',
  ACQUISITION: 'Thu hút khách mới (Acquisition)',
  REFERRAL: 'Giới thiệu bạn bè (Referral)',
  RETENTION: 'Giữ chân khách hàng (Retention)',
  REACTIVATION: 'Kích hoạt lại khách cũ (Reactivation)',
  UPSELL: 'Nâng cấp gói / Upsell',
  PRODUCT_LAUNCH: 'Ra mắt dịch vụ / Sản phẩm mới',
};

export const CC_CAMPAIGN_STATUS_LABELS: Record<CcCampaignStatus, string> = {
  DRAFT: 'Nháp (Plan)',
  ACTIVE: 'Đang chạy',
  PAUSED: 'Tạm dừng',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Hoàn thành',
  ARCHIVED: 'Lưu trữ',
};

export const CC_PARTNER_EMAIL_STATUS_LABELS: Record<CcPartnerEmailStatus, string> = {
  NOT_SENT: 'Chưa gửi mail',
  DRAFTED: 'Đã soạn nội dung',
  SENT: 'Đã gửi mail đối tác',
  CONFIRMED: 'Đối tác đã xác nhận',
};

export const CC_COUNTER_GROUP_LABELS: Record<CcCounterCustomerGroup, string> = {
  EXISTING_PACKAGE: 'Khách còn gói / còn lần / còn hạn → Renew sớm',
  WALK_IN_NEW_PACKAGE: 'Khách lẻ → Mở gói mới',
};

export const CC_PARTNER_ACTIVITY_LABELS: Record<CcPartnerActivityType, string> = {
  EMAIL_SENT: 'Gửi mail / tài liệu cho đối tác',
  POSTER_SENT: 'Bàn giao poster / ấn phẩm',
  PARTNER_FOLLOWUP: 'Follow-up đối tác',
  CUSTOMER_REDEEMED: 'Khách đối tác phát sinh sử dụng ưu đãi',
};

export const DEFAULT_WINGS_CHRISTMAS_PRESET: CcCounterGiftMatrixConfig = {
  ruleMode: 'HIGHEST_TIER_ONLY',
  existingGroupLabel: 'Khách còn gói / còn lần / còn hạn → Renew sớm',
  walkInGroupLabel: 'Khách lẻ → Mở gói mới',
  campaignMessage:
    'Chính sách đặc quyền Giáng Sinh: áp dụng 1 mốc quà cao nhất tương ứng giá trị thực thanh toán (không cộng dồn nhiều mốc).',
  dailyPerCcTarget: 12_500_000,
  monthlyPerCcTarget: 325_000_000,
  teamDailyTarget: 50_000_000,
  teamSize: 4,
  workingDays: 26,
  monthlyTotalTarget: 1_300_000_000,
  tiers: [
    {
      tierOrder: 1,
      thresholdAmount: 2_000_000,
      thresholdLabel: '2tr',
      existingPackageGiftLabel: 'Gift Card Phổ Thông + Voucher Yeppeum 390K',
      existingGiftCardTier: 'Phổ Thông',
      existingBuddyTicketCount: 0,
      existingVoucherLabel: 'Yeppeum 390K',
      walkInGiftLabel: 'Gift Card Phổ Thông',
      walkInGiftCardTier: 'Phổ Thông',
      walkInBuddyTicketCount: 0,
      walkInVoucherLabel: null,
    },
    {
      tierOrder: 2,
      thresholdAmount: 3_000_000,
      thresholdLabel: '3tr',
      existingPackageGiftLabel: 'Gift Card Phổ Thông Đặc Biệt + Voucher Yeppeum 390K',
      existingGiftCardTier: 'Phổ Thông Đặc Biệt',
      existingBuddyTicketCount: 0,
      existingVoucherLabel: 'Yeppeum 390K',
      walkInGiftLabel: 'Gift Card Phổ Thông + 1 Duo/Buddy Ticket',
      walkInGiftCardTier: 'Phổ Thông',
      walkInBuddyTicketCount: 1,
      walkInVoucherLabel: null,
    },
    {
      tierOrder: 3,
      thresholdAmount: 4_000_000,
      thresholdLabel: '4tr',
      existingPackageGiftLabel: 'Gift Card Phổ Thông Đặc Biệt + 1 Duo/Buddy Ticket + Voucher Yeppeum 390K',
      existingGiftCardTier: 'Phổ Thông Đặc Biệt',
      existingBuddyTicketCount: 1,
      existingVoucherLabel: 'Yeppeum 390K',
      walkInGiftLabel: 'Gift Card Phổ Thông Đặc Biệt + 1 Duo/Buddy Ticket',
      walkInGiftCardTier: 'Phổ Thông Đặc Biệt',
      walkInBuddyTicketCount: 1,
      walkInVoucherLabel: null,
    },
    {
      tierOrder: 4,
      thresholdAmount: 5_000_000,
      thresholdLabel: '5tr',
      existingPackageGiftLabel: 'Gift Card Thương Gia + 1 Duo/Buddy Ticket + Voucher Yeppeum 390K',
      existingGiftCardTier: 'Thương Gia',
      existingBuddyTicketCount: 1,
      existingVoucherLabel: 'Yeppeum 390K',
      walkInGiftLabel: 'Gift Card Phổ Thông Đặc Biệt + 1 Duo/Buddy Ticket + Voucher Yeppeum 390K',
      walkInGiftCardTier: 'Phổ Thông Đặc Biệt',
      walkInBuddyTicketCount: 1,
      walkInVoucherLabel: 'Yeppeum 390K',
    },
    {
      tierOrder: 5,
      thresholdAmount: 6_000_000,
      thresholdLabel: '6tr',
      existingPackageGiftLabel: 'Gift Card Thương Gia + 1 Duo/Buddy Ticket + Voucher Yeppeum 550K',
      existingGiftCardTier: 'Thương Gia',
      existingBuddyTicketCount: 1,
      existingVoucherLabel: 'Yeppeum 550K',
      walkInGiftLabel: 'Gift Card Thương Gia + 1 Duo/Buddy Ticket + Voucher Yeppeum 390K',
      walkInGiftCardTier: 'Thương Gia',
      walkInBuddyTicketCount: 1,
      walkInVoucherLabel: 'Yeppeum 390K',
    },
    {
      tierOrder: 6,
      thresholdAmount: 8_000_000,
      thresholdLabel: '8tr',
      existingPackageGiftLabel: 'Gift Card Hạng Nhất + 1 Duo/Buddy Ticket + Voucher Yeppeum 550K',
      existingGiftCardTier: 'Hạng Nhất',
      existingBuddyTicketCount: 1,
      existingVoucherLabel: 'Yeppeum 550K',
      walkInGiftLabel: 'Gift Card Thương Gia + 2 Duo/Buddy Ticket + Voucher Yeppeum 550K',
      walkInGiftCardTier: 'Thương Gia',
      walkInBuddyTicketCount: 2,
      walkInVoucherLabel: 'Yeppeum 550K',
    },
    {
      tierOrder: 7,
      thresholdAmount: 10_000_000,
      thresholdLabel: '10tr',
      existingPackageGiftLabel: 'Gift Card Hạng Nhất + 2 Duo/Buddy Ticket + Voucher Yeppeum 550K',
      existingGiftCardTier: 'Hạng Nhất',
      existingBuddyTicketCount: 2,
      existingVoucherLabel: 'Yeppeum 550K',
      walkInGiftLabel: 'Gift Card Hạng Nhất + 2 Duo/Buddy Ticket + Voucher Yeppeum 550K',
      walkInGiftCardTier: 'Hạng Nhất',
      walkInBuddyTicketCount: 2,
      walkInVoucherLabel: 'Yeppeum 550K',
    },
  ],
};

export const DEFAULT_PARTNER_IKONIC_PRESET: CcPartnerOutreachConfig = {
  partnerName: 'IKONIC',
  offerSummary: 'Ưu đãi đặc quyền giảm 40% dịch vụ thiết kế mi cho khách hàng & nhân sự IKONIC',
  discountPercent: 40,
  promoCode: 'IKONIC40',
  targetAudience: 'Khách hàng VIP / Hội viên đối tác IKONIC',
  emailSubject: '[Wings Lashes x IKONIC] Thư mời hợp tác ưu đãi đặc quyền 40%',
  emailContent:
    'Kính gửi đội ngũ IKONIC, Wings Lashes trân trọng gửi tặng gói ưu đãi 40% kèm bộ poster truyền thông đính kèm cho hội viên IKONIC trong tháng.',
  emailStatus: 'NOT_SENT',
  emailSentAt: null,
  posterFileName: null,
  posterUrl: null,
  posterMimeType: null,
  posterSizeBytes: null,
  targetReach: 200,
  targetConversions: 30,
  targetRevenue: 90_000_000,
  contactPerson: null,
  contactChannel: 'Email + Zalo',
  notes: null,
};

/**
 * Resolves the single highest gift tier matching `paymentAmount` under the
 * non-stacking `HIGHEST_TIER_ONLY` rule. Lower thresholds are never summed.
 */
export function resolveCounterGiftTier(
  tiers: ReadonlyArray<CcGiftMatrixTierDto>,
  paymentAmount: number,
  customerGroup: CcCounterCustomerGroup
): ResolvedCounterGiftMatch {
  const safeAmount = Number(paymentAmount);
  if (!Number.isFinite(safeAmount) || safeAmount <= 0 || tiers.length === 0) {
    return {
      matched: false,
      tier: null,
      matchedThreshold: 0,
      giftSummary: 'Chưa đạt mốc quà tối thiểu',
      giftCardTier: null,
      buddyTicketCount: 0,
      voucherLabel: null,
    };
  }

  const eligible = [...tiers]
    .filter((tier) => Number(tier.thresholdAmount) > 0 && safeAmount >= Number(tier.thresholdAmount))
    .sort((a, b) => Number(b.thresholdAmount) - Number(a.thresholdAmount));

  const highest = eligible[0];
  if (!highest) {
    return {
      matched: false,
      tier: null,
      matchedThreshold: 0,
      giftSummary: 'Chưa đạt mốc quà tối thiểu',
      giftCardTier: null,
      buddyTicketCount: 0,
      voucherLabel: null,
    };
  }

  const isExisting = customerGroup === 'EXISTING_PACKAGE';
  return {
    matched: true,
    tier: highest,
    matchedThreshold: Number(highest.thresholdAmount),
    giftSummary: (isExisting ? highest.existingPackageGiftLabel : highest.walkInGiftLabel).trim(),
    giftCardTier: (isExisting ? highest.existingGiftCardTier : highest.walkInGiftCardTier) || null,
    buddyTicketCount: Math.max(
      0,
      Math.trunc(Number(isExisting ? highest.existingBuddyTicketCount : highest.walkInBuddyTicketCount) || 0)
    ),
    voucherLabel: (isExisting ? highest.existingVoucherLabel : highest.walkInVoucherLabel) || null,
  };
}

export function validateCounterGiftTiers(tiers: ReadonlyArray<CcGiftMatrixTierDto>): string[] {
  const errors: string[] = [];
  if (!Array.isArray(tiers) || tiers.length === 0) {
    errors.push('Ma trận quà tặng phải có ít nhất 1 mốc thanh toán.');
    return errors;
  }

  const seenThresholds = new Set<number>();
  tiers.forEach((tier, idx) => {
    const label = `Mốc #${idx + 1}`;
    const threshold = Number(tier.thresholdAmount);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      errors.push(`${label}: Giá trị thực thanh toán phải lớn hơn 0đ.`);
    } else if (seenThresholds.has(threshold)) {
      errors.push(`${label}: Bị trùng ngưỡng thanh toán ${threshold.toLocaleString('vi-VN')}đ.`);
    } else {
      seenThresholds.add(threshold);
    }

    if (!String(tier.existingPackageGiftLabel || '').trim()) {
      errors.push(`${label}: Thiếu quà cho nhóm Khách còn gói (Renew sớm).`);
    }
    if (!String(tier.walkInGiftLabel || '').trim()) {
      errors.push(`${label}: Thiếu quà cho nhóm Khách lẻ (Mở gói mới).`);
    }
  });

  return errors;
}

export function computeTargetCompletionPct(actual: number, target: number): number {
  if (!Number.isFinite(actual) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.round((actual / target) * 1000) / 10;
}
