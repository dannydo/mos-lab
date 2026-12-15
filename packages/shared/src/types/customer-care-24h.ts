export type CustomerCareTaskStatus = 'POOL' | 'LOCKED' | 'COMPLETED' | 'NO_ANSWER' | 'SKIPPED' | 'EXPIRED';

export type CustomerCareChannel = 'CALL' | 'ZALO' | 'SMS' | 'FACEBOOK' | 'IN_PERSON' | 'OTHER';

export type CustomerCareOutcome =
  'CONNECTED_SATISFIED' | 'CONNECTED_ISSUE' | 'NO_ANSWER' | 'BUSY_CALLBACK' | 'WRONG_NUMBER' | 'MESSAGED';

export type CustomerCareSentiment = 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE' | 'NONE';

export type CustomerCareFollowUpTrigger =
  'NO_ANSWER' | 'BUSY_CALLBACK' | 'CUSTOMER_REQUEST' | 'ISSUE_CHECKBACK' | 'MANUAL';

export type CustomerCareFollowUpStatus = 'PENDING' | 'LOCKED' | 'COMPLETED' | 'CANCELLED';

export type CustomerCareIssueStage =
  'RECEIVED' | 'CLASSIFIED' | 'TRANSFERRED' | 'IN_PROGRESS' | 'RESOLVED' | 'VERIFIED_CLOSED';

export type CustomerCareIssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type CustomerCareIssueCategory =
  | 'LASH_QUALITY'
  | 'DISCOMFORT'
  | 'SERVICE_ATTITUDE'
  | 'BOOKING_WAIT'
  | 'PRICING_COMBO'
  | 'FACILITY'
  | 'WARRANTY'
  | 'OTHER';

export type CustomerCareDepartment = 'CSKH' | 'CV' | 'CC' | 'BK' | 'BRANCH_MANAGER' | 'FACILITY' | 'MANAGEMENT';

export type CustomerCareAuditEntityType = 'CARE_TASK' | 'FOLLOW_UP' | 'ISSUE' | 'SETTINGS' | 'AUTOMATION_RUN';

export type CustomerCarePoolPriority = 'OLDEST_DUE_FIRST' | 'NEWEST_DONE_FIRST';

import type { CustomerCare24hSettings, UnconfiguredCare24hFieldMeta } from './customer-care-24h-settings.js';
export * from './customer-care-24h-settings.js';

export interface CustomerCare24hStoreOption {
  id: number;
  name: string;
  isDisabled: boolean;
}

export interface CustomerCare24hStaffOption {
  id: number;
  displayName: string;
  username: string;
  role: string;
}

export interface CustomerCare24hAutomationScanResult {
  scannedCompletedOrders: number;
  createdTasks: number;
  skippedExisting: number;
  triggerDelayHours: number;
  scanLookbackDays: number;
  automationEnabled: boolean;
  executedAt: string;
}

export interface CustomerCare24hDashboardQuery {
  dateFrom?: string;
  dateTo?: string;
  storeId?: number | 'ALL';
}

export interface CustomerCare24hDashboardSummary {
  totalTasks: number;
  poolReadyCount: number;
  lockedCount: number;
  completedCount: number;
  noAnswerCount: number;
  completionRatePct: number;
  connectedCount: number;
  answerRatePct: number;
  followUpPendingCount: number;
  followUpCompletedCount: number;
  feedbackPositiveCount: number;
  feedbackNeutralCount: number;
  feedbackNegativeCount: number;
  avgSatisfactionScore: number | null;
  issuesTotalCount: number;
  issuesOpenCount: number;
  issuesResolvedCount: number;
  issuesVerifiedCount: number;
  slaOverdueCareCount: number | null;
  slaOverdueIssueCount: number | null;
}

export interface CustomerCare24hBreakdownRow {
  key: string;
  id: number | null;
  name: string;
  subLabel?: string | null;
  totalTasks: number;
  completedCount: number;
  connectedCount: number;
  noAnswerCount: number;
  answerRatePct: number;
  completionRatePct: number;
  positiveCount: number;
  negativeCount: number;
  issueCount: number;
  issueRatePct: number;
  avgSatisfactionScore: number | null;
}

export interface CustomerCare24hDashboardResponse {
  dateFrom: string;
  dateTo: string;
  summary: CustomerCare24hDashboardSummary;
  byStaff: CustomerCare24hBreakdownRow[];
  byBranch: CustomerCare24hBreakdownRow[];
  byService: CustomerCare24hBreakdownRow[];
  byCv: CustomerCare24hBreakdownRow[];
  unconfiguredFields: UnconfiguredCare24hFieldMeta[];
  settingsSnapshot: CustomerCare24hSettings;
  stores: CustomerCare24hStoreOption[];
}

