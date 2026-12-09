'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Input, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Calendar, Plus } from 'lucide-react';
import {
  MARKETING_LIFECYCLE_LABELS,
  MARKETING_TASK_PRIORITY_LABELS,
  MARKETING_TASK_STATUS_LABELS,
  type CcCampaignDto,
  type MarketingCampaignTaskDto,
  type MarketingTaskStatus,
} from '@mos-lab/shared';
import { AppIcon, DataTable, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface TasksTabProps {
  campaigns: CcCampaignDto[];
  onOpenCampaign: (id: number) => void;
}

export function MarketingHubTasksTab({ campaigns, onOpenCampaign }: TasksTabProps) {
  const [loading, setLoading] = useState(false);
  const [tasks, setTasks] = useState<MarketingCampaignTaskDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [campaignId, setCampaignId] = useState<number | undefined>(campaigns[0]?.id);
  const [newTitle, setNewTitle] = useState('');

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.marketingHub.listTasks({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
      });
      setTasks(res.tasks || []);
    } catch {
      message.error('Không thể tải danh sách Tasks.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    if (!campaignId && campaigns.length > 0) setCampaignId(campaigns[0].id);
  }, [campaignId, campaigns]);

  const handleQuickCreate = async () => {
    if (!campaignId || !newTitle.trim()) {
      message.warning('Chọn chiến dịch và nhập tiêu đề task.');
      return;
    }
    await apiClient.marketingHub.createTask({ campaignId, title: newTitle.trim(), priority: 'MEDIUM' });
    setNewTitle('');
    message.success('Đã thêm task chiến dịch.');
    void fetchTasks();
  };

  const columns: ColumnsType<MarketingCampaignTaskDto> = [
    {
      title: 'Chiến dịch',
      dataIndex: 'campaignName',
      key: 'campaignName',
      width: 220,
      render: (val: string, row) => (
        <Button type="link" size="small" className="p-0 font-semibold" onClick={() => onOpenCampaign(row.campaignId)}>
          {val || `#${row.campaignId}`}
        </Button>
      ),
    },
    {
      title: 'Công việc / Milestone',
      dataIndex: 'title',
      key: 'title',
      render: (v: string, row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span>{v}</span>
          {row.isLaunchBlocker ? <StatusTag status="error" label="Blocker" /> : null}
          {row.isMilestone ? <StatusTag status="purple" label="Milestone" /> : null}
        </div>
      ),
    },
    {
      title: 'Ưu tiên',
      dataIndex: 'priority',
      key: 'priority',
      width: 110,
      render: (p: keyof typeof MARKETING_TASK_PRIORITY_LABELS) => (
        <StatusTag status={p === 'URGENT' || p === 'HIGH' ? 'warning' : 'default'} label={MARKETING_TASK_PRIORITY_LABELS[p]} />
      ),
    },
    {
      title: 'Phụ trách',
      dataIndex: 'assigneeName',
      key: 'assigneeName',
      width: 140,
      render: (v: string | null) => v || '—',
    },
    {
      title: 'Hạn',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 110,
      render: (v: string | null) => <span className="tabular-nums">{v || '—'}</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (st: MarketingTaskStatus, row) => (
        <Select<MarketingTaskStatus>
          size="small"
          value={st}
          className="w-36"
          onChange={async (next) => {
            await apiClient.marketingHub.updateTask(row.id, { status: next });
            void fetchTasks();
          }}
          options={Object.entries(MARKETING_TASK_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionCard bodyPadding="12px 16px">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <Select
            className="md:col-span-3"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'Mọi trạng thái Task' },
              ...Object.entries(MARKETING_TASK_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v })),
            ]}
          />
          <Select<number>
            className="md:col-span-4"
            value={campaignId}
            onChange={setCampaignId}
            placeholder="Chọn chiến dịch để giao việc..."
            options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Input
            className="md:col-span-4"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Thêm task triển khai mới..."
          />
          <Button className="md:col-span-1" type="primary" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => void handleQuickCreate()}>
            Thêm
          </Button>
        </div>
      </SectionCard>

      {loading && tasks.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải Tasks..." />
      ) : (
        <DataTable rowKey="id" size="middle" dataSource={tasks} columns={columns} pagination={{ pageSize: 15 }} />
      )}
    </div>
  );
}

interface CalendarItem {
  key: string;
  dateRange: string;
  title: string;
  kind: 'CAMPAIGN' | 'MILESTONE';
  campaignId: number;
  meta: string;
}

export function MarketingHubCalendarTab({ campaigns, onOpenCampaign }: TasksTabProps) {
  const [tasks, setTasks] = useState<MarketingCampaignTaskDto[]>([]);

  useEffect(() => {
    void apiClient.marketingHub.listTasks().then((res) => setTasks(res.tasks || []));
  }, []);

  const items: CalendarItem[] = useMemo(() => {
    const campItems: CalendarItem[] = campaigns.map((c) => ({
      key: `camp-${c.id}`,
      dateRange: `${c.startDate || '...'} → ${c.endDate || '...'}`,
      title: c.name,
      kind: 'CAMPAIGN',
      campaignId: c.id,
      meta: `${MARKETING_LIFECYCLE_LABELS[c.lifecycleStage || 'PLANNING']} · Owner: ${c.ownerName || '—'}`,
    }));
    const taskItems: CalendarItem[] = tasks
      .filter((t) => Boolean(t.dueDate))
      .map((t) => ({
        key: `task-${t.id}`,
        dateRange: t.dueDate || '',
        title: `${t.isMilestone ? '[Milestone] ' : ''}${t.title}`,
        kind: 'MILESTONE',
        campaignId: t.campaignId,
        meta: `${t.campaignName || ''} · ${MARKETING_TASK_STATUS_LABELS[t.status]}`,
      }));
    return [...campItems, ...taskItems].sort((a, b) => a.dateRange.localeCompare(b.dateRange));
  }, [campaigns, tasks]);

  return (
    <SectionCard
      title={
        <div className="flex items-center gap-2">
          <AppIcon icon={Calendar} size="action" className="text-sky-500" />
          <span>Lịch triển khai Chiến dịch & Cột mốc (Real Timeline)</span>
        </div>
      }
    >
      <DataTable
        rowKey="key"
        size="middle"
        dataSource={items}
        pagination={{ pageSize: 15 }}
        columns={[
          {
            title: 'Thời gian / Hạn',
            dataIndex: 'dateRange',
            key: 'dateRange',
            width: 210,
            render: (v: string) => <span className="tabular-nums font-semibold">{v}</span>,
          },
          {
            title: 'Phân loại',
            dataIndex: 'kind',
            key: 'kind',
            width: 120,
            render: (k: 'CAMPAIGN' | 'MILESTONE') => (
              <StatusTag status={k === 'CAMPAIGN' ? 'processing' : 'purple'} label={k === 'CAMPAIGN' ? 'Chiến dịch' : 'Cột mốc'} />
            ),
          },
          {
            title: 'Nội dung',
            dataIndex: 'title',
            key: 'title',
            render: (v: string, r) => (
              <Button type="link" size="small" className="p-0 font-semibold" onClick={() => onOpenCampaign(r.campaignId)}>
                {v}
              </Button>
            ),
          },
          { title: 'Trạng thái / Chi tiết', dataIndex: 'meta', key: 'meta' },
        ]}
      />
    </SectionCard>
  );
}
