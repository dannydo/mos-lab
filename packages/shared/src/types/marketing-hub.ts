import type {
  CcCampaignDto,
  CcCampaignLogDto,
  CcCampaignStatus,
  CcCampaignType,
  CcCounterGiftMatrixConfig,
  CcPartnerOutreachConfig,
} from './cc-campaign.js';

export type MarketingCampaignLifecycleStage =
  'IDEA' | 'PLANNING' | 'PRODUCTION' | 'APPROVAL' | 'READY_TO_LAUNCH' | 'LIVE' | 'REVIEW' | 'CLOSED';

export type MarketingCampaignHealth = 'ON_TRACK' | 'AT_RISK' | 'BLOCKED';

export type MarketingPartnerPipelineStage = 'LEAD' | 'CONTACTED' | 'NEGOTIATING' | 'ACTIVE' | 'PAUSED' | 'CLOSED';

export type MarketingTaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type MarketingTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type MarketingAssetType = 'POSTER' | 'BRIEF' | 'EMAIL_TEMPLATE' | 'LANDING_LINK' | 'POLICY_DOC' | 'OTHER';

export type MarketingAssetApprovalStatus = 'DRAFT' | 'REVIEW' | 'APPROVED' | 'REJECTED';

export type MarketingBudgetCategory =
  'GIFT_COST' | 'PARTNER_FEE' | 'DESIGN_PRODUCTION' | 'ADS_MEDIA' | 'EVENT_ACTIVATION' | 'OTHER';

export interface CcCampaignMemberDto {
  staffId?: number | null;
  name: string;
  role: string;
}

