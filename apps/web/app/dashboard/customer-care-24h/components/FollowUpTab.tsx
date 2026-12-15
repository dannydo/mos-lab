'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Input, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { type Dayjs } from 'dayjs';
import { CheckCircle2, Clock, RefreshCw, Repeat, XCircle } from 'lucide-react';
import type {
  CompleteFollowUpDto,
  CustomerCare24hFollowUpItem,
  CustomerCare24hFollowUpListResponse,
  CustomerCareDepartment,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareOutcome,
} from '@mos-lab/shared';
import {
  AdaptiveModal,
  AppIcon,
  DataSection,
  DataTable,
  MetricGrid,
  StatusTag,
  type MetricGridItem,
} from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  CARE_OUTCOME_META,
  DEPARTMENT_LABELS,
  FOLLOW_UP_STATUS_META,
  FOLLOW_UP_TRIGGER_LABELS,
  ISSUE_CATEGORY_LABELS,
  ISSUE_SEVERITY_META,
} from './care-24h-labels';

interface FollowUpTabProps {
  refreshSignal: number;
  onMutated: () => void;
}

export function FollowUpTab({ refreshSignal, onMutated }: FollowUpTabProps) {
  const [result, setResult] = useState<CustomerCare24hFollowUpListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Complete modal state
  const [activeItem, setActiveItem] = useState<CustomerCare24hFollowUpItem | null>(null);
  const [outcome, setOutcome] = useState<CustomerCareOutcome>('CONNECTED_SATISFIED');
  const [note, setNote] = useState('');
  const [scheduleNext, setScheduleNext] = useState(false);
  const [nextScheduledAt, setNextScheduledAt] = useState<Dayjs | null>(null);
  const [createIssue, setCreateIssue] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueCategory, setIssueCategory] = useState<CustomerCareIssueCategory>('OTHER');
  const [issueSeverity, setIssueSeverity] = useState<CustomerCareIssueSeverity>('MEDIUM');
  const [issueDepartment, setIssueDepartment] = useState<CustomerCareDepartment>('CSKH');
  const [submitting, setSubmitting] = useState(false);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.customerCare24h.listFollowUps({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        search: search.trim() || undefined,
        page,
        pageSize,
      });
      setResult(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải danh sách Follow Up');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, page, pageSize]);

  useEffect(() => {
    void loadFollowUps();
  }, [loadFollowUps, refreshSignal]);

  const openCompleteModal = (record: CustomerCare24hFollowUpItem) => {
    setActiveItem(record);
    setOutcome('CONNECTED_SATISFIED');
    setNote('');
    setScheduleNext(false);
    setNextScheduledAt(null);
    setCreateIssue(false);
    setIssueTitle('');
    setIssueCategory('OTHER');
    setIssueSeverity('MEDIUM');
    setIssueDepartment('CSKH');
  };

  const handleCompleteSubmit = async () => {
    if (!activeItem) return;
    if (scheduleNext && !nextScheduledAt) {
      message.warning('Vui lòng chọn thời gian hẹn cho lần Follow Up tiếp theo.');
      return;
    }
    if (createIssue && !issueTitle.trim()) {
      message.warning('Vui lòng nhập tiêu đề Vấn đề khách hàng.');
      return;
    }
    const dto: CompleteFollowUpDto = {
      outcome,
      note: note.trim() || null,
      scheduleNextFollowUp: scheduleNext,
      nextFollowUpScheduledAt: nextScheduledAt ? nextScheduledAt.toISOString() : null,
      createIssue,
      issueTitle: issueTitle.trim() || undefined,
      issueCategory,
      issueSeverity,
      issueDepartment,
    };
    setSubmitting(true);
    try {
      await apiClient.customerCare24h.completeFollowUp(activeItem.id, dto);
      message.success(`Đã hoàn tất Follow Up lần ${activeItem.sequenceNo} (đơn #${activeItem.orderId})`);
      setActiveItem(null);
      await loadFollowUps();
      onMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể hoàn tất Follow Up');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (record: CustomerCare24hFollowUpItem) => {
    try {
      await apiClient.customerCare24h.cancelFollowUp(record.id, 'Hủy trực tiếp từ danh sách Follow Up');
      message.success('Đã hủy nhiệm vụ Follow Up');
      await loadFollowUps();
      onMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể hủy Follow Up');
    }
  };

  const summary = result?.summary;
  const metrics: MetricGridItem[] = [
    {
      key: 'fu-pending',
      title: 'Chờ Follow Up',
      value: summary?.pending ?? 0,
      format: 'number',
      icon: <AppIcon icon={Repeat} size="md" className="text-sky-500" />,
    },
    {
      key: 'fu-due',
      title: 'Đến hạn ngay',
      value: summary?.dueNow ?? 0,
      format: 'number',
      icon: <AppIcon icon={Clock} size="md" className="text-amber-500" />,
    },
    {
      key: 'fu-completed',
      title: 'Đã hoàn tất Follow Up',
      value: summary?.completed ?? 0,
      format: 'number',
      icon: <AppIcon icon={CheckCircle2} size="md" className="text-emerald-500" />,
    },
    {
      key: 'fu-cancelled',
      title: 'Đã hủy',
      value: summary?.cancelled ?? 0,
      format: 'number',
      icon: <AppIcon icon={XCircle} size="md" className="text-slate-400" />,
    },
  ];

  const columns = useMemo<ColumnsType<CustomerCare24hFollowUpItem>>(
    () => [
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 190,
        render: (_, row) => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{row.customerName}</div>
            <div className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {row.customerPhone || '—'} · Đơn #{row.orderId}
            </div>
          </div>
        ),
      },
      {
        title: 'Lần / Lý do',
        key: 'trigger',
        width: 185,
        render: (_, row) => (
          <div>
            <div className="font-medium tabular-nums">Lần #{row.sequenceNo}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {FOLLOW_UP_TRIGGER_LABELS[row.triggerReason]}
            </div>
          </div>
        ),
      },
      {
        title: 'Dịch vụ & CN',
        key: 'service',
        width: 190,
        render: (_, row) => (
          <div>
            <div className="font-medium">{row.serviceNames || '—'}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {row.storeName || '—'} · CV: {row.technicianName || '—'}
            </div>
          </div>
        ),
      },
      {
        title: 'Lịch hẹn Follow Up',
        dataIndex: 'scheduledAt',
        key: 'scheduledAt',
        width: 145,
        render: (val: string) => <span className="tabular-nums text-xs">{dayjs(val).format('DD/MM/YYYY HH:mm')}</span>,
      },
      {
        title: 'Phụ trách',
        dataIndex: 'assignedStaffName',
        key: 'assignedStaffName',
        width: 135,
        render: (val: string | null) => <span className="text-xs">{val || '—'}</span>,
      },
      {
        title: 'Trạng thái',
        dataIndex: 'status',
        key: 'status',
        width: 135,
        render: (val: CustomerCare24hFollowUpItem['status']) => {
          const meta = FOLLOW_UP_STATUS_META[val];
          return <StatusTag status={meta.status} label={meta.label} />;
        },
      },
      {
        title: 'Ghi chú / Kết quả',
        key: 'note',
        width: 210,
        render: (_, row) => (
          <div className="text-xs text-slate-600 dark:text-slate-300">
            {row.outcome ? <div className="font-semibold">{CARE_OUTCOME_META[row.outcome].label}</div> : null}
            <div>{row.note || '—'}</div>
          </div>
        ),
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 175,
        fixed: 'right',
        render: (_, row) =>
          row.status === 'PENDING' || row.status === 'LOCKED' ? (
            <div className="flex items-center gap-1.5">
              <Button size="small" type="primary" onClick={() => openCompleteModal(row)}>
                Xử lý
              </Button>
              <Button size="small" onClick={() => void handleCancel(row)}>
                Hủy
              </Button>
            </div>
          ) : (
            <span className="text-xs text-slate-400 tabular-nums">
              {row.completedAt ? dayjs(row.completedAt).format('DD/MM HH:mm') : '—'}
            </span>
          ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Follow Up tách biệt hoàn toàn với chỉ số Care 24h ban đầu"
        description="Mọi nhiệm vụ chăm sóc lại được theo dõi theo từng lần (Lần #1, #2...) và ghi nhận riêng biệt, tuyệt đối không tính trùng vào số lượt Care 24h đầu tiên trên Dashboard."
      />

      <MetricGrid items={metrics} columns={4} />

      <DataSection
        title="Danh sách nhiệm vụ Follow Up"
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              className="w-40"
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái' },
                { value: 'PENDING', label: 'Chờ Follow Up' },
                { value: 'COMPLETED', label: 'Đã hoàn tất' },
                { value: 'CANCELLED', label: 'Đã hủy' },
              ]}
            />
            <Input.Search
              allowClear
              placeholder="Tìm mã đơn / ghi chú..."
              className="w-56"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={() => void loadFollowUps()} />
          </div>
        }
      >
        <DataTable<CustomerCare24hFollowUpItem>
          rowKey="id"
          columns={columns}
          dataSource={result?.data || []}
          loading={loading}
          scroll={{ x: 'max-content' }}
          pagination={{
            current: page,
            pageSize,
            total: result?.total || 0,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
        />
      </DataSection>

      <AdaptiveModal
        open={Boolean(activeItem)}
        title={activeItem ? `Hoàn tất Follow Up lần #${activeItem.sequenceNo} · ${activeItem.customerName}` : ''}
        onCancel={() => setActiveItem(null)}
        onOk={() => void handleCompleteSubmit()}
        okText="Lưu kết quả Follow Up"
        cancelText="Đóng"
        confirmLoading={submitting}
        intent="form"
      >
        <div className="space-y-3 pt-2">
          <div>
            <div className="mb-1 text-xs font-semibold">Kết quả Follow Up</div>
            <Select<CustomerCareOutcome>
              className="w-full"
              getPopupContainer={(trigger) => trigger.parentElement || document.body}
              value={outcome}
              onChange={setOutcome}
              options={(Object.keys(CARE_OUTCOME_META) as CustomerCareOutcome[]).map((k) => ({
                value: k,
                label: CARE_OUTCOME_META[k].label,
              }))}
            />
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold">Ghi chú kết quả</div>
            <Input.TextArea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi nhận phản hồi hoặc tình trạng liên hệ lại..."
            />
          </div>
          <Checkbox checked={scheduleNext} onChange={(e) => setScheduleNext(e.target.checked)}>
            Hẹn thêm lần Follow Up tiếp theo
          </Checkbox>
          {scheduleNext && (
            <DatePicker
              showTime
              format="DD/MM/YYYY HH:mm"
              className="w-full"
              value={nextScheduledAt}
              onChange={setNextScheduledAt}
              placeholder="Chọn ngày giờ hẹn tiếp"
            />
          )}
          <Checkbox checked={createIssue} onChange={(e) => setCreateIssue(e.target.checked)}>
            Chuyển thành Vấn đề khách hàng (Customer Issues)
          </Checkbox>
          {createIssue && (
            <div className="space-y-2 rounded-lg border border-rose-200 p-3 dark:border-rose-900">
              <Input
                placeholder="Tiêu đề vấn đề..."
                value={issueTitle}
                onChange={(e) => setIssueTitle(e.target.value)}
              />
              <div className="grid grid-cols-3 gap-2">
                <Select<CustomerCareIssueCategory>
                  getPopupContainer={(trigger) => trigger.parentElement || document.body}
                  value={issueCategory}
                  onChange={setIssueCategory}
                  options={(Object.keys(ISSUE_CATEGORY_LABELS) as CustomerCareIssueCategory[]).map((k) => ({
                    value: k,
                    label: ISSUE_CATEGORY_LABELS[k],
                  }))}
                />
                <Select<CustomerCareIssueSeverity>
                  getPopupContainer={(trigger) => trigger.parentElement || document.body}
                  value={issueSeverity}
                  onChange={setIssueSeverity}
                  options={(Object.keys(ISSUE_SEVERITY_META) as CustomerCareIssueSeverity[]).map((k) => ({
                    value: k,
                    label: ISSUE_SEVERITY_META[k].label,
                  }))}
                />
                <Select<CustomerCareDepartment>
                  getPopupContainer={(trigger) => trigger.parentElement || document.body}
                  value={issueDepartment}
                  onChange={setIssueDepartment}
                  options={(Object.keys(DEPARTMENT_LABELS) as CustomerCareDepartment[]).map((k) => ({
                    value: k,
                    label: DEPARTMENT_LABELS[k],
                  }))}
                />
              </div>
            </div>
          )}
        </div>
      </AdaptiveModal>
    </div>
  );
}
