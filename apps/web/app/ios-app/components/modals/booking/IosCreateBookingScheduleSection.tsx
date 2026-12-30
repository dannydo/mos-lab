'use client';

import React, { useState } from 'react';
import { AlertTriangle, Calendar, ChevronDown, ChevronUp, Clock, Lock, UserCheck, Zap } from 'lucide-react';
import type { IosBookingAssignableStaffOption, IosBookingItem, IosStaffOverlapConflictItem } from '@mos-lab/shared';
import { CvFeather1Badge, CvFeather2Badge } from '../../ui-kit/CvFeatherLabels';
import { addDaysToYmd, formatYmdShortVi } from './iosCreateBookingHelpers';

const TIME_SLOT_PRESETS = ['09:30', '10:30', '11:00', '13:30', '15:00', '16:30', '17:30', '19:00'];
const CHANNEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'WalkIn', label: 'WalkIn' },
  { value: 'CC', label: 'CC' },
  { value: 'Hotline', label: 'Hotline' },
  { value: 'Zalo', label: 'Zalo' },
];

export type IosBookingTimingMode = 'WALKIN_NOW' | 'SCHEDULED';

interface IosCreateBookingScheduleSectionProps {
  isDark: boolean;
  isPackageSaleLog: boolean;
  isRebookMode: boolean;
  todayVn: string;
  timingMode: IosBookingTimingMode;
  onChangeTimingMode: (mode: IosBookingTimingMode) => void;
  dateStr: string;
  onChangeDateStr: (v: string) => void;
  timeSlot: string;
  onChangeTimeSlot: (v: string) => void;
  isCvlRole: boolean;
  actorStaffId?: number;
  actorStaffName?: string;
  assignedStaffId: number;
  onChangeAssignedStaffId: (staffId: number) => void;
  assignableStaff: IosBookingAssignableStaffOption[];
  rebookFromBooking?: IosBookingItem | null;
  conflicts: IosStaffOverlapConflictItem[];
  bookingChannel: string;
  onChangeBookingChannel: (channel: string) => void;
  bookingNote: string;
  onChangeBookingNote: (note: string) => void;
}

