'use client';

import '../../suppress-warnings';
import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Typography, Button, Card, Dropdown, theme, Space, Tabs } from 'antd';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  GiftOutlined,
  DollarOutlined,
  WalletOutlined,
  ClockCircleOutlined,
  BarChartOutlined,
  MoreOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { Settings2, Sparkles, Target } from 'lucide-react';
import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import dynamic from 'next/dynamic';

import { Spin } from 'antd';
import { IconButton, ReportPeriodNavigator } from '../../../components/ui';
import { useMaiAgentActions } from '../../../context/MaiAgentContext';

const BkBookingTab = dynamic(() => import('./components/BkBookingTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkDoneTab = dynamic(() => import('./components/BkDoneTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkTipTab = dynamic(() => import('./components/BkTipTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkRevenueTab = dynamic(() => import('./components/BkRevenueTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkThuNhapTab = dynamic(() => import('./components/BkThuNhapTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkGameTab = dynamic(() => import('./components/BkGameTab'), {
  ssr: false,
  loading: () => (
    <div className="p-8 text-center">
      <Spin />
    </div>
  ),
});
const BkReviewWorkspace = dynamic(
  () => import('../telesale-review/components/BkReviewWorkspace').then((m) => m.BkReviewWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center">
        <Spin />
      </div>
    ),
  }
);

const AllocationHistoryScreen = dynamic(
  () => import('../../../components/allocation/AllocationHistoryScreen').then((m) => m.AllocationHistoryScreen),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center">
        <Spin />
      </div>
    ),
  }
);
const AllocationAuditDashboard = dynamic(
  () => import('../../../components/allocation/AllocationAuditDashboard').then((m) => m.AllocationAuditDashboard),
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-center">
        <Spin />
      </div>
    ),
  }
);

const BkConfigDrawer = dynamic(() => import('./components/BkConfigDrawer'), { ssr: false });

dayjs.extend(isoWeek);

const { Title, Text } = Typography;

