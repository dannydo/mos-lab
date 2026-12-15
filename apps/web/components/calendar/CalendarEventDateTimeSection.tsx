'use client';

import React from 'react';
import { type Dayjs } from 'dayjs';
import { Checkbox, DatePicker, Select, TimePicker } from 'antd';
import { Clock, Repeat } from 'lucide-react';
import type { MosCalendarRecurrenceFreq } from '@mos-lab/shared';

export interface CalendarEventDateTimeSectionProps {
  dateVal: Dayjs;
  setDateVal: (d: Dayjs) => void;
  startTime: Dayjs;
  setStartTime: (t: Dayjs) => void;
  endTime: Dayjs;
  setEndTime: (t: Dayjs) => void;
  allDay: boolean;
  setAllDay: (checked: boolean) => void;
  recurrenceFreq: MosCalendarRecurrenceFreq;
  setRecurrenceFreq: (freq: MosCalendarRecurrenceFreq) => void;
  recurrenceUntil: Dayjs | null;
  setRecurrenceUntil: (d: Dayjs | null) => void;
}

export const CalendarEventDateTimeSection: React.FC<CalendarEventDateTimeSectionProps> = ({
  dateVal,
  setDateVal,
  startTime,
  setStartTime,
  endTime,
  setEndTime,
  allDay,
  setAllDay,
  recurrenceFreq,
  setRecurrenceFreq,
  recurrenceUntil,
  setRecurrenceUntil,
}) => {
  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 space-y-2.5 bg-neutral-50/60 dark:bg-neutral-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
          <Clock size={14} className="text-amber-500" />
          <span>Thời gian (GMT+7)</span>
        </span>
        <Checkbox checked={allDay} onChange={(e) => setAllDay(e.target.checked)}>
          <span className="text-xs">Cả ngày</span>
        </Checkbox>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="relative">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1 sm:hidden">Ngày</div>
          <DatePicker
            aria-label="Ngày diễn ra"
            value={dateVal}
            onChange={(d) => d && setDateVal(d)}
            format="DD/MM/YYYY"
            className="w-full"
            allowClear={false}
            getPopupContainer={(n) => n.parentElement || document.body}
          />
        </div>
        {!allDay && (
          <div className="grid grid-cols-2 gap-2 sm:contents">
            <div className="relative">
              <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1 sm:hidden">
                Bắt đầu
              </div>
              <TimePicker
                aria-label="Giờ bắt đầu"
                value={startTime}
                onChange={(t) => {
                  if (!t) return;
                  setStartTime(t);
                  if (t.isAfter(endTime) || t.isSame(endTime)) {
                    setEndTime(t.add(1, 'hour'));
                  }
                }}
                format="HH:mm"
                minuteStep={5}
                className="w-full"
                allowClear={false}
                getPopupContainer={(n) => n.parentElement || document.body}
              />
            </div>
            <div className="relative">
              <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1 sm:hidden">
                Kết thúc
              </div>
              <TimePicker
                aria-label="Giờ kết thúc"
                value={endTime}
                onChange={(t) => t && setEndTime(t)}
                format="HH:mm"
                minuteStep={5}
                className="w-full"
                allowClear={false}
                getPopupContainer={(n) => n.parentElement || document.body}
              />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <div className="flex items-center gap-2">
          <Repeat size={14} className="text-neutral-400 shrink-0" />
          <div className="relative flex-1 min-w-0">
            <Select
              aria-label="Tần suất lặp lại"
              value={recurrenceFreq}
              onChange={(v) => setRecurrenceFreq(v)}
              className="w-full"
              getPopupContainer={(n) => n.parentElement || document.body}
              options={[
                { value: 'NONE', label: 'Không lặp lại' },
                { value: 'DAILY', label: 'Lặp hàng ngày' },
                { value: 'WEEKLY', label: 'Lặp hàng tuần' },
                { value: 'MONTHLY', label: 'Lặp hàng tháng' },
              ]}
            />
          </div>
        </div>
        {recurrenceFreq !== 'NONE' && (
          <div className="relative">
            <DatePicker
              aria-label="Lặp đến ngày"
              value={recurrenceUntil}
              onChange={(d) => setRecurrenceUntil(d)}
              format="DD/MM/YYYY"
              placeholder="Lặp đến ngày (tuỳ chọn)"
              className="w-full"
              getPopupContainer={(n) => n.parentElement || document.body}
            />
          </div>
        )}
      </div>
    </div>
  );
};
