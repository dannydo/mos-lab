import type {
  AgModelOption,
  AiChatAction,
  AiChatContext,
  AiChatMessage,
  AiChatSession,
  MarketingHubAiToolName,
} from '@mos-lab/shared';

export const GLOBAL_MAI_SESSION_SCOPE = 'mai-global-workspace';
export const DEFAULT_MAI_SIDEBAR_WIDTH = 420;
export const MIN_MAI_SIDEBAR_WIDTH = 360;
export const MAX_MAI_SIDEBAR_WIDTH = 820;

export interface MaiActiveContextState extends AiChatContext {
  module?: string;
  moduleLabel?: string;
  activeTab?: string;
  activeCampaignId?: number | null;
  activeCampaignCode?: string | null;
  activeCampaignName?: string | null;
  activeCampaignLifecycle?: string | null;
  activeCampaignHealth?: string | null;
  activeDrawerTab?: string | null;
  filters?: Record<string, unknown>;
  workspaceSnapshot?: Record<string, unknown>;
}

export interface MaiActiveWorkItem {
  id: string;
  label: string;
  status: 'RUNNING' | 'DONE' | 'ERROR';
  detail?: string;
}

export interface MaiLayoutPrefs {
  isOpen: boolean;
  isPinned: boolean;
  isExpanded: boolean;
  width: number;
  selectedModelId?: string;
}

export interface MaiAgentActions {
  openSidebar: () => void;
  closeSidebar: () => void;
  toggleSidebar: () => void;
  setPinned: (pinned: boolean) => void;
  togglePinned: () => void;
  setExpanded: (expanded: boolean) => void;
  toggleExpanded: () => void;
  setSidebarWidth: (width: number) => void;
  setMaiActiveContext: (patch: Partial<MaiActiveContextState>) => void;
  clearActiveCampaignContext: () => void;
  setContextSharingEnabled: (enabled: boolean) => void;
  setSelectedModelId: (modelId: string | undefined) => void;
  loadSessions: () => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  startNewSession: () => void;
  sendMessage: (text: string, options?: { skillCommand?: string }) => Promise<void>;
  executeAction: (action: AiChatAction, messageId: string, actionKey: string) => Promise<void>;
}

export interface MaiAgentState {
  isEnabled: boolean;
  canAccess: boolean;
  userDisplayName: string;
  userFirstName: string;
  userRole: string;
  isOpen: boolean;
  isPinned: boolean;
  isExpanded: boolean;
  width: number;
  activeContext: MaiActiveContextState;
  contextSharingEnabled: boolean;
  contextBadgeLabel: string;
  sessions: AiChatSession[];
  loadingSessions: boolean;
  activeSessionId: string | null;
  messages: AiChatMessage[];
  sending: boolean;
  activeWorkItems: MaiActiveWorkItem[];
  executedActionKeys: Record<string, boolean>;
  availableModels: AgModelOption[];
  selectedModelId?: string;
}

