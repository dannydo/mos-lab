'use client';

import React, { useEffect, useState } from 'react';
import { Button, Checkbox, DatePicker, Input, InputNumber, Popconfirm, Select, Space, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { CheckCircle2, ExternalLink, Plus, Trash2 } from 'lucide-react';
import {
  MARKETING_ASSET_APPROVAL_LABELS,
  MARKETING_ASSET_TYPE_LABELS,
  MARKETING_BUDGET_CATEGORY_LABELS,
  MARKETING_TASK_PRIORITY_LABELS,
  MARKETING_TASK_STATUS_LABELS,
  type MarketingAssetApprovalStatus,
  type MarketingAssetType,
  type MarketingBudgetCategory,
  type MarketingCampaignActivityDto,
  type MarketingCampaignAssetDto,
  type MarketingCampaignBudgetItemDto,
  type MarketingCampaignDetailDto,
  type MarketingCampaignTaskDto,
  type MarketingTaskPriority,
  type MarketingTaskStatus,
} from '@mos-lab/shared';
import { AppIcon, DataTable, StatePanel, StatusTag } from '~/components/ui';
import { useMaiAgentActions } from '~/context/MaiAgentContext';
import { apiClient } from '~/lib/api-client';
import { formatCompactVND } from '~/lib/format-utils';

interface OpsTabProps {
  detail: MarketingCampaignDetailDto;
  onRefresh: () => void;
}

export function CampaignTasksTab({ detail, onRefresh }: OpsTabProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<MarketingTaskPriority>('MEDIUM');
  const [assigneeName, setAssigneeName] = useState(detail.campaign.ownerName || '');
  const [dueDate, setDueDate] = useState<dayjs.Dayjs | null>(null);
  const [isBlocker, setIsBlocker] = useState(false);
  const [saving, setSaving] = useState(false);
  const { setMaiActiveContext } = useMaiAgentActions();

  useEffect(() => {
    setMaiActiveContext({
      activeDrawerTab: 'tasks',
      workspaceSnapshot: {
        tasksCount: detail.tasks.length,
        openBlockersCount: detail.tasks.filter((t) => t.isLaunchBlocker && t.status !== 'DONE').length,
      },
    });
  }, [detail.tasks, setMaiActiveContext]);

  const handleAdd = async () => {
    if (!title.trim()) {
      message.warning('Nhập tiêu đề công việc.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.marketingHub.createTask({
        campaignId: detail.campaign.id,
        title: title.trim(),
        priority,
        assigneeName: assigneeName.trim() || undefined,
        dueDate: dueDate ? dueDate.format('YYYY-MM-DD') : undefined,
        isLaunchBlocker: isBlocker,
      });
      setTitle('');
      setIsBlocker(false);
      message.success('Đã thêm công việc chiến dịch.');
      onRefresh();
    } catch {
      message.error('Không thể thêm công việc.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<MarketingCampaignTaskDto> = [
    {
      title: 'Công việc / Deliverable',
      dataIndex: 'title',
      key: 'title',
      render: (val: string, row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-slate-900 dark:text-slate-100">{val}</span>
          {row.isLaunchBlocker ? <StatusTag status="error" label="Chặn Launch" /> : null}
          {row.isMilestone ? <StatusTag status="purple" label="Milestone" /> : null}
        </div>
      ),
    },
    {
      title: 'Phụ trách',
      dataIndex: 'assigneeName',
      key: 'assigneeName',
      width: 140,
      render: (val: string | null) => val || '—',
    },
    {
      title: 'Hạn',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 110,
      render: (val: string | null) => <span className="tabular-nums">{val || '—'}</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (status: MarketingTaskStatus, row) => (
        <Select<MarketingTaskStatus>
          size="small"
          value={status}
          className="w-36"
          onChange={async (next) => {
            await apiClient.marketingHub.updateTask(row.id, { status: next });
            onRefresh();
          }}
          options={Object.entries(MARKETING_TASK_STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 60,
      render: (_, row) => (
        <Popconfirm
          title="Xóa task này?"
          onConfirm={async () => {
            await apiClient.marketingHub.deleteTask(row.id);
            onRefresh();
          }}
        >
          <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3 bg-slate-50/60 dark:bg-white/[0.02]">
        <Input
          className="md:col-span-4"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Thiết kế poster tại quầy + brief CC..."
        />
        <Input
          className="md:col-span-2"
          value={assigneeName}
          onChange={(e) => setAssigneeName(e.target.value)}
          placeholder="Người phụ trách"
        />
        <Select<MarketingTaskPriority>
          className="md:col-span-2"
          value={priority}
          onChange={setPriority}
          options={Object.entries(MARKETING_TASK_PRIORITY_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
        <DatePicker className="md:col-span-2" value={dueDate} onChange={setDueDate} placeholder="Hạn" />
        <div className="md:col-span-2 flex items-center justify-between gap-2">
          <Checkbox checked={isBlocker} onChange={(e) => setIsBlocker(e.target.checked)}>
            <span className="text-xs">Blocker</span>
          </Checkbox>
          <Button type="primary" loading={saving} icon={<AppIcon icon={Plus} size="disclosure" />} onClick={handleAdd}>
            Thêm
          </Button>
        </div>
      </div>

      <DataTable
        rowKey="id"
        size="small"
        dataSource={detail.tasks}
        columns={columns}
        pagination={{ pageSize: 8 }}
      />
    </div>
  );
}

export function CampaignAssetsTab({ detail, onRefresh }: OpsTabProps) {
  const [title, setTitle] = useState('');
  const [assetType, setAssetType] = useState<MarketingAssetType>('POSTER');
  const [assetUrl, setAssetUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!title.trim() || !assetUrl.trim()) {
      message.warning('Nhập tên tài liệu và đường dẫn / URL.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.marketingHub.createAsset({
        campaignId: detail.campaign.id,
        partnerId: detail.campaign.partnerId ?? null,
        title: title.trim(),
        assetType,
        assetUrl: assetUrl.trim(),
      });
      setTitle('');
      setAssetUrl('');
      message.success('Đã thêm tài liệu chiến dịch.');
      onRefresh();
    } catch {
      message.error('Không thể thêm tài liệu.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<MarketingCampaignAssetDto> = [
    {
      title: 'Tài liệu / Poster',
      dataIndex: 'title',
      key: 'title',
      render: (val: string, row) => (
        <div className="flex flex-col">
          <span className="font-semibold text-slate-900 dark:text-slate-100">{val}</span>
          <a
            href={row.assetUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-sky-600 dark:text-sky-400 inline-flex items-center gap-1"
          >
            <AppIcon icon={ExternalLink} size="disclosure" /> Mở link / file
          </a>
        </div>
      ),
    },
    {
      title: 'Loại',
      dataIndex: 'assetType',
      key: 'assetType',
      width: 150,
      render: (t: MarketingAssetType) => <StatusTag status="default" label={MARKETING_ASSET_TYPE_LABELS[t]} />,
    },
    {
      title: 'Duyệt nội dung',
      dataIndex: 'approvalStatus',
      key: 'approvalStatus',
      width: 150,
      render: (status: MarketingAssetApprovalStatus, row) => (
        <Select<MarketingAssetApprovalStatus>
          size="small"
          value={status}
          className="w-36"
          onChange={async (next) => {
            await apiClient.marketingHub.updateAssetApproval(row.id, next);
            onRefresh();
          }}
          options={Object.entries(MARKETING_ASSET_APPROVAL_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 60,
      render: (_, row) => (
        <Popconfirm
          title="Xóa tài liệu?"
          onConfirm={async () => {
            await apiClient.marketingHub.deleteAsset(row.id);
            onRefresh();
          }}
        >
          <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3 bg-slate-50/60 dark:bg-white/[0.02]">
        <Input
          className="md:col-span-4"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Poster standee quầy A3 / Link Canva"
        />
        <Select<MarketingAssetType>
          className="md:col-span-3"
          value={assetType}
          onChange={setAssetType}
          options={Object.entries(MARKETING_ASSET_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
        <Input
          className="md:col-span-4"
          value={assetUrl}
          onChange={(e) => setAssetUrl(e.target.value)}
          placeholder="https://... hoặc /api/cc/campaigns/posters/..."
        />
        <Button className="md:col-span-1" type="primary" loading={saving} icon={<AppIcon icon={Plus} size="disclosure" />} onClick={handleAdd} />
      </div>

      <DataTable rowKey="id" size="small" dataSource={detail.assets} columns={columns} pagination={{ pageSize: 8 }} />
    </div>
  );
}

export function CampaignBudgetTab({ detail, onRefresh }: OpsTabProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MarketingBudgetCategory>('GIFT_COST');
  const [plannedAmount, setPlannedAmount] = useState<number>(0);
  const [actualAmount, setActualAmount] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!title.trim()) {
      message.warning('Nhập tên khoản chi ngân sách.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.marketingHub.createBudgetItem({
        campaignId: detail.campaign.id,
        category,
        title: title.trim(),
        plannedAmount,
        actualAmount,
      });
      setTitle('');
      setPlannedAmount(0);
      setActualAmount(0);
      message.success('Đã lưu khoản chi ngân sách.');
      onRefresh();
    } catch {
      message.error('Không thể thêm khoản chi.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<MarketingCampaignBudgetItemDto> = [
    {
      title: 'Khoản mục',
      dataIndex: 'title',
      key: 'title',
      render: (val: string, row) => (
        <div>
          <div className="font-semibold">{val}</div>
          <div className="text-xs text-slate-500">{MARKETING_BUDGET_CATEGORY_LABELS[row.category]}</div>
        </div>
      ),
    },
    {
      title: 'Dự toán',
      dataIndex: 'plannedAmount',
      key: 'plannedAmount',
      align: 'right',
      render: (v: number) => <span className="tabular-nums">{formatCompactVND(v)}</span>,
    },
    {
      title: 'Thực chi',
      dataIndex: 'actualAmount',
      key: 'actualAmount',
      align: 'right',
      render: (v: number) => <span className="tabular-nums font-bold text-amber-600 dark:text-amber-400">{formatCompactVND(v)}</span>,
    },
    {
      title: '',
      key: 'actions',
      width: 60,
      render: (_, row) => (
        <Popconfirm
          title="Xóa khoản chi?"
          onConfirm={async () => {
            await apiClient.marketingHub.deleteBudgetItem(row.id);
            onRefresh();
          }}
        >
          <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 rounded-xl border border-slate-200 dark:border-white/10 p-3 bg-slate-50/60 dark:bg-white/[0.02]">
        <Input
          className="md:col-span-4"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: In Gift Card Thương Gia & Hạng Nhất"
        />
        <Select<MarketingBudgetCategory>
          className="md:col-span-3"
          value={category}
          onChange={setCategory}
          options={Object.entries(MARKETING_BUDGET_CATEGORY_LABELS).map(([k, v]) => ({ value: k, label: v }))}
        />
        <InputNumber
          className="md:col-span-2 w-full"
          value={plannedAmount}
          min={0}
          placeholder="Dự toán"
          onChange={(v) => setPlannedAmount(Number(v || 0))}
        />
        <InputNumber
          className="md:col-span-2 w-full"
          value={actualAmount}
          min={0}
          placeholder="Thực chi"
          onChange={(v) => setActualAmount(Number(v || 0))}
        />
        <Button className="md:col-span-1" type="primary" loading={saving} icon={<AppIcon icon={Plus} size="disclosure" />} onClick={handleAdd} />
      </div>

      <DataTable rowKey="id" size="small" dataSource={detail.budgetItems} columns={columns} pagination={{ pageSize: 8 }} />
    </div>
  );
}

export function CampaignActivityTab({ activities }: { activities: MarketingCampaignActivityDto[] }) {
  if (activities.length === 0) {
    return <StatePanel kind="empty" title="Chưa có nhật ký hoạt động" />;
  }
  return (
    <div className="flex flex-col gap-2">
      {activities.map((item) => (
        <div
          key={item.id}
          className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 dark:border-white/10 px-3 py-2 text-xs"
        >
          <div className="flex items-start gap-2">
            <AppIcon icon={CheckCircle2} size="disclosure" className="text-emerald-500 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">{item.detail}</div>
              <div className="text-slate-500 dark:text-slate-400">
                {item.actorName || 'System'} · {item.action} · Policy v{item.policyVersion}
              </div>
            </div>
          </div>
          <span className="tabular-nums text-slate-400 shrink-0">
            {dayjs(item.createdAt).format('DD/MM HH:mm')}
          </span>
        </div>
      ))}
    </div>
  );
}
