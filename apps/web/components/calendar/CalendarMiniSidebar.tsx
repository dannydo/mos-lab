'use client';

import React, { useMemo } from 'react';
import type { Dayjs } from 'dayjs';
import { Checkbox, Select } from 'antd';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  toVnDateParts,
  vietnameseSearchFilter,
  type MosCalendarCategory,
  type MosChatConversation,
} from '@mos-lab/shared';
import { CALENDAR_CATEGORY_LABELS, getVnMondayOfWeek } from './calendar-ui-helpers';

export interface CalendarMiniSidebarProps {
  anchorDate: Dayjs;
  onSelectDate: (d: Dayjs) => void;
  isAdmin: boolean;
  onOpenCreate: () => void;
  conversations: MosChatConversation[];
  selectedConversationId: string | null;
  onChangeConversationId: (id: string | null) => void;
  selectedCategory: MosCalendarCategory | 'ALL';
  onChangeCategory: (cat: MosCalendarCategory | 'ALL') => void;
  showTasks: boolean;
  onToggleShowTasks: (checked: boolean) => void;
  upcomingCount: number;
}

const MINI_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export const CalendarMiniSidebar: React.FC<CalendarMiniSidebarProps> = ({
  anchorDate,
  onSelectDate,
  isAdmin,
  onOpenCreate,
  conversations,
  selectedConversationId,
  onChangeConversationId,
  selectedCategory,
  onChangeCategory,
  showTasks,
  onToggleShowTasks,
  upcomingCount,
}) => {
  const nowYmd = toVnDateParts(new Date()).ymd;
  const activeYmd = anchorDate.format('YYYY-MM-DD');

  const miniDays = useMemo(() => {
    const start = getVnMondayOfWeek(anchorDate.startOf('month'));
    return Array.from({ length: 42 }, (_, idx) => start.add(idx, 'day'));
  }, [anchorDate]);

  return (
    <aside className="w-full lg:w-[256px] shrink-0 space-y-4">
      {isAdmin && (
        <button
          type="button"
          onClick={onOpenCreate}
          className="w-full h-11 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-sm shadow-md inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Plus size={18} />
          <span>Tạo lịch hẹn</span>
        </button>
      )}

      {/* Mini Month Picker */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100 tabular-nums">
            Tháng {anchorDate.month() + 1}, {anchorDate.year()}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => onSelectDate(anchorDate.subtract(1, 'month'))}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => onSelectDate(anchorDate.add(1, 'month'))}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-y-1 text-center">
          {MINI_HEADERS.map((h) => (
            <div key={h} className="text-[10px] font-bold text-neutral-400 py-0.5">
              {h}
            </div>
          ))}
          {miniDays.map((d) => {
            const ymd = d.format('YYYY-MM-DD');
            const isSameMonth = d.month() === anchorDate.month();
            const isToday = ymd === nowYmd;
            const isSelected = ymd === activeYmd;
            return (
              <button
                key={ymd}
                type="button"
                onClick={() => onSelectDate(d)}
                className={`w-7 h-7 mx-auto rounded-full text-[11px] font-semibold tabular-nums inline-flex items-center justify-center cursor-pointer transition-colors ${
                  isToday
                    ? 'bg-amber-500 text-black font-extrabold'
                    : isSelected
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 font-bold'
                      : isSameMonth
                        ? 'text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                        : 'text-neutral-400 opacity-50'
                }`}
              >
                {d.date()}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters & Layers */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-wide text-neutral-500">Bộ lọc & Lớp hiển thị</span>
          <span className="text-[11px] font-bold text-amber-500 tabular-nums">{upcomingCount} lịch</span>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-neutral-500 mb-1">Nhóm mOS Chat</div>
          <Select
            allowClear
            showSearch
            filterOption={vietnameseSearchFilter}
            placeholder="Tất cả nhóm"
            value={selectedConversationId || undefined}
            onChange={(v) => onChangeConversationId(v || null)}
            className="w-full"
            options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>

        <div>
          <div className="text-[11px] font-semibold text-neutral-500 mb-1">Loại lịch</div>
          <Select
            value={selectedCategory}
            onChange={(v) => onChangeCategory(v)}
            className="w-full"
            options={[
              { value: 'ALL', label: 'Tất cả phân loại' },
              ...(Object.keys(CALENDAR_CATEGORY_LABELS) as MosCalendarCategory[]).map((k) => ({
                value: k,
                label: CALENDAR_CATEGORY_LABELS[k],
              })),
            ]}
          />
        </div>

        <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
          <Checkbox checked={showTasks} onChange={(e) => onToggleShowTasks(e.target.checked)}>
            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Hiện Công việc (Chat Tasks)
            </span>
          </Checkbox>
        </div>
      </div>
    </aside>
  );
};
