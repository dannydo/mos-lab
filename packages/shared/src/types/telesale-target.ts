import { isAdminOrSuperAdminRole } from './auth.js';

export type TelesalePipelineStageKey = '0_30' | '31_60' | '61_120' | 'gt_120';

export interface TelesaleStaffTarget {
  legacyStaffId: number;
  name: string;
  avatarUrl?: string | null;
  doneTarget: number;
  doneActual: number;
  doneToday: number;
  bookToday?: number;
  bookContributionPercent?: number;
  isTopBookToday?: boolean;
  comboLiveDoneActual?: number;
  comboSoldActual?: number;
  comboRevenueActual?: number;
  retailDoneActual?: number;
  comboLiveDoneToday?: number;
  retailDoneToday?: number;
  comboLiveBookToday?: number;
  checkinToday?: number;
  checkinActual?: number;
  comboLiveCheckinToday?: number;
  callTargetDaily: number;
  callActualToday: number;
  pickupTargetDaily?: number;
  pickupActualToday: number;
  // MOS-BUG-72: Enhanced individual KPI (Done) metrics
  revenueActual?: number;
  expectedDone?: number;
  gapDone?: number;
  remainingDone?: number;
  dailyRequiredDone?: number;
  progressStatus?: 'NOT_STARTED' | 'AHEAD' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL';
  progressStatusLabel?: string;
}

export interface TelesalePipelineStage {
  key: TelesalePipelineStageKey;
  label: string;
  subLabel: string;
  stageName: string;
  description: string;
  doneTarget: number;
  doneActual: number;
  comboLiveDoneActual?: number;
  totalAssignedCount: number;
  calledCount: number;
  conversionRate: number;
  actionNote: string;
  badge?: string;
  itemsSummary: string[];
}

export type TelesalePacingStatus = 'NOT_STARTED' | 'AHEAD' | 'ON_TRACK' | 'BEHIND';
export type TelesalePeriodStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export type TelesaleDailyActionStatus = 'EXCEEDED' | 'ACHIEVED' | 'BEHIND' | 'ALARM' | 'OFF';

export interface TelesaleStaffDailyAction {
  legacyStaffId: number;
  name: string;
  isWorkingToday: boolean;
  callTarget: number;
  callActual: number;
  callPercent: number;
  callGap: number;
  pickupTarget: number;
  pickupActual: number;
  pickupPercent: number;
  pickupGap: number;
  overallPercent: number;
  status: TelesaleDailyActionStatus;
  statusLabel: string;
  shiftLabel?: string;
}

export interface TelesaleDailyActionOverview {
  callTargetPerStaff: number;
  pickupTargetPerStaff?: number;
  teamCallTarget?: number;
  teamCallActual?: number;
  teamCallPercent?: number;
  teamCallGap?: number;
  teamPickupTarget?: number;
  teamPickupActual?: number;
  teamPickupPercent?: number;
  teamPickupGap?: number;
  staffActions?: TelesaleStaffDailyAction[];
  bookTargetPerDay: number;
  totalCallsToday: number;
  totalBookingsToday: number;
}

export interface TelesaleTargetOverview {
  month: string; // '2026-10'
  teamCode?: string;
  teamName?: string;
  updatedAt: string;
  teamMonth: {
    doneTarget: number;
    doneActual: number;
    comboLiveDoneActual?: number;
    comboSoldActual?: number;
    comboRevenueActual?: number;
    singleToComboRate?: number;
    retailDoneActual?: number;
    incomingTarget?: number;
    incomingActual?: number;
    bookTarget: number;
    bookActual: number;
    // Workdays pacing & KPI management metrics (MOS-BUG-67)
    workDaysTotal: number;
    workDaysElapsed: number;
    workDaysRemaining: number;
    periodStatus: TelesalePeriodStatus;
    pacingStatus: TelesalePacingStatus;
    pacingStatusLabel: string; // 'Chưa bắt đầu' | 'Vượt nhịp' | 'Đúng nhịp' | 'Chậm nhịp'
    pacingRatio: number;
    isPacingOnTrack: boolean;
    dailyRequiredDone: number;
    dailyRequiredIncoming?: number;
    dailyRequiredBook: number;
    expectedProgressRate: number;
    expectedDone: number;
    expectedIncoming?: number;
    expectedBook: number;
    gapDone: number;
    gapIncoming?: number;
    gapBook: number;
    remainingDone: number;
    remainingIncoming?: number;
    remainingBook: number;
    pacingDaysElapsed?: number;
    pacingDaysTotal?: number;
  };
  teamDaily: {
    date: string;
    doneTarget: number;
    doneActual: number;
    comboLiveDoneActual?: number;
    retailDoneActual?: number;
    checkinTarget?: number;
    checkinActual?: number;
    retailCheckinActual?: number;
    comboLiveCheckinActual?: number;
    bookTarget: number;
    bookActual: number;
    comboLiveBookActual?: number;
  };
  staffTargets: TelesaleStaffTarget[];
  dailyAction: TelesaleDailyActionOverview;
  workSchedule: {
    morning: {
      timeRange: string;
      title: string;
      subTitle: string;
      isActive: boolean;
    };
    afternoon: {
      timeRange: string;
      title: string;
      subTitle: string;
      isActive: boolean;
    };
  };
  pipelineStages: TelesalePipelineStage[];
  todayLiveEvents?: TelesaleTodayLiveEvent[];
  todayBookList?: TelesaleTodayBookItem[];
  todayCheckinList?: TelesaleTodayCheckinItem[];
  dailySnapshots?: TelesaleDailySnapshotItem[];
}