export default function BkDashboardPage() {
  const { token } = theme.useToken();
  const router = useRouter();
  const { setMaiActiveContext } = useMaiAgentActions();

  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>('month');
  const [referenceDate, setReferenceDate] = useState<Dayjs>(dayjs());
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf('month'), dayjs().endOf('month')]);
  const [isCustomRange, setIsCustomRange] = useState(false);
  // BK reports are always cross-store; no toolbar filter can silently narrow the data.
  const selectedStore = 'ALL';
  const selectedBooker = 'ALL';

  const [activeTab, setActiveTab] = useState<string>('booking');

  // Restore active tab from URL param or localStorage on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      const savedTab = localStorage.getItem('bk_active_tab');
      const initialTab = tabParam || savedTab;

      if (
        initialTab &&
        ['booking', 'done', 'tip', 'revenue', 'thunhap', 'game', 'review', 'history-30d', 'alloc-audit'].includes(
          initialTab
        )
      ) {
        setActiveTab(initialTab);
      }
    }
  }, []);

  const handleTabChange = useCallback((key: string) => {
    setActiveTab(key);
    if (typeof window !== 'undefined') {
      localStorage.setItem('bk_active_tab', key);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', key);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  }, []);

  // Update date range when viewMode or referenceDate changes
  useEffect(() => {
    if (isCustomRange) return;
    if (viewMode === 'month') {
      setDateRange([referenceDate.startOf('month'), referenceDate.endOf('month')]);
    } else if (viewMode === 'week') {
      setDateRange([referenceDate.startOf('isoWeek'), referenceDate.endOf('isoWeek')]);
    } else {
      setDateRange([referenceDate.startOf('day'), referenceDate.endOf('day')]);
    }
  }, [viewMode, referenceDate, isCustomRange]);

  const handleRangeChange = (dates: [Dayjs, Dayjs]) => {
    setIsCustomRange(true);
    setDateRange(dates);
    setReferenceDate(dates[0]);
  };

  const handleViewModeChange = useCallback((mode: 'month' | 'week' | 'day') => {
    setIsCustomRange(false);
    setViewMode(mode);
  }, []);

  const handleValueChange = (date: Dayjs) => {
    setIsCustomRange(false);
    setReferenceDate(date);
  };

  // Navigate date backward / forward
  const handleNavigate = useCallback(
    (direction: number) => {
      setIsCustomRange(false);
      if (viewMode === 'month') {
        setReferenceDate((prev) => prev.add(direction, 'month'));
      } else if (viewMode === 'week') {
        setReferenceDate((prev) => prev.add(direction, 'week'));
      } else {
        setReferenceDate((prev) => prev.add(direction, 'day'));
      }
    },
    [viewMode]
  );

  // Format label for date button
  const getPeriodLabel = () => {
    if (isCustomRange) {
      if (dateRange[0].isSame(dateRange[1], 'day')) {
        return dateRange[0].format('DD/MM/YYYY');
      }
      return `${dateRange[0].format('DD/MM/YYYY')} - ${dateRange[1].format('DD/MM/YYYY')}`;
    }
    if (viewMode === 'month') {
      return `Tháng ${referenceDate.format('MM/YYYY')}`;
    } else if (viewMode === 'week') {
      return `Tuần ${referenceDate.isoWeek()} (${referenceDate.startOf('isoWeek').format('DD/MM')} - ${referenceDate
        .endOf('isoWeek')
        .format('DD/MM')})`;
    } else {
      return referenceDate.format('DD/MM/YYYY');
    }
  };

  const periodLabel = getPeriodLabel();
  const dateFromStr = dateRange[0].format('YYYY-MM-DD');
  const dateToStr = dateRange[1].format('YYYY-MM-DD');

  useEffect(() => {
    setMaiActiveContext({
      module: 'bk-report',
      moduleLabel: 'Báo cáo BK',
      activeTab,
      periodLabel,
      dateFrom: dateFromStr,
      dateTo: dateToStr,
      comparisonMode: viewMode,
      filters: {
        storeId: selectedStore,
        bookerId: selectedBooker,
        viewMode,
        isCustomRange,
      },
    });
  }, [setMaiActiveContext, activeTab, periodLabel, dateFromStr, dateToStr, viewMode, selectedStore, selectedBooker, isCustomRange]);

  useEffect(() => {
    const allowedTabs = new Set([
      'booking',
      'done',
      'tip',
      'revenue',
      'thunhap',
      'game',
      'review',
      'history-30d',
      'alloc-audit',
    ]);
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string }>).detail;
      if (detail?.tab && allowedTabs.has(detail.tab)) {
        handleTabChange(detail.tab);
      }
    };
    const onSetPeriod = (event: Event) => {
      const detail = (event as CustomEvent<{ mode?: 'month' | 'week' | 'day'; direction?: number }>).detail;
      if (detail?.mode && ['month', 'week', 'day'].includes(detail.mode)) {
        handleViewModeChange(detail.mode);
      }
      if (typeof detail?.direction === 'number' && detail.direction !== 0) {
        handleNavigate(detail.direction);
      }
    };
    window.addEventListener('mos-bk:navigate', onNavigate);
    window.addEventListener('mos-bk:set-period', onSetPeriod);
    return () => {
      window.removeEventListener('mos-bk:navigate', onNavigate);
      window.removeEventListener('mos-bk:set-period', onSetPeriod);
    };
  }, [handleTabChange, handleViewModeChange, handleNavigate]);

  const leaderboardTabItems = [
    {
      key: 'booking',
      icon: <CalendarOutlined />,
      label: 'Booking',
      children:
        activeTab === 'booking' ? (
          <BkBookingTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedBooker={selectedBooker}
            comparisonMode={viewMode}
          />
        ) : null,
    },
    {
      key: 'done',
      icon: <CheckCircleOutlined />,
      label: 'Done',
      children:
        activeTab === 'done' ? (
          <BkDoneTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedBooker={selectedBooker}
            comparisonMode={viewMode}
          />
        ) : null,
    },
    {
      key: 'tip',
      icon: <GiftOutlined />,
      label: 'Tip',
      children:
        activeTab === 'tip' ? (
          <BkTipTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedBooker={selectedBooker}
            comparisonMode={viewMode}
          />
        ) : null,
    },
    {
      key: 'revenue',
      icon: <DollarOutlined />,
      label: 'Doanh thu',
      children:
        activeTab === 'revenue' ? (
          <BkRevenueTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedBooker={selectedBooker}
            comparisonMode={viewMode}
          />
        ) : null,
    },
    {
      key: 'thunhap',
      icon: <WalletOutlined />,
      label: 'Thu nhập',
      children:
        activeTab === 'thunhap' ? (
          <BkThuNhapTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedBooker={selectedBooker}
            comparisonMode={viewMode}
          />
        ) : null,
    },
    {
      key: 'game',
      icon: <TrophyOutlined />,
      label: 'Game BK',
      children: activeTab === 'game' ? <BkGameTab dateRange={dateRange} comparisonMode={viewMode} /> : null,
    },
    {
      key: 'review',
      icon: <Sparkles className="w-4 h-4 text-amber-500" />,
      label: 'Review & AI',
      children: activeTab === 'review' ? <BkReviewWorkspace embedded /> : null,
    },
  ];

  const isOperationsTab = activeTab === 'history-30d' || activeTab === 'alloc-audit';
  const operationsMenu = {
    selectedKeys: isOperationsTab ? [activeTab] : [],
    onClick: ({ key }: { key: string }) => handleTabChange(key),
    items: [
      { key: 'history-30d', icon: <ClockCircleOutlined />, label: 'Lịch Sử 30 Ngày' },
      { key: 'alloc-audit', icon: <BarChartOutlined />, label: 'Audit Phân Bổ' },
    ],
  };

  return (
    <div className="responsive-page responsive-workspace bk-page w-full space-y-6">
      {/* Top Header & Filter Navigation (Matching CV Page Compact Style) */}
      <div className="flex flex-wrap justify-between items-center mb-6 gap-4">
        <div>
          <Title level={2} style={{ color: token.colorPrimary, margin: 0 }}>
            BK Leaderboard
          </Title>
          <Text style={{ color: token.colorTextDescription }}>
            Theo dõi chỉ số tạo booking, done, tip, doanh thu và lương thưởng
          </Text>
        </div>

        {/* TOP FILTER CONTROLS BAR */}
        {activeTab !== 'review' && (
          <div className="flex items-center gap-3 flex-wrap">
            <Space wrap className="responsive-toolbar bk-report-toolbar">
              <ReportPeriodNavigator
                mode={viewMode}
                value={referenceDate}
                label={getPeriodLabel()}
                onModeChange={handleViewModeChange}
                onPrevious={() => handleNavigate(-1)}
                onNext={() => handleNavigate(1)}
                onValueChange={handleValueChange}
                rangeValue={dateRange}
                onRangeChange={handleRangeChange}
                className="bk-report-period"
              />

              <IconButton
                label="Cấu hình BK"
                icon={Settings2}
                tone="primary"
                onClick={() => router.push('/dashboard/staff/teams?selected=BK')}
              />

              <IconButton
                label="Mục Tiêu T10"
                icon={Target}
                tone="primary"
                onClick={() => router.push('/dashboard/telesale-target')}
              />
            </Space>
          </div>
        )}
      </div>

      {/* Tabs Chức Năng */}
      <Card
        variant="outlined"
        style={{ background: token.colorBgContainer, borderColor: token.colorBorderSecondary }}
        styles={{ body: { padding: '12px 16px 16px 16px' } }}
        className="shadow-sm rounded-xl dashboard-main-tabs-card"
      >
        <Tabs
          activeKey={isOperationsTab ? '' : activeTab}
          onChange={handleTabChange}
          items={leaderboardTabItems}
          tabBarExtraContent={{
            right: (
              <Dropdown menu={operationsMenu} trigger={['click']} placement="bottomRight">
                <Button
                  type={isOperationsTab ? 'primary' : 'text'}
                  icon={<MoreOutlined />}
                  aria-label="Mở menu vận hành Báo cáo BK"
                >
                  Khác
                </Button>
              </Dropdown>
            ),
          }}
          size="large"
          className="custom-tabs"
          destroyOnHidden
        />
        {activeTab === 'history-30d' && <AllocationHistoryScreen />}
        {activeTab === 'alloc-audit' && <AllocationAuditDashboard />}
      </Card>
    </div>
  );
}
