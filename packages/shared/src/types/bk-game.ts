import type {
  BkGameCadenceType,
  BkGameEntryRulesConfig,
  BkGamePayoutMode,
  BkGameProgressionMode,
  BkGameStage,
  BkGameStageInput,
  BkGameStageMode,
  BkGameStageSummary,
} from './bk-game-stages.js';

export * from './bk-game-stages.js';

export type BkGameType = 'INDIVIDUAL' | 'TEAM' | 'TEAM_KPI';

export type BkGameMetricType = 'BOOKINGS' | 'CALLS' | 'PICKUPS' | 'DONE' | 'COMPOSITE';

export type BkGameStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type BkGameWinnerCriteria = 'TOP_1' | 'TOP_3' | 'REACH_TARGET' | 'HIGHEST_SCORE';

export type BkGameParticipantStatus = 'ACTIVE' | 'WON' | 'LOST' | 'DISQUALIFIED';

export interface BkGameParticipant {
  id: number;
  gameId: number;
  staffId: number;
  staffName: string;
  avatar?: string | null;
  teamId?: number | null;
  teamName?: string | null;
  betAmount: number;
  score: number;
  rank?: number | null;
  rewardAmount: number;
  penaltyNote?: string | null;
  status: BkGameParticipantStatus;
  targetProgressPercent?: number;
  doneBookingsCount?: number;
  totalDoneBonus?: number;
  teamBookingDoneCount?: number;
  totalTeamBookingDoneBonus?: number;
  optedIn?: boolean;
  optedInAt?: string | null;
  feePaid?: boolean;
  cheersCount?: number;
  statusSticker?: string | null;
}

export interface BkGameTeam {
  id: number;
  gameId: number;
  teamName: string;
  color?: string | null;
  score: number;
  rank?: number | null;
  participants?: BkGameParticipant[];
}

export type BkGameDoneBonusConditionType = 'EXACT_PAY' | 'AMOUNT_RANGE' | 'PROMO_PERCENT' | 'FREE' | 'ANY';

export interface BkGameDoneBonusRule {
  id: string;
  serviceId?: number | null;
  serviceName: string;
  conditionType: BkGameDoneBonusConditionType;
  conditionLabel?: string;
  minPaid?: number;
  maxPaid?: number;
  promoPercent?: number;
  bonusAmount: number;
}

export interface BkGameDoneBonusRecord {
  id: number;
  gameId: number;
  orderId: number;
  orderServiceId?: number | null;
  staffId: number;
  staffName?: string;
  serviceId?: number | null;
  serviceName: string;
  originalPrice: number;
  actualPaid: number;
  discountAmount: number;
  conditionApplied?: string | null;
  bonusAmount: number;
  orderCompletedAt?: string | null;
  createdAt: string;
}

export interface BkGameDoneBonusStaffSummary {
  staffId: number;
  staffName: string;
  doneCount: number;
  totalBonus: number;
}

export interface BkGameDoneBonusesSummary {
  totalDoneBookings: number;
  totalDoneBonus: number;
  staffBonuses: BkGameDoneBonusStaffSummary[];
}

export interface BkGameTeamKpiConfig {
  dailyTarget: number;
  rewardPerDay: number;
  penaltyPerDay: number;
  timeWindowStart?: string | null;
  timeWindowEnd?: string | null;
}

export interface BkGameTeamKpiDailyContributor {
  staffId: number;
  staffName: string;
  count: number;
}

export interface BkGameTeamKpiDailyResult {
  date: string;
  dateLabel: string;
  target: number;
  actual: number;
  isPassed: boolean;
  isToday: boolean;
  isFuture: boolean;
  netReward: number;
  rewardAmount: number;
  penaltyAmount: number;
  timeWindow?: string | null;
  contributors?: BkGameTeamKpiDailyContributor[];
}

export interface BkGameTeamKpiSummary {
  config: BkGameTeamKpiConfig;
  totalDays: number;
  passedDays: number;
  failedDays: number;
  remainingDays: number;
  totalBookings: number;
  todayBookings: number;
  todayTarget: number;
  todayPassed: boolean;
  totalReward: number;
  totalPenalty: number;
  netReward: number;
  dailyResults: BkGameTeamKpiDailyResult[];
}

export interface BkGameTeamBookingDoneTier {
  id: string;
  minBookings: number;
  bonusPerDone: number;
  label?: string;
}

export interface BkGameTeamBookingDoneBonusConfig {
  enabled: boolean;
  tiers: BkGameTeamBookingDoneTier[];
  timeWindowStart?: string | null;
  timeWindowEnd?: string | null;
}

