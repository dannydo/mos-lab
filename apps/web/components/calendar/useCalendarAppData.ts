'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { App } from 'antd';
import {
  fromVnDateParts,
  removeVietnameseTones,
  toVnDateParts,
  type MosCalendarCategory,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosCalendarTaskOverlayItem,
  type MosChatConversation,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import type { CalendarAnchorRect, CalendarViewMode } from './calendar-types';
import { getVnMondayOfWeek } from './calendar-ui-helpers';
import { confirmCalendarConflictSave } from './useCalendarConflictCheck';

export interface UseCalendarAppDataParams {
  viewMode: CalendarViewMode;
  anchorDate: Dayjs;
  selectedConversationId: string | null;
  visibleCategories: ReadonlySet<MosCalendarCategory>;
  showTasks: boolean;
  showMissions: boolean;
  myTasksOnly: boolean;
  searchQuery: string;
  isAdmin: boolean;
  isCv: boolean;
  currentStaffId: number | null;
  actingForStaffId?: number | null;
}

export function useCalendarAppData({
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
  actingForStaffId = null,
}: UseCalendarAppDataParams) {
  const { message, modal } = App.useApp();

  const [occurrences, setOccurrences] = useState<MosCalendarOccurrenceDto[]>([]);
  const [tasks, setTasks] = useState<MosCalendarTaskOverlayItem[]>([]);
  const [unscheduledTasks, setUnscheduledTasks] = useState<MosCalendarTaskOverlayItem[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<MosChatStaffMember[]>([]);
  const [conversations, setConversations] = useState<MosChatConversation[]>([]);
  const [pendingApprovalCount, setPendingApprovalCount] = useState<number>(0);
  const [canCreateEventsFromApi, setCanCreateEventsFromApi] = useState<boolean | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);

  const [quickView, setQuickView] = useState<{
    occ: MosCalendarOccurrenceDto;
    anchorRect?: CalendarAnchorRect | null;
  } | null>(null);
  const [quickTask, setQuickTask] = useState<{
    task: MosCalendarTaskOverlayItem;
    anchorRect?: CalendarAnchorRect | null;
  } | null>(null);
  const [detailEvent, setDetailEvent] = useState<MosCalendarEventDto | null>(null);
  const togglingTaskIdsRef = useRef<Set<string>>(new Set());
  const tasksRef = useRef<MosCalendarTaskOverlayItem[]>(tasks);
  const unscheduledTasksRef = useRef<MosCalendarTaskOverlayItem[]>(unscheduledTasks);
  tasksRef.current = tasks;
  unscheduledTasksRef.current = unscheduledTasks;

  const { rangeFromIso, rangeToIso, weekDays, headerTitle } = useMemo(() => {
    const monday = getVnMondayOfWeek(anchorDate);
    if (viewMode === 'day') {
      const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
      const to = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `${anchorDate.format('DD')} Tháng ${anchorDate.month() + 1}, ${anchorDate.year()}`,
      };
    }
    if (viewMode === 'three_day') {
      const days = [anchorDate, anchorDate.add(1, 'day'), anchorDate.add(2, 'day')];
      const end = days[2];
      const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
      const to = fromVnDateParts(end.year(), end.month() + 1, end.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: days,
        headerTitle: `${anchorDate.format('DD/MM')} – ${end.format('DD/MM/YYYY')}`,
      };
    }
    if (viewMode === 'week') {
      const days = Array.from({ length: 7 }, (_, i) => monday.add(i, 'day'));
      const sunday = days[6];
      const from = fromVnDateParts(monday.year(), monday.month() + 1, monday.date(), 0, 0, 0);
      const to = fromVnDateParts(sunday.year(), sunday.month() + 1, sunday.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: days,
        headerTitle:
          monday.month() === sunday.month()
            ? `Tháng ${monday.month() + 1}, ${monday.year()}`
            : `Thg ${monday.month() + 1} – Thg ${sunday.month() + 1}, ${sunday.year()}`,
      };
    }
    if (viewMode === 'month') {
      const monthGridStart = getVnMondayOfWeek(anchorDate.startOf('month'));
      const monthGridEnd = monthGridStart.add(41, 'day');
      const from = fromVnDateParts(monthGridStart.year(), monthGridStart.month() + 1, monthGridStart.date(), 0, 0, 0);
      const to = fromVnDateParts(monthGridEnd.year(), monthGridEnd.month() + 1, monthGridEnd.date(), 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `Tháng ${anchorDate.month() + 1}, ${anchorDate.year()}`,
      };
    }
    if (viewMode === 'year') {
      const y = anchorDate.year();
      const from = fromVnDateParts(y, 1, 1, 0, 0, 0);
      const to = fromVnDateParts(y, 12, 31, 23, 59, 59);
      return {
        rangeFromIso: from.toISOString(),
        rangeToIso: to.toISOString(),
        weekDays: [anchorDate],
        headerTitle: `Năm ${y}`,
      };
    }
    const endAgenda = anchorDate.add(60, 'day');
    const from = fromVnDateParts(anchorDate.year(), anchorDate.month() + 1, anchorDate.date(), 0, 0, 0);
    const to = fromVnDateParts(endAgenda.year(), endAgenda.month() + 1, endAgenda.date(), 23, 59, 59);
    return {
      rangeFromIso: from.toISOString(),
      rangeToIso: to.toISOString(),
      weekDays: [anchorDate],
      headerTitle: `Lịch biểu từ ${anchorDate.format('DD/MM/YYYY')}`,
    };
  }, [anchorDate, viewMode]);

  const fetchCalendarData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) {
        setLoading(true);
      }
      try {
        const res = await apiClient.calendar.listEvents({
          from: rangeFromIso,
          to: rangeToIso,
          conversationId: selectedConversationId || undefined,
          includeTasks: showTasks,
          includeMissions: showMissions && !isCv,
          targetStaffId: actingForStaffId || undefined,
        });
        setOccurrences(res.occurrences || []);
        setTasks(res.tasks || []);
        setUnscheduledTasks(res.unscheduledTasks || []);
        setPendingApprovalCount(Number(res.pendingApprovalCount || 0));
        if (typeof res.canCreateEvents === 'boolean') {
          setCanCreateEventsFromApi(res.canCreateEvents);
        }
      } catch {
        message.error('Không thể tải dữ liệu lịch hẹn.');
      } finally {
        if (!opts?.silent) {
          setLoading(false);
        }
      }
    },
    [rangeFromIso, rangeToIso, selectedConversationId, showTasks, showMissions, isCv, actingForStaffId, message]
  );

  useEffect(() => {
    void fetchCalendarData();
  }, [fetchCalendarData]);

  useEffect(() => {
    apiClient.chat
      .bootstrap()
      .then((res) => {
        setStaffDirectory(res.staffDirectory || []);
        setConversations(res.conversations || []);
      })
      .catch(() => {});
  }, []);

  const filteredOccurrences = useMemo(() => {
    const qNorm = removeVietnameseTones(searchQuery.trim());
    return occurrences.filter((occ) => {
      if (!visibleCategories.has(occ.category)) return false;
      if (!qNorm) return true;
      const haystack = removeVietnameseTones(
        [
          occ.title,
          occ.description || '',
          occ.conversationName || '',
          occ.locationLabel || '',
          occ.creatorName || '',
          ...(occ.attendees || []).map((a) => a.staffName),
        ].join(' ')
      );
      return haystack.includes(qNorm);
    });
  }, [occurrences, visibleCategories, searchQuery]);

  const filterTaskList = useCallback(
    (sourceList: MosCalendarTaskOverlayItem[]) => {
      const qNorm = removeVietnameseTones(searchQuery.trim());
      return sourceList.filter((t) => {
        if (isAdmin && myTasksOnly && currentStaffId && Number(t.assigneeId) !== currentStaffId) {
          return false;
        }
        if (!qNorm) return true;
        const haystack = removeVietnameseTones(`${t.title} ${t.conversationName} ${t.assigneeName}`);
        return haystack.includes(qNorm);
      });
    },
    [searchQuery, isAdmin, myTasksOnly, currentStaffId]
  );

  const filteredTasks = useMemo(() => filterTaskList(tasks), [tasks, filterTaskList]);
  const filteredUnscheduledTasks = useMemo(() => filterTaskList(unscheduledTasks), [unscheduledTasks, filterTaskList]);

  const eventDatesSet = useMemo(() => {
    const set = new Set<string>();
    for (const occ of filteredOccurrences) {
      set.add(occ.occurrenceDate || toVnDateParts(occ.startAt).ymd);
    }
    if (showTasks || showMissions) {
      for (const t of filteredTasks) {
        if (t.dueAt) set.add(toVnDateParts(t.dueAt).ymd);
      }
    }
    return set;
  }, [filteredOccurrences, filteredTasks, showTasks, showMissions]);

  const handleRsvp = async (
    eventId: string,
    rsvpStatus: MosCalendarRsvpStatus,
    rsvpNote?: string | null,
    onBehalfOfStaffId?: number | null
  ) => {
    try {
      const resolvedBehalf = onBehalfOfStaffId ?? actingForStaffId ?? undefined;
      const res = await apiClient.calendar.rsvpEvent(eventId, {
        rsvpStatus,
        rsvpNote,
        onBehalfOfStaffId: resolvedBehalf,
      });
      setDetailEvent((prev) => (prev && prev.id === eventId ? res.event : prev));
      setQuickView((prev) =>
        prev && (prev.occ.id === eventId || prev.occ.seriesMasterId === eventId)
          ? { ...prev, occ: { ...prev.occ, ...res.event, occurrenceKey: prev.occ.occurrenceKey } }
          : prev
      );
      message.success('Đã cập nhật trạng thái tham gia.');
      void fetchCalendarData();
    } catch {
      message.error('Không thể cập nhật RSVP.');
    }
  };

  const handleMoveOrResize = useCallback(
    async (occ: MosCalendarOccurrenceDto, nextStartIso: string, nextEndIso: string) => {
      if (!(occ.canEdit ?? isAdmin) || occ.isPrivateMaskedForDelegate) return;
      const targetId = occ.seriesMasterId || occ.id;
      const performMove = async (startAt: string, endAt: string) => {
        try {
          await apiClient.calendar.updateEvent(targetId, {
            startAt,
            endAt,
            editScope: occ.isRecurringInstance ? 'SINGLE' : 'ALL',
            occurrenceDate: occ.occurrenceDate,
          });
          message.success('Đã cập nhật thời gian lịch hẹn.');
          void fetchCalendarData();
        } catch {
          message.error('Không thể cập nhật giờ lịch hẹn.');
        }
      };

      if (!occ.allDay && occ.attendees.length > 0) {
        const hostStaffIds = occ.attendees
          .filter((a) => (a.attendeeRole === 'HOST' || a.isOrganizer) && a.rsvpStatus !== 'DECLINED')
          .map((a) => a.staffId);
        const attendeeStaffIds = occ.attendees
          .filter(
            (a) =>
              a.attendeeRole !== 'HOST' &&
              !a.isOrganizer &&
              a.attendeeRole !== 'AUDIENCE' &&
              a.rsvpStatus !== 'DECLINED'
          )
          .map((a) => a.staffId);

        if (hostStaffIds.length > 0 || attendeeStaffIds.length > 0) {
          try {
            const res = await apiClient.calendar.checkConflicts({
              startAt: nextStartIso,
              endAt: nextEndIso,
              allDay: false,
              hostStaffIds,
              attendeeStaffIds,
              excludeEventId: targetId,
            });
            if (res.conflicts && res.conflicts.length > 0) {
              confirmCalendarConflictSave({
                modal,
                conflicts: res.conflicts,
                suggestedSlots: res.suggestedSlots || [],
                actionLabel: 'Vẫn dời lịch trùng',
                onApplySlot: (slot) => void performMove(slot.startAt, slot.endAt),
                onConfirmProceed: () => performMove(nextStartIso, nextEndIso),
              });
              return;
            }
          } catch {
            // If pre-check fails, proceed with move cleanly
          }
        }
      }

      await performMove(nextStartIso, nextEndIso);
    },
    [isAdmin, message, modal, fetchCalendarData]
  );

  const handleCancelEvent = async (
    eventId: string,
    scope: MosCalendarEditScope,
    occurrenceDate?: string | null
  ): Promise<boolean> => {
    try {
      await apiClient.calendar.cancelEvent(eventId, {
        editScope: scope,
        occurrenceDate: occurrenceDate || undefined,
      });
      message.success('Đã hủy lịch hẹn.');
      setQuickView(null);
      void fetchCalendarData();
      return true;
    } catch {
      message.error('Không thể hủy lịch hẹn.');
      return false;
    }
  };

  const handleToggleTaskDone = useCallback(
    async (task: MosCalendarTaskOverlayItem) => {
      if (task.source === 'MOS_MISSION') return;
      if (togglingTaskIdsRef.current.has(task.id)) return;
      togglingTaskIdsRef.current.add(task.id);

      const prevTasks = tasksRef.current;
      const prevUnscheduled = unscheduledTasksRef.current;
      const prevDone = Boolean(task.done);
      const nextDone = !prevDone;

      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t)));
      setUnscheduledTasks((prev) =>
        nextDone
          ? prev.filter((t) => t.id !== task.id)
          : prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t))
      );
      setQuickTask((prev) =>
        prev && prev.task.id === task.id ? { ...prev, task: { ...prev.task, done: nextDone } } : prev
      );

      try {
        await apiClient.chat.updateTask(task.id, { done: nextDone });
        message.success(nextDone ? 'Đã đánh dấu hoàn thành công việc.' : 'Đã mở lại công việc.');
        void fetchCalendarData({ silent: true });
      } catch (err) {
        setTasks(prevTasks);
        setUnscheduledTasks(prevUnscheduled);
        setQuickTask((prev) =>
          prev && prev.task.id === task.id ? { ...prev, task: { ...prev.task, done: prevDone } } : prev
        );
        const errMsg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Không thể cập nhật trạng thái công việc.';
        message.error(errMsg);
      } finally {
        togglingTaskIdsRef.current.delete(task.id);
      }
    },
    [message, fetchCalendarData]
  );

  const handleRescheduleTask = useCallback(
    async (task: MosCalendarTaskOverlayItem, nextDueIso: string | null) => {
      if (task.source === 'MOS_MISSION') return;
      const prevTasks = tasksRef.current;
      const prevUnscheduled = unscheduledTasksRef.current;
      const prevDueAt = task.dueAt;
      const prevHasSpecificTime = task.hasSpecificTime;

      const updatedItem: MosCalendarTaskOverlayItem = {
        ...task,
        dueAt: nextDueIso,
        hasSpecificTime: Boolean(nextDueIso),
      };
      if (nextDueIso) {
        setUnscheduledTasks((prev) => prev.filter((t) => t.id !== task.id));
        setTasks((prev) =>
          prev.some((t) => t.id === task.id)
            ? prev.map((t) => (t.id === task.id ? updatedItem : t))
            : [...prev, updatedItem]
        );
      } else {
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        if (!task.done) {
          setUnscheduledTasks((prev) =>
            prev.some((t) => t.id === task.id)
              ? prev.map((t) => (t.id === task.id ? updatedItem : t))
              : [updatedItem, ...prev]
          );
        }
      }
      setQuickTask((prev) =>
        prev && prev.task.id === task.id
          ? { ...prev, task: { ...prev.task, dueAt: nextDueIso, hasSpecificTime: Boolean(nextDueIso) } }
          : prev
      );

      try {
        await apiClient.chat.updateTask(task.id, {
          deadline: nextDueIso,
          dueAt: nextDueIso,
        });
        message.success(nextDueIso ? 'Đã cập nhật hạn hoàn thành.' : 'Đã bỏ hạn hoàn thành.');
        void fetchCalendarData({ silent: true });
      } catch (err) {
        setTasks(prevTasks);
        setUnscheduledTasks(prevUnscheduled);
        setQuickTask((prev) =>
          prev && prev.task.id === task.id
            ? { ...prev, task: { ...prev.task, dueAt: prevDueAt, hasSpecificTime: prevHasSpecificTime } }
            : prev
        );
        const errMsg =
          (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          'Không thể cập nhật hạn công việc.';
        message.error(errMsg);
      }
    },
    [message, fetchCalendarData]
  );

  return {
    occurrences,
    tasks,
    unscheduledTasks,
    filteredOccurrences,
    filteredTasks,
    filteredUnscheduledTasks,
    staffDirectory,
    conversations,
    pendingApprovalCount,
    canCreateEventsFromApi,
    loading,
    rangeFromIso,
    rangeToIso,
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
  };
}
