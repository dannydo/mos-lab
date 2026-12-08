'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { App } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { Plus } from 'lucide-react';
import {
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
import { useCalendarDirectContact } from './useCalendarDirectContact';
import { useCalendarSavedLocations } from './useCalendarSavedLocations';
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const tier = useResponsiveTier();

  const isAdmin = isAdminOrSuperAdminRole(currentUser?.role);
  const isCv = isCvRole(currentUser?.role);
  const currentStaffId = currentUser?.id ? Number(currentUser.id) : null;
  const voiceCall = useMosChatVoiceCall({ currentStaffId, enabled: Boolean(currentStaffId) });
  const { savedLocations, saveLocation, deleteSavedLocation } = useCalendarSavedLocations(isAdmin);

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
  });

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
      if (!isAdmin) return;
      setQuickView(null);
      setQuickTask(null);
      const baseDate = startIso ? dayjs(startIso) : anchorDate;
      const defaultStart =
        startIso || fromVnDateParts(baseDate.year(), baseDate.month() + 1, baseDate.date(), 9, 0, 0).toISOString();
      const defaultEnd = endIso || new Date(new Date(defaultStart).getTime() + 60 * 60 * 1000).toISOString();
      setQuickCreate({ startIso: defaultStart, endIso: defaultEnd, anchorRect });
    },
    [isAdmin, anchorDate, setQuickView, setQuickTask]
  );

  // Google Calendar Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        setQuickView(null);
        setQuickTask(null);
        setQuickCreate(null);
        return;
      }
      if (modalOpen || detailOpen || quickCreate) return;

      if (key === 'd') setViewMode('day');
      else if (key === 'w') setViewMode('week');
      else if (key === 'm') setViewMode('month');
      else if (key === 'y') setViewMode('year');
      else if (key === 'a') setViewMode('agenda');
      else if (key === 't') setAnchorDate(dayjs().startOf('day'));
      else if (key === 'j' || key === 'n') handleStepDate(1);
      else if (key === 'k' || key === 'p') handleStepDate(-1);
      else if (key === 'c' && isAdmin) {
        e.preventDefault();
        handleOpenQuickCreate();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, detailOpen, quickCreate, isAdmin, handleStepDate, handleOpenQuickCreate, setQuickView, setQuickTask]);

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

  const handleJumpToChat = (convId?: string, msgId?: string | null) => {
    if (!convId) {
      router.push('/chat');
      return;
    }
    const query = msgId
      ? `/chat?convId=${encodeURIComponent(convId)}&msgId=${encodeURIComponent(msgId)}`
      : `/chat?convId=${encodeURIComponent(convId)}`;
    router.push(query);
  };

  const handleJumpToTask = (task: MosCalendarTaskOverlayItem) => {
    if (task.source === 'MOS_MISSION' && task.missionId) {
      router.push(`/dashboard/bug-reports?id=${encodeURIComponent(String(task.missionId))}`);
      return;
    }
    const base = `/chat?convId=${encodeURIComponent(task.conversationId)}&tab=tasks&taskId=${encodeURIComponent(task.id)}`;
    router.push(task.sourceMessageId ? `${base}&msgId=${encodeURIComponent(task.sourceMessageId)}` : base);
  };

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
    <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-white dark:bg-[#0b0f17] text-neutral-900 dark:text-neutral-100">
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

      {/* Mobile Compact View Switcher Strip */}
      <div className="md:hidden shrink-0 px-3 py-1.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0e131f] flex items-center gap-1 overflow-x-auto">
        {MOBILE_VIEW_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setViewMode(opt.id)}
            className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              viewMode === opt.id
                ? 'bg-amber-500 text-black'
                : 'text-neutral-600 dark:text-neutral-300 bg-white dark:bg-white/5 border border-neutral-200 dark:border-neutral-700'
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
                currentUser={currentUser}
                staffDirectory={staffDirectory}
                onSelectEvent={(occ) => handleSelectOccurrence(occ)}
                onRsvp={handleRsvp}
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

      {isAdmin && (
        <button
          type="button"
          aria-label="Tạo lịch hẹn mới"
          onClick={() => handleOpenQuickCreate()}
          className="md:hidden fixed right-4 bottom-5 z-30 w-13 h-13 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black shadow-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <Plus size={24} strokeWidth={2.6} />
        </button>
      )}

      <CalendarEventQuickPopover
        occurrence={quickView?.occ || null}
        anchorRect={quickView?.anchorRect}
        currentStaffId={currentStaffId}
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
        currentUser={currentUser}
        isAdmin={isAdmin}
        staffDirectory={staffDirectory}
        onClose={() => setDetailOpen(false)}
        onRsvp={handleRsvp}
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
