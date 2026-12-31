'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { App } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Plus } from 'lucide-react';
import {
  canCreateCalendarEvents,
  fromVnDateParts,
  isAdminOrSuperAdminRole,
  isCvRole,
  type MosCalendarCategory,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import { useTheme } from '../../context/ThemeContext';
import { apiClient } from '../../lib/api-client';
import { useResponsiveTier } from '../../hooks/useResponsiveTier';
import { MosChatVoiceCallWidget } from '../mos-chat/components/MosChatVoiceCallWidget';
import { useMosChatVoiceCall } from '../mos-chat/utils/useMosChatVoiceCall';
import { StatePanel } from '../ui';
import { CalendarAgendaView } from './CalendarAgendaView';
import { CalendarDelegationBar } from './CalendarDelegationBar';
import { CalendarDelegationConfigModal } from './CalendarDelegationConfigModal';
import { CalendarEventDetailDrawer } from './CalendarEventDetailDrawer';
import { CalendarEventModal, type CalendarEventDraft } from './CalendarEventModal';
import { CalendarEventQuickPopover } from './CalendarEventQuickPopover';
import { CalendarMiniSidebar } from './CalendarMiniSidebar';
import { CalendarMonthGrid } from './CalendarMonthGrid';
import { CalendarQuickCreatePopover } from './CalendarQuickCreatePopover';
import { CalendarTaskQuickPopover } from './CalendarTaskQuickPopover';
import { CalendarTopBar, type CalendarTopBarCurrentUser } from './CalendarTopBar';
import { CalendarWeekDayGrid } from './CalendarWeekDayGrid';
import { CalendarYearGrid } from './CalendarYearGrid';
import { useCalendarAppData } from './useCalendarAppData';
import { useCalendarDelegations } from './useCalendarDelegations';
import { useCalendarDirectContact } from './useCalendarDirectContact';
import { useCalendarSavedLocations } from './useCalendarSavedLocations';
import { useCalendarShortcutsAndNav } from './useCalendarShortcuts';
import {
  ALL_CALENDAR_CATEGORIES,
  MOBILE_VIEW_OPTIONS,
  type CalendarAnchorRect,
  type CalendarViewMode,
} from './calendar-types';

export interface CalendarAppShellProps {
  currentUser: CalendarTopBarCurrentUser | null;
}

export const CalendarAppShell: React.FC<CalendarAppShellProps> = ({ currentUser }) => {
  const { message } = App.useApp();
  const { themeMode } = useTheme();
  const isDark = themeMode === 'dark';
  const searchParams = useSearchParams();
  const tier = useResponsiveTier();

  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const isCv = isCvRole(currentUser?.role);
  const currentStaffId = currentUser?.id ? Number(currentUser.id) : null;
  const forStaffIdParam = searchParams?.get('forStaffId');
  const initialForStaffId =
    forStaffIdParam && Number.isFinite(Number(forStaffIdParam)) ? Number(forStaffIdParam) : null;
  const voiceCall = useMosChatVoiceCall({ currentStaffId, enabled: Boolean(currentStaffId) });

  const [delegationModalOpen, setDelegationModalOpen] = useState(false);
  const refreshCalendarRef = useRef<() => void>(() => {});
  const {
    myExecutives,
    allDelegations,
    actingForStaffId,
    setActingForStaffId,
    activeExecutive,
    canCreateCalendar,
    handleApproveProposal,
    handleUpsertDelegation,
    handleDeleteDelegation,
  } = useCalendarDelegations({
    currentStaffId,
    userRole: currentUser?.role,
    initialForStaffId,
    onRefreshCalendar: () => refreshCalendarRef.current(),
  });
  const canCreateBase = canCreateCalendar || canCreateCalendarEvents(currentUser?.role);
  const { savedLocations, saveLocation, deleteSavedLocation } = useCalendarSavedLocations(canCreateBase);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Dayjs>(() => dayjs().startOf('day'));
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleCategories, setVisibleCategories] = useState<Set<MosCalendarCategory>>(
    () => new Set(ALL_CALENDAR_CATEGORIES)
  );
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [showTasks, setShowTasks] = useState<boolean>(true);
  const [myTasksOnly, setMyTasksOnly] = useState<boolean>(false);
  const [showMissions, setShowMissions] = useState<boolean>(() => !isCv);

  const [quickCreate, setQuickCreate] = useState<{
    startIso: string;
    endIso: string;
    anchorRect?: CalendarAnchorRect | null;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<MosCalendarOccurrenceDto | null>(null);
  const [modalOccurrenceDate, setModalOccurrenceDate] = useState<string | null>(null);
  const [draft, setDraft] = useState<CalendarEventDraft | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailOccurrenceDate, setDetailOccurrenceDate] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShowMissions(!isCv);
  }, [isCv]);

  useEffect(() => {
    if (tier === 'mobile') {
      setSidebarOpen(false);
      setViewMode((prev) => (prev === 'week' ? 'three_day' : prev));
    } else if (tier === 'desktop') {
      setSidebarOpen(true);
    }
  }, [tier]);

  useEffect(() => {
    const viewParam = searchParams?.get('view') as CalendarViewMode | null;
    if (viewParam && ['day', 'three_day', 'week', 'month', 'year', 'agenda'].includes(viewParam)) {
      setViewMode(viewParam);
    }
    const dateParam = searchParams?.get('date');
    if (dateParam && dayjs(dateParam).isValid()) {
      setAnchorDate(dayjs(dateParam).startOf('day'));
    }
  }, [searchParams]);

  const {
    occurrences,
    filteredOccurrences,
    filteredTasks,
    filteredUnscheduledTasks,
    staffDirectory,
    conversations,
    pendingApprovalCount,
    canCreateEventsFromApi,
    loading,
    weekDays,
    headerTitle,
    eventDatesSet,
    quickView,
    setQuickView,
    quickTask,
    setQuickTask,
    detailEvent,
    setDetailEvent,
    fetchCalendarData,
    handleRsvp,
    handleMoveOrResize,
    handleCancelEvent,
    handleToggleTaskDone,
    handleRescheduleTask,
  } = useCalendarAppData({
    viewMode,
    anchorDate,
    selectedConversationId,
    visibleCategories,
    showTasks,
    showMissions,
    myTasksOnly,
    searchQuery,
    isAdmin,
    isCv,
    currentStaffId,
    actingForStaffId,
  });

  refreshCalendarRef.current = () => void fetchCalendarData({ silent: true });
  const effectiveCanCreate = canCreateEventsFromApi ?? canCreateBase;

  // Deep-link via ?eventId=...
  const deepLinkedEventId = searchParams?.get('eventId');
  useEffect(() => {
    if (!deepLinkedEventId) return;
    apiClient.calendar
      .getEvent(deepLinkedEventId)
      .then((res) => {
        if (res.event) {
          setDetailEvent(res.event);
          setDetailOccurrenceDate(null);
          setDetailOpen(true);
        }
      })
      .catch(() => {});
  }, [deepLinkedEventId, setDetailEvent]);

  const handleStepDate = useCallback(
    (direction: -1 | 1) => {
      setQuickView(null);
      setQuickTask(null);
      setQuickCreate(null);
      if (viewMode === 'day') setAnchorDate((d) => d.add(direction, 'day'));
      else if (viewMode === 'three_day') setAnchorDate((d) => d.add(direction * 3, 'day'));
      else if (viewMode === 'week') setAnchorDate((d) => d.add(direction * 7, 'day'));
      else if (viewMode === 'month') setAnchorDate((d) => d.add(direction, 'month'));
      else if (viewMode === 'year') setAnchorDate((d) => d.add(direction, 'year'));
      else setAnchorDate((d) => d.add(direction * 14, 'day'));
    },
    [viewMode, setQuickView, setQuickTask]
  );

  const handleOpenQuickCreate = useCallback(
    (startIso?: string, endIso?: string, anchorRect?: CalendarAnchorRect | null) => {
      if (!effectiveCanCreate) return;
      setQuickView(null);
      setQuickTask(null);
      const baseDate = startIso ? dayjs(startIso) : anchorDate;
      const defaultStart =
        startIso || fromVnDateParts(baseDate.year(), baseDate.month() + 1, baseDate.date(), 9, 0, 0).toISOString();
      const defaultEnd = endIso || new Date(new Date(defaultStart).getTime() + 60 * 60 * 1000).toISOString();
      setQuickCreate({ startIso: defaultStart, endIso: defaultEnd, anchorRect });
    },
    [effectiveCanCreate, anchorDate, setQuickView, setQuickTask]
  );

  const dismissAllPopovers = useCallback(() => {
    setQuickView(null);
    setQuickTask(null);
    setQuickCreate(null);
  }, [setQuickView, setQuickTask]);

  const { handleJumpToChat, handleJumpToTask } = useCalendarShortcutsAndNav({
    modalOpen,
    detailOpen,
    quickCreateOpen: Boolean(quickCreate),
    canCreate: effectiveCanCreate,
    searchInputRef,
    setViewMode,
    setAnchorDate,
    onStepDate: handleStepDate,
    onOpenQuickCreate: () => handleOpenQuickCreate(),
    onDismissPopovers: dismissAllPopovers,
  });

  const handleToggleCategory = (cat: MosCalendarCategory) => {
    setVisibleCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const handleSelectOccurrence = useCallback(
    (occ: MosCalendarOccurrenceDto, anchorRect?: CalendarAnchorRect) => {
      setQuickCreate(null);
      setQuickTask(null);
      setQuickView({ occ, anchorRect });
    },
    [setQuickView, setQuickTask]
  );

  const handleSelectTask = useCallback(
    (task: MosCalendarTaskOverlayItem, anchorRect?: CalendarAnchorRect) => {
      setQuickCreate(null);
      setQuickView(null);
      setQuickTask({ task, anchorRect });
    },
    [setQuickView, setQuickTask]
  );

  const handleCloseContactContainers = useCallback(
    (closeDrawer?: boolean) => {
      setQuickView(null);
      if (closeDrawer) setDetailOpen(false);
    },
    [setQuickView]
  );

  const { handleDirectChatAttendee, handleDirectVoiceCallAttendee } = useCalendarDirectContact({
    conversations,
    currentStaffId,
    startOrJoinVoiceCall: voiceCall.startOrJoinVoiceCall,
    onCloseContainers: handleCloseContactContainers,
  });

  const sidebarNode = (
    <CalendarMiniSidebar
      anchorDate={anchorDate}
      viewMode={viewMode}
      onSelectDate={(d) => {
        setAnchorDate(d.startOf('day'));
        if (tier === 'mobile') setSidebarOpen(false);
      }}
      isAdmin={isAdmin}
      canCreate={effectiveCanCreate}
      isCv={isCv}
      onOpenCreate={(rect) => {
        if (tier === 'mobile') setSidebarOpen(false);
        handleOpenQuickCreate(undefined, undefined, rect);
      }}
      conversations={conversations}
      selectedConversationId={selectedConversationId}
      onChangeConversationId={setSelectedConversationId}
      visibleCategories={visibleCategories}
      onToggleCategory={handleToggleCategory}
      showTasks={showTasks}
      onToggleShowTasks={setShowTasks}
      myTasksOnly={myTasksOnly}
      onToggleMyTasksOnly={setMyTasksOnly}
      showMissions={showMissions}
      onToggleShowMissions={setShowMissions}
      unscheduledTasks={filteredUnscheduledTasks}
      onSelectTask={handleSelectTask}
      onToggleTaskDone={handleToggleTaskDone}
      onRescheduleTask={handleRescheduleTask}
      eventDatesSet={eventDatesSet}
      upcomingCount={filteredOccurrences.length}
    />
  );

  return (
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[var(--mos-bg-layout)] text-[var(--mos-text)]">
      <CalendarTopBar
        currentUser={currentUser}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        headerTitle={headerTitle}
        onToday={() => setAnchorDate(dayjs().startOf('day'))}
        onStepDate={handleStepDate}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        searchInputRef={searchInputRef}
        loading={loading}
        onRefresh={() => void fetchCalendarData()}
        onNavigateChat={(convId, msgId) => handleJumpToChat(convId, msgId)}
      />

      <CalendarDelegationBar
        currentStaffId={currentStaffId}
        isAdmin={isAdmin}
        myExecutives={myExecutives}
        actingForStaffId={actingForStaffId}
        onChangeActingForStaffId={(nextId) => {
          setQuickView(null);
          setDetailOpen(false);
          setActingForStaffId(nextId);
        }}
        activeExecutive={activeExecutive}
        pendingApprovalCount={pendingApprovalCount}
        occurrences={occurrences}
        onApproveProposal={handleApproveProposal}
        onOpenDelegationConfig={() => setDelegationModalOpen(true)}
        onOpenEventDetail={(occ) => {
          setDetailEvent(occ);
          setDetailOccurrenceDate(occ.occurrenceDate);
          setDetailOpen(true);
        }}
      />

      {/* Mobile Compact View Switcher Strip */}
      <div className="md:hidden shrink-0 px-3 py-1.5 border-b border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] flex items-center gap-1 overflow-x-auto">
        {MOBILE_VIEW_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={viewMode === opt.id}
            onClick={() => setViewMode(opt.id)}
            className={`min-h-11 px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              viewMode === opt.id
                ? 'bg-mos-accent text-mos-on-accent'
                : 'text-[var(--mos-text-muted)] bg-[var(--mos-surface)] border border-[var(--mos-surface-border)]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {sidebarOpen && tier === 'desktop' && <div className="h-full shrink-0">{sidebarNode}</div>}

        {sidebarOpen && tier !== 'desktop' && (
          <div className="fixed inset-0 top-14 z-40 bg-black/45 flex" onClick={() => setSidebarOpen(false)}>
            <div className="h-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
              {sidebarNode}
            </div>
          </div>
        )}

        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {loading && occurrences.length === 0 && filteredTasks.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <StatePanel kind="loading" title="Đang tải mOS Calendar..." />
            </div>
          ) : viewMode === 'day' || viewMode === 'three_day' || viewMode === 'week' ? (
            <CalendarWeekDayGrid
              days={weekDays}
              occurrences={filteredOccurrences}
              tasks={filteredTasks}
              showTasks={showTasks}
              isAdmin={isAdmin}
              canCreate={effectiveCanCreate}
              staffDirectory={staffDirectory}
              onSelectEvent={handleSelectOccurrence}
              onCreateSlot={(s, e, rect) => handleOpenQuickCreate(s, e, rect)}
              onMoveOrResizeEvent={handleMoveOrResize}
              onSelectTask={handleSelectTask}
              onToggleTaskDone={handleToggleTaskDone}
              onRescheduleTask={handleRescheduleTask}
            />
          ) : viewMode === 'month' ? (
            <CalendarMonthGrid
              anchorDate={anchorDate}
              occurrences={filteredOccurrences}
              tasks={filteredTasks}
              showTasks={showTasks}
              isAdmin={isAdmin}
              canCreate={effectiveCanCreate}
              onSelectEvent={handleSelectOccurrence}
              onSelectDay={(d) => {
                setAnchorDate(d);
                setViewMode('day');
              }}
              onCreateOnDay={(s, e, rect) => handleOpenQuickCreate(s, e, rect)}
              onMoveEventToDay={handleMoveOrResize}
              onSelectTask={handleSelectTask}
              onToggleTaskDone={handleToggleTaskDone}
              onRescheduleTask={handleRescheduleTask}
            />
          ) : viewMode === 'year' ? (
            <CalendarYearGrid
              year={anchorDate.year()}
              occurrences={filteredOccurrences}
              tasks={filteredTasks}
              showTasks={showTasks}
              onSelectDay={(d) => {
                setAnchorDate(d);
                setViewMode('day');
              }}
              onSelectEvent={handleSelectOccurrence}
              onSelectTask={handleSelectTask}
            />
          ) : (
            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              <CalendarAgendaView
                occurrences={filteredOccurrences}
                tasks={filteredTasks}
                showTasks={showTasks}
                currentStaffId={currentStaffId}
                actingForStaffId={actingForStaffId}
                currentUser={currentUser}
                staffDirectory={staffDirectory}
                onSelectEvent={(occ) => handleSelectOccurrence(occ)}
                onRsvp={handleRsvp}
                onApproveProposal={handleApproveProposal}
                onJoinVoiceCall={(convId) => void voiceCall.startOrJoinVoiceCall(convId)}
                onDirectChatAttendee={handleDirectChatAttendee}
                onDirectVoiceCallAttendee={handleDirectVoiceCallAttendee}
                onSelectTask={handleSelectTask}
                onToggleTaskDone={handleToggleTaskDone}
                onJumpToTask={handleJumpToTask}
              />
            </div>
          )}
        </main>
      </div>

      {effectiveCanCreate && (
        <button
          type="button"
          aria-label="Tạo lịch hẹn mới"
          onClick={() => handleOpenQuickCreate()}
          className="md:hidden fixed right-4 bottom-5 z-30 w-13 h-13 rounded-2xl bg-mos-accent text-mos-on-accent shadow-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <Plus size={24} strokeWidth={2.6} />
        </button>
      )}

      <CalendarEventQuickPopover
        occurrence={quickView?.occ || null}
        anchorRect={quickView?.anchorRect}
        currentStaffId={currentStaffId}
        actingForStaffId={actingForStaffId}
        currentUser={currentUser}
        isAdmin={isAdmin}
        staffDirectory={staffDirectory}
        onClose={() => setQuickView(null)}
        onExpandDetail={(occ) => {
          setQuickView(null);
          setDetailEvent(occ);
          setDetailOccurrenceDate(occ.occurrenceDate);
          setDetailOpen(true);
        }}
        onEdit={(ev, occDate) => {
          setQuickView(null);
          setEditingEvent(ev as MosCalendarOccurrenceDto);
          setModalOccurrenceDate(occDate || null);
          setDraft(null);
          setModalOpen(true);
        }}
        onCancelEvent={async (id, scope, occDate) => {
          await handleCancelEvent(id, scope, occDate);
        }}
        onRsvp={handleRsvp}
        onApproveProposal={handleApproveProposal}
        onJumpToChat={handleJumpToChat}
        onJoinVoiceCall={(convId) => void voiceCall.startOrJoinVoiceCall(convId)}
        onDirectChatAttendee={handleDirectChatAttendee}
        onDirectVoiceCallAttendee={handleDirectVoiceCallAttendee}
      />

      <CalendarTaskQuickPopover
        task={quickTask?.task || null}
        anchorRect={quickTask?.anchorRect}
        onClose={() => setQuickTask(null)}
        onToggleTaskDone={handleToggleTaskDone}
        onRescheduleTask={handleRescheduleTask}
        onJumpToTask={handleJumpToTask}
      />

      <CalendarQuickCreatePopover
        open={Boolean(quickCreate)}
        initialStartIso={quickCreate?.startIso || new Date().toISOString()}
        initialEndIso={quickCreate?.endIso || new Date(Date.now() + 3600000).toISOString()}
        initialConversationId={selectedConversationId}
        anchorRect={quickCreate?.anchorRect}
        staffDirectory={staffDirectory}
        conversations={conversations}
        currentStaffId={currentStaffId}
        myExecutives={myExecutives}
        defaultOnBehalfOfStaffId={actingForStaffId}
        savedLocations={savedLocations}
        onSaveLocation={saveLocation}
        onClose={() => setQuickCreate(null)}
        onOpenFullModal={(nextDraft) => {
          setEditingEvent(null);
          setModalOccurrenceDate(null);
          setDraft(nextDraft);
          setModalOpen(true);
        }}
        onSaved={() => {
          void fetchCalendarData();
        }}
      />

      <CalendarEventModal
        open={modalOpen}
        editingEvent={editingEvent}
        occurrenceDate={modalOccurrenceDate}
        draft={draft}
        staffDirectory={staffDirectory}
        conversations={conversations}
        currentStaffId={currentStaffId}
        myExecutives={myExecutives}
        defaultOnBehalfOfStaffId={actingForStaffId}
        savedLocations={savedLocations}
        onSaveLocation={saveLocation}
        onDeleteSavedLocation={deleteSavedLocation}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          void fetchCalendarData();
        }}
      />

      <CalendarEventDetailDrawer
        open={detailOpen}
        event={detailEvent}
        occurrenceDate={detailOccurrenceDate}
        currentStaffId={currentStaffId}
        actingForStaffId={actingForStaffId}
        currentUser={currentUser}
        isAdmin={isAdmin}
        staffDirectory={staffDirectory}
        onClose={() => setDetailOpen(false)}
        onRsvp={handleRsvp}
        onApproveProposal={handleApproveProposal}
        onEdit={(ev, occDate) => {
          setDetailOpen(false);
          setEditingEvent(ev as MosCalendarOccurrenceDto);
          setModalOccurrenceDate(occDate || null);
          setDraft(null);
          setModalOpen(true);
        }}
        onCancelEvent={async (id, scope, occDate) => {
          const ok = await handleCancelEvent(id, scope, occDate);
          if (ok) setDetailOpen(false);
        }}
        onJumpToChat={handleJumpToChat}
        onJoinVoiceCall={(convId) => void voiceCall.startOrJoinVoiceCall(convId)}
        onDirectChatAttendee={handleDirectChatAttendee}
        onDirectVoiceCallAttendee={handleDirectVoiceCallAttendee}
      />

      {isAdmin && (
        <CalendarDelegationConfigModal
          open={delegationModalOpen}
          onClose={() => setDelegationModalOpen(false)}
          currentStaffId={currentStaffId}
          staffDirectory={staffDirectory}
          delegations={allDelegations}
          onUpsertDelegation={handleUpsertDelegation}
          onDeleteDelegation={handleDeleteDelegation}
        />
      )}

      <MosChatVoiceCallWidget
        currentCall={voiceCall.currentCall}
        incomingCall={voiceCall.incomingCall}
        isMuted={voiceCall.isMuted}
        isSpeakerMuted={voiceCall.isSpeakerMuted}
        durationSec={voiceCall.durationSec}
        speakingStaffIds={voiceCall.speakingStaffIds}
        audioWarning={voiceCall.audioWarning}
        isConnecting={voiceCall.isConnecting}
        isDark={isDark}
        onAcceptIncoming={(callId) => void voiceCall.acceptIncomingCall(callId)}
        onDeclineIncoming={(callId) => void voiceCall.declineIncomingCall(callId)}
        onToggleMute={() => void voiceCall.toggleMute()}
        onToggleSpeakerMute={voiceCall.toggleSpeakerMute}
        onEndCall={() => void voiceCall.endCurrentCall()}
      />
    </div>
  );
};
