import type { HolidayPayBreakdown } from './holiday-work.js';

export const BOOKER_REPORT_PATHS = {
  bk: '/kpi/bk',
  cskhReport: '/kpi/cskh-report',
} as const;

export type BookerReport = keyof typeof BOOKER_REPORT_PATHS;

export interface BkBookingRecord {
  orderId: number;
  orderKey: string;
  bookingDate: string;
  createdDate?: string;
  clientName: string;
  clientPhone: string;
  store: string;
  status: 'Pending' | 'Completed' | 'Cancelled' | 'Missed' | string;
  bookerId: number;
  bookerName: string;
  /** Profile image of the customer who placed the booking. */
  clientAvatar?: string | null;
  /** Profile image of the Booker who created the booking. */
  bookerAvatar?: string | null;
  customerId?: number;
}

export interface BkBookingLeaderboardEntry {
  rank: number;
  bookerId: number;
  displayName: string;
  avatar?: string | null;
  store: string;
  totalCreatedBookings: number;
  doneBookings: number;
  missedBookings: number;
  conversionRate: number;
  /** Outbound calls reconciled from CRM and OmiCall logs for the selected period. */
  callCount: number;
  /** Reconciled outbound calls that reached a customer (ANSWER/CONNECTED). */
  pickupCount: number;
  /** Pickup rate = pickupCount / callCount, rounded to one decimal place. */
  pickupRate: number;
}

export interface BkBookingLeaderboardParams {
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  gameId?: number;
  skipCache?: boolean;
}

export interface BkBookingLeaderboardResponse {
  leaderboard: BkBookingLeaderboardEntry[];
  summary: {
    totalBookings: number;
    doneBookings: number;
    missedBookings: number;
    conversionRate: number;
    totalCalls: number;
    totalPickups: number;
  };
}

export type BkBookingDetailsFilter = 'ALL' | 'COMPLETED' | 'MISSED';

export interface BkBookingDetailsParams {
  bookerId?: string;
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  status?: BkBookingDetailsFilter;
  gameId?: number;
}

export interface BkBookingResponse {
  data: BkBookingRecord[];
  total: number;
  summary: {
    totalBookings: number;
    doneBookings: number;
    missedBookings: number;
    conversionRate: number;
    totalCalls: number;
    totalPickups: number;
  };
}

export interface BkDoneRecord {
  orderId: number;
  orderKey: string;
  orderDate: string;
  clientName: string;
  clientPhone?: string;
  /** Profile image of the customer associated with this booking. */
  clientAvatar?: string | null;
  bookerName?: string;
  /** Profile image of the Booker who created this booking. */
  bookerAvatar?: string | null;
  store: string;
  serviceName?: string;
  servicePrice?: number;
  discountPercent?: number;
  /** Customer had a valid remaining combo balance at the completed service time. */
  isComboLive?: boolean;
  /** Customer had NO active combo balance at booking time (pure retail customer). */
  isSingle?: boolean;
  /** Order contains recognized sold combo packages. */
  isComboSold?: boolean;
  /** Done Khách Mới: Khách hàng mới lần đầu hoàn tất dịch vụ trên toàn hệ thống Wings. */
  isNewCustomer?: boolean;
  netRevenue?: number;
  /** Recognized combo sold with this completed order. */
  comboName?: string;
  /** Net VND collected from recognized combo items in this order. */
  comboRevenue?: number;
  tipAmount?: number;
  totalPrice: number;
  basicDoneBonus: number;
  promoBonus: number;
  promoLevel: string;
  milestoneBonus: number;
  doneRatePenaltyBonus: number;
  totalDoneBonus: number;
  status?: string;
  customerId?: number;
}

