export type Cskh24hRangePreset = '3m' | '6m' | '12m' | 'custom';

export type Cskh24hServiceFilter = 'ALL' | 'NEW' | 'REFILL';

export type Cskh24hTeamGroup = 'TELESALES' | 'CSKH' | 'OTHER';

export type Cskh24hTeamFilter = 'ALL' | Cskh24hTeamGroup;

export type Cskh24hCallSource = 'OMICALL' | 'CRM_LOG' | 'LOCA_TOUCHPOINT' | 'MESSAGE_ONLY' | 'NONE';

export type Cskh24hIssueCategory =
  | 'SHEDDING'
  | 'DISCOMFORT'
  | 'FORM_QUALITY'
  | 'WARRANTY_COMPLAINT'
  | 'CSAT_LOW'
  | 'WARRANTY_TICKET'
  | 'LEGACY_ISSUE_NOTE';

export type Cskh24hDrilldownFilter =
  | 'ALL'
  | 'NOT_CALLED'
  | 'CALLED_D1'
  | 'CALLED_D2_D3'
  | 'CALLED_72H'
  | 'MESSAGE_ONLY'
  | 'ANSWERED'
  | 'REBOOKED_CALL_DAY'
  | 'REBOOKED_D0'
  | 'HAS_ISSUE'
  | 'HAS_CALL_ISSUE'
  | 'HAS_WARRANTY_6D';

export interface Cskh24hQueryParams {
  preset?: Cskh24hRangePreset;
  dateFrom?: string;
  dateTo?: string;
  storeId?: number | 'ALL';
  serviceType?: Cskh24hServiceFilter;
  teamGroup?: Cskh24hTeamFilter;
}

export interface Cskh24hVisitsQueryParams extends Cskh24hQueryParams {
  month?: string;
  drilldownFilter?: Cskh24hDrilldownFilter;
  staffId?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface Cskh24hTeamBreakdown {
  calledD1: number;
  calledD2ToD3: number;
  calledWithin72h: number;
  answeredWithin72h: number;
  omicallCalls: number;
  rebookedSameDayAsCall: number;
  issuesDetected: number;
}

export interface Cskh24hSummary {
  totalVisits: number;
  newLashVisits: number;
  refillLashVisits: number;
  calledD1: number;
  calledD1Rate: number;
  calledD2ToD3: number;
  calledWithin72h: number;
  calledWithin72hRate: number;
  messageOnlyWithin72h: number;
  notCalledCount: number;
  omicallVerifiedVisits: number;
  crmLogVisits: number;
  locaTouchpointVisits: number;
  answeredD1: number;
  answeredWithin72h: number;
  answerRateOfCalled: number;
  answerRateOfTotal: number;
  rebookedSameDayAsCall: number;
  rebookRateOfAnswered: number;
  rebookRateOfTotal: number;
  rebookedOnD1: number;
  rebookedAtShopD0: number;
  rebookAtShopD0Rate: number;
  issuesTotal: number;
  issueRateOfTotal: number;
  issueRateOfAnswered: number;
  issuesFromCalls: number;
  issuesFromWarrantyTicket6d: number;
  issuesFromLegacyNote: number;
  teams: Record<Cskh24hTeamGroup, Cskh24hTeamBreakdown>;
}

export interface Cskh24hMonthlyRow extends Cskh24hSummary {
  month: string;
  monthLabel: string;
}

export interface Cskh24hStaffRow {
  staffId: number;
  staffName: string;
  role: string;
  teamGroup: Cskh24hTeamGroup;
  teamCodes: string[];
  isActive: boolean;
  calledD1: number;
  calledD2ToD3: number;
  calledWithin72h: number;
  omicallVerified: number;
  answeredWithin72h: number;
  answerRate: number;
  rebookedSameDayAsCall: number;
  rebookRateOfAnswered: number;
  issuesDetected: number;
  messageOnlyCount: number;
}

export interface Cskh24hIssueBreakdownItem {
  category: Cskh24hIssueCategory;
  label: string;
  count: number;
  sharePercent: number;
}

export interface Cskh24hStoreOption {
  id: number;
  name: string;
  isDisabled: boolean;
}

export interface Cskh24hDataCoverageMeta {
  dateFrom: string;
  dateTo: string;
  crmCallLogMinDate: string | null;
  crmCallLogMaxDate: string | null;
  omicallOutboundMinDate: string | null;
  omicallOutboundMaxDate: string | null;
  omicallOutboundRampDate: string | null;
  happyCallTasksTotal: number;
  happyCallTasksCompleted: number;
  excludedSpeedTicketCount: number;
}

export interface Cskh24hReportResponse {
  summary: Cskh24hSummary;
  monthly: Cskh24hMonthlyRow[];
  staffStats: Cskh24hStaffRow[];
  issueBreakdown: Cskh24hIssueBreakdownItem[];
  stores: Cskh24hStoreOption[];
  dataCoverage: Cskh24hDataCoverageMeta;
}

export interface Cskh24hVisitRecord {
  orderId: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  visitDate: string;
  month: string;
  storeId: number;
  storeName: string;
  serviceCategory: 'NEW' | 'REFILL';
  serviceNames: string;
  technicianName: string | null;
  calledD1: boolean;
  calledD2ToD3: boolean;
  calledWithin72h: boolean;
  messageOnlyWithin72h: boolean;
  answeredD1: boolean;
  answeredWithin72h: boolean;
  callVerificationSource: Cskh24hCallSource;
  primaryCallDate: string | null;
  primaryDayDiff: number | null;
  primaryCallerStaffId: number | null;
  primaryCallerName: string | null;
  primaryCallerTeam: Cskh24hTeamGroup | null;
  rebookedSameDayAsCall: boolean;
  rebookedOnD1: boolean;
  rebookedAtShopD0: boolean;
  nextBookingDate: string | null;
  nextBookingOrderId: number | null;
  hasAnyIssue: boolean;
  hasCallIssue: boolean;
  hasWarrantyTicket6d: boolean;
  hasLegacyIssueNote: boolean;
  issueCategories: Cskh24hIssueCategory[];
  callNotesPreview: string | null;
  omicallCsatScore: number | null;
}

export interface Cskh24hVisitsResponse {
  data: Cskh24hVisitRecord[];
  total: number;
  page: number;
  pageSize: number;
}
