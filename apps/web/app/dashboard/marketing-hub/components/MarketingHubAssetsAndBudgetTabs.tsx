'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Input, InputNumber, Popconfirm, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import {
  MARKETING_ASSET_APPROVAL_LABELS,
  MARKETING_ASSET_TYPE_LABELS,
  MARKETING_BUDGET_CATEGORY_LABELS,
  type CcCampaignDto,
  type MarketingAssetApprovalStatus,
  type MarketingAssetType,
  type MarketingBudgetCategory,
  type MarketingCampaignAssetDto,
  type MarketingCampaignBudgetItemDto,
} from '@mos-lab/shared';
import { AppIcon, DataTable, SectionCard, StatCard, StatePanel, StatusTag } from '~/components/ui';
import { useMaiAgentActions } from '~/context/MaiAgentContext';
import { apiClient } from '~/lib/api-client';
import { formatCompactVND } from '~/lib/format-utils';

interface HubResourcesProps {
  campaigns: CcCampaignDto[];
}

export function MarketingHubAssetsTab({ campaigns }: HubResourcesProps) {
  const [loading, setLoading] = useState(false);
  const [assets, setAssets] = useState<MarketingCampaignAssetDto[]>([]);
  const [campaignId, setCampaignId] = useState<number | undefined>(campaigns[0]?.id);
  const [title, setTitle] = useState('');
  const [assetType, setAssetType] = useState<MarketingAssetType>('POSTER');
  const [assetUrl, setAssetUrl] = useState('');
  const { setMaiActiveContext } = useMaiAgentActions();

  useEffect(() => {
    setMaiActiveContext({
      module: 'marketing-hub',
      activeTab: 'assets',
      workspaceSnapshot: {
        assetsCount: assets.length,
        approvedAssetsCount: assets.filter((a) => a.approvalStatus === 'APPROVED').length,
      },
    });
  }, [assets, setMaiActiveContext]);

  const fetchAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.marketingHub.listAssets();
      setAssets(res.assets || []);
    } catch {
      message.error('Không thể tải Asset Library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAssets();
  }, [fetchAssets]);

  const handleAdd = async () => {
    if (!title.trim() || !assetUrl.trim()) {
      message.warning('Nhập tên tài liệu và URL/File.');
      return;
    }
    await apiClient.marketingHub.createAsset({
      campaignId: campaignId ?? null,
      title: title.trim(),
      assetType,
      assetUrl: assetUrl.trim(),
    });
    setTitle('');
    setAssetUrl('');
    message.success('Đã thêm tài liệu vào Asset Library.');
    void fetchAssets();
  };

  const columns: ColumnsType<MarketingCampaignAssetDto> = [
    {
      title: 'Tài liệu',
      dataIndex: 'title',
      key: 'title',
      render: (v: string, row) => (
        <div>
          <div className="font-semibold text-slate-900 dark:text-slate-100">{v}</div>
          <a href={row.assetUrl} target="_blank" rel="noreferrer" className="text-xs text-sky-600 dark:text-sky-400 inline-flex items-center gap-1">
            <AppIcon icon={ExternalLink} size="disclosure" /> Mở tài liệu
          </a>
        </div>
      ),
    },
    {
      title: 'Chiến dịch / Đối tác',
      key: 'owner',
      render: (_, row) => <span className="text-xs">{row.campaignName || row.partnerName || 'Dùng chung'}</span>,
    },
    {
      title: 'Loại',
      dataIndex: 'assetType',
      key: 'assetType',
      width: 150,
      render: (t: MarketingAssetType) => <StatusTag status="default" label={MARKETING_ASSET_TYPE_LABELS[t]} />,
    },
    {
      title: 'Trạng thái duyệt',
      dataIndex: 'approvalStatus',
      key: 'approvalStatus',
      width: 150,
      render: (st: MarketingAssetApprovalStatus, row) => (
        <Select<MarketingAssetApprovalStatus>
          size="small"
          value={st}
          className="w-36"
          onChange={async (next) => {
            await apiClient.marketingHub.updateAssetApproval(row.id, next);
            void fetchAssets();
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
            void fetchAssets();
          }}
        >
          <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionCard bodyPadding="12px 16px">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <Select<number>
            allowClear
            className="md:col-span-3"
            value={campaignId}
            onChange={setCampaignId}
            placeholder="Gắn với chiến dịch..."
            options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Select<MarketingAssetType>
            className="md:col-span-2"
            value={assetType}
            onChange={setAssetType}
            options={Object.entries(MARKETING_ASSET_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v }))}
          />
          <Input className="md:col-span-3" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên tài liệu / Poster..." />
          <Input className="md:col-span-3" value={assetUrl} onChange={(e) => setAssetUrl(e.target.value)} placeholder="https://..." />
          <Button className="md:col-span-1" type="primary" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => void handleAdd()}>
            Thêm
          </Button>
        </div>
      </SectionCard>

      {loading && assets.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải Asset Library..." />
      ) : (
        <DataTable rowKey="id" size="middle" dataSource={assets} columns={columns} pagination={{ pageSize: 12 }} />
      )}
    </div>
  );
}