export interface CustomerCare24hTaskSummary {
  id: number;
  orderId: number;
  customerId: number;
  storeId: number | null;
  storeName: string | null;
  serviceNames: string | null;
  serviceCategory: string | null;
  technicianId: number | null;
  technicianName: string | null;
  ccStaffId: number | null;
  bookerStaffId: number | null;
  doneAt: string;
  dueAt: string;
  status: CustomerCareTaskStatus;
  lockedByStaffId: number | null;
  lockedByStaffName: string | null;
  lockedAt: string | null;
  lockExpiresAt: string | null;
  lockVersion: number;
  handledByStaffId: number | null;
  handledByStaffName: string | null;
  completedAt: string | null;
  careChannel: CustomerCareChannel | null;
  careOutcome: CustomerCareOutcome | null;
  feedbackSentiment: CustomerCareSentiment | null;
  satisfactionScore: number | null;
  feedbackTags: string[];
  feedbackSummary: string | null;
  careNote: string | null;
  attemptCount: number;
  source: string;
  createdAt: string;
}

export interface CustomerCare24hComboEntitlement {
  bucket: string | null;
  normalCount: number;
  retainCount: number;
  expiryDate: string | null;
  comboWalletBalance: number;
  comboBalances: Array<{
    id: number;
    serviceName: string;
    normalRemaining: number;
    retainRemaining: number;
    totalNormalBalanceAmount: number;
    totalRetainBalanceAmount: number;
    expiryDate: string | null;
  }>;
  elsaReservation: {
    status: string;
    reservationType: string;
    reason: string | null;
    endDate: string | null;
  } | null;
}

export interface CustomerCare24hSuggestedTemplate {
  id: string;
  title: string;
  channel: CustomerCareChannel;
  renderedBody: string;
}

export interface CustomerCare24hWorkstationProfile {
  customerId: number;
  name: string;
  phone: string;
  email: string | null;
  avatar: string | null;
  totalVisits: number;
  totalSpent: number;
  avgFrequency: number;
  lastVisit: string | null;
  daysSinceLastVisit: number | null;
  onlineConsultant: string;
  comboEntitlements: CustomerCare24hComboEntitlement;
  recentOrders: Array<{
    orderId: number;
    bookingDate: string | null;
    totalPrice: number;
    serviceNames: string;
    storeName: string | null;
    technicianName: string | null;
  }>;
  priorCareLogs: Array<{
    id: number;
    orderId: number;
    status: CustomerCareTaskStatus;
    careChannel: CustomerCareChannel | null;
    careOutcome: CustomerCareOutcome | null;
    feedbackSentiment: CustomerCareSentiment | null;
    careNote: string | null;
    handledByStaffName: string | null;
    completedAt: string | null;
    doneAt: string;
  }>;
  recentIssues: Array<{
    id: number;
    issueCode: string;
    title: string;
    category: CustomerCareIssueCategory;
    severity: CustomerCareIssueSeverity;
    stage: CustomerCareIssueStage;
    createdAt: string;
  }>;
}

export interface CustomerCare24hWorkstationContext {
  task: CustomerCare24hTaskSummary | null;
  reusedActiveLock: boolean;
  poolReadyCount: number;
  customerProfile: CustomerCare24hWorkstationProfile | null;
  suggestedTemplates: CustomerCare24hSuggestedTemplate[];
  settingsSnapshot: CustomerCare24hSettings;
  unconfiguredFields: UnconfiguredCare24hFieldMeta[];
}

export interface SubmitCareWorkstationDto {
  careChannel: CustomerCareChannel;
  careOutcome: CustomerCareOutcome;
  feedbackSentiment: CustomerCareSentiment;
  satisfactionScore?: number | null;
  feedbackTags?: string[];
  feedbackSummary?: string | null;
  careNote?: string | null;
  createFollowUp?: boolean;
  followUpTriggerReason?: CustomerCareFollowUpTrigger;
  followUpScheduledAt?: string | null;
  followUpNote?: string | null;
  createIssue?: boolean;
  issueTitle?: string;
  issueCategory?: CustomerCareIssueCategory;
  issueSeverity?: CustomerCareIssueSeverity;
  issueDepartment?: CustomerCareDepartment;
  issueDescription?: string;
}

