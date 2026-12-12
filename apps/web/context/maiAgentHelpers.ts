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
  { prefix: '/dashboard/marketing-hub', module: 'marketing-hub', label: 'Marketing & Sales Hub' },
  { prefix: '/dashboard/post-hub', module: 'post-hub', label: 'Chiến Thần Post Hub' },
  { prefix: '/dashboard/customers', module: 'customers', label: 'Khách hàng CRM' },
  { prefix: '/dashboard/bug-reports', module: 'bug-reports', label: 'mOS Inbox' },
  { prefix: '/dashboard/cc', module: 'cc-counter', label: 'Quầy CC' },
  { prefix: '/dashboard/telesale', module: 'telesales', label: 'Telesales' },
  { prefix: '/dashboard/staff', module: 'staff', label: 'Nhân sự' },
  { prefix: '/dashboard/kpi', module: 'kpi', label: 'KPI & Lương thưởng' },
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

function shallowEqualRecord(a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => a[k] === b[k]);
}

export function hasMaiContextChanged(
  prev: MaiActiveContextState,
  patch: Partial<MaiActiveContextState>
): boolean {
  for (const key of Object.keys(patch) as Array<keyof MaiActiveContextState>) {
    const nextVal = patch[key];
    const prevVal = prev[key];
    if (key === 'filters' || key === 'currentFilter' || key === 'workspaceSnapshot') {
      if (
        !shallowEqualRecord(
          prevVal as Record<string, unknown> | undefined,
          nextVal as Record<string, unknown> | undefined
        )
      ) {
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

export function formatMaiContextBadge(ctx: MaiActiveContextState): string {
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
  return parts.join(' · ');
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
