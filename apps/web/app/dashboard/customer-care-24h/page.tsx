'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button, DatePicker, Select, Tabs, message } from 'antd';
import dayjs from 'dayjs';
import {
  AlertTriangle,
  BarChart3,
  Headphones,
  History,
  PhoneCall,
  RefreshCw,
  Repeat,
  Settings,
  Zap,
} from 'lucide-react';
import type {
  CustomerCare24hDashboardResponse,
  CustomerCare24hStaffOption,
  CustomerCare24hStoreOption,
} from '@mos-lab/shared';
import { AppIcon, FeaturePage, StatePanel } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { CareHistoryTab } from './components/CareHistoryTab';
import { DashboardTab } from './components/DashboardTab';
import { FollowUpTab } from './components/FollowUpTab';
import { IssuesTab } from './components/IssuesTab';
import { SettingsTab } from './components/SettingsTab';
import { WorkstationTab } from './components/WorkstationTab';

const { RangePicker } = DatePicker;
const VALID_TABS = ['dashboard', 'workstation', 'follow-up', 'issues', 'history', 'settings'] as const;
type Care24hTabKey = (typeof VALID_TABS)[number];

function CustomerCare24hContent() {
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<Care24hTabKey>(() => {
    if (typeof window !== 'undefined') {
      const param = searchParams?.get('tab') as Care24hTabKey | null;
      const saved = localStorage.getItem('customer-care-24h-active-tab') as Care24hTabKey | null;
      const candidate = param || saved;
      if (candidate && (VALID_TABS as readonly string[]).includes(candidate)) {
        return candidate;
      }
    }
    return 'dashboard';
  });

  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>(() => [dayjs().subtract(29, 'day'), dayjs()]);
  const [storeId, setStoreId] = useState<number | 'ALL'>('ALL');
  const [dashboard, setDashboard] = useState<CustomerCare24hDashboardResponse | null>(null);
  const [stores, setStores] = useState<CustomerCare24hStoreOption[]>([]);
  const [staffs, setStaffs] = useState<CustomerCare24hStaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const dateFrom = dateRange[0].format('YYYY-MM-DD');
  const dateTo = dateRange[1].format('YYYY-MM-DD');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('customer-care-24h-active-tab', activeTab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', activeTab);
    window.history.replaceState(null, '', url.pathname + url.search);
  }, [activeTab]);

  const loadMeta = useCallback(async () => {
    try {
      const meta = await apiClient.customerCare24h.getMeta();
      setStores(meta.stores);
      setStaffs(meta.staffs);
    } catch {
      // Non-blocking fallback: dashboard also returns stores list
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.customerCare24h.getDashboard({ dateFrom, dateTo, storeId });
      setDashboard(res);
      if (res.stores.length > 0) setStores(res.stores);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải dữ liệu Customer Care 24h');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, storeId]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshSignal]);

  const triggerGlobalRefresh = useCallback(() => {
    setRefreshSignal((s) => s + 1);
  }, []);

  const handleManualScan = async () => {
    setScanning(true);
    try {
      const res = await apiClient.customerCare24h.triggerAutomationScan();
      message.success(
        `Đã quét ${res.scannedCompletedOrders} đơn Done ≥ ${res.triggerDelayHours}h: tạo mới ${res.createdTasks} nhiệm vụ, bỏ qua ${res.skippedExisting} đơn đã tồn tại.`
      );
      triggerGlobalRefresh();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Quét đơn Done 24h thất bại');
    } finally {
      setScanning(false);
    }
  };

  const storeOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Tất cả chi nhánh' },
      ...stores.map((s) => ({
        value: s.id,
        label: s.isDisabled ? `${s.name} (Ngưng)` : s.name,
      })),
    ],
    [stores]
  );

  const tabItems = [
    {
      key: 'dashboard',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={BarChart3} size="sm" />
          <span>Dashboard</span>
        </span>
      ),
      children: (
        <DashboardTab
          dashboard={dashboard}
          loading={loading}
          onJumpToWorkstation={() => setActiveTab('workstation')}
          onJumpToSettings={() => setActiveTab('settings')}
        />
      ),
    },
    {
      key: 'workstation',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={PhoneCall} size="sm" />
          <span>Care Workstation</span>
        </span>
      ),
      children: <WorkstationTab storeId={storeId} onWorkstationMutated={triggerGlobalRefresh} />,
    },
    {
      key: 'follow-up',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={Repeat} size="sm" />
          <span>Follow Up</span>
        </span>
      ),
      children: <FollowUpTab refreshSignal={refreshSignal} onMutated={triggerGlobalRefresh} />,
    },
    {
      key: 'issues',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={AlertTriangle} size="sm" />
          <span>Customer Issues</span>
        </span>
      ),
      children: (
        <IssuesTab stores={stores} staffs={staffs} refreshSignal={refreshSignal} onMutated={triggerGlobalRefresh} />
      ),
    },
    {
      key: 'history',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={History} size="sm" />
          <span>Care History</span>
        </span>
      ),
      children: <CareHistoryTab dateFrom={dateFrom} dateTo={dateTo} storeId={storeId} refreshSignal={refreshSignal} />,
    },
    {
      key: 'settings',
      label: (
        <span className="inline-flex items-center gap-1.5">
          <AppIcon icon={Settings} size="sm" />
          <span>Settings</span>
        </span>
      ),
      children: <SettingsTab stores={stores} onSettingsSaved={triggerGlobalRefresh} />,
    },
  ];

  return (
    <FeaturePage
      title="Customer Care 24h"
      subtitle="Nền tảng CSKH tự động 24h sau Done · Kho Data Pool chung · Quản trị 3 tầng Care – Feedback – Resolution"
      icon={<AppIcon icon={Headphones} size="md" className="text-sky-500" />}
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<AppIcon icon={RefreshCw} size="sm" />} onClick={triggerGlobalRefresh} loading={loading}>
            Làm mới
          </Button>
          <Button
            type="primary"
            icon={<AppIcon icon={Zap} size="sm" />}
            loading={scanning}
            onClick={() => void handleManualScan()}
          >
            Quét đơn Done 24h
          </Button>
        </div>
      }
      toolbar={{
        primary: (
          <RangePicker
            allowClear={false}
            format="DD/MM/YYYY"
            value={dateRange}
            onChange={(vals) => {
              if (vals?.[0] && vals?.[1]) {
                setDateRange([vals[0], vals[1]]);
              }
            }}
          />
        ),
        onClearFilters: () => setStoreId('ALL'),
        activeFilterCount: storeId !== 'ALL' ? 1 : 0,
        filters: (
          <Select<number | 'ALL'>
            value={storeId}
            onChange={setStoreId}
            options={storeOptions}
            className="min-w-48"
            aria-label="Chi nhánh"
          />
        ),
      }}
    >
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-slate-900/80">
        <Tabs activeKey={activeTab} onChange={(k) => setActiveTab(k as Care24hTabKey)} items={tabItems} size="large" />
      </div>
    </FeaturePage>
  );
}

export default function CustomerCare24hPage() {
  return (
    <Suspense fallback={<StatePanel kind="loading" title="Đang khởi tạo Customer Care 24h..." />}>
      <CustomerCare24hContent />
    </Suspense>
  );
}
