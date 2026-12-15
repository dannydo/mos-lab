import type {
  CustomerCareAuditEntityType,
  CustomerCareChannel,
  CustomerCareDepartment,
  CustomerCareFollowUpStatus,
  CustomerCareFollowUpTrigger,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareIssueStage,
  CustomerCareOutcome,
  CustomerCareSentiment,
  CustomerCareTaskStatus,
} from '@mos-lab/shared';
import type { StatusType } from '~/components/ui';

export const TASK_STATUS_META: Record<CustomerCareTaskStatus, { status: StatusType; label: string }> = {
  POOL: { status: 'processing', label: 'Trong Data Pool' },
  LOCKED: { status: 'warning', label: 'Đang khóa xử lý' },
  COMPLETED: { status: 'success', label: 'Đã hoàn tất Care' },
  NO_ANSWER: { status: 'orange', label: 'Chưa nghe máy' },
  SKIPPED: { status: 'default', label: 'Đã bỏ qua' },
  EXPIRED: { status: 'default', label: 'Hết hạn' },
};

export const CARE_CHANNEL_OPTIONS: Array<{ value: CustomerCareChannel; label: string }> = [
  { value: 'CALL', label: 'Gọi điện (Phone / OmiCall)' },
  { value: 'ZALO', label: 'Zalo OA / Cá nhân' },
  { value: 'SMS', label: 'Tin nhắn SMS' },
  { value: 'FACEBOOK', label: 'Facebook / Pancake' },
  { value: 'IN_PERSON', label: 'Trực tiếp tại chi nhánh' },
  { value: 'OTHER', label: 'Kênh khác' },
];

export const CARE_CHANNEL_LABELS: Record<CustomerCareChannel, string> = {
  CALL: 'Gọi điện',
  ZALO: 'Zalo',
  SMS: 'SMS',
  FACEBOOK: 'Facebook',
  IN_PERSON: 'Tại CN',
  OTHER: 'Khác',
};

export const CARE_OUTCOME_META: Record<CustomerCareOutcome, { status: StatusType; label: string }> = {
  CONNECTED_SATISFIED: { status: 'success', label: 'Kết nối · Hài lòng' },
  CONNECTED_ISSUE: { status: 'error', label: 'Kết nối · Có vấn đề' },
  NO_ANSWER: { status: 'warning', label: 'Không nghe máy' },
  BUSY_CALLBACK: { status: 'orange', label: 'Máy bận · Hẹn gọi lại' },
  WRONG_NUMBER: { status: 'default', label: 'Sai số / Thuê bao' },
  MESSAGED: { status: 'cyan', label: 'Đã nhắn tin' },
};

export const SENTIMENT_META: Record<CustomerCareSentiment, { status: StatusType; label: string }> = {
  POSITIVE: { status: 'success', label: 'Tích cực' },
  NEUTRAL: { status: 'default', label: 'Bình thường' },
  NEGATIVE: { status: 'error', label: 'Chưa hài lòng' },
  NONE: { status: 'default', label: 'Chưa ghi nhận' },
};

export const FOLLOW_UP_TRIGGER_LABELS: Record<CustomerCareFollowUpTrigger, string> = {
  NO_ANSWER: 'Không nghe máy',
  BUSY_CALLBACK: 'Hẹn gọi lại',
  CUSTOMER_REQUEST: 'Khách hẹn liên hệ lại',
  ISSUE_CHECKBACK: 'Kiểm tra sau xử lý vấn đề',
  MANUAL: 'Tạo thủ công',
};

export const FOLLOW_UP_STATUS_META: Record<CustomerCareFollowUpStatus, { status: StatusType; label: string }> = {
  PENDING: { status: 'processing', label: 'Chờ Follow Up' },
  LOCKED: { status: 'warning', label: 'Đang xử lý' },
  COMPLETED: { status: 'success', label: 'Đã hoàn tất' },
  CANCELLED: { status: 'default', label: 'Đã hủy' },
};

export const ISSUE_CATEGORY_LABELS: Record<CustomerCareIssueCategory, string> = {
  LASH_QUALITY: 'Chất lượng mi / Rụng nhanh / Form',
  DISCOMFORT: 'Cộm / Ngứa / Cay / Kích ứng',
  SERVICE_ATTITUDE: 'Thái độ phục vụ',
  BOOKING_WAIT: 'Đặt lịch / Thời gian chờ',
  PRICING_COMBO: 'Giá cả / Quyền lợi Combo',
  FACILITY: 'Cơ sở vật chất / Không gian',
  WARRANTY: 'Yêu cầu bảo hành',
  OTHER: 'Vấn đề khác',
};

export const ISSUE_SEVERITY_META: Record<CustomerCareIssueSeverity, { status: StatusType; label: string }> = {
  LOW: { status: 'default', label: 'Thấp' },
  MEDIUM: { status: 'processing', label: 'Trung bình' },
  HIGH: { status: 'orange', label: 'Cao' },
  URGENT: { status: 'error', label: 'Khẩn cấp' },
};

export const ISSUE_STAGE_META: Record<CustomerCareIssueStage, { status: StatusType; label: string }> = {
  RECEIVED: { status: 'processing', label: 'Tiếp nhận' },
  CLASSIFIED: { status: 'cyan', label: 'Đã phân loại' },
  TRANSFERRED: { status: 'purple', label: 'Đã chuyển giao' },
  IN_PROGRESS: { status: 'warning', label: 'Đang xử lý' },
  RESOLVED: { status: 'gold', label: 'Đã xử lý' },
  VERIFIED_CLOSED: { status: 'success', label: 'Đã xác nhận & Đóng' },
};

export const DEPARTMENT_LABELS: Record<CustomerCareDepartment, string> = {
  CSKH: 'Bộ phận CSKH',
  CV: 'Chuyên Viên (CV)',
  CC: 'Tư Vấn Tại Quầy (CC)',
  BK: 'Telesales / Đặt lịch (BK)',
  BRANCH_MANAGER: 'Quản lý Chi nhánh',
  FACILITY: 'Vận hành / Cơ sở',
  MANAGEMENT: 'Ban Quản Lý',
};

export const AUDIT_ENTITY_LABELS: Record<CustomerCareAuditEntityType, string> = {
  CARE_TASK: 'Care Task',
  FOLLOW_UP: 'Follow Up',
  ISSUE: 'Customer Issue',
  SETTINGS: 'Settings',
  AUTOMATION_RUN: 'Automation Engine',
};
