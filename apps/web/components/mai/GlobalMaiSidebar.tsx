'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { useMaiAgentActions, useMaiAgentState } from '../../context/MaiAgentContext';
import { MaiSidebarComposer } from './MaiSidebarComposer';
import { MaiSidebarHeader } from './MaiSidebarHeader';
import { MaiSidebarMessages } from './MaiSidebarMessages';

export const GlobalMaiSidebar: React.FC = () => {
  const { themeMode } = useTheme();
  const state = useMaiAgentState();
  const actions = useMaiAgentActions();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current) return;
      const delta = dragStartRef.current.startX - e.clientX;
      actions.setSidebarWidth(dragStartRef.current.startWidth + delta);
    };
    const handleMouseUp = () => {
      setIsResizing(false);
      dragStartRef.current = null;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, actions]);

  if (!state || !state.canAccess || !state.isOpen) {
    return null;
  }

  const isDark = themeMode === 'dark';

  const containerClass = state.isExpanded
    ? 'fixed top-3 right-3 bottom-3 z-[1065] w-[min(96vw,1120px)] rounded-2xl shadow-2xl border'
    : state.isPinned
      ? 'sticky top-0 h-screen shrink-0 z-30 border-l'
      : 'fixed top-[56px] right-0 bottom-0 z-[1055] shadow-2xl border-l';

  return (
    <aside
      data-testid="global-mai-sidebar"
      aria-label="MAI Global Agentic Workspace"
      style={state.isExpanded ? undefined : { width: `${state.width}px` }}
      className={`flex flex-col overflow-hidden transition-[box-shadow] ${containerClass} ${
        isDark ? 'bg-[#111115] border-white/12 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {!state.isExpanded && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Thay đổi chiều rộng MAI Sidebar"
          onMouseDown={(e) => {
            e.preventDefault();
            dragStartRef.current = { startX: e.clientX, startWidth: state.width };
            setIsResizing(true);
          }}
          className={`absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize z-40 transition-colors ${
            isResizing ? 'bg-amber-400/70' : 'hover:bg-amber-400/40'
          }`}
        />
      )}

      <MaiSidebarHeader
        isDark={isDark}
        isPinned={state.isPinned}
        isExpanded={state.isExpanded}
        isHistoryOpen={isHistoryOpen}
        sending={state.sending}
        sessions={state.sessions}
        activeSessionId={state.activeSessionId}
        loadingSessions={state.loadingSessions}
        onToggleHistory={() => {
          const next = !isHistoryOpen;
          setIsHistoryOpen(next);
          if (next) void actions.loadSessions();
        }}
        onNewSession={actions.startNewSession}
        onSelectSession={(id) => void actions.selectSession(id)}
        onDeleteSession={(id) => void actions.deleteSession(id)}
        onTogglePin={actions.togglePinned}
        onToggleExpand={actions.toggleExpanded}
        onClose={actions.closeSidebar}
      />

      <MaiSidebarMessages
        isDark={isDark}
        userFirstName={state.userFirstName}
        activeContext={state.activeContext}
        messages={state.messages}
        sending={state.sending}
        activeWorkItems={state.activeWorkItems}
        executedActionKeys={state.executedActionKeys}
        onSelectStarterPrompt={(prompt) => void actions.sendMessage(prompt)}
        onExecuteAction={actions.executeAction}
      />

      <MaiSidebarComposer
        isDark={isDark}
        sending={state.sending}
        activeContext={state.activeContext}
        contextSharingEnabled={state.contextSharingEnabled}
        contextBadgeLabel={state.contextBadgeLabel}
        availableModels={state.availableModels}
        selectedModelId={state.selectedModelId}
        onToggleContextSharing={actions.setContextSharingEnabled}
        onSelectModelId={actions.setSelectedModelId}
        onSend={actions.sendMessage}
      />
    </aside>
  );
};
