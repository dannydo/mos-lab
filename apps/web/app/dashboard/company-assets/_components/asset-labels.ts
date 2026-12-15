import type {
  AssetHandoverAction,
  CompanyAssetCategory,
  CompanyAssetStatus,
  FleetJobStatus,
  FleetJobType,
} from '@mos-lab/shared';
import type { StatusType } from '~/components/ui';

export const ASSET_CATEGORY_LABELS: Record<CompanyAssetCategory, string> = {
  PC_WORKSTATION: 'Máy tính bàn (PC)',
  LAPTOP: 'Laptop / MacBook',
  PHONE: 'Điện thoại công ty',
  MONITOR: 'Màn hình',
  ACCESSORY: 'Phụ kiện / Thiết bị ngoại vi',
  OFFICE_EQUIPMENT: 'Thiết bị văn phòng',
  OTHER: 'Khác',
};

export const ASSET_STATUS_META: Record<CompanyAssetStatus, { label: string; tag: StatusType }> = {
  AVAILABLE: { label: 'Sẵn kho', tag: 'success' },
  IN_USE: { label: 'Đang sử dụng', tag: 'processing' },
  MAINTENANCE: { label: 'Đang bảo trì', tag: 'warning' },
  BROKEN: { label: 'Hư hỏng', tag: 'error' },
  LOST: { label: 'Thất lạc', tag: 'error' },
  RETIRED: { label: 'Đã thanh lý', tag: 'default' },
};

export const HANDOVER_ACTION_META: Record<AssetHandoverAction, { label: string; tag: StatusType }> = {
  ASSIGN: { label: 'Bàn giao mới', tag: 'processing' },
  RETURN: { label: 'Thu hồi về kho', tag: 'success' },
  TRANSFER: { label: 'Luân chuyển', tag: 'cyan' },
  MAINTENANCE_OUT: { label: 'Gửi bảo trì', tag: 'warning' },
  MAINTENANCE_IN: { label: 'Nhận lại từ bảo trì', tag: 'success' },
  RETIRE: { label: 'Thanh lý', tag: 'default' },
};

export const FLEET_JOB_TYPE_LABELS: Record<FleetJobType, string> = {
  SYNC_STAFF: 'Đồng bộ tài khoản nhân viên',
  PROVISION: 'Cài đặt chuẩn máy (Provision)',
  WEEKLY_UPDATE: 'Cập nhật phần mềm & OS',
  LOCK_SCREEN: 'Khoá màn hình từ xa',
  RESET_PASSWORD: 'Đặt lại mật khẩu máy',
  AUDIT: 'Kiểm tra cấu hình & kiểm toán',
};

export const FLEET_JOB_STATUS_META: Record<FleetJobStatus, { label: string; tag: StatusType }> = {
  PENDING: { label: 'Đang chờ Bridge', tag: 'warning' },
  RUNNING: { label: 'Đang thực thi', tag: 'processing' },
  SUCCEEDED: { label: 'Thành công', tag: 'success' },
  FAILED: { label: 'Thất bại', tag: 'error' },
  CANCELLED: { label: 'Đã huỷ', tag: 'default' },
};