export interface BkGameTeamBookingDoneBonusStaffDay {
  staffId: number;
  staffName: string;
  avatar?: string | null;
  singleDoneCount: number;
  comboDoneExcludedCount: number;
  bonusPerDone: number;
  totalBonus: number;
}

export interface BkGameTeamBookingDoneBonusDailyResult {
  date: string;
  dateLabel: string;
  teamBookings: number;
  tierLabel: string;
  matchedMinBookings: number | null;
  bonusPerDone: number;
  totalSingleDone: number;
  totalComboDoneExcluded: number;
  totalDayBonus: number;
  isToday: boolean;
  isFuture: boolean;
  staffBreakdown: BkGameTeamBookingDoneBonusStaffDay[];
}

export interface BkGameTeamBookingDoneBonusStaffTotal {
  staffId: number;
  staffName: string;
  avatar?: string | null;
  singleDoneCount: number;
  totalBonus: number;
}

export interface BkGameTeamBookingDoneBonusRecord {
  id: number;
  gameId: number;
  orderId: number;
  orderKey?: string | null;
  staffId: number;
  staffName?: string;
  customerName?: string | null;
  rewardDate: string;
  teamBookings: number;
  tierLabel: string;
  bonusPerDone: number;
  bonusAmount: number;
  orderCompletedAt?: string | null;
  createdAt: string;
}

export interface BkGameTeamBookingDoneBonusSummary {
  config: BkGameTeamBookingDoneBonusConfig;
  effectiveTimeWindow: string | null;
  todayDate: string;
  todayTeamBookings: number;
  todayTierLabel: string;
  todayBonusPerDone: number;
  todaySingleDone: number;
  todayTotalBonus: number;
  nextTierMinBookings: number | null;
  nextTierBonusPerDone: number | null;
  bookingsToNextTier: number | null;
  totalSingleDone: number;
  totalComboDoneExcluded: number;
  totalBonus: number;
  staffTotals: BkGameTeamBookingDoneBonusStaffTotal[];
  dailyResults: BkGameTeamBookingDoneBonusDailyResult[];
  records: BkGameTeamBookingDoneBonusRecord[];
}

export interface BkGame {
  id: number;
  title: string;
  description?: string | null;
  gameType: BkGameType;
  metricType: BkGameMetricType;
  targetScore?: number | null;
  startDate: string;
  endDate: string;
  status: BkGameStatus;
  entryFee: number;
  rewardPool: number;
  rewardDescription?: string | null;
  penaltyDescription?: string | null;
  winnerCriteria: BkGameWinnerCriteria;
  announcedResults?: string | null;
  allowedBookingChannels?: string[] | null;
  doneBonusConfig?: BkGameDoneBonusRule[] | null;
  teamKpiConfig?: BkGameTeamKpiConfig | null;
  teamBookingDoneBonusConfig?: BkGameTeamBookingDoneBonusConfig | null;
  cadenceType?: BkGameCadenceType;
  coverUrl?: string | null;
  entryRulesConfig?: BkGameEntryRulesConfig | null;
  stageMode?: BkGameStageMode;
  progressionMode?: BkGameProgressionMode;
  payoutMode?: BkGamePayoutMode;
  isTemplate?: boolean;
  stages?: BkGameStage[];
  createdByStaffId: number;
  createdAt: string;
  updatedAt: string;
  participants?: BkGameParticipant[];
  teams?: BkGameTeam[];
}

export interface BkGameCreateInput {
  title: string;
  description?: string;
  gameType: BkGameType;
  metricType: BkGameMetricType;
  cadenceType?: BkGameCadenceType;
  coverUrl?: string | null;
  entryRulesConfig?: BkGameEntryRulesConfig | null;
  stageMode?: BkGameStageMode;
  progressionMode?: BkGameProgressionMode;
  payoutMode?: BkGamePayoutMode;
  isTemplate?: boolean;
  stages?: BkGameStageInput[];
  enforceThreePillars?: boolean;
  allowedBookingChannels?: string[];
  doneBonusConfig?: BkGameDoneBonusRule[] | null;
  teamKpiConfig?: BkGameTeamKpiConfig | null;
  teamBookingDoneBonusConfig?: BkGameTeamBookingDoneBonusConfig | null;
  targetScore?: number;
  startDate: string;
  endDate: string;
  entryFee?: number;
  rewardPool?: number;
  rewardDescription?: string;
  penaltyDescription?: string;
  winnerCriteria?: BkGameWinnerCriteria;
  participantIds?: number[];
  teams?: { teamName: string; color?: string; staffIds: number[] }[];
}

