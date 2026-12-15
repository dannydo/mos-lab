'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  isAdminOrSuperAdminRole,
  isSuperAdminRole,
  type AgModelOption,
  type AiChatAction,
  type AiChatContext,
  type AiChatMessage,
  type AiChatSession,
  type AiExecutedToolResult,
  type AiScreenSnapshot,
  type SafeAny,
} from '@mos-lab/shared';
import { apiClient } from '../lib/api-client';
import { captureActiveScreenSnapshot } from './maiScreenSnapshot';
import { useGlobalContextAwareness } from './useGlobalContextAwareness';
import {
  clampMaiWidth,
  DEFAULT_MAI_SIDEBAR_WIDTH,
  extractMaiFirstName,
  formatMaiContextBadge,
  GLOBAL_MAI_SESSION_SCOPE,
  hasMaiContextChanged,
  mapActionTypeToMarketingTool,
  resolveModuleFromPathname,
  type MaiActiveContextState,
  type MaiActiveWorkItem,
  type MaiAgentActions,
  type MaiAgentState,
  type MaiLayoutPrefs,
} from './maiAgentHelpers';

export {
  DEFAULT_MAI_SIDEBAR_WIDTH,
  GLOBAL_MAI_SESSION_SCOPE,
  MAX_MAI_SIDEBAR_WIDTH,
  MIN_MAI_SIDEBAR_WIDTH,
  type MaiActiveContextState,
  type MaiActiveWorkItem,
  type MaiAgentActions,
  type MaiAgentState,
} from './maiAgentHelpers';

const MaiAgentActionsContext = createContext<MaiAgentActions | null>(null);
const MaiAgentStateContext = createContext<MaiAgentState | null>(null);

