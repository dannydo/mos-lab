export const SHAMPOO_MINUTES = [30, 60, 90] as const;
export type ShampooMinutes = (typeof SHAMPOO_MINUTES)[number];

export const SHAMPOO_STEPS: Record<ShampooMinutes, readonly string[]> = {
  30: ['Làm sạch da đầu', 'Gội và xả', 'Sấy tóc'],
  60: ['Làm sạch da đầu', 'Massage da đầu', 'Gội và xả', 'Sấy tóc'],
  90: ['Làm sạch da đầu', 'Massage da đầu', 'Gội và xả', 'Ủ dưỡng tóc', 'Sấy tóc'],
};

export const SHAMPOO_FILTERS = SHAMPOO_MINUTES.map((minutes) => ({
  key: 'dark-shampoo-' + minutes,
  label: 'Gội Đầu Bóng Tối · ' + minutes + ' phút',
  shortLabel: 'Gội đầu ' + minutes + ' phút',
  minutes,
  serviceIds: [],
}));

export interface ShampooBooking {
  requestId: string;
  minutes: ShampooMinutes;
  scheduledAt: string;
  branch: string;
  technician: string;
}

export const SHAMPOO_STATUS = {
  BOOKED: 'Đã đặt lịch',
  CHECKED_IN: 'Đã check-in',
  IN_PROGRESS: 'Đang thực hiện',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};

export interface ShampooCare {
  scalp: string;
  hair: string;
  beforePhoto: string;
  afterPhoto: string;
  materials: string;
  revenue: number;
  materialCost: number;
  technicianCost: number;
  rating: number | null;
  feedback: string;
  followUp: string;
}

export interface ShampooStep {
  name: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ShampooSummary {
  id: number;
  minutes: ShampooMinutes;
  scheduledAt: string;
  status: keyof typeof SHAMPOO_STATUS;
}

export interface ShampooPilotRow extends ShampooSummary {
  customerId: number;
  customerName: string;
  customerPhone: string;
  branch: string;
  technician: string;
  revenue: number;
  rating: number | null;
  hasFollowUp: boolean;
}

export interface ShampooSession extends ShampooSummary, ShampooBooking, ShampooCare {
  customerId: number;
  version: number;
  checkedInAt: string | null;
  completedAt: string | null;
  steps: ShampooStep[];
}

export interface ShampooUpdate {
  version: number;
  action: 'CHECK_IN' | 'CANCEL' | 'SAVE' | 'NEXT' | 'COMPLETE';
  care?: ShampooCare;
}

export interface ShampooMetrics {
  minutes: ShampooMinutes;
  completed: number;
  revenue: number;
  totalDirectCost: number;
  contributionMargin: number;
  csat: number | null;
}