export interface BkDoneLeaderboardEntry {
  rank: number;
  bookerId: number;
  displayName: string;
  avatar?: string | null;
  store: string;
  /** Số lượt đặt lịch sắp tới trong khoảng lọc (từ 00:00:00 hôm nay ICT, trạng thái New / Confirmed). */
  incomingCount?: number;
  doneCount: number;
  /** Done Khách Mới: Số khách mới hoàn tất dịch vụ trên toàn hệ thống Wings. */
  newCustomerDoneCount?: number;
  /** Tỷ lệ khách mới (%): Done khách mới / Tổng Done × 100%. Nếu Tổng Done = 0, hiển thị 0%. */
  newCustomerRatePercent?: number;
  /** Khách lẻ Done (chính thức tính KPI Done & Milestone). */
  singleDoneCount?: number;
  /** Khách có gói combo live Done (tracking bổ trợ, nhận 1.000đ/lượt). */
  comboLiveDoneCount?: number;
  /** Số gói combo bán ra trong kỳ của Booker. */
  comboSoldCount?: number;
  /** Doanh thu combo bán ra trong kỳ của Booker. */
  comboRevenue?: number;
  /** Tỷ lệ chuyển đổi Single -> Combo (%) */
  singleToComboRate?: number;
  missedCount: number;
  doneRatePercent: number;
  missedRatePercent: number;
  basicBonus: number;
  promoBonus: number;
  milestoneBonus: number;
  penaltyBonus: number;
  totalDoneBonus: number;
}

export interface BkDoneLeaderboardResponse {
  leaderboard: BkDoneLeaderboardEntry[];
  summary: {
    totalIncoming?: number;
    totalDone: number;
    totalNewCustomerDone?: number;
    avgNewCustomerRate?: number;
    totalSingleDone?: number;
    totalComboLiveDone?: number;
    totalComboSold?: number;
    comboRevenue?: number;
    singleToComboRate?: number;
    totalMissed?: number;
    avgDoneRate: number;
    avgMissedRate?: number;
    totalDoneBonus: number;
  };
}

export type BkDoneDetailsFilter =
  | 'ALL'
  | 'INCOMING'
  | 'COMPLETED'
  | 'NEW_CUSTOMER'
  | 'SINGLE'
  | 'COMBO_LIVE'
  | 'COMBO_SOLD'
  | 'MISSED'
  | 'TIP'
  | 'COMBO';

export interface BkDoneDetailsParams {
  bookerId?: string;
  dateFrom?: string;
  dateTo?: string;
  storeId?: string;
  status?: BkDoneDetailsFilter;
}

export interface BkDoneResponse {
  data: BkDoneRecord[];
  total: number;
  summary: {
    totalDone: number;
    totalNewCustomerDone?: number;
    avgNewCustomerRate?: number;
    totalSingleDone?: number;
    totalComboLiveDone?: number;
    totalComboSold?: number;
    comboRevenue?: number;
    singleToComboRate?: number;
    avgDoneRate: number;
    totalDoneBonus: number;
  };
}

export interface BkTipRecord {
  orderId: number;
  checkinTime: string;
  clientName: string;
  /** Profile image of the customer who left the tip. */
  clientAvatar?: string | null;
  store: string;
  bookerName: string;
  /** Profile image of the Booker who created the tipped booking. */
  bookerAvatar?: string | null;
  totalCustomerTip: number;
  bkTipAmount: number;
  bkTipPercentage: number;
  customerId?: number;
  /** Indicates whether the tipped order was a combo service/sale or retail single service. */
  isCombo?: boolean;
  bookingCategory?: 'SINGLE' | 'COMBO';
}

export interface BkTipLeaderboardEntry {
  rank: number;
  bookerId: number;
  displayName: string;
  avatar?: string | null;
  store: string;
  totalBookingsCount: number;
  tippedBookingsCount: number;
  totalCustomerTip: number;
  singleCustomerTip: number;
  comboCustomerTip: number;
  totalBkTipBonus: number;
}

export interface BkTipLeaderboardResponse {
  leaderboard: BkTipLeaderboardEntry[];
  summary: {
    totalBookingsCount: number;
    tippedBookingsCount: number;
    totalCustomerTip: number;
    totalSingleCustomerTip?: number;
    totalComboCustomerTip?: number;
    totalBkTipBonus: number;
  };
}

