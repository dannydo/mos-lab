import type { CustomerCareChannel, CustomerCarePoolPriority } from './customer-care-24h.js';

export interface CustomerCareTemplateItem {
  id: string;
  title: string;
  serviceCategory: 'ALL' | 'NEW' | 'REFILL' | 'OTHER';
  channel: CustomerCareChannel;
  body: string;
  isActive: boolean;
}

export interface CustomerCareRolePermissionEntry {
  role: string;
  canViewDashboard: boolean;
  canWorkstation: boolean;
  canManageFollowUp: boolean;
  canManageIssues: boolean;
  canViewHistory: boolean;
  canEditSettings: boolean;
}

export interface CustomerCare24hSettings {
  general: {
    enabled: boolean;
    triggerDelayHours: number;
    scanLookbackDays: number;
    applyAllServices: boolean;
    applyAllBranches: boolean;
    excludedStoreIds: number[];
    maskCustomerPhone: boolean;
  };
  dataPool: {
    priorityOrder: CustomerCarePoolPriority;
    maxActiveLocksPerStaff: number;
    lockTimeoutMinutes: number | null;
    followUpDefaultDelayHours: number | null;
    followUpMaxAttempts: number | null;
    autoCreateFollowUpOnNoAnswer: boolean;
  };
  sla: {
    careSlaHours: number | null;
    followUpSlaHours: number | null;
    issueFirstResponseHours: number | null;
    issueResolutionHours: number | null;
    dailyCareTargetPerStaff: number | null;
    answerRateTargetPct: number | null;
  };
  templates: {
    careTemplates: CustomerCareTemplateItem[];
  };
  feedback: {
    ratingScaleMax: number | null;
    positiveTags: string[];
    issueTags: string[];
    requireNoteOnNegativeFeedback: boolean;
  };
  alerts: {
    overdueCareAlertCount: number | null;
    slaBreachAlertHours: number | null;
    unclaimedPoolAlertCount: number | null;
    notifyOnUrgentIssue: boolean;
  };
  permissions: {
    adminOnlyEnforced: boolean;
    roleMatrix: CustomerCareRolePermissionEntry[];
  };
}

export interface UnconfiguredCare24hFieldMeta {
  key: string;
  section: 'dataPool' | 'sla' | 'feedback' | 'alerts';
  label: string;
}

export interface CustomerCare24hSettingsResponse {
  settings: CustomerCare24hSettings;
  unconfiguredFields: UnconfiguredCare24hFieldMeta[];
  updatedAt: string | null;
}

export function createDefaultCustomerCare24hSettings(): CustomerCare24hSettings {
  return {
    general: {
      enabled: true,
      triggerDelayHours: 24,
      scanLookbackDays: 7,
      applyAllServices: true,
      applyAllBranches: true,
      excludedStoreIds: [],
      maskCustomerPhone: false,
    },
    dataPool: {
      priorityOrder: 'OLDEST_DUE_FIRST',
      maxActiveLocksPerStaff: 1,
      lockTimeoutMinutes: null,
      followUpDefaultDelayHours: null,
      followUpMaxAttempts: null,
      autoCreateFollowUpOnNoAnswer: false,
    },
    sla: {
      careSlaHours: null,
      followUpSlaHours: null,
      issueFirstResponseHours: null,
      issueResolutionHours: null,
      dailyCareTargetPerStaff: null,
      answerRateTargetPct: null,
    },
    templates: {
      careTemplates: [
        {
          id: 'tpl-default-lash-24h',
          title: 'Hỏi thăm sau 24h (Dịch vụ Mi)',
          serviceCategory: 'ALL',
          channel: 'CALL',
          body: 'Em chào chị {{customerName}}, em gọi từ Wings Lashes {{branchName}} hỏi thăm bộ mi {{serviceName}} chị làm hôm qua (CV {{technicianName}}) hôm nay có nhẹ mắt, thoải mái và ưng form không ạ?',
          isActive: true,
        },
        {
          id: 'tpl-default-combo-check',
          title: 'Nhắc quyền lợi Combo & Chăm sóc 24h',
          serviceCategory: 'REFILL',
          channel: 'ZALO',
          body: 'Wings Lashes gửi lời hỏi thăm chị {{customerName}} sau buổi dịch vụ {{serviceName}} tại {{branchName}}. Hiện gói Combo của chị còn {{comboSummary}}. Nếu cần hỗ trợ hoặc đặt lịch tiếp theo, chị nhắn em nhé!',
          isActive: true,
        },
      ],
    },
    feedback: {
      ratingScaleMax: null,
      positiveTags: ['Form đẹp tự nhiên', 'Nhẹ mắt không cộm', 'CV thao tác êm', 'Không gian sạch sẽ'],
      issueTags: ['Rụng mi nhanh', 'Cộm / Ngứa / Cay', 'Form chưa ưng', 'Chờ lâu', 'Góp ý thái độ'],
      requireNoteOnNegativeFeedback: true,
    },
    alerts: {
      overdueCareAlertCount: null,
      slaBreachAlertHours: null,
      unclaimedPoolAlertCount: null,
      notifyOnUrgentIssue: true,
    },
    permissions: {
      adminOnlyEnforced: true,
      roleMatrix: [
        {
          role: 'cskh',
          canViewDashboard: false,
          canWorkstation: false,
          canManageFollowUp: false,
          canManageIssues: false,
          canViewHistory: false,
          canEditSettings: false,
        },
        {
          role: 'cs',
          canViewDashboard: false,
          canWorkstation: false,
          canManageFollowUp: false,
          canManageIssues: false,
          canViewHistory: false,
          canEditSettings: false,
        },
        {
          role: 'manager',
          canViewDashboard: false,
          canWorkstation: false,
          canManageFollowUp: false,
          canManageIssues: false,
          canViewHistory: false,
          canEditSettings: false,
        },
      ],
    },
  };
}