export interface CcCampaignTemplateDto {
  id: number;
  code: string;
  name: string;
  campaignType: CcCampaignType;
  description?: string | null;
  isSystem: boolean;
  isActive: boolean;
  defaultCounterConfig?: CcCounterGiftMatrixConfig | null;
  defaultPartnerConfig?: CcPartnerOutreachConfig | null;
  defaultChecklist: Array<{ title: string; isMilestone?: boolean; isLaunchBlocker?: boolean }>;
  createdByStaffId?: number | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCcCampaignTemplateDto {
  code?: string;
  name: string;
  campaignType: CcCampaignType;
  description?: string | null;
  defaultCounterConfig?: CcCounterGiftMatrixConfig | null;
  defaultPartnerConfig?: CcPartnerOutreachConfig | null;
  defaultChecklist?: Array<{ title: string; isMilestone?: boolean; isLaunchBlocker?: boolean }>;
}

export interface MarketingPartnerDto {
  id: number;
  code: string;
  name: string;
  industry?: string | null;
  website?: string | null;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactChannel?: string | null;
  pipelineStage: MarketingPartnerPipelineStage;
  defaultOfferSummary?: string | null;
  notes?: string | null;
  ownerStaffId?: number | null;
  ownerName?: string | null;
  campaignCount: number;
  activeCampaignCount: number;
  totalRevenue: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarketingPartnerDto {
  code?: string;
  name: string;
  industry?: string | null;
  website?: string | null;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactChannel?: string | null;
  pipelineStage?: MarketingPartnerPipelineStage;
  defaultOfferSummary?: string | null;
  notes?: string | null;
  ownerStaffId?: number | null;
  ownerName?: string | null;
}

export type UpdateMarketingPartnerDto = Partial<CreateMarketingPartnerDto>;

export interface MarketingPartnerLogDto {
  id: number;
  partnerId: number;
  campaignId?: number | null;
  logType: string;
  summary: string;
  deliverableRef?: string | null;
  occurredAt: string;
  actorStaffId?: number | null;
  actorName?: string | null;
  createdAt: string;
}

export interface CreateMarketingPartnerLogDto {
  campaignId?: number | null;
  logType: string;
  summary: string;
  deliverableRef?: string | null;
  occurredAt?: string;
}

export interface MarketingCampaignTaskDto {
  id: number;
  campaignId: number;
  campaignName?: string;
  title: string;
  description?: string | null;
  status: MarketingTaskStatus;
  priority: MarketingTaskPriority;
  assigneeStaffId?: number | null;
  assigneeName?: string | null;
  dueDate?: string | null;
  isMilestone: boolean;
  isLaunchBlocker: boolean;
  completedAt?: string | null;
  createdByStaffId?: number | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarketingCampaignTaskDto {
  campaignId: number;
  title: string;
  description?: string | null;
  status?: MarketingTaskStatus;
  priority?: MarketingTaskPriority;
  assigneeStaffId?: number | null;
  assigneeName?: string | null;
  dueDate?: string | null;
  isMilestone?: boolean;
  isLaunchBlocker?: boolean;
}

export type UpdateMarketingCampaignTaskDto = Partial<Omit<CreateMarketingCampaignTaskDto, 'campaignId'>>;

export interface MarketingCampaignAssetDto {
  id: number;
  campaignId?: number | null;
  campaignName?: string | null;
  partnerId?: number | null;
  partnerName?: string | null;
  title: string;
  assetType: MarketingAssetType;
  fileName?: string | null;
  assetUrl: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  approvalStatus: MarketingAssetApprovalStatus;
  notes?: string | null;
  uploadedByStaffId?: number | null;
  uploadedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarketingCampaignAssetDto {
  campaignId?: number | null;
  partnerId?: number | null;
  title: string;
  assetType: MarketingAssetType;
  fileName?: string | null;
  assetUrl: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  approvalStatus?: MarketingAssetApprovalStatus;
  notes?: string | null;
}

export interface UpdateMarketingCampaignAssetDto {
  campaignId?: number | null;
  partnerId?: number | null;
  title?: string;
  assetType?: MarketingAssetType;
  approvalStatus?: MarketingAssetApprovalStatus;
  notes?: string | null;
}

export interface MarketingCampaignBudgetItemDto {
  id: number;
  campaignId: number;
  campaignName?: string;
  category: MarketingBudgetCategory;
  title: string;
  plannedAmount: number;
  actualAmount: number;
  spentAt?: string | null;
  note?: string | null;
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarketingCampaignBudgetItemDto {
  campaignId: number;
  category: MarketingBudgetCategory;
  title: string;
  plannedAmount: number;
  actualAmount: number;
  spentAt?: string | null;
  note?: string | null;
}

export interface MarketingCampaignActivityDto {
  id: number;
  campaignId: number;
  action: string;
  detail: string;
  policyVersion: number;
  actorStaffId?: number | null;
  actorName?: string | null;
  createdAt: string;
}

export interface MarketingCampaignLaunchReadiness {
  ready: boolean;
  missingRequirements: string[];
}

export interface MarketingCampaignDetailDto {
  campaign: CcCampaignDto;
  partner: MarketingPartnerDto | null;
  template: CcCampaignTemplateDto | null;
  tasks: MarketingCampaignTaskDto[];
  assets: MarketingCampaignAssetDto[];
  budgetItems: MarketingCampaignBudgetItemDto[];
  logs: CcCampaignLogDto[];
  activities: MarketingCampaignActivityDto[];
  launchReadiness: MarketingCampaignLaunchReadiness;
}

export interface MarketingHubOverviewResponse {
  projectOwner: string;
  totalCampaigns: number;
  liveCampaigns: number;
  totalPartners: number;
  activePartners: number;
  openTasks: number;
  overdueTasks: number;
  totalAssets: number;
  totalBudgetPlanned: number;
  totalBudgetSpent: number;
  totalActualRevenue: number;
  totalTargetRevenue: number;
  byLifecycle: Record<MarketingCampaignLifecycleStage, number>;
  byHealth: Record<MarketingCampaignHealth, number>;
  campaigns: CcCampaignDto[];
  upcomingMilestones: MarketingCampaignTaskDto[];
}

export const MARKETING_LIFECYCLE_LABELS: Record<MarketingCampaignLifecycleStage, string> = {
  IDEA: 'Ý tưởng (Idea)',
  PLANNING: 'Lập kế hoạch (Planning)',
  PRODUCTION: 'Sản xuất nội dung (Production)',
  APPROVAL: 'Chờ duyệt (Approval)',
  READY_TO_LAUNCH: 'Sẵn sàng chạy (Ready)',
  LIVE: 'Đang chạy (Live)',
  REVIEW: 'Đánh giá (Review)',
  CLOSED: 'Đã đóng (Closed)',
};

export const MARKETING_LIFECYCLE_ORDER: readonly MarketingCampaignLifecycleStage[] = [
  'IDEA',
  'PLANNING',
  'PRODUCTION',
  'APPROVAL',
  'READY_TO_LAUNCH',
  'LIVE',
  'REVIEW',
  'CLOSED',
];

export const MARKETING_HEALTH_LABELS: Record<MarketingCampaignHealth, string> = {
  ON_TRACK: 'Đúng tiến độ',
  AT_RISK: 'Có rủi ro',
  BLOCKED: 'Đang bị chặn',
};

export const MARKETING_PARTNER_STAGE_LABELS: Record<MarketingPartnerPipelineStage, string> = {
  LEAD: 'Tiếp cận mới',
  CONTACTED: 'Đã liên hệ',
  NEGOTIATING: 'Đang đàm phán',
  ACTIVE: 'Đang hợp tác',
  PAUSED: 'Tạm dừng',
  CLOSED: 'Đã kết thúc',
};

export const MARKETING_TASK_STATUS_LABELS: Record<MarketingTaskStatus, string> = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang thực hiện',
  REVIEW: 'Chờ duyệt',
  DONE: 'Hoàn thành',
};

export const MARKETING_TASK_PRIORITY_LABELS: Record<MarketingTaskPriority, string> = {
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
  URGENT: 'Khẩn cấp',
};

export const MARKETING_ASSET_TYPE_LABELS: Record<MarketingAssetType, string> = {
  POSTER: 'Poster / Thiết kế',
  BRIEF: 'Brief / Đề bài',
  EMAIL_TEMPLATE: 'Mẫu Email',
  LANDING_LINK: 'Link Landing / Drive',
  POLICY_DOC: 'Chính sách / Thể lệ',
  OTHER: 'Tài liệu khác',
};

export const MARKETING_ASSET_APPROVAL_LABELS: Record<MarketingAssetApprovalStatus, string> = {
  DRAFT: 'Bản nháp',
  REVIEW: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Cần sửa lại',
};

export const MARKETING_BUDGET_CATEGORY_LABELS: Record<MarketingBudgetCategory, string> = {
  GIFT_COST: 'Chi phí quà tặng / Voucher',
  PARTNER_FEE: 'Chi phí đối tác / Co-marketing',
  DESIGN_PRODUCTION: 'Thiết kế & In ấn',
  ADS_MEDIA: 'Quảng cáo & Media',
  EVENT_ACTIVATION: 'Sự kiện / Kích hoạt tại quầy',
  OTHER: 'Chi phí khác',
};

export const MARKETING_CHANNEL_OPTIONS: readonly string[] = [
  'Quầy Salon (CC)',
  'Đối tác bên ngoài',
  'Zalo OA',
  'Facebook / Fanpage',
  'Email Marketing',
  'OmiCall / Telesales',
  'Booking / App',
];

export const DEFAULT_PROJECT_OWNER_NAME = 'Nguyễn Quang Khải';

export function mapOperationalStatusToLifecycle(
  status?: CcCampaignStatus | string | null
): MarketingCampaignLifecycleStage {
  if (status === 'ACTIVE') return 'LIVE';
  if (status === 'COMPLETED') return 'CLOSED';
  if (status === 'ARCHIVED') return 'CLOSED';
  return 'PLANNING';
}

/**
 * Enforces Khải's V1.1 governance rule:
 * A campaign must NEVER transition to LIVE without satisfying its launch readiness checklist.
 */
export function evaluateCampaignLaunchReadiness(params: {
  campaign: Pick<
    CcCampaignDto,
    | 'name'
    | 'campaignType'
    | 'ownerName'
    | 'businessGoal'
    | 'description'
    | 'startDate'
    | 'endDate'
    | 'partnerConfig'
    | 'counterConfig'
    | 'partnerId'
  >;
  tasks?: ReadonlyArray<Pick<MarketingCampaignTaskDto, 'title' | 'status' | 'isLaunchBlocker'>>;
  assets?: ReadonlyArray<Pick<MarketingCampaignAssetDto, 'id' | 'approvalStatus'>>;
}): MarketingCampaignLaunchReadiness {
  const { campaign, tasks = [], assets = [] } = params;
  const missingRequirements: string[] = [];

  if (!String(campaign.ownerName || '').trim()) {
    missingRequirements.push('Chưa chỉ định Campaign Owner.');
  }
  if (!String(campaign.businessGoal || campaign.description || '').trim()) {
    missingRequirements.push('Chưa có mục tiêu kinh doanh / mô tả triển khai.');
  }
  if (!campaign.startDate || !campaign.endDate) {
    missingRequirements.push('Chưa thiết lập timeline (Từ ngày - Đến ngày).');
  }

  if (campaign.campaignType === 'COUNTER_GIFT_MATRIX') {
    const tiers = campaign.counterConfig?.tiers || [];
    if (tiers.length === 0) {
      missingRequirements.push('Ma trận quà tặng tại quầy chưa có mốc thanh toán.');
    }
    if (!campaign.counterConfig || Number(campaign.counterConfig.monthlyTotalTarget || 0) <= 0) {
      missingRequirements.push('Chưa thiết lập Target doanh thu tháng cho chiến dịch quầy.');
    }
  } else if (campaign.campaignType === 'PARTNER_OUTREACH') {
    if (!campaign.partnerId && !String(campaign.partnerConfig?.partnerName || '').trim()) {
      missingRequirements.push('Chưa gắn đối tác triển khai.');
    }
    if (!String(campaign.partnerConfig?.offerSummary || '').trim()) {
      missingRequirements.push('Chưa cấu hình mức ưu đãi đối tác.');
    }
    const hasPosterOrAsset =
      Boolean(campaign.partnerConfig?.posterUrl) ||
      assets.length > 0 ||
      campaign.partnerConfig?.emailStatus === 'SENT' ||
      campaign.partnerConfig?.emailStatus === 'CONFIRMED';
    if (!hasPosterOrAsset) {
      missingRequirements.push('Cần có ít nhất 1 Poster/Asset hoặc đã gửi/xác nhận Email đối tác.');
    }
  }

  const blockingTasks = tasks.filter((t) => t.isLaunchBlocker && t.status !== 'DONE');
  if (blockingTasks.length > 0) {
    missingRequirements.push(
      `Còn ${blockingTasks.length} task chặn khởi chạy chưa hoàn thành (${blockingTasks
        .map((t) => t.title)
        .slice(0, 2)
        .join(', ')}).`
    );
  }

  return {
    ready: missingRequirements.length === 0,
    missingRequirements,
  };
}