export interface BkTipResponse {
  data: BkTipRecord[];
  total: number;
  summary: {
    totalBookingsCount: number;
    tippedBookingsCount: number;
    totalCustomerTip: number;
    totalSingleCustomerTip?: number;
    totalComboCustomerTip?: number;
    totalBkTipBonus: number;
  };
}

export interface BkRevenueRecord {
  orderId: number;
  orderKey: string;
  orderDate: string;
  clientName: string;
  /** Profile image of the customer attached to this completed order. */
  clientAvatar?: string | null;
  bookerName?: string;
  store: string;
  /** Net VND collected after discount for this completed order. */
  totalOrderPrice: number;
  commissionRate: number;
  commissionBonus: number;
  customerId?: number;
  /** Indicates whether this revenue comes from a combo package sale or retail single service. */
  isCombo?: boolean;
  orderCategory?: 'SINGLE' | 'COMBO';
}

export interface BkRevenueLeaderboardEntry {
  rank: number;
  bookerId: number;
  displayName: string;
  avatar?: string | null;
  store: string;
  completedOrdersCount: number;
  /** Recognized net VND from retail single service orders. */
  singleRevenue: number;
  /** Recognized net VND from combo package sales (order_service_combo). */
  comboRevenue: number;
  /** Recognized net VND from completed orders in the selected period (singleRevenue + comboRevenue). */
  totalRevenue: number;
  commissionRate: number;
  totalCommissionBonus: number;
}

export interface BkRevenueLeaderboardResponse {
  leaderboard: BkRevenueLeaderboardEntry[];
  summary: {
    completedOrdersCount: number;
    totalSingleRevenue?: number;
    totalComboRevenue?: number;
    totalRevenue: number;
    totalCommissionBonus: number;
  };
}

export interface BkRevenueResponse {
  data: BkRevenueRecord[];
  total: number;
  summary: {
    completedOrdersCount: number;
    totalSingleRevenue?: number;
    totalComboRevenue?: number;
    totalRevenue: number;
    totalCommissionBonus: number;
  };
}

export interface BkPaystubRecord extends HolidayPayBreakdown {
  staffId: number;
  staffName: string;
  avatar?: string | null;
  store: string;
  monthlyBaseSalary: number;
  standardWorkDays: number;
  actualWorkDays: number;
  actualCheckInDays?: number;
  workDaysAdjustment?: number;
  calculatedBaseSalary: number;
  doneBonus: number;
  tipBonus: number;
  revenueBonus: number;
  totalRevenue?: number;
  revCommissionRate?: number;
  totalIncome: number;
}

export interface BkPaystubResponse {
  data: BkPaystubRecord[];
  total: number;
  summary: {
    totalBaseSalary: number;
    totalDoneBonus: number;
    totalTipBonus: number;
    totalRevenueBonus: number;
    totalHolidayBasePay: number;
    totalHolidayPremiumPay: number;
    totalHolidayPayrollAddition: number;
    grandTotalIncome: number;
    totalRevenue?: number;
  };
}

export const DEFAULT_BK_REV_BONUS_TIERS: Array<{ minRev: number; rate: number }> = [
  { minRev: 50000000, rate: 0.7 },
  { minRev: 100000000, rate: 0.8 },
  { minRev: 150000000, rate: 0.9 },
  { minRev: 200000000, rate: 1.0 },
  { minRev: 250000000, rate: 1.1 },
  { minRev: 300000000, rate: 1.2 },
];

export function getRevCommissionRate(totalRevenue: number, tiers?: Array<{ minRev: number; rate: number }>): number {
  const sorted = [...(tiers || DEFAULT_BK_REV_BONUS_TIERS)].sort((a, b) => b.minRev - a.minRev);
  const found = sorted.find((t) => totalRevenue >= t.minRev);
  return found ? found.rate : 0;
}

