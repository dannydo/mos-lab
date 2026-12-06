import type { BkStaffTag, TelesaleTargetConfigDto } from './telesale-target.js';

export type BkReviewPeriodType = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type BkReviewAiSource = 'WIN_AG' | 'GEMINI_FALLBACK' | 'DETERMINISTIC_FALLBACK';

export type BkReviewAiStatus = 'PENDING' | 'ANALYZING_WIN_AG' | 'READY' | 'FALLBACK_GEMINI' | 'FAILED';

export type BkReviewCoachingStatus = 'NOT_OPENED' | 'PENDING_GUESS' | 'COMPARING' | 'UNLOCKED' | 'COMMITTED';

export type BkReviewMetricHealth = 'GOOD' | 'WARNING' | 'CRITICAL';

export type BkReviewRankBadge = 'S+' | 'S' | 'A' | 'B';

export type BkReviewPublishStatus = 'DRAFT' | 'PUBLISHED';

export type BkReviewAdminReviewStatus = 'PENDING' | 'APPROVED' | 'REVISION_REQUESTED';

export type BkReviewPrevCommitmentResult = 'ACHIEVED' | 'PARTIAL' | 'MISSED';

export type BkReviewViewerRoleTier = 'ADMIN' | 'LEADER' | 'STAFF';

export interface BkReviewPrevCommitmentCheck {
  previousSnapshotId: number;
  previousSnapshotTitle: string;
  previousCutoffDate: string;
  committedActions: string[];
  items: Array<{
    action: string;
    status: BkReviewPrevCommitmentResult | null;
    note?: string | null;
  }>;
  checkedAt?: string | null;
  checkedByName?: string | null;
}

export interface BkReviewAdminSummaryDto {
  draftCount: number;
  pendingApprovalCount: number;
  pendingStaffCount: number;
  revisionRequestedCount: number;
  totalActionCount: number;
  latestDraft: {
    id: number;
    title: string;
    periodType: BkReviewPeriodType;
    cutoffDate: string;
    aiStatus: BkReviewAiStatus;
    createdAt: string;
  } | null;
  latestPublished: {
    id: number;
    title: string;
    periodType: BkReviewPeriodType;
    cutoffDate: string;
    committedCount: number;
    approvedCount: number;
    totalCount: number;
    publishedAt: string | null;
  } | null;
}

export interface BkReviewAdminRecipientOption {
  crmStaffId: number;
  displayName: string;
  role: string;
  avatarUrl?: string | null;
}

export interface BkReviewAdminReviewActionDto {
  decision: 'APPROVE' | 'REQUEST_REVISION';
  feedback?: string;
  cheerSticker?: string;
}

export interface BkReviewPublishSnapshotDto {
  adminTeamNote?: string;
  staffNotes?: Record<string, string>;
  autoNotifyChat?: boolean;
}

export interface BkReviewAiSolutionItem {
  rank: 1 | 2 | 3;
  title: string;
  actionDetail: string;
  whyMatters: string;
  expectedImpact: string;
  metricLink: string;
}

export interface BkReviewAiAnalysis {
  summary: string;
  strengths: string[];
  improvements: string[];
  solutions: BkReviewAiSolutionItem[];
  teamDailyActions?: Array<{
    code: string;
    title: string;
    detail: string;
  }>;
}

export interface BkReviewGuessComparison {
  alignmentScore: number;
  verdictLabel: string;
  matchedPoints: string[];
  blindSpots: string[];
  coachingExplanation: string;
  aiSource: BkReviewAiSource;
  generatedAt: string;
}

export interface BkReviewQaTurn {
  id: string;
  question: string;
  answer: string;
  aiSource: BkReviewAiSource;
  createdAt: string;
}

export interface BkReviewTeamMetrics {
  kpiDoneTarget: number;
  sumStaffDoneTarget: number;
  doneActual: number;
  donePct: number;
  incomingCount: number;
  inactiveStaffIncomingCount: number;
  missedRatePct: number;
  showRatePct: number;
  projectedDone: number;
  projectedIncomingContribution: number;
  doneRemainingActual: number;
  doneRemainingProjected: number;
  bookingsNeeded: number;
  totalCalls: number;
  requiredCalls: number;
  callCompliancePct: number;
  totalPickups: number;
  pickupRatePct: number;
  totalBookings: number;
  bookingPer100Pickup: number;
  totalHappyCalls: number;
  requiredHappyCalls: number;
  happyCallCompliancePct: number;
  happyCallRateOfPickupPct: number;
  activeStaffCount: number;
  plannedWorkDays: number;
  workDaysElapsed: number;
  calendarDaysRemaining: number;
  dailyCallMinPerStaff: number;
  dailyCallMinTeam: number;
  dailyBookingNeededCalendar: number;
  dailyDoneNeededCalendar: number;
  dailyHappyCallMinPerStaff: number;
  dailyHappyCallMinTeam: number;
}

export interface BkReviewStaffMetrics {
  crmStaffId: number;
  legacyStaffId: number;
  staffName: string;
  avatarUrl?: string | null;
  staffTag: BkStaffTag;
  onboardingDate?: string | null;
  kpiDoneTarget: number;
  doneActual: number;
  donePct: number;
  incomingCount: number;
  missedRatePct: number;
  projectedDone: number;
  bookingsNeeded: number;
  plannedWorkDays: number;
  workDaysElapsed: number;
  workDaysRemaining: number;
  dailyCallTarget: number;
  actualCalls: number;
  requiredCallsSoFar: number;
  callCompliancePct: number;
  actualPickups: number;
  pickupRatePct: number;
  actualBookings: number;
  bookingPerDayActual: number;
  bookingPer100Pickup: number;
  dailyBookingNeededWorkday: number;
  dailyDoneNeededWorkday: number;
  dailyHappyCallTarget: number;
  actualHappyCalls: number;
  requiredHappyCallsSoFar: number;
  happyCallCompliancePct: number;
  happyCallRateOfPickupPct: number;
  statusBadges: {
    calls: BkReviewMetricHealth;
    conversion: BkReviewMetricHealth;
    happyCall: BkReviewMetricHealth;
  };
}