export interface BkGameUpdateInput {
  title?: string;
  description?: string;
  targetScore?: number;
  startDate?: string;
  endDate?: string;
  cadenceType?: BkGameCadenceType;
  coverUrl?: string | null;
  entryRulesConfig?: BkGameEntryRulesConfig | null;
  stageMode?: BkGameStageMode;
  progressionMode?: BkGameProgressionMode;
  payoutMode?: BkGamePayoutMode;
  isTemplate?: boolean;
  stages?: BkGameStageInput[];
  allowedBookingChannels?: string[] | null;
  doneBonusConfig?: BkGameDoneBonusRule[] | null;
  teamKpiConfig?: BkGameTeamKpiConfig | null;
  teamBookingDoneBonusConfig?: BkGameTeamBookingDoneBonusConfig | null;
  entryFee?: number;
  rewardPool?: number;
  rewardDescription?: string;
  penaltyDescription?: string;
  status?: BkGameStatus;
}

export interface BkGameFinalizeInput {
  winners?: { participantId?: number; teamId?: number; rank: number; rewardAmount: number }[];
  penalties?: { participantId?: number; teamId?: number; penaltyNote: string }[];
  notes?: string;
}

export interface BkGameListResponse {
  games: BkGame[];
  templates?: BkGame[];
  total: number;
}

export interface BkGameDetailResponse {
  game: BkGame;
  leaderboard: BkGameParticipant[];
  teams?: BkGameTeam[];
  stageSummary?: BkGameStageSummary | null;
  doneBonuses?: BkGameDoneBonusRecord[];
  doneBonusesSummary?: BkGameDoneBonusesSummary;
  teamKpiSummary?: BkGameTeamKpiSummary | null;
  teamBookingDoneBonusSummary?: BkGameTeamBookingDoneBonusSummary | null;
  stats: {
    totalParticipants: number;
    totalTeams: number;
    totalScore: number;
    leaderScore: number;
    timeRemainingSeconds: number;
    isExpired: boolean;
  };
  scoringRule?: BkGameScoringRule;
}

export interface BkGameScoringRule {
  metricType: BkGameMetricType;
  label: string;
  shortLabel: string;
  unit: string;
  formula: string;
  description: string;
  dataSource: string;
  notes: string;
}

export const BK_GAME_SCORING_RULES: Record<BkGameMetricType, BkGameScoringRule> = {
  BOOKINGS: {
    metricType: 'BOOKINGS',
    label: 'Booking tạo mới',
    shortLabel: 'Booking tạo',
    unit: 'Booking',
    formula: '1 Booking tạo mới hợp lệ = 1 Điểm',
    description: 'Đếm số lượng booking do nhân viên tạo trong khoảng thời gian diễn ra game.',
    dataSource:
      'Bảng order (ngày tạo order.date_created nằm trong thời gian game, loại trừ đơn trạng thái Hủy Cancelled).',
    notes: 'Tuân thủ Kinh Thánh mOS Điều răn #10: Tính theo ngày tạo đơn thực tế, không phụ thuộc ngày hẹn đến.',
  },
  CALLS: {
    metricType: 'CALLS',
    label: 'Số cuộc gọi',
    shortLabel: 'Cuộc gọi',
    unit: 'Cuộc gọi',
    formula: '1 Cuộc gọi phát sinh = 1 Điểm',
    description: 'Đếm tất cả các cuộc gọi thực hiện từ máy lẻ OmiCall của nhân sự trong thời gian diễn ra game.',
    dataSource: 'Lịch sử cuộc gọi OmiCall (bao gồm cả cuộc gọi kết nối và gọi nhỡ).',
    notes: 'Đo lường nỗ lực và tần suất liên hệ khách hàng của nhân viên Telesales.',
  },
  PICKUPS: {
    metricType: 'PICKUPS',
    label: 'Khách nghe máy',
    shortLabel: 'Nghe máy',
    unit: 'Cuộc nghe máy',
    formula: '1 Cuộc gọi nghe máy thành công = 1 Điểm',
    description: 'Đếm số cuộc gọi qua tổng đài OmiCall được khách hàng nhấc máy thành công trong thời gian game.',
    dataSource: 'Lịch sử cuộc gọi OmiCall có thời lượng đàm thoại > 0 (trạng thái answered).',
    notes: 'Đo lường hiệu quả kết nối và tiếp cận thực tế đến khách hàng.',
  },
  DONE: {
    metricType: 'DONE',
    label: 'Booking hoàn thành (Done)',
    shortLabel: 'Done',
    unit: 'Đơn Done',
    formula: '1 Đơn hoàn thành dịch vụ = 1 Điểm',
    description:
      'Đếm số lượng đơn hàng do nhân viên tạo đã hoàn tất dịch vụ trong thời gian game (đồng bộ 100% tab Done).',
    dataSource:
      'Bảng order JOIN crm.crm_real_orders: order_state IN (Completed, CheckOut) HOẶC actual_booking_date_start IS NOT NULL HOẶC total_price > 0 theo COALESCE(actual_booking_date_start, booking_date_start).',
    notes: 'Đồng bộ tuyệt đối với Bảng Xếp Hạng Done & Tổng hợp Thu nhập BK.',
  },
  COMPOSITE: {
    metricType: 'COMPOSITE',
    label: 'Điểm tổng hợp (Booking & Gọi)',
    shortLabel: 'Tổng hợp',
    unit: 'Điểm',
    formula: '10 × Booking tạo mới + 1 × Cuộc gọi',
    description: 'Công thức tính điểm kết hợp giữa năng suất tạo booking và nỗ lực gọi điện thoại.',
    dataSource: 'Kết hợp giữa bảng order (date_created) và lịch sử cuộc gọi OmiCall.',
    notes: 'Mỗi booking hợp lệ = 10 điểm, mỗi cuộc gọi = 1 điểm.',
  },
};