export interface BkStaffOption {
  staffId: number;
  displayName: string;
  username?: string;
  isBk: boolean;
  store?: string;
}

export interface BkSalaryConfig {
  activeBkIds: number[];
  baseSalary: number; // Lương cứng cơ bản (Based)
  tipsPercent: number; // Phần trăm thưởng Tips (%)
  clientBonusFullSet: {
    discount0: number; // Không giảm (0%)
    discount30: number; // Giảm <= 30%
    discount50: number; // Giảm <= 50%
    discountMore: number; // Giảm cực lớn
  };
  clientBonusRefill: {
    discount30: number; // Giảm <= 30%
    discount50: number; // Giảm <= 50%
    discountMore: number; // Giảm cực lớn
  };
  doneBonusTiers: Array<{ minCount: number; bonus: number }>;
  missedBonusTiers: Array<{ maxRate: number; bonus: number }>;
  minDoneForMissedBonus?: number; // Mốc khách hàng DONE tối thiểu để tính thưởng/phạt missed (mặc định 100)
  revBonusTiers: Array<{ minRev: number; rate: number }>;
  workDaysOverrides?: Record<string, number>;
}

export interface BkConfigResponse {
  activeBkIds: number[];
  config: BkSalaryConfig;
  allStaffOptions: BkStaffOption[];
}

export type TelesalesAttendanceExceptionType =
  | 'OFF_MORNING'
  | 'OFF_AFTERNOON'
  | 'OFF_FULL_DAY'
  | 'HALF_DAY'
  | 'LATE_EXCUSED'
  | 'EARLY_LEAVE_EXCUSED'
  | 'OVERTIME_OFF_DAY'
  | 'MANUAL_CHECKIN_OUT';

export interface TelesalesAttendanceExceptionItem {
  id?: number;
  staffId: number;
  workDate: string; // YYYY-MM-DD
  exceptionType: TelesalesAttendanceExceptionType;
  workCredit: number; // 0, 0.5, 1.0
  reason: string;
  manualInTime?: string | null;
  manualOutTime?: string | null;
  note?: string | null;
  approvedByStaffId?: number | null;
  approvedByName?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface TelesalesAttendanceExceptionAuditLog {
  id: number;
  exceptionId?: number | null;
  staffId: number;
  workDate: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  previousType?: string | null;
  newType?: string | null;
  previousCredit?: number | null;
  newCredit?: number | null;
  reason: string;
  manualInTime?: string | null;
  manualOutTime?: string | null;
  note?: string | null;
  performedByStaffId?: number | null;
  performedByName?: string | null;
  createdAt: string;
}

export interface BkWorkLogRecord {
  workDate: string;
  dayOfWeek: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  firstIn: string | null;
  lastOut: string | null;
  workingMinute: number;
  totalHours: number;
  isCheckIn: boolean;
  status: 'VALID' | 'OFF' | 'ADJUSTED';
  dailySalary: number;
  exception?: TelesalesAttendanceExceptionItem | null;
  manualInTime?: string | null;
  manualOutTime?: string | null;
  effectiveWorkCredit?: number;
  exceptionBadge?: {
    text: string;
    color: string;
    type: TelesalesAttendanceExceptionType;
  } | null;
}

export interface BkWorkLogResponse {
  staffId: number;
  staffName: string;
  avatar?: string | null;
  store: string;
  isTelesalesExecutive?: boolean;
  canManageExceptions?: boolean;
  monthlyBaseSalary: number;
  standardWorkDays: number;
  actualWorkDays: number;
  actualCheckInDays: number;
  workDaysAdjustment: number;
  calculatedBaseSalary: number;
  summary: {
    totalDaysInRange: number;
    totalCheckInDays: number;
    totalWorkingMinutes: number;
    totalWorkingHours: number;
    totalDailySalary: number;
    totalExceptionDays?: number;
  };
  data: BkWorkLogRecord[];
  auditLogs?: TelesalesAttendanceExceptionAuditLog[];
}