export interface CustomerCare24hFollowUpItem {
  id: number;
  careTaskId: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  orderId: number;
  storeName: string | null;
  serviceNames: string | null;
  technicianName: string | null;
  sequenceNo: number;
  triggerReason: CustomerCareFollowUpTrigger;
  status: CustomerCareFollowUpStatus;
  assignedStaffId: number | null;
  assignedStaffName: string | null;
  scheduledAt: string;
  completedAt: string | null;
  completedByStaffId: number | null;
  completedByStaffName: string | null;
  outcome: CustomerCareOutcome | null;
  note: string | null;
  careCompletedAt: string | null;
  createdAt: string;
}

export interface CustomerCare24hFollowUpListResponse {
  data: CustomerCare24hFollowUpItem[];
  total: number;
  summary: {
    pending: number;
    dueNow: number;
    completed: number;
    cancelled: number;
  };
}

export interface CreateFollowUpDto {
  careTaskId: number;
  triggerReason: CustomerCareFollowUpTrigger;
  scheduledAt: string;
  assignedStaffId?: number | null;
  note?: string | null;
}

export interface CompleteFollowUpDto {
  outcome: CustomerCareOutcome;
  note?: string | null;
  scheduleNextFollowUp?: boolean;
  nextFollowUpScheduledAt?: string | null;
  createIssue?: boolean;
  issueTitle?: string;
  issueCategory?: CustomerCareIssueCategory;
  issueSeverity?: CustomerCareIssueSeverity;
  issueDepartment?: CustomerCareDepartment;
  issueDescription?: string;
}

export interface CustomerCare24hIssueItem {
  id: number;
  issueCode: string;
  careTaskId: number | null;
  followUpId: number | null;
  linkedCsTicketId: number | null;
  orderId: number | null;
  customerId: number;
  customerName: string;
  customerPhone: string;
  storeId: number | null;
  storeName: string | null;
  serviceNames: string | null;
  technicianId: number | null;
  technicianName: string | null;
  category: CustomerCareIssueCategory;
  severity: CustomerCareIssueSeverity;
  stage: CustomerCareIssueStage;
  assignedDepartment: CustomerCareDepartment | null;
  assignedStaffId: number | null;
  assignedStaffName: string | null;
  reportedByStaffId: number;
  reportedByStaffName: string | null;
  title: string;
  description: string;
  resolutionSummary: string | null;
  customerVerificationNote: string | null;
  customerSatisfiedAfterFix: boolean | null;
  slaDueAt: string | null;
  isSlaBreached: boolean;
  transferredAt: string | null;
  resolvedAt: string | null;
  resolvedByStaffName: string | null;
  verifiedAt: string | null;
  verifiedByStaffName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCare24hIssueListResponse {
  data: CustomerCare24hIssueItem[];
  total: number;
  stageCounts: Record<CustomerCareIssueStage, number>;
}

export interface CreateCareIssueDto {
  careTaskId?: number | null;
  followUpId?: number | null;
  customerId: number;
  orderId?: number | null;
  storeId?: number | null;
  storeName?: string | null;
  serviceNames?: string | null;
  technicianId?: number | null;
  technicianName?: string | null;
  category: CustomerCareIssueCategory;
  severity: CustomerCareIssueSeverity;
  assignedDepartment?: CustomerCareDepartment | null;
  assignedStaffId?: number | null;
  title: string;
  description: string;
}

export interface TransitionCareIssueDto {
  stage: CustomerCareIssueStage;
  category?: CustomerCareIssueCategory;
  severity?: CustomerCareIssueSeverity;
  assignedDepartment?: CustomerCareDepartment | null;
  assignedStaffId?: number | null;
  resolutionSummary?: string | null;
  customerVerificationNote?: string | null;
  customerSatisfiedAfterFix?: boolean | null;
  note?: string | null;
}

export interface CustomerCare24hHistoryItem extends CustomerCare24hTaskSummary {
  customerName: string;
  customerPhone: string;
  followUpCount: number;
  issueCount: number;
  latestIssueCode: string | null;
  latestIssueStage: CustomerCareIssueStage | null;
}

export interface CustomerCare24hAuditLogItem {
  id: number;
  entityType: CustomerCareAuditEntityType;
  entityId: number;
  careTaskId: number | null;
  customerId: number | null;
  action: string;
  actorStaffId: number | null;
  actorName: string | null;
  beforeJson: unknown;
  afterJson: unknown;
  metadataJson: unknown;
  createdAt: string;
}

export interface CustomerCare24hHistoryTimelineResponse {
  task: CustomerCare24hHistoryItem;
  followUps: CustomerCare24hFollowUpItem[];
  issues: CustomerCare24hIssueItem[];
  audits: CustomerCare24hAuditLogItem[];
}
