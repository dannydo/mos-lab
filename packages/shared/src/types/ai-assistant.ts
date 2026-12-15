export type AiChatActionType =
  | 'APPLY_FILTER'
  | 'EXTRACT_LIST'
  | 'EXPLAIN_SCHEMA'
  | 'MARKETING_AUDIT_CAMPAIGN'
  | 'MARKETING_CHECK_BUDGET'
  | 'MARKETING_CREATE_TASK'
  | 'MARKETING_UPDATE_CAMPAIGN'
  | 'MARKETING_ADD_BUDGET'
  | 'MARKETING_CREATE_ASSET'
  | 'NAVIGATE_TAB'
  | 'BK_NAVIGATE_TAB'
  | 'BK_SET_PERIOD'
  | 'BK_RUN_DIAGNOSTIC';

export interface AiChatAction {
  type: AiChatActionType;
  label: string;
  payload: Record<string, unknown>;
  description?: string;
  actions?: AiChatAction[];
}

export interface AiExecutedToolResult {
  id: string;
  toolName: string;
  label: string;
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
  summary: string;
  details?: Record<string, unknown>;
}

export interface AiChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string | null;
  suggestedAction?: AiChatAction | null;
  suggestedActions?: AiChatAction[] | null;
  executedTools?: AiExecutedToolResult[] | null;
  source?: 'ag' | 'gemini' | 'fallback';
  debugMode?: boolean;
  modelId?: string;
  modelLabel?: string;
  createdAt: string;
}

export interface AiChatSession {
  id: string;
  staffId: number;
  title: string;
  scope: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  messages?: AiChatMessage[];
  lastMessage?: string;
  messageCount?: number;
}

export interface AiScreenKpiSnapshot {
  label: string;
  value: string;
  delta?: string;
  subtext?: string;
}

export interface AiScreenTableSnapshot {
  title?: string;
  headers: string[];
  rows: string[][];
  totalRows?: number;
}

export interface AiScreenSnapshot {
  capturedAt: string;
  title?: string;
  subtitle?: string;
  activeTabLabel?: string;
  periodLabel?: string;
  kpis: AiScreenKpiSnapshot[];
  tables: AiScreenTableSnapshot[];
  highlights?: string[];
}

export interface AiChatContext {
  page?: string;
  pathname?: string;
  module?: string;
  moduleLabel?: string;
  activeTab?: string;
  periodLabel?: string;
  dateFrom?: string;
  dateTo?: string;
  comparisonMode?: 'month' | 'week' | 'day';
  activeCampaignId?: number | null;
  activeCampaignCode?: string | null;
  activeCampaignName?: string | null;
  activeCampaignLifecycle?: string | null;
  activeCampaignHealth?: string | null;
  activeDrawerTab?: string | null;
  currentFilter?: Record<string, unknown>;
  filters?: Record<string, unknown>;
  workspaceSnapshot?: Record<string, unknown>;
  screenSnapshot?: AiScreenSnapshot;
  skillCommand?: string;
  selectedCustomerCount?: number;
  myStaffId?: number;
  myRole?: string;
  userName?: string;
}

export type MarketingHubAiToolName =
  | 'AUDIT_CAMPAIGN'
  | 'CHECK_BUDGET'
  | 'CREATE_TASK'
  | 'UPDATE_CAMPAIGN'
  | 'ADD_BUDGET_ITEM'
  | 'CREATE_ASSET';

export interface MarketingHubAiToolExecuteRequest {
  tool: MarketingHubAiToolName;
  campaignId?: number;
  campaignName?: string;
  payload?: Record<string, unknown>;
}

export interface MarketingHubAiToolExecuteResponse {
  success: boolean;
  tool: MarketingHubAiToolName;
  summary: string;
  data?: Record<string, unknown>;
}

export interface AiAssistantChatRequest {
  sessionId?: string;
  message: string;
  scope?: string;
  imageDataUrl?: string;
  context?: AiChatContext;
  debugMode?: boolean;
  modelId?: string;
}

export interface AiAssistantChatResponse {
  sessionId: string;
  message: AiChatMessage;
  session: AiChatSession;
  source: 'ag' | 'gemini' | 'fallback';
  engine?: 'ag' | 'gemini' | 'fallback';
  debugMode?: boolean;
  modelId?: string;
  modelLabel?: string;
}

export interface CreateAiSessionRequest {
  title?: string;
  scope?: string;
  metadata?: Record<string, unknown>;
}

export interface ListAiSessionsResponse {
  sessions: AiChatSession[];
}

/** How a viewer got access to a session (see Kinh Thánh mOS UI-012). Everything except `owner` is read-only. */
export type AiSessionAccessMode = 'owner' | 'shared' | 'mission' | 'audit';

export interface AiSessionAccessLogEntry {
  at: string;
  viewerStaffId: number;
  viewerName: string;
  viewerRole: string;
  mode: AiSessionAccessMode;
  reason?: string;
  missionReportIds?: number[];
}

export interface AiSessionAccessInfo {
  mode: AiSessionAccessMode;
  readOnly: boolean;
  /** Owner only: whether the session link is currently shared with signed-in staff. */
  sharingEnabled?: boolean;
  /** Owner only: Super Admin / Admin views of this session (mission or security audit) so the owner can see them. */
  accessLog?: AiSessionAccessLogEntry[];
  /** True when the session is linked to at least one mOS Mission. */
  missionLinked?: boolean;
}

export interface GetAiSessionResponse {
  session: AiChatSession;
  messages: AiChatMessage[];
  access?: AiSessionAccessInfo;
}

export interface StaffCareerLiveSnapshot {
  staffId: number;
  staffName: string;
  currentLevel: string;
  rawRole: string;
  targetLevel?: string;
  status: string;
  levelPromotedDate: string | null;
  promotedBy: string | null;
  careerMilestones?: Array<{ title: string; date: string; notes: string }>;
  performanceMetrics: {
    locaRate: number;
    requestRate?: number;
    avgCsat: number;
    totalDoneVisits: number;
    periodVisits?: number;
    selfComboCount?: number;
    fixRate: number;
    fixCount?: number;
    tipRate: number;
    totalTip?: number;
    branchName?: string;
  };
  specialCertifications?: string[];
}