export function IosCreateBookingScheduleSection({
  isDark,
  isPackageSaleLog,
  isRebookMode,
  todayVn,
  timingMode,
  onChangeTimingMode,
  dateStr,
  onChangeDateStr,
  timeSlot,
  onChangeTimeSlot,
  isCvlRole,
  actorStaffName,
  assignedStaffId,
  onChangeAssignedStaffId,
  assignableStaff,
  rebookFromBooking,
  conflicts,
  bookingChannel,
  onChangeBookingChannel,
  bookingNote,
  onChangeBookingNote,
}: IosCreateBookingScheduleSectionProps) {
  const [showChannelPicker, setShowChannelPicker] = useState(false);

  const rebookQuickOffsets = [
    { days: 14, label: '+2 tuần' },
    { days: 21, label: '+3 tuần' },
    { days: 28, label: '+4 tuần' },
  ];

  const todaySpecialistId = Number(rebookFromBooking?.assignedStaffId || 0);
  const hasTodaySpecialistInList =
    todaySpecialistId > 0 && assignableStaff.some((s) => Number(s.staffId) === todaySpecialistId);

  return (
    <div className="space-y-3">
      {/* Timing Mode & Date/Time */}
      {!isPackageSaleLog && (
        <div className="space-y-2">
          {!isRebookMode && (
            <div
              className={`grid grid-cols-2 gap-1 p-1 rounded-2xl border ${
                isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-100 border-neutral-200'
              }`}
            >
              <button
                type="button"
                onClick={() => onChangeTimingMode('WALKIN_NOW')}
                className={`py-1.5 px-2.5 rounded-xl text-[11.5px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  timingMode === 'WALKIN_NOW'
                    ? 'bg-emerald-500 text-black shadow-xs'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-black'
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>Walk-in ngay</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTimingMode('SCHEDULED')}
                className={`py-1.5 px-2.5 rounded-xl text-[11.5px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  timingMode === 'SCHEDULED'
                    ? 'bg-mos-accent text-mos-on-accent shadow-xs'
                    : isDark
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-600 hover:text-black'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>Đặt hẹn giờ khác</span>
              </button>
            </div>
          )}

          {isRebookMode && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold opacity-75">Chọn nhanh ngày hẹn kế tiếp</label>
              <div className="grid grid-cols-3 gap-1.5">
                {rebookQuickOffsets.map((opt) => {
                  const targetYmd = addDaysToYmd(todayVn, opt.days);
                  const active = dateStr === targetYmd;
                  return (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => onChangeDateStr(targetYmd)}
                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-black tabular-nums cursor-pointer transition-all ${
                        active
                          ? 'bg-mos-accent text-mos-on-accent border-mos-accent shadow-xs'
                          : isDark
                            ? 'bg-neutral-900 border-neutral-800 text-neutral-300'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                      }`}
                    >
                      {opt.label} ({formatYmdShortVi(targetYmd)})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-bold opacity-75 flex items-center gap-1 mb-1">
                <Calendar className="w-3 h-3" /> Ngày hẹn
              </label>
              <input
                type="date"
                value={dateStr}
                onChange={(e) => {
                  onChangeDateStr(e.target.value);
                  if (e.target.value !== todayVn) onChangeTimingMode('SCHEDULED');
                }}
                className={`w-full px-2.5 py-2 rounded-xl border text-[12px] font-bold tabular-nums focus:outline-none ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800 text-white'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                }`}
              />
            </div>
            <div>
              <label className="text-[11px] font-bold opacity-75 flex items-center gap-1 mb-1">
                <Clock className="w-3 h-3" /> Giờ hẹn
              </label>
              <input
                type="time"
                value={timeSlot}
                onChange={(e) => onChangeTimeSlot(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-xl border text-[12px] font-bold tabular-nums focus:outline-none ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800 text-white'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                }`}
              />
            </div>
          </div>

          {(timingMode === 'SCHEDULED' || isRebookMode) && (
            <div className="flex flex-wrap gap-1.5">
              {TIME_SLOT_PRESETS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onChangeTimeSlot(slot)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums border cursor-pointer transition-all ${
                    timeSlot === slot
                      ? 'bg-mos-accent text-mos-on-accent border-mos-accent'
                      : isDark
                        ? 'bg-neutral-900 border-neutral-800 text-neutral-300'
                        : 'bg-neutral-50 border-neutral-200 text-neutral-700'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Role-based Specialist Assignment (UI-010) */}
      {!isPackageSaleLog && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold opacity-75 flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-amber-500" />
            <span>Phân công Chuyên Viên</span>
          </label>

          {isCvlRole ? (
            <div
              data-testid="cvl-locked-staff-pill"
              className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[12px] font-bold ${
                isDark
                  ? 'bg-neutral-900/70 border-neutral-800 text-neutral-200'
                  : 'bg-neutral-50 border-neutral-200 text-neutral-800'
              }`}
            >
              <span className="flex items-center gap-1.5 truncate">
                <span>{actorStaffName || 'Chuyên Viên'}</span>
                <CvFeather1Badge featherClass="w-3 h-3 text-amber-400" textClass="text-[10px] text-amber-500" />
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold opacity-70 shrink-0">
                <Lock className="w-3 h-3" /> Tự phục vụ
              </span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <select
                aria-label="Chọn Chuyên Viên phân công"
                value={assignedStaffId}
                onChange={(e) => onChangeAssignedStaffId(Number(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl border text-[12px] font-bold focus:outline-none focus:border-amber-500 ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800 text-white'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                }`}
              >
                <option value={0}>Đầu tua (Chờ phân công tại sảnh)</option>
                {todaySpecialistId > 0 && !hasTodaySpecialistInList && (
                  <option value={todaySpecialistId}>
                    {rebookFromBooking?.assignedStaffName || `Chuyên Viên #${todaySpecialistId}`} (Vừa làm hôm nay)
                  </option>
                )}
                {assignableStaff.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.displayName} ({s.tier})
                    {todaySpecialistId > 0 && Number(s.staffId) === todaySpecialistId ? ' · Vừa làm hôm nay' : ''}
                  </option>
                ))}
              </select>
              {assignedStaffId > 0 && (
                <div className="flex items-center gap-1.5 text-[10.5px] opacity-80">
                  {assignableStaff.find((s) => s.staffId === assignedStaffId)?.tier === 'CVLL' ? (
                    <CvFeather2Badge featherClass="w-3 h-3 text-amber-400" textClass="text-[10px] text-amber-500" />
                  ) : (
                    <CvFeather1Badge featherClass="w-3 h-3 text-amber-400" textClass="text-[10px] text-amber-500" />
                  )}
                  <span>Khách đặt đích danh · Không vào hàng đợi Đầu tua</span>
                </div>
              )}
            </div>
          )}

          {conflicts.length > 0 && (
            <div
              data-testid="staff-overlap-warning"
              className={`p-2.5 rounded-xl border flex items-start gap-2 text-[11px] leading-snug ${
                isDark
                  ? 'bg-amber-950/35 border-amber-500/50 text-amber-200'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-black">Cảnh báo trùng lịch ({conflicts.length} ca trùng khung giờ):</div>
                <div className="opacity-90 mt-0.5">
                  {conflicts[0].timeSlot} · {conflicts[0].customerName} ({conflicts[0].serviceName}). Bạn vẫn có thể lưu
                  nếu muốn.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Note + Collapsible Channel */}
      <div className="space-y-2">
        <div>
          <label className="block text-[11px] font-bold mb-1 opacity-75">Ghi chú lịch hẹn</label>
          <input
            type="text"
            value={bookingNote}
            onChange={(e) => onChangeBookingNote(e.target.value)}
            placeholder="Ví dụ: Khách hẹn dặm nhẹ, ưu tiên tư vấn dưỡng mi..."
            className={`w-full px-3 py-2 rounded-xl border text-[12px] focus:outline-none focus:border-amber-500 ${
              isDark
                ? 'bg-neutral-900 border-neutral-800 text-white'
                : 'bg-neutral-50 border-neutral-200 text-neutral-900'
            }`}
          />
        </div>

        <div
          className={`rounded-xl border ${
            isDark ? 'border-neutral-800 bg-neutral-900/40' : 'border-neutral-200 bg-neutral-50'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowChannelPicker((prev) => !prev)}
            className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold opacity-80 cursor-pointer"
          >
            <span>
              Kênh đặt lịch: <span className="text-amber-500 font-black">{bookingChannel}</span> · Đổi
            </span>
            {showChannelPicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showChannelPicker && (
            <div className="px-3 pb-2.5 pt-1 flex flex-wrap gap-1.5">
              {CHANNEL_OPTIONS.map((ch) => (
                <button
                  key={ch.value}
                  type="button"
                  onClick={() => onChangeBookingChannel(ch.value)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer transition-all ${
                    bookingChannel === ch.value
                      ? 'bg-mos-accent text-mos-on-accent border-mos-accent'
                      : isDark
                        ? 'bg-neutral-900 border-neutral-800 text-neutral-300'
                        : 'bg-white border-neutral-200 text-neutral-700'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