const ROUTE_MODULE_MAP: Array<{ prefix: string; module: string; label: string }> = [
  { prefix: '/dashboard/bk', module: 'bk-report', label: 'Báo cáo BK' },
  { prefix: '/dashboard/marketing-hub', module: 'marketing-hub', label: 'Marketing & Sales Hub' },
  { prefix: '/dashboard/post-hub', module: 'post-hub', label: 'Chiến Thần Post Hub' },
  { prefix: '/dashboard/customers', module: 'customers', label: 'Khách hàng CRM' },
  { prefix: '/dashboard/appointments', module: 'appointments', label: 'Lịch hẹn & Check-in' },
  { prefix: '/dashboard/cv', module: 'cv-report', label: 'Báo cáo Chuyên Viên' },
  { prefix: '/dashboard/cc', module: 'cc-counter', label: 'Quầy CC' },
  { prefix: '/dashboard/loca', module: 'loca', label: 'Chiến dịch LoCa' },
  { prefix: '/dashboard/nyc', module: 'nyc', label: 'Chiến dịch NYC' },
  { prefix: '/dashboard/cskh-24h', module: 'cskh-24h', label: 'CSKH 24h' },
  { prefix: '/dashboard/cskh', module: 'cskh', label: 'CSKH' },
  { prefix: '/dashboard/telesale-target', module: 'telesale-target', label: 'Mục tiêu Telesales' },
  { prefix: '/dashboard/telesale-review', module: 'telesale-review', label: 'Review & AI Telesales' },
  { prefix: '/dashboard/telesale-competency', module: 'telesale-competency', label: 'Năng lực Telesales' },
  { prefix: '/dashboard/telesale', module: 'telesales', label: 'Telesales' },
  { prefix: '/dashboard/kpi', module: 'kpi', label: 'KPI & Lương thưởng' },
  { prefix: '/dashboard/funds', module: 'funds', label: 'Quỹ & Tài chính' },
  { prefix: '/dashboard/inventory', module: 'inventory', label: 'Kho vận' },
  { prefix: '/dashboard/schedule-calendar', module: 'schedule-calendar', label: 'Lịch làm việc' },
  { prefix: '/dashboard/fal', module: 'fal', label: 'FAL & Chăm sóc' },
  { prefix: '/dashboard/staff', module: 'staff', label: 'Nhân sự' },
  { prefix: '/dashboard/bug-reports', module: 'bug-reports', label: 'mOS Inbox' },
  { prefix: '/dashboard/today', module: 'today', label: 'Vận hành Hôm nay' },
  { prefix: '/dashboard', module: 'dashboard', label: 'mOS Workspace' },
];

export function resolveModuleFromPathname(pathname: string | null): { module: string; moduleLabel: string } {
  const clean = pathname || '/dashboard';
  const matched = ROUTE_MODULE_MAP.find((item) => clean.startsWith(item.prefix));
  return matched
    ? { module: matched.module, moduleLabel: matched.label }
    : { module: 'dashboard', moduleLabel: 'mOS Workspace' };
}

export function clampMaiWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_MAI_SIDEBAR_WIDTH;
  const viewportMax =
    typeof window !== 'undefined' ? Math.max(MIN_MAI_SIDEBAR_WIDTH, window.innerWidth - 72) : MAX_MAI_SIDEBAR_WIDTH;
  return Math.max(MIN_MAI_SIDEBAR_WIDTH, Math.min(Math.min(MAX_MAI_SIDEBAR_WIDTH, viewportMax), Math.round(width)));
}

function stableJsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, idx) => stableJsonEqual(item, b[idx]));
  }
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA).filter((k) => recA[k] !== undefined);
  const keysB = Object.keys(recB).filter((k) => recB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.prototype.hasOwnProperty.call(recB, k) && stableJsonEqual(recA[k], recB[k]));
}

export function hasMaiContextChanged(
  prev: MaiActiveContextState,
  patch: Partial<MaiActiveContextState>
): boolean {
  for (const key of Object.keys(patch) as Array<keyof MaiActiveContextState>) {
    const nextVal = patch[key];
    const prevVal = prev[key];
    if (key === 'filters' || key === 'currentFilter' || key === 'workspaceSnapshot' || key === 'screenSnapshot') {
      if (!stableJsonEqual(prevVal, nextVal)) {
        return true;
      }
    } else if (prevVal !== nextVal) {
      return true;
    }
  }
  return false;
}

export function extractMaiFirstName(displayName: string): string {
  const cleaned = displayName.trim();
  if (!cleaned) return 'bạn';
  const parts = cleaned.split(/\s+/);
  return parts[parts.length - 1] || cleaned;
}

const BK_TAB_LABELS: Record<string, string> = {
  booking: 'Booking',
  done: 'Done',
  revenue: 'Doanh thu',
  tip: 'Tip',
  thunhap: 'Thu nhập',
  game: 'Game BK',
  review: 'Review & AI',
  'history-30d': 'Lịch sử 30 ngày',
  'alloc-audit': 'Audit phân bổ',
};

