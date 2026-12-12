'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Popconfirm, Select, Space, Tabs, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BarChart3,
  Calendar,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FolderKanban,
  Handshake,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CC_CAMPAIGN_TYPE_LABELS,
  MARKETING_HEALTH_LABELS,
  MARKETING_LIFECYCLE_LABELS,
  type CcCampaignDto,
  type CcCampaignReportResponse,
  type CcCampaignType,
  type MarketingHubOverviewResponse,
} from '@mos-lab/shared';
import {
  AppIcon,
  CollapsibleSearchField,
  DataTable,
  SectionCard,
  StatePanel,
  StatusTag,
} from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { useMaiAgentActions } from '~/context/MaiAgentContext';
import { formatCompactVND } from '~/lib/format-utils';
import { CcCampaignLogDrawer } from '../cc/components/cc-campaign-tab/CcCampaignLogDrawer';
import { CcCampaignPlanDrawer } from '../cc/components/cc-campaign-tab/CcCampaignPlanDrawer';
import { CcCampaignReportView } from '../cc/components/cc-campaign-tab/CcCampaignReportView';
import { MarketingCampaignDetailDrawer } from './components/MarketingCampaignDetailDrawer';
import { MarketingHubAssetsTab, MarketingHubBudgetTab } from './components/MarketingHubAssetsAndBudgetTabs';
import { MarketingHubOverviewTab } from './components/MarketingHubOverviewTab';
import { MarketingHubPartnersTab } from './components/MarketingHubPartnersTab';
import { MarketingHubCalendarTab, MarketingHubTasksTab } from './components/MarketingHubTasksAndCalendarTabs';

