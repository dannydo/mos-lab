import {
  DEFAULT_PARTNER_IKONIC_PRESET,
  DEFAULT_WINGS_CHRISTMAS_PRESET,
  type CcCampaignTemplateDto,
  type CcCounterGiftMatrixConfig,
  type CcPartnerOutreachConfig,
  type MarketingAssetApprovalStatus,
  type MarketingAssetType,
  type MarketingBudgetCategory,
  type MarketingCampaignActivityDto,
  type MarketingCampaignAssetDto,
  type MarketingCampaignBudgetItemDto,
  type MarketingCampaignTaskDto,
  type MarketingPartnerDto,
  type MarketingPartnerLogDto,
  type MarketingPartnerPipelineStage,
  type MarketingTaskPriority,
  type MarketingTaskStatus,
  type SafeAny,
} from '@mos-lab/shared';
import { safeJsonParse, toIsoDate } from './cc-campaign.mappers.js';

export const SYSTEM_TEMPLATE_SEEDS: Array<{
  code: string;
  name: string;
  campaignType: 'COUNTER_GIFT_MATRIX' | 'PARTNER_OUTREACH' | 'ACQUISITION' | 'REFERRAL' | 'RETENTION' | 'REACTIVATION' | 'UPSELL' | 'PRODUCT_LAUNCH';
  description: string;
  defaultCounterConfig: CcCounterGiftMatrixConfig | null;
  defaultPartnerConfig: CcPartnerOutreachConfig | null;
  defaultChecklist: Array<{ title: string; isMilestone?: boolean; isLaunchBlocker?: boolean }>;
}> = [
  {
    code: 'TPL-COUNTER-GIFT-MATRIX',
    name: 'Ma trận Quà tặng & Mở gói tại quầy (Counter Gift Matrix)',
    campaignType: 'COUNTER_GIFT_MATRIX',
    description: 'Áp dụng mốc cao nhất (không cộng dồn) cho Khách còn gói Renew sớm và Khách lẻ Mở gói mới kèm Target KPI CC/Team.',
    defaultCounterConfig: DEFAULT_WINGS_CHRISTMAS_PRESET,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Chốt ma trận quà tặng các mốc 2tr–10tr & quy tắc không cộng dồn', isMilestone: true, isLaunchBlocker: true },
      { title: 'Chốt Target KPI tháng theo CC và Team 4 CC', isMilestone: true, isLaunchBlocker: true },
      { title: 'In standee / bảng quà đặt quầy thu ngân & tư vấn', isMilestone: false, isLaunchBlocker: true },
      { title: 'Training kịch bản tư vấn cho đội ngũ CC', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-PARTNER-OUTREACH',
    name: 'Hợp tác Đối tác Bên ngoài (Partner Outreach)',
    campaignType: 'PARTNER_OUTREACH',
    description: 'Triển khai ưu đãi đồng thương hiệu với đối tác (IKONIC...), quản lý mã ưu đãi, email & poster bàn giao.',
    defaultCounterConfig: null,
    defaultPartnerConfig: DEFAULT_PARTNER_IKONIC_PRESET,
    defaultChecklist: [
      { title: 'Chốt quyền lợi ưu đãi & promo code với đối tác', isMilestone: true, isLaunchBlocker: true },
      { title: 'Thiết kế & duyệt Poster truyền thông', isMilestone: true, isLaunchBlocker: true },
      { title: 'Gửi email chính thức + poster bàn giao cho đối tác', isMilestone: false, isLaunchBlocker: true },
      { title: 'Cấu hình nhận diện mã ưu đãi tại quầy CC', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-ACQUISITION',
    name: 'Thu hút Khách hàng Mới (Acquisition)',
    campaignType: 'ACQUISITION',
    description: 'Chiến dịch thu hút khách hàng mới qua Ads, Fanpage, Booking & ưu đãi trải nghiệm lần đầu.',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Xác định phân khúc khách mới & chi nhánh áp dụng', isMilestone: true, isLaunchBlocker: true },
      { title: 'Hoàn thiện bộ creative & nội dung quảng cáo', isMilestone: false, isLaunchBlocker: true },
      { title: 'Đồng bộ script đặt lịch cho Booker / Telesales', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-REFERRAL',
    name: 'Giới thiệu Bạn bè (Referral / Buddy)',
    campaignType: 'REFERRAL',
    description: 'Chương trình khách hiện hữu giới thiệu bạn mới (Buddy Ticket / Duo / Kim Cương).',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Chốt cơ chế thưởng cho người giới thiệu & người được giới thiệu', isMilestone: true, isLaunchBlocker: true },
      { title: 'Chuẩn bị asset chia sẻ Zalo / QR Referral', isMilestone: false, isLaunchBlocker: true },
    ],
  },
  {
    code: 'TPL-RETENTION',
    name: 'Giữ chân & Gia hạn sớm (Retention)',
    campaignType: 'RETENTION',
    description: 'Chăm sóc khách còn gói / chuẩn bị hết hạn để gia hạn sớm và duy trì tần suất quay lại.',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Lọc tệp khách sắp hết hạn hoặc còn < 2 lần', isMilestone: true, isLaunchBlocker: true },
      { title: 'Cài đặt kịch bản nhắc lịch & ưu đãi gia hạn', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-REACTIVATION',
    name: 'Kích hoạt lại Khách cũ (Reactivation)',
    campaignType: 'REACTIVATION',
    description: 'Chiến dịch gọi lại / nhắn tin đánh thức tệp khách cũ (NYC) quay lại sử dụng dịch vụ.',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Chốt điều kiện tệp khách ngưng hoạt động & ưu đãi kích hoạt', isMilestone: true, isLaunchBlocker: true },
      { title: 'Phân bổ danh sách & kịch bản gọi cho Telesales/CSKH', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-UPSELL',
    name: 'Nâng cấp Dịch vụ & Gói (Upsell)',
    campaignType: 'UPSELL',
    description: 'Tối ưu giá trị đơn hàng bằng nâng cấp thiết kế mi, combo hoặc sản phẩm chăm sóc tại quầy.',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Chốt danh mục dịch vụ nâng cấp & mức ưu đãi kèm theo', isMilestone: true, isLaunchBlocker: true },
      { title: 'Training CC quy trình tư vấn nâng cấp tại quầy', isMilestone: false, isLaunchBlocker: false },
    ],
  },
  {
    code: 'TPL-PRODUCT-LAUNCH',
    name: 'Ra mắt Dịch vụ / Sản phẩm Mới (Product Launch)',
    campaignType: 'PRODUCT_LAUNCH',
    description: 'Kế hoạch ra mắt kỹ thuật mi mới hoặc dòng sản phẩm mới toàn hệ thống.',
    defaultCounterConfig: null,
    defaultPartnerConfig: null,
    defaultChecklist: [
      { title: 'Hoàn tất tài liệu kỹ thuật & giá bán chính thức', isMilestone: true, isLaunchBlocker: true },
      { title: 'Đào tạo CV & CC trước ngày mở bán', isMilestone: true, isLaunchBlocker: true },
      { title: 'Phát hành bộ hình ảnh & thông điệp truyền thông', isMilestone: false, isLaunchBlocker: true },
    ],
  },
];

export function mapTemplateRow(row: SafeAny): CcCampaignTemplateDto {
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    campaignType: row.campaignType,
    description: row.description ?? null,
    isSystem: Boolean(row.isSystem),
    isActive: Boolean(row.isActive),
    defaultCounterConfig: safeJsonParse<CcCounterGiftMatrixConfig>(row.defaultCounterJson),
    defaultPartnerConfig: safeJsonParse<CcPartnerOutreachConfig>(row.defaultPartnerJson),
    defaultChecklist: safeJsonParse(row.defaultChecklistJson) || [],
    createdByStaffId: row.createdByStaffId != null ? Number(row.createdByStaffId) : null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function mapPartnerRow(row: SafeAny): MarketingPartnerDto {
  const campaigns = Array.isArray(row.campaigns) ? row.campaigns.filter((c: SafeAny) => !c.deletedAt) : [];
  let totalRevenue = 0;
  let activeCampaignCount = 0;
  for (const camp of campaigns) {
    if (camp.status === 'ACTIVE' || camp.lifecycleStage === 'LIVE') activeCampaignCount += 1;
    for (const log of camp.logs || []) {
      totalRevenue += Number(log.revenueAmount || 0);
    }
  }
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    industry: row.industry ?? null,
    website: row.website ?? null,
    contactPerson: row.contactPerson ?? null,
    contactEmail: row.contactEmail ?? null,
    contactPhone: row.contactPhone ?? null,
    contactChannel: row.contactChannel ?? null,
    pipelineStage: (row.pipelineStage || 'LEAD') as MarketingPartnerPipelineStage,
    defaultOfferSummary: row.defaultOfferSummary ?? null,
    notes: row.notes ?? null,
    ownerStaffId: row.ownerStaffId != null ? Number(row.ownerStaffId) : null,
    ownerName: row.ownerName ?? null,
    campaignCount: campaigns.length,
    activeCampaignCount,
    totalRevenue,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function mapPartnerLogRow(row: SafeAny): MarketingPartnerLogDto {
  return {
    id: Number(row.id),
    partnerId: Number(row.partnerId),
    campaignId: row.campaignId != null ? Number(row.campaignId) : null,
    logType: row.logType,
    summary: row.summary,
    deliverableRef: row.deliverableRef ?? null,
    occurredAt: row.occurredAt instanceof Date ? row.occurredAt.toISOString() : String(row.occurredAt),
    actorStaffId: row.actorStaffId != null ? Number(row.actorStaffId) : null,
    actorName: row.actorName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

export function mapTaskRow(row: SafeAny): MarketingCampaignTaskDto {
  return {
    id: Number(row.id),
    campaignId: Number(row.campaignId),
    campaignName: row.campaign?.name,
    title: row.title,
    description: row.description ?? null,
    status: (row.status || 'TODO') as MarketingTaskStatus,
    priority: (row.priority || 'MEDIUM') as MarketingTaskPriority,
    assigneeStaffId: row.assigneeStaffId != null ? Number(row.assigneeStaffId) : null,
    assigneeName: row.assigneeName ?? null,
    dueDate: toIsoDate(row.dueDate),
    isMilestone: Boolean(row.isMilestone),
    isLaunchBlocker: Boolean(row.isLaunchBlocker),
    completedAt: row.completedAt instanceof Date ? row.completedAt.toISOString() : row.completedAt ?? null,
    createdByStaffId: row.createdByStaffId != null ? Number(row.createdByStaffId) : null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function mapAssetRow(row: SafeAny): MarketingCampaignAssetDto {
  return {
    id: Number(row.id),
    campaignId: row.campaignId != null ? Number(row.campaignId) : null,
    campaignName: row.campaign?.name ?? null,
    partnerId: row.partnerId != null ? Number(row.partnerId) : null,
    partnerName: row.partner?.name ?? null,
    title: row.title,
    assetType: (row.assetType || 'POSTER') as MarketingAssetType,
    fileName: row.fileName ?? null,
    assetUrl: row.assetUrl,
    mimeType: row.mimeType ?? null,
    sizeBytes: row.sizeBytes != null ? Number(row.sizeBytes) : null,
    approvalStatus: (row.approvalStatus || 'DRAFT') as MarketingAssetApprovalStatus,
    notes: row.notes ?? null,
    uploadedByStaffId: row.uploadedByStaffId != null ? Number(row.uploadedByStaffId) : null,
    uploadedByName: row.uploadedByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function mapBudgetItemRow(row: SafeAny): MarketingCampaignBudgetItemDto {
  return {
    id: Number(row.id),
    campaignId: Number(row.campaignId),
    campaignName: row.campaign?.name,
    category: (row.category || 'OTHER') as MarketingBudgetCategory,
    title: row.title,
    plannedAmount: Number(row.plannedAmount || 0),
    actualAmount: Number(row.actualAmount || 0),
    spentAt: toIsoDate(row.spentAt),
    note: row.note ?? null,
    createdByName: row.createdByName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function mapActivityRow(row: SafeAny): MarketingCampaignActivityDto {
  return {
    id: Number(row.id),
    campaignId: Number(row.campaignId),
    action: row.action,
    detail: row.detail,
    policyVersion: Number(row.policyVersion || 1),
    actorStaffId: row.actorStaffId != null ? Number(row.actorStaffId) : null,
    actorName: row.actorName ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}