export interface TelesaleDailySnapshotItem {
  date: string;
  dayDisplay: string;
  bookActual: number;
  bookTarget: number;
  bookPercent: number;
  bookTier: 'rose' | 'amber' | 'emerald';
  checkinActual: number;
  checkinTarget: number;
  checkinPercent: number;
  checkinTier: 'rose' | 'amber' | 'emerald';
  isToday?: boolean;
}

export interface TelesaleTodayBookItem {
  orderId: number;
  customerName: string;
  customerPhone?: string;
  customerAvatar?: string | null;
  bookerId: number;
  bookerName: string;
  bookerAvatar?: string | null;
  bookingDateStart: string;
  bookingDateDisplay: string;
  promotionName?: string | null;
  dateCreated: string;
  timeAgoText?: string;
  isNewCustomer?: boolean;
}

export interface TelesaleTodayCheckinItem {
  orderId: number;
  customerName: string;
  customerPhone?: string;
  customerAvatar?: string | null;
  bookerId: number;
  bookerName: string;
  bookerAvatar?: string | null;
  checkinDate: string;
  checkinDateDisplay: string;
  serviceName?: string | null;
  assignedStaffName?: string | null;
  assignedStaffAvatar?: string | null;
  checkInStaffName?: string | null;
  orderState: string;
  isDone: boolean;
  hasCombo?: boolean;
  comboPackageName?: string | null;
  comboPrice?: number;
  hasTip?: boolean;
  tipAmount?: number;
  timeInService?: string;
  customerPraiseNote?: string | null;
}

export interface TelesaleTodayLiveEvent {
  id: string;
  type: 'BOOK' | 'CHECKIN' | 'DONE' | 'COMBO' | 'TIP';
  staffId: number;
  staffName: string;
  avatarUrl?: string | null;
  timestamp: string;
  orderId?: number;
  changeResult?: string;
  hasCombo?: boolean;
  comboPackageName?: string;
  comboPrice?: number;
  hasTip?: boolean;
  tipAmount?: number;
  customerPraiseNote?: string | null;
  customerName?: string;
  assignedStaffName?: string | null;
  checkInStaffName?: string | null;
}

export interface TelesaleTvEventLog {
  id: string;
  type: 'BOOK' | 'CHECKIN' | 'DONE' | 'COMBO' | 'TIP' | 'MILESTONE';
  staffId?: number;
  staffName: string;
  avatarUrl?: string | null;
  timestamp: string;
  timeFormatted?: string;
  changeResult: string;
  orderId?: number;
  hasCombo?: boolean;
  comboPackageName?: string;
  comboPrice?: number;
  hasTip?: boolean;
  tipAmount?: number;
  // Persona metadata
  personaKey?: string | null;
  personaName?: string | null;
  personaIcon?: string | null;

  // Pipeline execution tracking
  eventReceived: boolean;
  eventReceivedAt?: string;

  voiceTriggered: boolean;
  voiceErrorReason?: string | null;

  overlayTriggered: boolean;
  overlayErrorReason?: string | null;

  status: 'SUCCESS' | 'ERROR';
  errorMessage?: string | null;
}

export type TelesaleTvPersonaKey = 'RANDOM_MULTI' | 'MC_HOI_CHO' | 'DRAMA_QUEEN' | 'THAY_BOI' | 'GEN_Z' | 'TONG_TAI';

export type TelesaleTvEdginessLevel = 'SUPER_SPICY' | 'PLAYFUL' | 'CLASSIC';

export interface TelesaleTvPersonaDto {
  key: string;
  name: string;
  badge: string;
  icon: string;
  voice: string;
  rate: string;
  pitch: string;
  sfxType: 'vuvuzela_cheer' | 'drama_stinger' | 'temple_bell' | 'pop_ting' | 'smooth_sax';
  tagline: string;
}

export interface TelesaleTvJournalOverview {
  totalEvents: number;
  voiceSuccess: number;
  voiceError: number;
  overlaySuccess: number;
  overlayError: number;
  latestEventTime: string | null;
  events: TelesaleTvEventLog[];
}

export type BkStaffTag = 'LEADER' | 'ACTIVE' | 'NEW_HIRE';