export function MaiAgentContextProvider({
  user,
  children,
}: {
  user?: SafeAny;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isEnabled = process.env.NEXT_PUBLIC_ENABLE_GLOBAL_MAI_SIDEBAR !== 'false';
  const canAccess = isEnabled && isAdminOrSuperAdminRole(user?.role);

  const userKey = useMemo(
    () => String(user?.id || user?.username || 'anon').trim() || 'anon',
    [user?.id, user?.username]
  );
  const layoutStorageKey = `mos_mai_global_layout_v1_${userKey}`;
  const sessionStorageKey = `mos_mai_global_session_v1_${userKey}`;

  const userDisplayName = String(user?.displayName || user?.fullName || user?.username || 'Danny').trim();
  const userFirstName = extractMaiFirstName(userDisplayName);
  const userRole = String(user?.role || '').trim();

  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [width, setWidth] = useState(DEFAULT_MAI_SIDEBAR_WIDTH);
  const [selectedModelId, setSelectedModelIdState] = useState<string | undefined>(undefined);
  const [availableModels, setAvailableModels] = useState<AgModelOption[]>([]);

  const routeMeta = useMemo(() => resolveModuleFromPathname(pathname), [pathname]);

  const [activeContext, setActiveContext] = useState<MaiActiveContextState>(() => ({
    pathname: pathname || '/dashboard',
    module: routeMeta.module,
    moduleLabel: routeMeta.moduleLabel,
    myStaffId: Number(user?.id) || undefined,
    myRole: userRole || undefined,
    userName: userDisplayName,
  }));

  const [contextSharingEnabled, setContextSharingEnabled] = useState(true);
  const [sessions, setSessions] = useState<AiChatSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [activeWorkItems, setActiveWorkItems] = useState<MaiActiveWorkItem[]>([]);
  const [executedActionKeys, setExecutedActionKeys] = useState<Record<string, boolean>>({});

  const hydratedUserKeyRef = useRef<string | null>(null);

  // Hydrate layout preferences & reset conversation state cleanly on user switch
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hydratedUserKeyRef.current !== null && hydratedUserKeyRef.current !== userKey) {
      setSessions([]);
      setActiveSessionId(null);
      setMessages([]);
      setExecutedActionKeys({});
      setActiveWorkItems([]);
    }
    hydratedUserKeyRef.current = userKey;

    try {
      const rawLayout = window.localStorage.getItem(layoutStorageKey);
      if (rawLayout) {
        const parsed = JSON.parse(rawLayout) as Partial<MaiLayoutPrefs>;
        setIsOpen(Boolean(parsed.isOpen));
        setIsPinned(Boolean(parsed.isPinned));
        setIsExpanded(Boolean(parsed.isExpanded));
        setWidth(clampMaiWidth(Number(parsed.width) || DEFAULT_MAI_SIDEBAR_WIDTH));
        if (parsed.selectedModelId) setSelectedModelIdState(parsed.selectedModelId);
      } else {
        setIsOpen(false);
        setIsPinned(false);
        setIsExpanded(false);
        setWidth(DEFAULT_MAI_SIDEBAR_WIDTH);
      }
      const savedSessionId = window.localStorage.getItem(sessionStorageKey);
      if (savedSessionId) {
        setActiveSessionId(savedSessionId);
      }
    } catch {
      // ignore storage errors
    }
  }, [userKey, layoutStorageKey, sessionStorageKey]);

  // Persist layout prefs
  useEffect(() => {
    if (typeof window === 'undefined' || !canAccess) return;
    try {
      const payload: MaiLayoutPrefs = { isOpen, isPinned, isExpanded, width, selectedModelId };
      window.localStorage.setItem(layoutStorageKey, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [canAccess, layoutStorageKey, isOpen, isPinned, isExpanded, width, selectedModelId]);

  // Sync route changes into activeContext automatically without resetting conversation
  useEffect(() => {
    setActiveContext((prev) => {
      const nextPatch: Partial<MaiActiveContextState> = {
        pathname: pathname || '/dashboard',
        module: routeMeta.module,
        moduleLabel: routeMeta.moduleLabel,
        myStaffId: Number(user?.id) || undefined,
        myRole: userRole || undefined,
        userName: userDisplayName,
      };
      if (prev.module !== routeMeta.module) {
        nextPatch.activeTab = undefined;
        nextPatch.periodLabel = undefined;
        nextPatch.dateFrom = undefined;
        nextPatch.dateTo = undefined;
        nextPatch.comparisonMode = undefined;
        nextPatch.activeCampaignId = null;
        nextPatch.activeCampaignCode = null;
        nextPatch.activeCampaignName = null;
        nextPatch.activeCampaignLifecycle = null;
        nextPatch.activeCampaignHealth = null;
        nextPatch.activeDrawerTab = null;
        nextPatch.filters = undefined;
        nextPatch.workspaceSnapshot = undefined;
        nextPatch.screenSnapshot = undefined;
      }
      if (!hasMaiContextChanged(prev, nextPatch)) return prev;
      return { ...prev, ...nextPatch };
    });
  }, [pathname, routeMeta.module, routeMeta.moduleLabel, user?.id, userRole, userDisplayName]);

  // Keyboard shortcut Cmd/Ctrl + . to toggle Global MAI Sidebar
  useEffect(() => {
    if (!canAccess || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAccess]);

  // Load Super Admin AG models when sidebar opens
  useEffect(() => {
    if (!canAccess || !isOpen || !isSuperAdminRole(user?.role) || availableModels.length > 0) return;
    let cancelled = false;
    apiClient.ai
      .listAgModels()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.models)) {
          setAvailableModels(res.models);
        }
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [canAccess, isOpen, user?.role, availableModels.length]);

  const loadSessions = useCallback(async () => {
    if (!canAccess) return;
    setLoadingSessions(true);
    try {
      const res = await apiClient.ai.listSessions({ scope: GLOBAL_MAI_SESSION_SCOPE });
      setSessions(res?.sessions || []);
    } catch {
      // non-blocking
    } finally {
      setLoadingSessions(false);
    }
  }, [canAccess]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      if (!canAccess || !sessionId) return;
      try {
        const res = await apiClient.ai.getSession(sessionId);
        if (res?.session) {
          setActiveSessionId(res.session.id);
          setMessages(res.messages || []);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(sessionStorageKey, res.session.id);
          }
        }
      } catch {
        // ignore missing session
      }
    },
    [canAccess, sessionStorageKey]
  );

  // Hydrate saved session messages on first sidebar open
  const hydratedSessionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!canAccess || !isOpen) return;
    void loadSessions();
    if (activeSessionId && hydratedSessionRef.current !== activeSessionId && messages.length === 0) {
      hydratedSessionRef.current = activeSessionId;
      void selectSession(activeSessionId);
    }
  }, [canAccess, isOpen, activeSessionId, messages.length, loadSessions, selectSession]);

  const deleteSession = useCallback(
    async (sessionId: string) => {
      if (!canAccess) return;
      await apiClient.ai.deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
        setMessages([]);
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(sessionStorageKey);
        }
      }
    },
    [canAccess, activeSessionId, sessionStorageKey]
  );

  const startNewSession = useCallback(() => {
    setActiveSessionId(null);
    setMessages([]);
    hydratedSessionRef.current = null;
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(sessionStorageKey);
    }
  }, [sessionStorageKey]);

  const openSidebar = useCallback(() => setIsOpen(true), []);
  const closeSidebar = useCallback(() => setIsOpen(false), []);
  const toggleSidebar = useCallback(() => setIsOpen((prev) => !prev), []);
  const setPinned = useCallback((pinned: boolean) => setIsPinned(pinned), []);
  const togglePinned = useCallback(() => setIsPinned((prev) => !prev), []);
  const setExpanded = useCallback((expanded: boolean) => setIsExpanded(expanded), []);
  const toggleExpanded = useCallback(() => setIsExpanded((prev) => !prev), []);
  const setSidebarWidth = useCallback((nextWidth: number) => setWidth(clampMaiWidth(nextWidth)), []);
  const setSelectedModelId = useCallback((modelId: string | undefined) => setSelectedModelIdState(modelId), []);

  const setMaiActiveContext = useCallback((patch: Partial<MaiActiveContextState>) => {
    setActiveContext((prev) => {
      if (!hasMaiContextChanged(prev, patch)) return prev;
      return { ...prev, ...patch };
    });
  }, []);

  const handleScreenSnapshot = useCallback((snapshot: AiScreenSnapshot | null) => {
    const nextSnapshot = snapshot || undefined;
    setActiveContext((prev) => {
      if (!hasMaiContextChanged(prev, { screenSnapshot: nextSnapshot })) return prev;
      return { ...prev, screenSnapshot: nextSnapshot };
    });
  }, []);

  useGlobalContextAwareness({
    enabled: canAccess && contextSharingEnabled,
    isOpen,
    pathname,
    onSnapshot: handleScreenSnapshot,
  });

  const clearActiveCampaignContext = useCallback(() => {
    setActiveContext((prev) => {
      const patch: Partial<MaiActiveContextState> = {
        activeCampaignId: null,
        activeCampaignCode: null,
        activeCampaignName: null,
        activeCampaignLifecycle: null,
        activeCampaignHealth: null,
        activeDrawerTab: null,
      };
      if (!hasMaiContextChanged(prev, patch)) return prev;
      return { ...prev, ...patch };
    });
  }, []);

  const activeContextRef = useRef(activeContext);
  activeContextRef.current = activeContext;
  const contextSharingRef = useRef(contextSharingEnabled);
  contextSharingRef.current = contextSharingEnabled;
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const selectedModelIdRef = useRef(selectedModelId);
  selectedModelIdRef.current = selectedModelId;

  const sendMessage = useCallback(
    async (text: string, options?: { skillCommand?: string }) => {
      const trimmed = text.trim();
      if (!trimmed || !canAccess) return;

      const currentCtx = activeContextRef.current;
      const freshSnapshot = contextSharingRef.current ? captureActiveScreenSnapshot() : null;
      const sendContext: AiChatContext = contextSharingRef.current
        ? {
            ...currentCtx,
            ...(freshSnapshot || currentCtx.screenSnapshot
              ? { screenSnapshot: freshSnapshot || currentCtx.screenSnapshot }
              : {}),
            ...(options?.skillCommand ? { skillCommand: options.skillCommand } : {}),
          }
        : {
            pathname: currentCtx.pathname,
            myStaffId: currentCtx.myStaffId,
            myRole: currentCtx.myRole,
            userName: currentCtx.userName,
            ...(options?.skillCommand ? { skillCommand: options.skillCommand } : {}),
          };

      const optimisticUserMsg: AiChatMessage = {
        id: `temp-user-${Date.now()}`,
        sessionId: activeSessionIdRef.current || 'pending',
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      const workId = `work-${Date.now()}`;
      setMessages((prev) => [...prev, optimisticUserMsg]);
      setSending(true);
      setActiveWorkItems((prev) => [
        ...prev.slice(-3),
        { id: workId, label: options?.skillCommand ? `Skill ${options.skillCommand}` : 'Đang phân tích ngữ cảnh & xử lý', status: 'RUNNING' },
      ]);

      try {
        const res = await apiClient.ai.sendMessage({
          sessionId: activeSessionIdRef.current || undefined,
          message: trimmed,
          scope: GLOBAL_MAI_SESSION_SCOPE,
          context: sendContext,
          modelId: selectedModelIdRef.current,
        });

        setActiveSessionId(res.sessionId);
        hydratedSessionRef.current = res.sessionId;
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(sessionStorageKey, res.sessionId);
        }

        setMessages((prev) => {
          const filtered = prev.filter((m) => m.id !== optimisticUserMsg.id);
          return [
            ...filtered,
            { ...optimisticUserMsg, sessionId: res.sessionId },
            res.message,
          ];
        });
        setActiveWorkItems((prev) =>
          prev.map((item) => (item.id === workId ? { ...item, status: 'DONE', detail: res.modelLabel || res.source } : item))
        );
        void loadSessions();
      } catch {
        setActiveWorkItems((prev) =>
          prev.map((item) => (item.id === workId ? { ...item, status: 'ERROR', detail: 'Không thể kết nối MAI AI' } : item))
        );
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            sessionId: activeSessionIdRef.current || 'error',
            role: 'assistant',
            content: 'Xin lỗi, MAI gặp sự cố kết nối khi xử lý yêu cầu này. Vui lòng thử lại.',
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [canAccess, loadSessions, sessionStorageKey]
  );

  const executeAction = useCallback(
    async (action: AiChatAction, messageId: string, actionKey: string) => {
      if (!canAccess) return;
      if (action.type === 'NAVIGATE_TAB') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('mos-marketing-hub:navigate', { detail: action.payload }));
        }
        setExecutedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        return;
      }
      if (action.type === 'BK_NAVIGATE_TAB') {
        if (typeof window !== 'undefined') {
          if (activeContextRef.current.pathname?.startsWith('/dashboard/bk')) {
            window.dispatchEvent(new CustomEvent('mos-bk:navigate', { detail: action.payload }));
          } else if (typeof action.payload?.tab === 'string') {
            window.location.assign(`/dashboard/bk?tab=${encodeURIComponent(action.payload.tab)}`);
          }
        }
        setExecutedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        return;
      }
      if (action.type === 'BK_SET_PERIOD') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('mos-bk:set-period', { detail: action.payload }));
        }
        setExecutedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        return;
      }
      if (action.type === 'APPLY_FILTER') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('mos-customers:apply-filter', { detail: action.payload }));
        }
        setExecutedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        return;
      }

      const tool = mapActionTypeToMarketingTool(action.type);
      if (!tool) return;

      const workId = `exec-${Date.now()}`;
      setActiveWorkItems((prev) => [...prev.slice(-3), { id: workId, label: action.label, status: 'RUNNING' }]);

      try {
        const res = await apiClient.marketingHub.executeAiTool({
          tool,
          campaignId:
            typeof action.payload?.campaignId === 'number'
              ? action.payload.campaignId
              : activeContextRef.current.activeCampaignId ?? undefined,
          campaignName:
            typeof action.payload?.campaignName === 'string'
              ? action.payload.campaignName
              : activeContextRef.current.activeCampaignName ?? undefined,
          payload: action.payload,
        });

        const toolResult: AiExecutedToolResult = {
          id: workId,
          toolName: res.tool,
          label: action.label,
          status: res.success ? 'SUCCESS' : 'WARNING',
          summary: res.summary,
          details: res.data,
        };

        setExecutedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === messageId
              ? { ...msg, executedTools: [...(msg.executedTools || []), toolResult] }
              : msg
          )
        );
        setActiveWorkItems((prev) =>
          prev.map((item) => (item.id === workId ? { ...item, status: 'DONE', detail: res.summary } : item))
        );

        if (typeof window !== 'undefined' && ['CREATE_TASK', 'UPDATE_CAMPAIGN', 'ADD_BUDGET_ITEM', 'CREATE_ASSET'].includes(tool)) {
          window.dispatchEvent(new CustomEvent('mos-marketing-hub:refresh'));
        }
      } catch (err: unknown) {
        const errMsg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Thực thi tác vụ thất bại.';
        setActiveWorkItems((prev) =>
          prev.map((item) => (item.id === workId ? { ...item, status: 'ERROR', detail: errMsg } : item))
        );
      }
    },
    [canAccess]
  );

  const actions = useMemo<MaiAgentActions>(
    () => ({
      openSidebar,
      closeSidebar,
      toggleSidebar,
      setPinned,
      togglePinned,
      setExpanded,
      toggleExpanded,
      setSidebarWidth,
      setMaiActiveContext,
      clearActiveCampaignContext,
      setContextSharingEnabled,
      setSelectedModelId,
      loadSessions,
      selectSession,
      deleteSession,
      startNewSession,
      sendMessage,
      executeAction,
    }),
    [
      openSidebar,
      closeSidebar,
      toggleSidebar,
      setPinned,
      togglePinned,
      setExpanded,
      toggleExpanded,
      setSidebarWidth,
      setMaiActiveContext,
      clearActiveCampaignContext,
      setSelectedModelId,
      loadSessions,
      selectSession,
      deleteSession,
      startNewSession,
      sendMessage,
      executeAction,
    ]
  );

  const contextBadgeLabel = useMemo(() => formatMaiContextBadge(activeContext), [activeContext]);

  const state = useMemo<MaiAgentState>(
    () => ({
      isEnabled,
      canAccess,
      userDisplayName,
      userFirstName,
      userRole,
      isOpen,
      isPinned,
      isExpanded,
      width,
      activeContext,
      contextSharingEnabled,
      contextBadgeLabel,
      sessions,
      loadingSessions,
      activeSessionId,
      messages,
      sending,
      activeWorkItems,
      executedActionKeys,
      availableModels,
      selectedModelId,
    }),
    [
      isEnabled,
      canAccess,
      userDisplayName,
      userFirstName,
      userRole,
      isOpen,
      isPinned,
      isExpanded,
      width,
      activeContext,
      contextSharingEnabled,
      contextBadgeLabel,
      sessions,
      loadingSessions,
      activeSessionId,
      messages,
      sending,
      activeWorkItems,
      executedActionKeys,
      availableModels,
      selectedModelId,
    ]
  );

  return (
    <MaiAgentActionsContext.Provider value={actions}>
      <MaiAgentStateContext.Provider value={state}>{children}</MaiAgentStateContext.Provider>
    </MaiAgentActionsContext.Provider>
  );
}

const NOOP_ACTIONS: MaiAgentActions = {
  openSidebar: () => {},
  closeSidebar: () => {},
  toggleSidebar: () => {},
  setPinned: () => {},
  togglePinned: () => {},
  setExpanded: () => {},
  toggleExpanded: () => {},
  setSidebarWidth: () => {},
  setMaiActiveContext: () => {},
  clearActiveCampaignContext: () => {},
  setContextSharingEnabled: () => {},
  setSelectedModelId: () => {},
  loadSessions: async () => {},
  selectSession: async () => {},
  deleteSession: async () => {},
  startNewSession: () => {},
  sendMessage: async () => {},
  executeAction: async () => {},
};

export function useMaiAgentActions(): MaiAgentActions {
  return useContext(MaiAgentActionsContext) ?? NOOP_ACTIONS;
}

export function useMaiAgentState(): MaiAgentState | null {
  return useContext(MaiAgentStateContext);
}