export function MarketingHubBudgetTab({ campaigns }: HubResourcesProps) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<MarketingCampaignBudgetItemDto[]>([]);
  const [campaignId, setCampaignId] = useState<number | undefined>(campaigns[0]?.id);
  const [category, setCategory] = useState<MarketingBudgetCategory>('GIFT_COST');
  const [title, setTitle] = useState('');
  const [plannedAmount, setPlannedAmount] = useState<number>(0);
  const [actualAmount, setActualAmount] = useState<number>(0);
  const { setMaiActiveContext } = useMaiAgentActions();

  useEffect(() => {
    const planned = items.reduce((s, i) => s + i.plannedAmount, 0);
    const actual = items.reduce((s, i) => s + i.actualAmount, 0);
    setMaiActiveContext({
      module: 'marketing-hub',
      activeTab: 'budget',
      workspaceSnapshot: {
        budgetItemsCount: items.length,
        budgetPlanned: planned,
        budgetActual: actual,
      },
    });
  }, [items, setMaiActiveContext]);

  const fetchBudget = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.marketingHub.listBudgetItems();
      setItems(res.budgetItems || []);
    } catch {
      message.error('Không thể tải dữ liệu ngân sách.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBudget();
  }, [fetchBudget]);

  useEffect(() => {
    const handleRefresh = () => {
      void fetchBudget();
    };
    window.addEventListener('mos-marketing-hub:refresh', handleRefresh);
    return () => window.removeEventListener('mos-marketing-hub:refresh', handleRefresh);
  }, [fetchBudget]);

  useEffect(() => {
    if (!campaignId && campaigns.length > 0) setCampaignId(campaigns[0].id);
  }, [campaignId, campaigns]);

  const handleAdd = async () => {
    if (!campaignId || !title.trim()) {
      message.warning('Chọn chiến dịch và nhập khoản chi.');
      return;
    }
    await apiClient.marketingHub.createBudgetItem({
      campaignId,
      category,
      title: title.trim(),
      plannedAmount,
      actualAmount,
    });
    setTitle('');
    setPlannedAmount(0);
    setActualAmount(0);
    message.success('Đã ghi nhận khoản chi ngân sách.');
    void fetchBudget();
  };

  const totalPlanned = items.reduce((s, i) => s + i.plannedAmount, 0);
  const totalActual = items.reduce((s, i) => s + i.actualAmount, 0);
  const totalRev = campaigns.reduce((s, c) => s + c.metrics.totalRevenue, 0);

  const columns: ColumnsType<MarketingCampaignBudgetItemDto> = [
    { title: 'Chiến dịch', dataIndex: 'campaignName', key: 'campaignName', width: 220 },
    {
      title: 'Khoản mục',
      dataIndex: 'title',
      key: 'title',
      render: (v: string, row) => (
        <div>
          <div className="font-semibold">{v}</div>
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
            void fetchBudget();
          }}
        >
          <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <StatCard title="Tổng dự toán (Line Items)" value={formatCompactVND(totalPlanned)} />
        <StatCard title="Tổng thực chi" value={formatCompactVND(totalActual)} />
        <StatCard
          title="Doanh thu chiến dịch / Thực chi"
          value={formatCompactVND(totalRev)}
          subValue={totalActual > 0 ? `ROAS ~ ${(totalRev / totalActual).toFixed(1)}x` : 'Chưa ghi nhận chi phí'}
        />
      </div>

      <SectionCard bodyPadding="12px 16px">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
          <Select<number>
            className="md:col-span-3"
            value={campaignId}
            onChange={setCampaignId}
            placeholder="Chọn chiến dịch..."
            options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Select<MarketingBudgetCategory>
            className="md:col-span-2"
            value={category}
            onChange={setCategory}
            options={Object.entries(MARKETING_BUDGET_CATEGORY_LABELS).map(([k, v]) => ({ value: k, label: v }))}
          />
          <Input className="md:col-span-3" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên khoản chi..." />
          <InputNumber className="md:col-span-1 w-full" value={plannedAmount} min={0} onChange={(v) => setPlannedAmount(Number(v || 0))} />
          <InputNumber className="md:col-span-2 w-full" value={actualAmount} min={0} onChange={(v) => setActualAmount(Number(v || 0))} />
          <Button className="md:col-span-1" type="primary" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => void handleAdd()}>
            Thêm
          </Button>
        </div>
      </SectionCard>

      {loading && items.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải bảng ngân sách..." />
      ) : (
        <DataTable rowKey="id" size="middle" dataSource={items} columns={columns} pagination={{ pageSize: 12 }} />
      )}
    </div>
  );
}