const UNCONFIGURED_FIELD_CHECKS: Array<{
  key: string;
  section: UnconfiguredCare24hFieldMeta['section'];
  label: string;
  getValue: (s: CustomerCare24hSettings) => number | null;
}> = [
  {
    key: 'sla.careSlaHours',
    section: 'sla',
    label: 'SLA hoàn tất Care 24h (giờ)',
    getValue: (s) => s.sla.careSlaHours,
  },
  {
    key: 'sla.followUpSlaHours',
    section: 'sla',
    label: 'SLA xử lý Follow Up (giờ)',
    getValue: (s) => s.sla.followUpSlaHours,
  },
  {
    key: 'sla.issueFirstResponseHours',
    section: 'sla',
    label: 'SLA phản hồi đầu tiên Vấn đề KH (giờ)',
    getValue: (s) => s.sla.issueFirstResponseHours,
  },
  {
    key: 'sla.issueResolutionHours',
    section: 'sla',
    label: 'SLA giải quyết Vấn đề KH (giờ)',
    getValue: (s) => s.sla.issueResolutionHours,
  },
  {
    key: 'sla.dailyCareTargetPerStaff',
    section: 'sla',
    label: 'KPI lượt Care/ngày mỗi nhân viên',
    getValue: (s) => s.sla.dailyCareTargetPerStaff,
  },
  {
    key: 'sla.answerRateTargetPct',
    section: 'sla',
    label: 'Mục tiêu tỷ lệ bốc máy (%)',
    getValue: (s) => s.sla.answerRateTargetPct,
  },
  {
    key: 'dataPool.lockTimeoutMinutes',
    section: 'dataPool',
    label: 'Thời gian tự động nhả khóa Data Pool (phút)',
    getValue: (s) => s.dataPool.lockTimeoutMinutes,
  },
  {
    key: 'dataPool.followUpDefaultDelayHours',
    section: 'dataPool',
    label: 'Độ trễ mặc định tạo Follow Up (giờ)',
    getValue: (s) => s.dataPool.followUpDefaultDelayHours,
  },
  {
    key: 'dataPool.followUpMaxAttempts',
    section: 'dataPool',
    label: 'Số lần Follow Up tối đa',
    getValue: (s) => s.dataPool.followUpMaxAttempts,
  },
  {
    key: 'feedback.ratingScaleMax',
    section: 'feedback',
    label: 'Thang điểm hài lòng tối đa',
    getValue: (s) => s.feedback.ratingScaleMax,
  },
  {
    key: 'alerts.overdueCareAlertCount',
    section: 'alerts',
    label: 'Ngưỡng cảnh báo Care quá hạn',
    getValue: (s) => s.alerts.overdueCareAlertCount,
  },
  {
    key: 'alerts.slaBreachAlertHours',
    section: 'alerts',
    label: 'Cảnh báo sắp chạm SLA (giờ)',
    getValue: (s) => s.alerts.slaBreachAlertHours,
  },
  {
    key: 'alerts.unclaimedPoolAlertCount',
    section: 'alerts',
    label: 'Ngưỡng cảnh báo tồn kho Data Pool',
    getValue: (s) => s.alerts.unclaimedPoolAlertCount,
  },
];

export function getUnconfiguredCare24hFields(settings: CustomerCare24hSettings): UnconfiguredCare24hFieldMeta[] {
  return UNCONFIGURED_FIELD_CHECKS.filter((item) => {
    const val = item.getValue(settings);
    return val === null || val === undefined || !Number.isFinite(val) || val <= 0;
  }).map(({ key, section, label }) => ({ key, section, label }));
}

export function interpolateCareTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = vars[key];
    return val !== undefined && val !== null && String(val).trim() !== '' ? String(val) : '—';
  });
}