export interface BkReviewStaffEntryDto {
  id: number;
  snapshotId: number;
  crmStaffId: number;
  legacyStaffId: number;
  staffName: string;
  avatarUrl?: string | null;
  staffTag: BkStaffTag;
  metrics: BkReviewStaffMetrics;
  strengths: string[];
  improvements: string[];
  solutionLocked: boolean;
  aiSolutions: BkReviewAiSolutionItem[] | null;
  aiStatus: BkReviewAiStatus;
  aiSource: BkReviewAiSource | null;
  coachingStatus: BkReviewCoachingStatus;
  openedAt: string | null;
  staffGuessSolutions: string[] | null;
  staffGuessReasoning: string | null;
  staffGuessSubmittedAt: string | null;
  aiGuessComparison: BkReviewGuessComparison | null;
  qaHistory: BkReviewQaTurn[];
  committedActions: string[] | null;
  committedAt: string | null;
  lastRemindedAt: string | null;
  commitmentStreak?: number;
  rankBadge?: BkReviewRankBadge;
  adminNote?: string | null;
  adminReviewStatus: BkReviewAdminReviewStatus;
  adminFeedback?: string | null;
  adminCheerSticker?: string | null;
  adminReviewedAt?: string | null;
  adminReviewedByName?: string | null;
  prevCommitmentCheck?: BkReviewPrevCommitmentCheck | null;
  autoNudgedAt?: string | null;
}

export interface BkReviewOversightSummary {
  total: number;
  notOpened: number;
  pendingGuess: number;
  comparing: number;
  unlocked: number;
  committed: number;
  pendingApproval: number;
  approved: number;
  revisionRequested: number;
}

export interface BkReviewSnapshotDto {
  id: number;
  periodType: BkReviewPeriodType;
  month: string;
  periodStart: string;
  periodEnd: string;
  cutoffDate: string;
  title: string;
  teamCode: string;
  teamName: string;
  configSnapshot: TelesaleTargetConfigDto;
  teamMetrics: BkReviewTeamMetrics;
  teamAnalysis: BkReviewAiAnalysis | null;
  aiStatus: BkReviewAiStatus;
  aiSource: BkReviewAiSource | null;
  aiError: string | null;
  publishStatus: BkReviewPublishStatus;
  publishedAt: string | null;
  publishedByName?: string | null;
  adminTeamNote?: string | null;
  viewerRoleTier?: BkReviewViewerRoleTier;
  createdByStaffId: number | null;
  createdByName: string | null;
  createdAt: string;
  staffEntries: BkReviewStaffEntryDto[];
  oversightSummary: BkReviewOversightSummary;
}

export interface BkReviewSnapshotListItem {
  id: number;
  periodType: BkReviewPeriodType;
  month: string;
  periodStart: string;
  periodEnd: string;
  cutoffDate: string;
  title: string;
  teamCode: string;
  teamName: string;
  aiStatus: BkReviewAiStatus;
  aiSource: BkReviewAiSource | null;
  publishStatus: BkReviewPublishStatus;
  publishedAt: string | null;
  publishedByName?: string | null;
  createdByName: string | null;
  createdAt: string;
  oversightSummary: BkReviewOversightSummary;
  myCoachingStatus?: BkReviewCoachingStatus | null;
}

export interface BkReviewLiveResponse {
  periodType: BkReviewPeriodType;
  month: string;
  periodStart: string;
  periodEnd: string;
  cutoffDate: string;
  title: string;
  teamCode: string;
  teamName: string;
  config: TelesaleTargetConfigDto;
  teamMetrics: BkReviewTeamMetrics;
  teamFallbackAnalysis: BkReviewAiAnalysis;
  staffList: Array<{
    metrics: BkReviewStaffMetrics;
    strengths: string[];
    improvements: string[];
    fallbackSolutions: BkReviewAiSolutionItem[];
    commitmentStreak?: number;
    rankBadge?: BkReviewRankBadge;
  }>;
  viewerIsAdmin: boolean;
  viewerRoleTier?: BkReviewViewerRoleTier;
}

export interface BkReviewAutoScheduleConfig {
  enabled: boolean;
  dailyEnabled: boolean;
  dailyTimeIct: string;
  weeklyEnabled: boolean;
  weeklyDayOfWeek: number;
  weeklyTimeIct: string;
  monthlyEnabled: boolean;
  monthlyDayOfMonth: number;
  monthlyTimeIct: string;
  monthlyLastDay: boolean;
  autoNotifyChat: boolean;
  autoNudgeEnabled: boolean;
  autoNudgeHours: number;
  adminSummaryEnabled: boolean;
  adminSummaryAfterHours: number;
  notifyAdminStaffIds: number[];
}

export interface BkReviewCreateSnapshotDto {
  periodType: BkReviewPeriodType;
  date?: string;
  month?: string;
  teamCode?: string;
  title?: string;
  autoNotifyChat?: boolean;
  publishStatus?: BkReviewPublishStatus;
  adminTeamNote?: string;
}

export interface BkReviewSubmitGuessDto {
  solutions: string[];
  reasoning: string;
}

export interface BkReviewCommitDto {
  committedActions: string[];
}
