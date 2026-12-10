'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import dayjs, { type Dayjs } from 'dayjs';
import type { MosCalendarTaskOverlayItem } from '@mos-lab/shared';
import type { CalendarViewMode } from './calendar-types';

export interface UseCalendarShortcutsParams {
  modalOpen: boolean;
  detailOpen: boolean;
  quickCreateOpen: boolean;
  canCreate: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  setViewMode: React.Dispatch<React.SetStateAction<CalendarViewMode>>;
  setAnchorDate: React.Dispatch<React.SetStateAction<Dayjs>>;
  onStepDate: (dir: -1 | 1) => void;
  onOpenQuickCreate: () => void;
  onDismissPopovers: () => void;
}

export function useCalendarShortcutsAndNav({
  modalOpen,
  detailOpen,
  quickCreateOpen,
  canCreate,
  searchInputRef,
  setViewMode,
  setAnchorDate,
  onStepDate,
  onOpenQuickCreate,
  onDismissPopovers,
}: UseCalendarShortcutsParams) {
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      const key = e.key.toLowerCase();
      if (key === 'escape') {
        onDismissPopovers();
        return;
      }
      if (modalOpen || detailOpen || quickCreateOpen) return;

      if (key === 'd') setViewMode('day');
      else if (key === 'w') setViewMode('week');
      else if (key === 'm') setViewMode('month');
      else if (key === 'y') setViewMode('year');
      else if (key === 'a') setViewMode('agenda');
      else if (key === 't') setAnchorDate(dayjs().startOf('day'));
      else if (key === 'j' || key === 'n') onStepDate(1);
      else if (key === 'k' || key === 'p') onStepDate(-1);
      else if (key === 'c' && canCreate) {
        e.preventDefault();
        onOpenQuickCreate();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modalOpen,
    detailOpen,
    quickCreateOpen,
    canCreate,
    searchInputRef,
    setViewMode,
    setAnchorDate,
    onStepDate,
    onOpenQuickCreate,
    onDismissPopovers,
  ]);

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

  return { handleJumpToChat, handleJumpToTask };
}