export const BK_BOOKING_CHANNELS = [
  { value: 'GB', label: 'GB (Google Business)' },
  { value: 'FB', label: 'FB (Facebook)' },
  { value: 'ZALO', label: 'Zalo' },
  { value: 'WA', label: 'WhatsApp' },
  { value: 'HOTLINE', label: 'Hotline' },
  { value: 'TELE', label: 'Telesales' },
  { value: 'WEB', label: 'Website' },
  { value: 'SMS', label: 'SMS' },
  { value: 'VL', label: 'Vãng lai (Walk-in)' },
  { value: 'FR', label: 'Giới thiệu (Friend)' },
] as const;

export type BkBookingChannel = (typeof BK_BOOKING_CHANNELS)[number]['value'];

export const DEFAULT_BK_LASH_LIFT_BONUS_RULES: BkGameDoneBonusRule[] = [
  {
    id: 'lash-lift-full',
    serviceName: 'LASH LIFT',
    conditionType: 'EXACT_PAY',
    conditionLabel: 'Thanh toán 990.000đ (Nguyên giá)',
    minPaid: 990000,
    maxPaid: 990000,
    bonusAmount: 99000,
  },
  {
    id: 'lash-lift-promo-30',
    serviceName: 'LASH LIFT',
    conditionType: 'PROMO_PERCENT',
    conditionLabel: 'Thanh toán 693.000đ (Promo 30%)',
    minPaid: 650000,
    maxPaid: 700000,
    promoPercent: 30,
    bonusAmount: 35000,
  },
  {
    id: 'lash-lift-promo-50',
    serviceName: 'LASH LIFT',
    conditionType: 'PROMO_PERCENT',
    conditionLabel: 'Thanh toán 495.000đ (Promo 50%)',
    minPaid: 450000,
    maxPaid: 500000,
    promoPercent: 50,
    bonusAmount: 15000,
  },
  {
    id: 'lash-lift-free',
    serviceName: 'LASH LIFT',
    conditionType: 'FREE',
    conditionLabel: 'Miễn phí (Promo 100%)',
    minPaid: 0,
    maxPaid: 0,
    promoPercent: 100,
    bonusAmount: 1000,
  },
];

/**
 * Editable UI preset for WINGS BOOKING RACE:
 * - < 30 Booking/day: 0đ/Done
 * - 30–39 Booking/day: 5.000đ/Done
 * - 40–49 Booking/day: 7.000đ/Done
 * - >= 50 Booking/day: 10.000đ/Done
 */
export const DEFAULT_BK_TEAM_BOOKING_DONE_TIERS: BkGameTeamBookingDoneTier[] = [
  {
    id: 'tier-30',
    minBookings: 30,
    bonusPerDone: 5000,
    label: '30–39 Booking',
  },
  {
    id: 'tier-40',
    minBookings: 40,
    bonusPerDone: 7000,
    label: '40–49 Booking',
  },
  {
    id: 'tier-50',
    minBookings: 50,
    bonusPerDone: 10000,
    label: 'Từ 50 Booking',
  },
];