export function formatMaiContextBadge(ctx: MaiActiveContextState): string {
  if (ctx.module === 'bk-report') {
    const parts = [ctx.moduleLabel || 'Báo cáo BK'];
    const tabLabel = ctx.activeTab ? BK_TAB_LABELS[ctx.activeTab] || ctx.activeTab : ctx.screenSnapshot?.activeTabLabel;
    if (tabLabel) parts.push(tabLabel);
    const period = ctx.periodLabel || ctx.screenSnapshot?.periodLabel;
    if (period) parts.push(period);
    return parts.join(' · ');
  }

  const parts: string[] = [];
  if (ctx.activeCampaignName) {
    parts.push(`Chiến dịch ${ctx.activeCampaignName}`);
  }
  if (ctx.activeTab && ctx.module === 'marketing-hub') {
    const tabMap: Record<string, string> = {
      overview: 'Overview',
      campaigns: 'Campaigns',
      partnerships: 'Partnerships',
      tasks: 'Tasks',
      calendar: 'Calendar',
      assets: 'Asset Library',
      budget: 'Budget',
      analytics: 'Analytics',
    };
    parts.push(tabMap[ctx.activeTab] || ctx.activeTab);
  }
  if (ctx.activeDrawerTab && ctx.activeCampaignName) {
    parts.push(`Tab ${ctx.activeDrawerTab}`);
  }
  parts.push(ctx.moduleLabel || 'mOS Workspace');
  if (ctx.module !== 'marketing-hub') {
    const tabLabel = ctx.activeTab || ctx.screenSnapshot?.activeTabLabel;
    if (tabLabel) parts.push(tabLabel);
    const period = ctx.periodLabel || ctx.screenSnapshot?.periodLabel;
    if (period) parts.push(period);
  }
  return parts.join(' · ');
}

export function formatMaiLiveMetricsSummary(ctx: MaiActiveContextState): string | null {
  const ws = ctx.workspaceSnapshot as Record<string, unknown> | undefined;
  const boardLen = Array.isArray(ws?.leaderboard) ? ws.leaderboard.length : 0;
  const kpiCount = ctx.screenSnapshot?.kpis?.length || 0;
  const tableCount = ctx.screenSnapshot?.tables?.length || 0;
  const firstTableRows = ctx.screenSnapshot?.tables?.[0]?.rows?.length || 0;

  if (boardLen > 0 && kpiCount > 0) {
    return `Live · ${kpiCount} KPI · ${boardLen} nhân sự`;
  }
  if (boardLen > 0) {
    return `Live · ${boardLen} nhân sự`;
  }
  if (kpiCount > 0 && firstTableRows > 0) {
    return `Live · ${kpiCount} KPI · ${firstTableRows} dòng`;
  }
  if (kpiCount > 0) {
    return `Live · ${kpiCount} KPI`;
  }
  if (tableCount > 0) {
    return `Live · ${tableCount} bảng`;
  }
  if (ws && Object.keys(ws).length > 0) {
    return 'Live · Đã đồng bộ state';
  }
  return null;
}

export function mapActionTypeToMarketingTool(type: AiChatAction['type']): MarketingHubAiToolName | null {
  switch (type) {
    case 'MARKETING_AUDIT_CAMPAIGN':
      return 'AUDIT_CAMPAIGN';
    case 'MARKETING_CHECK_BUDGET':
      return 'CHECK_BUDGET';
    case 'MARKETING_CREATE_TASK':
      return 'CREATE_TASK';
    case 'MARKETING_UPDATE_CAMPAIGN':
      return 'UPDATE_CAMPAIGN';
    case 'MARKETING_ADD_BUDGET':
      return 'ADD_BUDGET_ITEM';
    case 'MARKETING_CREATE_ASSET':
      return 'CREATE_ASSET';
    default:
      return null;
  }
}