export interface TelesaleTargetStaffConfigItem {
  legacyStaffId: number;
  name: string;
  doneTarget: number;
  avatarUrl?: string | null;
  staffTag?: BkStaffTag;
  onboardingDate?: string | null;
  plannedWorkDays?: number | null;
  dailyCallTarget?: number | null;
  dailyHappyCallTarget?: number | null;
}

export interface TelesaleTargetConfigDto {
  month: string;
  teamCode?: string;
  teamName?: string;
  teamDoneTarget: number;
  teamBookTarget: number;
  teamIncomingTarget?: number;
  dailyDoneTarget: number;
  dailyBookTarget: number;
  dailyCallPerStaff: number;
  dailyPickupPerStaff?: number;
  missedRatePct?: number;
  plannedWorkDays?: number;
  dailyHappyCallPerStaff?: number;
  targetPickupRatePct?: number;
  targetBookingPer100Pickup?: number;
  targetHappyCallRatePct?: number;
  staffTargets: TelesaleTargetStaffConfigItem[];
  stageTargets: {
    '0_30': number;
    '31_60': number;
    '61_120': number;
    gt_120: number;
  };
}

export interface TelesaleTargetCloneDto {
  sourceMonth: string;
  targetMonth: string;
  overwrite?: boolean;
}

export interface TelesaleCustomerPoolItem {
  id: number;
  customerId: number;
  customerName: string;
  phone: string;
  store: string;
  lastVisitDate: string | null;
  daysSinceLastVisit: number;
  assignedStaffId: number;
  assignedStaffName: string;
  stageKey: TelesalePipelineStageKey;
  callStatus: 'NOT_CALLED' | 'CALLED_TODAY' | 'BOOKED';
  totalCallsInMonth: number;
  lastCallAt?: string | null;
  totalSpent?: number;
}

export interface TelesaleCustomerPoolResponse {
  stageKey: TelesalePipelineStageKey;
  total: number;
  calledTodayCount: number;
  bookedCount: number;
  items: TelesaleCustomerPoolItem[];
}

export type TelesaleTvQuoteEventType = 'BOOK' | 'CHECKIN' | 'COMBO' | 'TIP' | 'DONE' | 'STREAK' | 'MORNING';

export interface TelesaleTvQuoteItem {
  id: string;
  personaKey: TelesaleTvPersonaKey;
  eventType: TelesaleTvQuoteEventType;
  template: string;
  isActive: boolean;
  isCustom?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface TelesaleTvQuotesConfig {
  quotes: TelesaleTvQuoteItem[];
  updatedAt: string;
  updatedBy?: string;
}

export interface TelesaleTvQuotesOverviewResponse {
  quotes: TelesaleTvQuoteItem[];
  personas: TelesaleTvPersonaDto[];
  stats: {
    totalQuotes: number;
    activeQuotes: number;
    customQuotes: number;
    byPersona: Record<string, number>;
    byEvent: Record<string, number>;
  };
}

export interface UpdateTelesaleTvQuotesPayload {
  quotes: TelesaleTvQuoteItem[];
}

const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const YEAR_MONTH_PATTERN = /^\d{4}-\d{2}$/;

export function getCurrentVietnamMonth(now: Date = new Date()): string {
  return new Date(now.getTime() + VIETNAM_UTC_OFFSET_MS).toISOString().slice(0, 7);
}

export function resolveTelesaleTargetMonth(month?: string | null, now: Date = new Date()): string {
  const trimmed = typeof month === 'string' ? month.trim() : '';
  return YEAR_MONTH_PATTERN.test(trimmed) ? trimmed : getCurrentVietnamMonth(now);
}

export const TELESALE_TARGET_EXPLICIT_USERNAMES = ['tamnguyen05011992@gmail.com'] as const;

const TELESALE_TARGET_EXPLICIT_USERNAME_SET = new Set<string>(
  TELESALE_TARGET_EXPLICIT_USERNAMES.map((username) => username.toLowerCase())
);

/** Returns true when the actor identity matches an explicitly whitelisted Telesale Target viewer. */
export function isExplicitTelesaleTargetViewer(
  actor?: { username?: string | null; email?: string | null } | null
): boolean {
  if (!actor) return false;
  const normalizedUsername = actor.username?.trim().toLowerCase();
  if (normalizedUsername && TELESALE_TARGET_EXPLICIT_USERNAME_SET.has(normalizedUsername)) {
    return true;
  }
  const normalizedEmail = actor.email?.trim().toLowerCase();
  if (normalizedEmail && TELESALE_TARGET_EXPLICIT_USERNAME_SET.has(normalizedEmail)) {
    return true;
  }
  return false;
}

/** Returns true for Admin/SuperAdmin or an explicitly whitelisted Telesale Target viewer. */
export function canAccessTelesaleTargetExplicitly(
  actor?: { role?: string | null; username?: string | null; email?: string | null } | null
): boolean {
  if (!actor) return false;
  if (isAdminOrSuperAdminRole(actor.role)) return true;
  return isExplicitTelesaleTargetViewer(actor);
}
