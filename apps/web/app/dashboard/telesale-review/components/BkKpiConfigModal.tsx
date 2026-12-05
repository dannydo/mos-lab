'use client';

import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Select, Switch, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  BkReviewAutoScheduleConfig,
  BkStaffTag,
  TelesaleTargetConfigDto,
  TelesaleTargetStaffConfigItem,
} from '@mos-lab/shared';
import { CalendarClock, Settings, ShieldCheck } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { AdaptiveModal, DataTable } from '../../../../components/ui';

interface BkKpiConfigModalProps {
  open: boolean;
  month: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function BkKpiConfigModal({ open, month, onClose, onSaved }: BkKpiConfigModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<TelesaleTargetConfigDto | null>(null);
  const [schedule, setSchedule] = useState<BkReviewAutoScheduleConfig>({
    enabled: false,
    dailyTimeIct: '20:30',
    weeklyDayOfWeek: 0,
    monthlyLastDay: true,
    autoNotifyChat: true,
  });

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    apiClient.bkReview
      .getConfig(month)
      .then((res) => {
        setConfig(res.config);
        setSchedule(res.autoSchedule);
      })
      .catch(() => {
        message.error('Không thể tải cấu hình KPI BK Telesales');
      })
      .finally(() => setLoading(false));
  }, [open, month]);

  const updateTeamField = <K extends keyof TelesaleTargetConfigDto>(key: K, val: TelesaleTargetConfigDto[K]) => {
    setConfig((prev) => (prev ? { ...prev, [key]: val } : prev));
  };

  const updateStaffRow = (legacyStaffId: number, patch: Partial<TelesaleTargetStaffConfigItem>) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        staffTargets: prev.staffTargets.map((s) => (s.legacyStaffId === legacyStaffId ? { ...s, ...patch } : s)),
      };
    });
  };

  const sumStaffDone = (config?.staffTargets || []).reduce((acc, s) => acc + Number(s.doneTarget || 0), 0);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      await Promise.all([apiClient.bkReview.saveConfig(config), apiClient.bkReview.saveSchedule(schedule)]);
      message.success('Đã lưu cấu hình KPI Team, Cá nhân & Lịch tự chốt!');
      await onSaved();
      onClose();
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Không thể lưu cấu hình KPI';
      message.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<TelesaleTargetStaffConfigItem> = [
    {
      title: 'Nhân viên BK',
      dataIndex: 'name',
      key: 'name',
      width: 170,
      render: (name: string) => <span className="font-semibold whitespace-nowrap">{name}</span>,
    },
    {
      title: 'Nhãn vai trò',
      dataIndex: 'staffTag',
      key: 'staffTag',
      width: 155,
      render: (val: BkStaffTag | undefined, row) => (
        <Select
          size="small"
          className="w-full"
          value={val || 'ACTIVE'}
          getPopupContainer={(node) => node.parentElement || document.body}
          onChange={(v) => updateStaffRow(row.legacyStaffId, { staffTag: v })}
          options={[
            { label: 'LEADER', value: 'LEADER' },
            { label: 'ACTIVE', value: 'ACTIVE' },
            { label: 'MỚI NHẬN VIỆC', value: 'NEW_HIRE' },
          ]}
        />
      ),
    },
    {
      title: 'Ngày nhận việc',
      dataIndex: 'onboardingDate',
      key: 'onboardingDate',
      width: 135,
      render: (val: string | null | undefined, row) => (
        <Input
          size="small"
          placeholder="YYYY-MM-DD"
          disabled={row.staffTag !== 'NEW_HIRE'}
          value={val || ''}
          onChange={(e) => updateStaffRow(row.legacyStaffId, { onboardingDate: e.target.value || null })}
        />
      ),
    },
    {
      title: 'KPI Done',
      dataIndex: 'doneTarget',
      key: 'doneTarget',
      width: 110,
      render: (val: number, row) => (
        <InputNumber
          size="small"
          min={1}
          max={2000}
          className="w-full"
          value={val}
          onChange={(v) => updateStaffRow(row.legacyStaffId, { doneTarget: Number(v || 100) })}
        />
      ),
    },
    {
      title: 'Ngày công riêng',
      dataIndex: 'plannedWorkDays',
      key: 'plannedWorkDays',
      width: 120,
      render: (val: number | null | undefined, row) => (
        <InputNumber
          size="small"
          min={1}
          max={31}
          placeholder={String(config?.plannedWorkDays ?? 27)}
          className="w-full"
          value={val ?? undefined}
          onChange={(v) => updateStaffRow(row.legacyStaffId, { plannedWorkDays: v ?? null })}
        />
      ),
    },
    {
      title: 'Call / ngày công',
      dataIndex: 'dailyCallTarget',
      key: 'dailyCallTarget',
      width: 125,
      render: (val: number | null | undefined, row) => (
        <InputNumber
          size="small"
          min={1}
          max={500}
          placeholder={String(config?.dailyCallPerStaff ?? 90)}
          className="w-full"
          value={val ?? undefined}
          onChange={(v) => updateStaffRow(row.legacyStaffId, { dailyCallTarget: v ?? null })}
        />
      ),
    },
    {
      title: 'Happy Call / ngày',
      dataIndex: 'dailyHappyCallTarget',
      key: 'dailyHappyCallTarget',
      width: 130,
      render: (val: number | null | undefined, row) => (
        <InputNumber
          size="small"
          min={0}
          max={200}
          placeholder={String(config?.dailyHappyCallPerStaff ?? 10)}
          className="w-full"
          value={val ?? undefined}
          onChange={(v) => updateStaffRow(row.legacyStaffId, { dailyHappyCallTarget: v ?? null })}
        />
      ),
    },
  ];

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      width={1020}
      title={
        <div className="flex items-center gap-2 font-bold">
          <Settings className="w-4 h-4 text-amber-500" />
          <span>Cấu Hình KPI Đội &amp; Cá Nhân BK Telesales (Tháng {month})</span>
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button type="primary" loading={saving} disabled={!config || loading} onClick={handleSave}>
            Lưu cấu hình KPI
          </Button>
        </div>
      }
    >
      {config && (
        <div className="space-y-5 py-1">
          {/* Team Level KPI */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
                <ShieldCheck className="w-4 h-4 text-amber-500" />
                Chỉ tiêu cấp Đội (đồng bộ với War Room Telesales)
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                KPI Team: <strong>{config.teamDoneTarget}</strong> • Tổng KPI cá nhân: <strong>{sumStaffDone}</strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">KPI Done Team</label>
                <InputNumber
                  min={1}
                  max={10000}
                  className="w-full"
                  value={config.teamDoneTarget}
                  onChange={(v) => updateTeamField('teamDoneTarget', Number(v || 450))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">% Missed chuẩn</label>
                <InputNumber
                  min={0}
                  max={80}
                  className="w-full"
                  value={config.missedRatePct ?? 20}
                  onChange={(v) => updateTeamField('missedRatePct', Number(v ?? 20))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Ngày công chuẩn</label>
                <InputNumber
                  min={1}
                  max={31}
                  className="w-full"
                  value={config.plannedWorkDays ?? 27}
                  onChange={(v) => updateTeamField('plannedWorkDays', Number(v || 27))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Call / NV / ngày công</label>
                <InputNumber
                  min={1}
                  max={500}
                  className="w-full"
                  value={config.dailyCallPerStaff}
                  onChange={(v) => updateTeamField('dailyCallPerStaff', Number(v || 90))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Happy Call / NV / ngày</label>
                <InputNumber
                  min={0}
                  max={200}
                  className="w-full"
                  value={config.dailyHappyCallPerStaff ?? 10}
                  onChange={(v) => updateTeamField('dailyHappyCallPerStaff', Number(v ?? 10))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Chuẩn % Pickup / Call</label>
                <InputNumber
                  min={1}
                  max={100}
                  className="w-full"
                  value={config.targetPickupRatePct ?? 30}
                  onChange={(v) => updateTeamField('targetPickupRatePct', Number(v || 30))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Chuẩn BK / 100 Pickup</label>
                <InputNumber
                  min={1}
                  max={100}
                  className="w-full"
                  value={config.targetBookingPer100Pickup ?? 15}
                  onChange={(v) => updateTeamField('targetBookingPer100Pickup', Number(v || 15))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Chuẩn % Happy / Pickup</label>
                <InputNumber
                  min={1}
                  max={100}
                  className="w-full"
                  value={config.targetHappyCallRatePct ?? 25}
                  onChange={(v) => updateTeamField('targetHappyCallRatePct', Number(v || 25))}
                />
              </div>
            </div>
          </div>

          {/* Individual Staff Targets */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wide">
              KPI từng nhân viên BK (để trống ô override sẽ dùng chuẩn chung của Đội)
            </div>
            <DataTable
              rowKey="legacyStaffId"
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              columns={columns}
              dataSource={config.staffTargets}
            />
          </div>

          {/* Optional Auto-Snapshot Schedule */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
                <CalendarClock className="w-4 h-4 text-amber-500" />
                Lịch tự động chốt Snapshot cuối ngày &amp; chạy AI Win AG
              </div>
              <Switch
                checked={schedule.enabled}
                onChange={(checked) => setSchedule((s) => ({ ...s, enabled: checked }))}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Giờ tự chốt hằng ngày (ICT HH:mm)</label>
                <Input
                  value={schedule.dailyTimeIct}
                  disabled={!schedule.enabled}
                  onChange={(e) => setSchedule((s) => ({ ...s, dailyTimeIct: e.target.value }))}
                  placeholder="20:30"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
                <span className="text-xs font-semibold">Tự động nhắn mOS Chat cho đội khi chốt</span>
                <Switch
                  checked={schedule.autoNotifyChat}
                  disabled={!schedule.enabled}
                  onChange={(checked) => setSchedule((s) => ({ ...s, autoNotifyChat: checked }))}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </AdaptiveModal>
  );
}
