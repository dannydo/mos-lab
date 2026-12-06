'use client';

import { useEffect, useState } from 'react';
import { Input, InputNumber, Select, Switch } from 'antd';
import type { BkReviewAdminRecipientOption, BkReviewAutoScheduleConfig } from '@mos-lab/shared';
import { BellRing, CalendarClock } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';

interface BkReviewScheduleSectionProps {
  schedule: BkReviewAutoScheduleConfig;
  onChange: (updater: (prev: BkReviewAutoScheduleConfig) => BkReviewAutoScheduleConfig) => void;
}

const WEEKDAY_OPTIONS = [
  { label: 'Thứ 2', value: 1 },
  { label: 'Thứ 3', value: 2 },
  { label: 'Thứ 4', value: 3 },
  { label: 'Thứ 5', value: 4 },
  { label: 'Thứ 6', value: 5 },
  { label: 'Thứ 7', value: 6 },
  { label: 'Chủ Nhật', value: 0 },
];

export function BkReviewScheduleSection({ schedule, onChange }: BkReviewScheduleSectionProps) {
  const [adminOptions, setAdminOptions] = useState<BkReviewAdminRecipientOption[]>([]);

  useEffect(() => {
    apiClient.bkReview
      .getAdminRecipients()
      .then((res) => setAdminOptions(res.admins || []))
      .catch(() => {});
  }, []);

  const dayOfMonthOptions = Array.from({ length: 28 }, (_, i) => ({
    label: `Ngày ${i + 1}`,
    value: i + 1,
  }));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
          <CalendarClock className="w-4 h-4 text-amber-500" />
          Lịch Auto-Draft (Tạo Nháp AI ngầm chờ Sếp duyệt) &amp; Nhắc nhở
        </div>
        <Switch checked={schedule.enabled} onChange={(checked) => onChange((s) => ({ ...s, enabled: checked }))} />
      </div>

      {/* 3 Periods: Daily, Weekly, Monthly */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Review Ngày (hôm qua)</span>
            <Switch
              size="small"
              checked={schedule.dailyEnabled}
              disabled={!schedule.enabled}
              onChange={(v) => onChange((s) => ({ ...s, dailyEnabled: v }))}
            />
          </div>
          <Input
            size="small"
            value={schedule.dailyTimeIct}
            disabled={!schedule.enabled || !schedule.dailyEnabled}
            onChange={(e) => onChange((s) => ({ ...s, dailyTimeIct: e.target.value }))}
            placeholder="07:30"
          />
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Review Tuần (tuần trước)</span>
            <Switch
              size="small"
              checked={schedule.weeklyEnabled}
              disabled={!schedule.enabled}
              onChange={(v) => onChange((s) => ({ ...s, weeklyEnabled: v }))}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Select
              size="small"
              className="flex-1"
              value={schedule.weeklyDayOfWeek}
              disabled={!schedule.enabled || !schedule.weeklyEnabled}
              getPopupContainer={(node) => node.parentElement || document.body}
              onChange={(v) => onChange((s) => ({ ...s, weeklyDayOfWeek: v }))}
              options={WEEKDAY_OPTIONS}
            />
            <Input
              size="small"
              className="w-20"
              value={schedule.weeklyTimeIct}
              disabled={!schedule.enabled || !schedule.weeklyEnabled}
              onChange={(e) => onChange((s) => ({ ...s, weeklyTimeIct: e.target.value }))}
              placeholder="07:30"
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Review Tháng (tháng trước)</span>
            <Switch
              size="small"
              checked={schedule.monthlyEnabled}
              disabled={!schedule.enabled}
              onChange={(v) => onChange((s) => ({ ...s, monthlyEnabled: v }))}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Select
              size="small"
              className="flex-1"
              value={schedule.monthlyDayOfMonth}
              disabled={!schedule.enabled || !schedule.monthlyEnabled}
              getPopupContainer={(node) => node.parentElement || document.body}
              onChange={(v) => onChange((s) => ({ ...s, monthlyDayOfMonth: v }))}
              options={dayOfMonthOptions}
            />
            <Input
              size="small"
              className="w-20"
              value={schedule.monthlyTimeIct}
              disabled={!schedule.enabled || !schedule.monthlyEnabled}
              onChange={(e) => onChange((s) => ({ ...s, monthlyTimeIct: e.target.value }))}
              placeholder="07:30"
            />
          </div>
        </div>
      </div>

      {/* Auto-Nudge + Admin Summary + Admin DM Recipients */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Auto-Nudge 1 lần qua mOS Chat</span>
            <Switch
              size="small"
              checked={schedule.autoNudgeEnabled}
              onChange={(v) => onChange((s) => ({ ...s, autoNudgeEnabled: v }))}
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>Nhắc NV chưa cam kết sau</span>
            <InputNumber
              size="small"
              min={1}
              max={48}
              className="w-16"
              disabled={!schedule.autoNudgeEnabled}
              value={schedule.autoNudgeHours}
              onChange={(v) => onChange((s) => ({ ...s, autoNudgeHours: Number(v || 3) }))}
            />
            <span>giờ kể từ khi Publish</span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Gửi Admin tóm tắt sau hạn</span>
            <Switch
              size="small"
              checked={schedule.adminSummaryEnabled}
              onChange={(v) => onChange((s) => ({ ...s, adminSummaryEnabled: v }))}
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span>Gửi DM tóm tắt sau</span>
            <InputNumber
              size="small"
              min={1}
              max={48}
              className="w-16"
              disabled={!schedule.adminSummaryEnabled}
              value={schedule.adminSummaryAfterHours}
              onChange={(v) => onChange((s) => ({ ...s, adminSummaryAfterHours: Number(v || 3) }))}
            />
            <span>giờ kể từ khi Publish</span>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <BellRing className="w-3.5 h-3.5 text-amber-500" />
          <span>Admin / SuperAdmin nhận DM báo Nháp sẵn sàng &amp; Tóm tắt cuối hạn</span>
        </div>
        <Select
          mode="multiple"
          className="w-full"
          placeholder="Chọn Admin / SuperAdmin nhận thông báo"
          value={schedule.notifyAdminStaffIds}
          getPopupContainer={(node) => node.parentElement || document.body}
          onChange={(vals) => onChange((s) => ({ ...s, notifyAdminStaffIds: vals.length > 0 ? vals : [1] }))}
          options={adminOptions.map((a) => ({
            label: `${a.displayName} (${a.role})`,
            value: a.crmStaffId,
          }))}
        />
      </div>
    </div>
  );
}
