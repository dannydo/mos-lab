'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import { Checkbox, Select } from 'antd';
import { ChevronLeft, ChevronRight, Lock, Plus } from 'lucide-react';
import {
  toVnDateParts,
  vietnameseSearchFilter,
  type MosCalendarCategory,
  type MosChatConversation,
} from '@mos-lab/shared';
import {
  ALL_CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_ACCENTS,
  type CalendarAnchorRect,
  type CalendarViewMode,
} from './calendar-types';
import { CALENDAR_CATEGORY_LABELS, getVnMondayOfWeek } from './calendar-ui-helpers';

export interface CalendarMiniSidebarProps {
  anchorDate: Dayjs;
  viewMode: CalendarViewMode;
  onSelectDate: (d: Dayjs) => void;
  isAdmin: boolean;
  onOpenCreate: (anchorRect?: CalendarAnchorRect) => void;
  conversations: MosChatConversation[];
  selectedConversationId: string | null;
  onChangeConversationId: (id: string | null) => void;
  visibleCategories: ReadonlySet<MosCalendarCategory>;
  onToggleCategory: (cat: MosCalendarCategory) => void;
  showTasks: boolean;
  onToggleShowTasks: (checked: boolean) => void;
  eventDatesSet: ReadonlySet<string>;
  upcomingCount: number;
}

const MINI_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export const CalendarMiniSidebar: React.FC<CalendarMiniSidebarProps> = ({
  anchorDate,
  viewMode,
  onSelectDate,
  isAdmin,
  onOpenCreate,
  conversations,
  selectedConversationId,
  onChangeConversationId,
  visibleCategories,
  onToggleCategory,
  showTasks,
  onToggleShowTasks,
  eventDatesSet,
  upcomingCount,
}) => {
  const [displayMonth, setDisplayMonth] = useState<Dayjs>(() => anchorDate.startOf('month'));

  useEffect(() => {
    setDisplayMonth(anchorDate.startOf('month'));
  }, [anchorDate]);

  const nowYmd = toVnDateParts(new Date()).ymd;
  const activeYmd = anchorDate.format('YYYY-MM-DD');

  const activeWeekYmds = useMemo(() => {
    if (viewMode !== 'week') return new Set<string>();
    const mon = getVnMondayOfWeek(anchorDate);
    return new Set(Array.from({ length: 7 }, (_, i) => mon.add(i, 'day').format('YYYY-MM-DD')));
  }, [anchorDate, viewMode]);

  const miniDays = useMemo(() => {
    const start = getVnMondayOfWeek(displayMonth.startOf('month'));
    return Array.from({ length: 42 }, (_, idx) => start.add(idx, 'day'));
  }, [displayMonth]);

  return (
    <div className="w-[256px] shrink-0 h-full overflow-y-auto px-3 py-3.5 space-y-4 bg-white dark:bg-[#0e131f] border-r border-neutral-200 dark:border-neutral-800 select-none">
      {isAdmin ? (
        <button
          type="button"
          data-testid="calendar-create-btn"
          onClick={(e) => onOpenCreate(e.currentTarget.getBoundingClientRect())}
          title="Tạo lịch hẹn mới (Phím C)"
          className="inline-flex items-center gap-2.5 h-12 px-5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-sm shadow-md hover:shadow-lg cursor-pointer transition-all active:scale-[0.98]"
        >
          <Plus size={20} strokeWidth={2.5} />
          <span>Tạo</span>
        </button>
      ) : (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 flex items-center gap-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
          <Lock size={13} className="shrink-0" />
          <span>Chế độ nhân sự: chỉ hiện lịch có mời bạn</span>
        </div>
      )}

      {/* Mini Month Navigator */}
      <div className="px-0.5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums pl-1">
            Tháng {displayMonth.month() + 1}, {displayMonth.year()}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => setDisplayMonth((m) => m.subtract(1, 'month'))}
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => setDisplayMonth((m) => m.add(1, 'month'))}
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-y-0.5 text-center">
          {MINI_HEADERS.map((h) => (
            <div key={h} className="text-[10px] font-bold text-neutral-400 py-1">
              {h}
            </div>
          ))}
          {miniDays.map((d) => {
            const ymd = d.format('YYYY-MM-DD');
            const isSameMonth = d.month() === displayMonth.month();
            const isToday = ymd === nowYmd;
            const isSelected = ymd === activeYmd;
            const inActiveWeek = activeWeekYmds.has(ymd);
            const hasEvent = eventDatesSet.has(ymd);
            return (
              <div
                key={ymd}
                className={`py-0.5 flex flex-col items-center justify-center ${
                  inActiveWeek ? 'bg-amber-500/10 dark:bg-amber-500/10 first:rounded-l-full last:rounded-r-full' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className={`w-7 h-7 rounded-full text-[11px] font-semibold tabular-nums inline-flex flex-col items-center justify-center cursor-pointer transition-colors relative ${
                    isToday
                      ? 'bg-amber-500 text-black font-extrabold shadow-sm'
                      : isSelected
                        ? 'bg-amber-500/25 text-amber-700 dark:text-amber-300 font-bold'
                        : isSameMonth
                          ? 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/10'
                          : 'text-neutral-400 opacity-45 hover:opacity-80'
                  }`}
                >
                  <span>{d.date()}</span>
                  {hasEvent && !isToday && (
                    <span className="w-1 h-1 rounded-full bg-amber-500 absolute bottom-0.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Google Calendar Style "Lịch của tôi" Category Checkboxes */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
            Lịch của tôi
          </span>
          <span className="text-[11px] font-bold text-amber-500 tabular-nums">{upcomingCount} lịch</span>
        </div>

        <div className="space-y-1">
          {ALL_CALENDAR_CATEGORIES.map((cat) => {
            const checked = visibleCategories.has(cat);
            const accent = CALENDAR_CATEGORY_ACCENTS[cat];
            return (
              <label
                key={cat}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-white/5 cursor-pointer transition-colors"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleCategory(cat)}
                  className={`w-3.5 h-3.5 rounded cursor-pointer ${accent.checkboxAccentClass}`}
                />
                <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dotClass}`} aria-hidden="true" />
                <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">
                  {CALENDAR_CATEGORY_LABELS[cat]}
                </span>
              </label>
            );
          })}
        </div>

        <div className="pt-1.5 border-t border-neutral-100 dark:border-neutral-800/80 px-1">
          <Checkbox checked={showTasks} onChange={(e) => onToggleShowTasks(e.target.checked)}>
            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">Công việc (Chat Tasks)</span>
          </Checkbox>
        </div>
      </div>

      {/* Room Filter */}
      <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 px-1">
          Lọc theo Nhóm Chat
        </div>
        <Select
          allowClear
          showSearch
          filterOption={vietnameseSearchFilter}
          placeholder="Tất cả nhóm mOS Chat"
          value={selectedConversationId || undefined}
          onChange={(v) => onChangeConversationId(v || null)}
          className="w-full"
          options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>
    </div>
  );
};