export default function MarketingHubPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  const [overview, setOverview] = useState<MarketingHubOverviewResponse | null>(null);
  const [campaigns, setCampaigns] = useState<CcCampaignDto[]>([]);
  const [report, setReport] = useState<CcCampaignReportResponse | null>(null);

  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [lifecycleFilter, setLifecycleFilter] = useState<string>('ALL');
  const [healthFilter, setHealthFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [planInitialType, setPlanInitialType] = useState<CcCampaignType>('COUNTER_GIFT_MATRIX');
  const [editingCampaign, setEditingCampaign] = useState<CcCampaignDto | null>(null);

  const [detailCampaignId, setDetailCampaignId] = useState<number | null>(null);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);

  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [loggingCampaign, setLoggingCampaign] = useState<CcCampaignDto | null>(null);
  const { setMaiActiveContext } = useMaiAgentActions();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewRes, listRes, reportRes] = await Promise.all([
        apiClient.marketingHub.getOverview(),
        apiClient.ccCampaigns.list({
          type: typeFilter === 'ALL' ? undefined : typeFilter,
          lifecycleStage: lifecycleFilter === 'ALL' ? undefined : lifecycleFilter,
          healthStatus: healthFilter === 'ALL' ? undefined : healthFilter,
        }),
        apiClient.ccCampaigns.getReport(),
      ]);
      setOverview(overviewRes);
      setCampaigns(listRes.campaigns || []);
      setReport(reportRes);
      setForbidden(false);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 403) {
        setForbidden(true);
      } else {
        message.error('Không thể tải dữ liệu Marketing & Sales Hub.');
      }
    } finally {
      setLoading(false);
    }
  }, [typeFilter, lifecycleFilter, healthFilter]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    setMaiActiveContext({
      module: 'marketing-hub',
      moduleLabel: 'Marketing & Sales Hub',
      activeTab,
      filters: { typeFilter, lifecycleFilter, healthFilter, search },
    });
  }, [setMaiActiveContext, activeTab, typeFilter, lifecycleFilter, healthFilter, search]);

  useEffect(() => {
    const handleRefresh = () => {
      void fetchAll();
    };
    const handleNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string; campaignId?: number }>).detail;
      if (detail?.tab) setActiveTab(detail.tab);
      if (detail?.campaignId) {
        setDetailCampaignId(detail.campaignId);
        setDetailDrawerOpen(true);
      }
    };
    window.addEventListener('mos-marketing-hub:refresh', handleRefresh);
    window.addEventListener('mos-marketing-hub:navigate', handleNavigate);
    return () => {
      window.removeEventListener('mos-marketing-hub:refresh', handleRefresh);
      window.removeEventListener('mos-marketing-hub:navigate', handleNavigate);
    };
  }, [fetchAll]);

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.partnerName || '').toLowerCase().includes(q) ||
        (c.ownerName || '').toLowerCase().includes(q)
    );
  }, [campaigns, search]);

  const openCampaignDetail = (id: number) => {
    setDetailCampaignId(id);
    setDetailDrawerOpen(true);
  };

  const handleOpenCreate = (type: CcCampaignType) => {
    setEditingCampaign(null);
    setPlanInitialType(type);
    setPlanDrawerOpen(true);
  };

  const handleOpenEdit = (c: CcCampaignDto) => {
    setEditingCampaign(c);
    setPlanInitialType(c.campaignType);
    setPlanDrawerOpen(true);
  };

  const handleClone = async (id: number) => {
    await apiClient.ccCampaigns.clone(id);
    message.success('Đã nhân bản chiến dịch.');
    void fetchAll();
  };

  const handleDelete = async (id: number) => {
    await apiClient.ccCampaigns.remove(id);
    message.success('Đã xóa chiến dịch.');
    void fetchAll();
  };

  const handleDeleteLog = async (logId: number) => {
    await apiClient.ccCampaigns.deleteLog(logId);
    message.success('Đã xóa bản ghi phát sinh.');
    void fetchAll();
  };

  const campaignColumns: ColumnsType<CcCampaignDto> = [
    {
      title: 'Chiến dịch',
      dataIndex: 'name',
      key: 'name',
      render: (val: string, row) => (
        <div>
          <Button type="link" size="small" className="p-0 font-bold text-left" onClick={() => openCampaignDetail(row.id)}>
            {val}
          </Button>
          <div className="text-xs text-slate-500">
            {row.code} · {CC_CAMPAIGN_TYPE_LABELS[row.campaignType]} {row.partnerName ? `· ${row.partnerName}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Owner & Timeline',
      key: 'owner',
      width: 190,
      render: (_, row) => (
        <div className="text-xs">
          <div className="font-medium">{row.ownerName || '—'}</div>
          <div className="text-slate-500 tabular-nums">
            {row.startDate || '...'} → {row.endDate || '...'}
          </div>
        </div>
      ),
    },
    {
      title: 'Lifecycle / Health',
      key: 'lifecycle',
      width: 220,
      render: (_, row) => (
        <div className="flex flex-wrap gap-1">
          <StatusTag
            status={row.lifecycleStage === 'LIVE' ? 'success' : 'processing'}
            label={MARKETING_LIFECYCLE_LABELS[row.lifecycleStage || 'PLANNING']}
          />
          <StatusTag
            status={row.healthStatus === 'BLOCKED' ? 'error' : row.healthStatus === 'AT_RISK' ? 'warning' : 'success'}
            label={MARKETING_HEALTH_LABELS[row.healthStatus || 'ON_TRACK']}
          />
        </div>
      ),
    },
    {
      title: 'Thực đạt / Target',
      key: 'revenue',
      align: 'right',
      width: 170,
      render: (_, row) => (
        <div className="text-xs tabular-nums">
          <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatCompactVND(row.metrics.totalRevenue)}</div>
          <div className="text-slate-500">
            Target: {formatCompactVND(row.metrics.targetRevenue)} ({row.metrics.targetCompletionPct}%)
          </div>
        </div>
      ),
    },
    {
      title: 'Ngân sách / Tasks',
      key: 'ops',
      width: 150,
      render: (_, row) => (
        <div className="text-xs tabular-nums">
          <div>Chi: {formatCompactVND(row.budgetSpent || 0)}</div>
          <div className="text-slate-500">
            Tasks: {row.taskStats?.done ?? 0}/{row.taskStats?.total ?? 0} · v{row.policyVersion || 1}
          </div>
        </div>
      ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 240,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" icon={<AppIcon icon={Eye} size="disclosure" />} onClick={() => openCampaignDetail(row.id)}>
            Chi tiết
          </Button>
          <Button size="small" icon={<AppIcon icon={Edit3} size="disclosure" />} onClick={() => handleOpenEdit(row)} />
          <Button size="small" icon={<AppIcon icon={Copy} size="disclosure" />} onClick={() => void handleClone(row.id)} />
          <Popconfirm title="Xóa chiến dịch này?" onConfirm={() => void handleDelete(row.id)}>
            <Button size="small" danger icon={<AppIcon icon={Trash2} size="disclosure" />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  if (forbidden) {
    return (
      <div className="p-6">
        <StatePanel
          kind="error"
          title="Không có quyền truy cập Marketing & Sales Hub"
          description="Module Marketing & Sales Hub V1.1 hiện khóa mặc định chỉ dành cho Admin / Super Admin."
        />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <AppIcon icon={Megaphone} size="lg" className="text-amber-500" />
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 m-0">
              Marketing & Sales Hub (V1.1)
            </h1>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Quản trị Chiến dịch, Đối tác, Công việc, Lịch triển khai, Thư viện Tài liệu, Ngân sách & Báo cáo thực thi
            </div>
          </div>
        </div>
        <Space wrap>
          <Link href="/dashboard/cc?tab=campaign">
            <Button icon={<AppIcon icon={ExternalLink} size="disclosure" />}>Thực thi tại Quầy CC</Button>
          </Link>
          <Button icon={<AppIcon icon={RefreshCw} size="disclosure" />} loading={loading} onClick={() => void fetchAll()}>
            Làm mới
          </Button>
          <Button icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => handleOpenCreate('PARTNER_OUTREACH')}>
            Tạo Plan Đối tác
          </Button>
          <Button type="primary" icon={<AppIcon icon={Plus} size="disclosure" />} onClick={() => handleOpenCreate('COUNTER_GIFT_MATRIX')}>
            Tạo Chiến dịch Mới
          </Button>
        </Space>
      </div>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'overview',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={LayoutDashboard} size="disclosure" /> Overview
              </span>
            ),
            children: (
              <MarketingHubOverviewTab
                overview={overview}
                loading={loading}
                onOpenCampaign={openCampaignDetail}
                onSwitchTab={setActiveTab}
              />
            ),
          },
          {
            key: 'campaigns',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={FolderKanban} size="disclosure" /> Campaigns ({campaigns.length})
              </span>
            ),
            children: (
              <div className="flex flex-col gap-4">
                <SectionCard bodyPadding="12px 16px">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={typeFilter}
                      onChange={setTypeFilter}
                      className="w-52"
                      options={[
                        { value: 'ALL', label: 'Mọi template chiến dịch' },
                        ...Object.entries(CC_CAMPAIGN_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v })),
                      ]}
                    />
                    <Select
                      value={lifecycleFilter}
                      onChange={setLifecycleFilter}
                      className="w-48"
                      options={[
                        { value: 'ALL', label: 'Mọi giai đoạn Lifecycle' },
                        ...Object.entries(MARKETING_LIFECYCLE_LABELS).map(([k, v]) => ({ value: k, label: v })),
                      ]}
                    />
                    <Select
                      value={healthFilter}
                      onChange={setHealthFilter}
                      className="w-40"
                      options={[
                        { value: 'ALL', label: 'Mọi sức khỏe' },
                        ...Object.entries(MARKETING_HEALTH_LABELS).map(([k, v]) => ({ value: k, label: v })),
                      ]}
                    />
                    <CollapsibleSearchField
                      placeholder="Tìm tên, mã, owner, đối tác..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      allowClear
                      behavior="filter"
                      expandedWidth={240}
                    />
                  </div>
                </SectionCard>
                <DataTable
                  rowKey="id"
                  size="middle"
                  dataSource={filteredCampaigns}
                  columns={campaignColumns}
                  loading={loading}
                  pagination={{ pageSize: 12 }}
                />
              </div>
            ),
          },
          {
            key: 'partnerships',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Handshake} size="disclosure" /> Partnerships
              </span>
            ),
            children: <MarketingHubPartnersTab />,
          },
          {
            key: 'tasks',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={ListTodo} size="disclosure" /> Tasks
              </span>
            ),
            children: <MarketingHubTasksTab campaigns={campaigns} onOpenCampaign={openCampaignDetail} />,
          },
          {
            key: 'calendar',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Calendar} size="disclosure" /> Calendar
              </span>
            ),
            children: <MarketingHubCalendarTab campaigns={campaigns} onOpenCampaign={openCampaignDetail} />,
          },
          {
            key: 'assets',
            label: 'Asset Library',
            children: <MarketingHubAssetsTab campaigns={campaigns} />,
          },
          {
            key: 'budget',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={Wallet} size="disclosure" /> Budget
              </span>
            ),
            children: <MarketingHubBudgetTab campaigns={campaigns} />,
          },
          {
            key: 'analytics',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <AppIcon icon={BarChart3} size="disclosure" /> Analytics
              </span>
            ),
            children: <CcCampaignReportView report={report} loading={loading} onDeleteLog={handleDeleteLog} />,
          },
        ]}
      />

      <CcCampaignPlanDrawer
        open={planDrawerOpen}
        editingCampaign={editingCampaign}
        initialType={planInitialType}
        onClose={() => setPlanDrawerOpen(false)}
        onSaved={() => void fetchAll()}
      />

      <CcCampaignLogDrawer
        open={logDrawerOpen}
        campaign={loggingCampaign}
        onClose={() => setLogDrawerOpen(false)}
        onSaved={() => void fetchAll()}
      />

      <MarketingCampaignDetailDrawer
        open={detailDrawerOpen}
        campaignId={detailCampaignId}
        onClose={() => setDetailDrawerOpen(false)}
        onChanged={() => void fetchAll()}
        onOpenEdit={(c) => {
          setDetailDrawerOpen(false);
          handleOpenEdit(c);
        }}
        onOpenLog={(c) => {
          setDetailDrawerOpen(false);
          setLoggingCampaign(c);
          setLogDrawerOpen(true);
        }}
      />
    </div>
  );
}
