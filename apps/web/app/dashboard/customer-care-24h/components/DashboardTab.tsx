'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Segmented } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  MessageSquareHeart,
  PhoneCall,
  Repeat,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import type { CustomerCare24hBreakdownRow, CustomerCare24hDashboardResponse } from '@mos-lab/shared';
import { AppIcon, DataSection, DataTable, MetricGrid, StatusTag, type MetricGridItem } from '~/components/ui';

interface DashboardTabProps {
  dashboard: CustomerCare24hDashboardResponse | null;
  loading: boolean;
  onJumpToWorkstation: () => void;
  onJumpToSettings: () => void;
}

type BreakdownDimension = 'staff' | 'branch' | 'service' | 'cv';

export function DashboardTab({ dashboard, loading, onJumpToWorkstation, onJumpToSettings }: DashboardTabProps) {
  const [dimension, setDimension] = useState<BreakdownDimension>('staff');
  const s = dashboard?.summary;
  const unconfigured = dashboard?.unconfiguredFields || [];

  const metricItems: MetricGridItem[] = [
    {
      key: 'pool-ready',
      title: 'Kho Data Pool sẵn sàng',
      value: s?.poolReadyCount ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={Database} size="md" className="text-sky-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Đang khóa: <strong>{s?.lockedCount ?? 0}</strong> · Tổng 24h: <strong>{s?.totalTasks ?? 0}</strong>
        </span>
      ),
    },
    {
      key: 'care-completed',
      title: 'Care 24h hoàn thành',
      value: s?.completedCount ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={CheckCircle2} size="md" className="text-emerald-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Tỷ lệ hoàn tất: <strong>{s?.completionRatePct ?? 0}%</strong> · Chưa nghe:{' '}
          <strong>{s?.noAnswerCount ?? 0}</strong>
        </span>
      ),
    },
    {
      key: 'answer-rate',
      title: 'Tỷ lệ kết nối thành công',
      value: s ? `${s.answerRatePct}%` : '0%',
      loading,
      icon: <AppIcon icon={PhoneCall} size="md" className="text-indigo-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Khách phản hồi: <strong>{s?.connectedCount ?? 0}</strong> lượt
        </span>
      ),
    },
    {
      key: 'follow-up',
      title: 'Nhiệm vụ Follow Up',
      value: s?.followUpPendingCount ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={Repeat} size="md" className="text-amber-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Đã xong: <strong>{s?.followUpCompletedCount ?? 0}</strong> (tách riêng Care ban đầu)
        </span>
      ),
    },
    {
      key: 'feedback',
      title: 'Trải nghiệm & Phản hồi',
      value: s ? `${s.feedbackPositiveCount} / ${s.feedbackNegativeCount}` : '0 / 0',
      loading,
      icon: <AppIcon icon={MessageSquareHeart} size="md" className="text-teal-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Tích cực / Chưa hài lòng · Điểm TB:{' '}
          <strong>
            {s?.avgSatisfactionScore !== null && s?.avgSatisfactionScore !== undefined
              ? s.avgSatisfactionScore
              : 'Chưa cấu hình'}
          </strong>
        </span>
      ),
    },
    {
      key: 'issues-open',
      title: 'Vấn đề KH cần xử lý',
      value: s?.issuesOpenCount ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={AlertTriangle} size="md" className="text-rose-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Tổng: <strong>{s?.issuesTotalCount ?? 0}</strong> · Đã xử lý: <strong>{s?.issuesResolvedCount ?? 0}</strong> ·
          Đã đóng: <strong>{s?.issuesVerifiedCount ?? 0}</strong>
        </span>
      ),
    },
    {
      key: 'sla-care',
      title: 'Care quá SLA',
      value:
        s?.slaOverdueCareCount !== null && s?.slaOverdueCareCount !== undefined
          ? s.slaOverdueCareCount
          : 'Chưa cấu hình',
      loading,
      icon: <AppIcon icon={ShieldAlert} size="md" className="text-orange-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          Ngưỡng SLA Care:{' '}
          <strong>
            {dashboard?.settingsSnapshot.sla.careSlaHours
              ? `${dashboard.settingsSnapshot.sla.careSlaHours} giờ`
              : 'Chưa cấu hình'}
          </strong>
        </span>
      ),
    },
    {
      key: 'sla-issue',
      title: 'Vấn đề quá SLA',
      value:
        s?.slaOverdueIssueCount !== null && s?.slaOverdueIssueCount !== undefined
          ? s.slaOverdueIssueCount
          : 'Chưa cấu hình',
      loading,
      icon: <AppIcon icon={ShieldAlert} size="md" className="text-rose-500" />,
      subValue: (
        <span className="text-xs tabular-nums">
          SLA xử lý:{' '}
          <strong>
            {dashboard?.settingsSnapshot.sla.issueResolutionHours
              ? `${dashboard.settingsSnapshot.sla.issueResolutionHours} giờ`
              : 'Chưa cấu hình'}
          </strong>
        </span>
      ),
    },
  ];

  const rows = useMemo<CustomerCare24hBreakdownRow[]>(() => {
    if (!dashboard) return [];
    if (dimension === 'staff') return dashboard.byStaff;
    if (dimension === 'branch') return dashboard.byBranch;
    if (dimension === 'service') return dashboard.byService;
    return dashboard.byCv;
  }, [dashboard, dimension]);

  const dimensionTitle =
    dimension === 'staff'
      ? 'Nhân viên CSKH'
      : dimension === 'branch'
        ? 'Chi nhánh'
        : dimension === 'service'
          ? 'Dịch vụ'
          : 'Chuyên Viên (CV)';

  const columns = useMemo<ColumnsType<CustomerCare24hBreakdownRow>>(
    () => [
      {
        title: dimensionTitle,
        dataIndex: 'name',
        key: 'name',
        width: 220,
        render: (val: string, row) => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{val}</div>
            {row.subLabel ? <div className="text-xs text-slate-500 dark:text-slate-400">{row.subLabel}</div> : null}
          </div>
        ),
      },
      {
        title: 'Tổng lượt',
        dataIndex: 'totalTasks',
        key: 'totalTasks',
        width: 100,
        align: 'right',
        render: (val: number) => <span className="font-semibold tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'Đã hoàn tất',
        dataIndex: 'completedCount',
        key: 'completedCount',
        width: 120,
        align: 'right',
        render: (val: number, row) => (
          <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
            {val.toLocaleString('vi-VN')} ({row.completionRatePct}%)
          </span>
        ),
      },
      {
        title: 'Kết nối',
        dataIndex: 'connectedCount',
        key: 'connectedCount',
        width: 120,
        align: 'right',
        render: (val: number, row) => (
          <span className="tabular-nums">
            {val.toLocaleString('vi-VN')} ({row.answerRatePct}%)
          </span>
        ),
      },
      {
        title: 'Chưa nghe',
        dataIndex: 'noAnswerCount',
        key: 'noAnswerCount',
        width: 100,
        align: 'right',
        render: (val: number) => <span className="tabular-nums text-amber-600 dark:text-amber-400">{val}</span>,
      },
      {
        title: 'Phản hồi (+ / -)',
        key: 'sentiment',
        width: 135,
        align: 'center',
        render: (_, row) => (
          <div className="inline-flex items-center gap-1.5 tabular-nums">
            <StatusTag status="success" label={`+${row.positiveCount}`} />
            <StatusTag status={row.negativeCount > 0 ? 'error' : 'default'} label={`-${row.negativeCount}`} />
          </div>
        ),
      },
      {
        title: 'Vấn đề KH',
        dataIndex: 'issueCount',
        key: 'issueCount',
        width: 120,
        align: 'right',
        render: (val: number, row) => (
          <span className="tabular-nums font-medium text-rose-600 dark:text-rose-400">
            {val.toLocaleString('vi-VN')} ({row.issueRatePct}%)
          </span>
        ),
      },
      {
        title: 'Điểm TB',
        dataIndex: 'avgSatisfactionScore',
        key: 'avgSatisfactionScore',
        width: 105,
        align: 'right',
        render: (val: number | null) => (
          <span className="tabular-nums text-slate-600 dark:text-slate-300">
            {val !== null && val !== undefined ? val.toFixed(2) : '—'}
          </span>
        ),
      },
    ],
    [dimensionTitle]
  );

  return (
    <div className="space-y-4">
      {unconfigured.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Đang có <strong className="tabular-nums">{unconfigured.length}</strong> thông số SLA / KPI / Follow Up /
                Cảnh báo chưa cấu hình (không hardcode).
              </span>
              <Button size="small" icon={<AppIcon icon={Settings} size="sm" />} onClick={onJumpToSettings}>
                Mở Settings để cấu hình
              </Button>
            </div>
          }
          description="Các ngưỡng chưa duyệt đang hiển thị 'Chưa cấu hình' cho đến khi quản trị viên lưu giá trị chính thức trong Tab Settings."
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="text-sm text-slate-700 dark:text-slate-200">
          Kỳ thống kê: <strong className="tabular-nums">{dashboard?.dateFrom || '—'}</strong> →{' '}
          <strong className="tabular-nums">{dashboard?.dateTo || '—'}</strong> · Tự động quét 100% đơn Done sau{' '}
          <strong className="tabular-nums">{dashboard?.settingsSnapshot.general.triggerDelayHours ?? 24} giờ</strong>.
        </div>
        <Button type="primary" icon={<AppIcon icon={PhoneCall} size="sm" />} onClick={onJumpToWorkstation}>
          Vào Care Workstation (Next Customer)
        </Button>
      </div>

      <MetricGrid items={metricItems} columns={4} />

      <DataSection
        title="Thống kê chi tiết theo Nhân viên · Chi nhánh · Dịch vụ · Chuyên Viên (CV)"
        extra={
          <Segmented<BreakdownDimension>
            value={dimension}
            onChange={(val) => setDimension(val)}
            options={[
              { label: 'Nhân viên CS', value: 'staff' },
              { label: 'Chi nhánh', value: 'branch' },
              { label: 'Dịch vụ', value: 'service' },
              { label: 'Chuyên Viên (CV)', value: 'cv' },
            ]}
          />
        }
        state={loading && !dashboard ? 'loading' : !loading && rows.length === 0 ? 'empty' : undefined}
        stateTitle="Chưa có dữ liệu thống kê trong kỳ"
        stateDescription="Hãy bấm 'Quét đơn Done 24h' ở thanh công cụ phía trên để nạp các đơn hàng đủ 24 giờ vào kho Data Pool."
      >
        <DataTable<CustomerCare24hBreakdownRow>
          rowKey="key"
          columns={columns}
          dataSource={rows}
          loading={loading}
          pagination={false}
          scroll={{ x: 'max-content' }}
          size="small"
        />
      </DataSection>
    </div>
  );
}
