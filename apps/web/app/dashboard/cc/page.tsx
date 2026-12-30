'use client';

import '../../suppress-warnings';
import '../../../components/cc-thu-nhap/cc-and-diamond.css';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Typography, Card, theme, Tabs, Spin, message, Dropdown, Space } from 'antd';
import {
  AccountBookOutlined,
  DollarCircleOutlined,
  MoneyCollectOutlined,
  SketchOutlined,
  SyncOutlined,
  ThunderboltOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { Megaphone } from 'lucide-react';
import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import dynamic from 'next/dynamic';
import { useTheme } from '../../../context/ThemeContext';
import { apiClient } from '../../../lib/api-client';
import { CcLeaderboardEntry, CcXoayRecord, CcXoayReportResponse, isAdminOrSuperAdminRole } from '@mos-lab/shared';
import { formatCompactVND } from '~/lib/format-utils';

import CcLeaderboardCard from './components/CcLeaderboardCard';
import { CcMobileShellHeader } from './components/CcMobileShellHeader';
import { CcMobileWalletStrip } from './components/CcMobileWalletStrip';
import { computeCcElapsedRatioPercent } from './components/CcPeriodComparison';
import { aggregateConsultants, computeProjectedBonus } from './components/cc-xoay-tab/cc-xoay-utils';
import { CcXoayMobileDetailSheet } from './components/cc-leaderboard/CcXoayMobileDetailSheet';
import { useCcMobilePortrait } from './components/useCcMobilePortrait';
import { AppIcon, ReportPeriodNavigator, TableSettingsTrigger, ToolbarToggle } from '../../../components/ui';

const renderTabSpin = () => (
  <div className="p-8 text-center">
    <Spin />
  </div>
);

const CcXoayTab = dynamic(() => import('./components/CcXoayTab'), { ssr: false, loading: renderTabSpin });
const CcThuongTab = dynamic(() => import('./components/CcThuongTab'), { ssr: false, loading: renderTabSpin });
const CcGameTab = dynamic(() => import('./components/CcGameTab'), { ssr: false, loading: renderTabSpin });
const CcTipTab = dynamic(() => import('./components/CcTipTab'), { ssr: false, loading: renderTabSpin });
const CcDiamondTab = dynamic(() => import('./components/CcDiamondTab'), { ssr: false, loading: renderTabSpin });
const CcThuNhapTab = dynamic(() => import('./components/CcThuNhapTab'), { ssr: false, loading: renderTabSpin });
const CcCampaignTab = dynamic(() => import('./components/CcCampaignTab'), { ssr: false, loading: renderTabSpin });
const CcThuongConfigModal = dynamic(() => import('./components/CcThuongConfigModal'), { ssr: false });
const CbLiveTelemetryWidget = dynamic(() => import('../cb/components/CbLiveTelemetryWidget'), {
  ssr: false,
  loading: renderTabSpin,
});

dayjs.extend(isoWeek);

const { Title, Text } = Typography;

function CcTabLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="cc-dashboard-tab-label">
      {icon}
      <span>{children}</span>
    </span>
  );
}

export default function CcDashboardPage() {
  const { themeMode } = useTheme();
  const { token } = theme.useToken();
  const router = useRouter();
  const { tier: responsiveTier, showMobilePortrait } = useCcMobilePortrait();
  const [mobileXoayDetail, setMobileXoayDetail] = useState<CcLeaderboardEntry | null>(null);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const stored = localStorage.getItem('mos_user');
    if (!stored) {
      setCurrentUserRole('');
      return;
    }
    try {
      const parsed = JSON.parse(stored) as { role?: string };
      setCurrentUserRole(String(parsed?.role || ''));
    } catch {
      setCurrentUserRole('');
    }
  }, []);

  const canManageCcCampaigns = isAdminOrSuperAdminRole(currentUserRole);

  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cc_view_mode');
      if (saved && ['month', 'week', 'day'].includes(saved)) return saved as 'month' | 'week' | 'day';
    }
    return 'month';
  });

  const [referenceDate, setReferenceDate] = useState<Dayjs>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cc_reference_date');
      if (saved) {
        const parsed = dayjs(saved);
        if (parsed.isValid()) return parsed;
      }
    }
    return dayjs();
  });

  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>(() => {
    if (typeof window !== 'undefined') {
      const savedRef = localStorage.getItem('cc_reference_date');
      const savedMode = localStorage.getItem('cc_view_mode') as 'month' | 'week' | 'day' | null;
      const ref = savedRef && dayjs(savedRef).isValid() ? dayjs(savedRef) : dayjs();
      const mode = savedMode && ['month', 'week', 'day'].includes(savedMode) ? savedMode : 'month';

      if (mode === 'month') return [ref.startOf('month'), ref.endOf('month')];
      if (mode === 'week') return [ref.startOf('isoWeek'), ref.endOf('isoWeek')];
      return [ref.startOf('day'), ref.endOf('day')];
    }
    return [dayjs().startOf('month'), dayjs().endOf('month')];
  });
  const [isCustomRange, setIsCustomRange] = useState(false);
  const [ccBonusConfigOpen, setCcBonusConfigOpen] = useState(false);
  const [ccBonusConfigVersion, setCcBonusConfigVersion] = useState(0);

  // CC reports are intentionally cross-store. Keep the scope explicit so a
  // stale local preference can never apply an invisible store filter.
  const selectedStore = 'ALL';

  // A CC can still be selected from an in-context leaderboard drill-down,
  // but the report no longer restores or exposes a global CC filter.
  const [selectedConsultant, setSelectedConsultant] = useState('ALL');

  const [includeVat, setIncludeVat] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cc_include_vat');
      if (saved !== null) return saved === 'true';
    }
    return true;
  });
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      const savedTab = localStorage.getItem('cc_active_tab');
      const initialTab = tabParam || savedTab;
      if (
        initialTab &&
        ['xoay', 'thuong', 'game', 'tip', 'diamond', 'thunhap', 'cb', 'campaign'].includes(initialTab)
      ) {
        return initialTab;
      }
    }
    return 'thuong';
  });

  const [loading, setLoading] = useState(false);
  const [xoayData, setXoayData] = useState<CcXoayRecord[]>([]);
  const [xoayTotal, setXoayTotal] = useState(0);
  const [xoaySummary, setXoaySummary] = useState<CcXoayReportResponse['summary']>();
  const [leaderboardData, setLeaderboardData] = useState<CcLeaderboardEntry[]>([]);
  const inFlightCcReportKeysRef = useRef(new Set<string>());
  const latestCcReportKeyRef = useRef<string | null>(null);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;

  useEffect(() => {
    if (currentUserRole !== null && !canManageCcCampaigns && activeTab === 'campaign') {
      setActiveTab('thuong');
    }
  }, [currentUserRole, canManageCcCampaigns, activeTab]);

  // Sync state changes to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cc_active_tab', activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cc_view_mode', viewMode);
    }
  }, [viewMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cc_reference_date', referenceDate.format('YYYY-MM-DD'));
    }
  }, [referenceDate]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cc_include_vat', String(includeVat));
    }
  }, [includeVat]);

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cc_active_tab', key);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', key);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  };

  // Update date range when viewMode or referenceDate changes
  useEffect(() => {
    if (isCustomRange) return;
    let nextRange: [Dayjs, Dayjs];
    if (viewMode === 'month') {
      nextRange = [referenceDate.startOf('month'), referenceDate.endOf('month')];
    } else if (viewMode === 'week') {
      nextRange = [referenceDate.startOf('isoWeek'), referenceDate.endOf('isoWeek')];
    } else {
      nextRange = [referenceDate.startOf('day'), referenceDate.endOf('day')];
    }

    // Do not create a new range when the persisted initial value already
    // represents this period. A new array would otherwise replay report fetches.
    setDateRange((currentRange) =>
      currentRange[0].isSame(nextRange[0], 'day') && currentRange[1].isSame(nextRange[1], 'day')
        ? currentRange
        : nextRange
    );
  }, [viewMode, referenceDate, isCustomRange]);

  // Xoay and its leaderboard are expensive report queries. They are only
  // needed by the Xoay tab, so defer them until that tab is visible and
  // coalesce duplicate effect executions for the same report parameters.
  const fetchCcData = useCallback(async () => {
    const dateFrom = dateRange[0].format('YYYY-MM-DD');
    const dateTo = dateRange[1].format('YYYY-MM-DD');
    const reportViewMode = viewModeRef.current;
    const requestKey = `${reportViewMode}:${dateFrom}:${dateTo}:${selectedStore}:${selectedConsultant}`;

    latestCcReportKeyRef.current = requestKey;
    if (inFlightCcReportKeysRef.current.has(requestKey)) return;

    inFlightCcReportKeysRef.current.add(requestKey);
    setLoading(true);
    try {
      const [xoayRes, lbRes] = await Promise.all([
        apiClient.kpi.getCcXoayReport({
          viewMode: reportViewMode,
          dateFrom,
          dateTo,
          storeId: selectedStore,
          consultantId: selectedConsultant,
          limit: 3000,
        }),
        apiClient.kpi.getCcLeaderboard({
          viewMode: reportViewMode,
          dateFrom,
          dateTo,
          storeId: selectedStore,
        }),
      ]);

      if (latestCcReportKeyRef.current !== requestKey) return;

      if (xoayRes && xoayRes.data) {
        setXoayData(xoayRes.data);
        setXoayTotal(xoayRes.total);
        setXoaySummary(xoayRes.summary);
      }

      if (lbRes && lbRes.leaderboard) {
        setLeaderboardData(lbRes.leaderboard);
      }
    } catch (err) {
      if (latestCcReportKeyRef.current === requestKey) {
        message.error('Không thể tải dữ liệu báo cáo CC.');
      }
    } finally {
      inFlightCcReportKeysRef.current.delete(requestKey);
      if (latestCcReportKeyRef.current === requestKey) {
        setLoading(false);
      }
    }
  }, [dateRange, selectedConsultant]);

  useEffect(() => {
    if (activeTab !== 'xoay') return;
    void fetchCcData();
  }, [activeTab, fetchCcData]);

  const handleRangeChange = (dates: [Dayjs, Dayjs]) => {
    setIsCustomRange(true);
    setDateRange(dates);
    setReferenceDate(dates[0]);
  };

  const handleViewModeChange = (mode: 'month' | 'week' | 'day') => {
    setIsCustomRange(false);
    setViewMode(mode);
  };

  const handleValueChange = (date: Dayjs) => {
    setIsCustomRange(false);
    setReferenceDate(date);
  };

  // Navigate date backward / forward
  const handleNavigate = (direction: number) => {
    setIsCustomRange(false);
    if (viewMode === 'month') {
      setReferenceDate((prev) => prev.add(direction, 'month'));
    } else if (viewMode === 'week') {
      setReferenceDate((prev) => prev.add(direction, 'week'));
    } else {
      setReferenceDate((prev) => prev.add(direction, 'day'));
    }
  };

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
    }
    if (viewMode === 'week') {
      const weekNum = referenceDate.isoWeek();
      return `Tuần ${weekNum} (${referenceDate.startOf('isoWeek').format('DD/MM')} - ${referenceDate.endOf('isoWeek').format('DD/MM/YYYY')})`;
    }
    return referenceDate.format('DD/MM/YYYY');
  };

  const tabItems = [
    {
      key: 'thuong',
      label: <CcTabLabel icon={<DollarCircleOutlined />}>Daily Bonus</CcTabLabel>,
      children:
        activeTab === 'thuong' ? (
          <CcThuongTab
            loading={loading}
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedConsultant={selectedConsultant}
            includeVat={includeVat}
            comparisonMode={viewMode}
            refreshKey={ccBonusConfigVersion}
            onSelectConsultant={(ccName) => {
              setSelectedConsultant((prev) => (prev === ccName ? 'ALL' : ccName));
            }}
          />
        ) : null,
    },
    {
      key: 'cb',
      label: (
        <CcTabLabel icon={<ThunderboltOutlined className="text-emerald-500 animate-pulse" />}>$CB Live</CcTabLabel>
      ),
      children:
        activeTab === 'cb' ? <CbLiveTelemetryWidget embedded externalMonth={referenceDate.format('YYYY-MM')} /> : null,
    },
    {
      key: 'xoay',
      label: <CcTabLabel icon={<SyncOutlined />}>Xoay</CcTabLabel>,
      children:
        activeTab === 'xoay' ? (
          <div className={`flex flex-col cc-xoay-tab-stack ${responsiveTier === 'mobile' ? 'gap-2.5' : 'gap-4'}`}>
            {showMobilePortrait &&
              (() => {
                const xoayElapsedPercent = computeCcElapsedRatioPercent(dateRange, viewMode);
                const xoayIsPast = xoayElapsedPercent >= 100;
                const xoayRatio = (xoayElapsedPercent || 100) / 100;
                const projCheckins = Math.round((xoaySummary?.totalCheckins || 0) / (xoayRatio || 1));
                const projPoints = Math.round((xoaySummary?.totalPoints || 0) / (xoayRatio || 1));
                const projBonus = computeProjectedBonus(
                  viewMode === 'month',
                  aggregateConsultants(xoayData),
                  xoayRatio,
                  xoaySummary?.totalBonus
                );
                const cmp = xoaySummary?.comparison;

                return (
                  <CcMobileWalletStrip
                    testId="cc-xoay-mobile-summary"
                    ariaLabel="Tóm tắt thưởng CC Xoay"
                    items={[
                      {
                        key: 'checkins',
                        label: 'Lượt phục vụ',
                        value: (xoaySummary?.totalCheckins || 0).toLocaleString('vi-VN'),
                        valueClassName: 'text-sky-600 dark:text-sky-400',
                        subtext: !xoayIsPast
                          ? `🔮 ~${projCheckins.toLocaleString('vi-VN')} lượt`
                          : `${leaderboardData.length} CC`,
                        comparison: cmp
                          ? {
                              currentValue: xoaySummary?.totalCheckins || 0,
                              previousValue: cmp.totalCheckins || 0,
                              formatter: (v) => v.toLocaleString('vi-VN'),
                            }
                          : undefined,
                      },
                      {
                        key: 'points',
                        label: '∑ Điểm Xoay',
                        value: (xoaySummary?.totalPoints || 0).toLocaleString('vi-VN'),
                        valueClassName: 'text-emerald-600 dark:text-emerald-400',
                        subtext: !xoayIsPast ? `🔮 ~${projPoints.toLocaleString('vi-VN')} pts` : 'Điểm tích lũy',
                        comparison: cmp
                          ? {
                              currentValue: xoaySummary?.totalPoints || 0,
                              previousValue: cmp.totalPoints || 0,
                              formatter: (v) => v.toLocaleString('vi-VN'),
                            }
                          : undefined,
                      },
                      {
                        key: 'bonus',
                        label: '∑ Thưởng Xoay',
                        value: formatCompactVND(xoaySummary?.totalBonus || 0),
                        valueClassName: 'text-amber-600 dark:text-amber-400',
                        subtext: !xoayIsPast ? `🔮 ~${formatCompactVND(projBonus)}` : 'Theo level CC',
                        comparison: cmp
                          ? {
                              currentValue: xoaySummary?.totalBonus || 0,
                              previousValue: cmp.totalBonus || 0,
                              formatter: formatCompactVND,
                            }
                          : undefined,
                      },
                    ]}
                  />
                );
              })()}
            <CcLeaderboardCard
              leaderboard={leaderboardData}
              loading={loading}
              selectedConsultant={selectedConsultant}
              onSelectConsultant={(ccName) => {
                setSelectedConsultant((prev) => (prev === ccName ? 'ALL' : ccName));
              }}
              onInspectConsultantMobile={(entry) => setMobileXoayDetail(entry)}
              dateRange={dateRange}
              comparisonMode={viewMode}
            />
            {!showMobilePortrait && (
              <CcXoayTab
                data={xoayData}
                total={xoayTotal}
                summary={xoaySummary}
                loading={loading}
                onRefresh={fetchCcData}
                dateRange={dateRange}
                comparisonMode={viewMode}
              />
            )}
            <CcXoayMobileDetailSheet
              open={Boolean(mobileXoayDetail)}
              onClose={() => setMobileXoayDetail(null)}
              consultant={mobileXoayDetail}
              records={
                mobileXoayDetail
                  ? xoayData.filter(
                      (rec) =>
                        rec.consultantName === mobileXoayDetail.displayName ||
                        rec.ccInName === mobileXoayDetail.displayName ||
                        rec.ccOutName === mobileXoayDetail.displayName ||
                        String(rec.consultantId || '') === String(mobileXoayDetail.consultantId)
                    )
                  : []
              }
            />
          </div>
        ) : null,
    },
    {
      key: 'tip',
      label: <CcTabLabel icon={<MoneyCollectOutlined />}>Tip</CcTabLabel>,
      children:
        activeTab === 'tip' ? (
          <CcTipTab
            loading={loading}
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedConsultant={selectedConsultant}
            comparisonMode={viewMode}
            onSelectConsultant={(ccName) => {
              setSelectedConsultant((prev) => (prev === ccName ? 'ALL' : ccName));
            }}
          />
        ) : null,
    },
    {
      key: 'diamond',
      label: <CcTabLabel icon={<SketchOutlined />}>Kim Cương</CcTabLabel>,
      children:
        activeTab === 'diamond' ? (
          <CcDiamondTab
            dateRange={dateRange}
            selectedStore={selectedStore}
            selectedConsultant={selectedConsultant}
            comparisonMode={viewMode}
            onClearConsultant={() => setSelectedConsultant('ALL')}
          />
        ) : null,
    },
    {
      key: 'game',
      label: <CcTabLabel icon={<TrophyOutlined />}>Game</CcTabLabel>,
      children: activeTab === 'game' ? <CcGameTab /> : null,
    },
    {
      key: 'thunhap',
      label: <CcTabLabel icon={<AccountBookOutlined />}>Thu Nhập</CcTabLabel>,
      children:
        activeTab === 'thunhap' ? (
          <CcThuNhapTab dateRange={dateRange} selectedStore={selectedStore} comparisonMode={viewMode} />
        ) : null,
    },
    ...(canManageCcCampaigns
      ? [
          {
            key: 'campaign',
            label: <CcTabLabel icon={<AppIcon icon={Megaphone} size="disclosure" />}>Chiến dịch</CcTabLabel>,
            children: activeTab === 'campaign' ? <CcCampaignTab dateRange={dateRange} /> : null,
          },
        ]
      : []),
  ];

  const mobileTabOptions = [
    { key: 'thuong', label: 'Daily Bonus', icon: <DollarCircleOutlined /> },
    { key: 'cb', label: '$CB Live', icon: <ThunderboltOutlined className="text-emerald-500 animate-pulse" /> },
    { key: 'xoay', label: 'Xoay', icon: <SyncOutlined /> },
    { key: 'tip', label: 'Tip', icon: <MoneyCollectOutlined /> },
    { key: 'diamond', label: 'Kim Cương', icon: <SketchOutlined /> },
    { key: 'game', label: 'Game', icon: <TrophyOutlined /> },
    { key: 'thunhap', label: 'Thu Nhập', icon: <AccountBookOutlined /> },
    ...(canManageCcCampaigns
      ? [{ key: 'campaign', label: 'Chiến dịch', icon: <AppIcon icon={Megaphone} size="disclosure" /> }]
      : []),
  ];

  const activeTabContent = tabItems.find((item) => item.key === activeTab)?.children ?? null;
  const isMobileTier = responsiveTier === 'mobile';

  return (
    <div className={`responsive-page responsive-workspace cc-page w-full ${isMobileTier ? 'space-y-3' : 'space-y-6'}`}>
      {isMobileTier ? (
        <CcMobileShellHeader
          viewMode={viewMode}
          referenceDate={referenceDate}
          periodLabel={getPeriodLabel()}
          includeVat={includeVat}
          activeTab={activeTab}
          tabs={mobileTabOptions}
          onViewModeChange={handleViewModeChange}
          onNavigate={handleNavigate}
          onValueChange={handleValueChange}
          onIncludeVatChange={setIncludeVat}
          hideVatToggle={activeTab === 'cb' || activeTab === 'campaign'}
          onTabChange={handleTabChange}
          onOpenBonusConfig={() => setCcBonusConfigOpen(true)}
          onOpenTeamManagement={() => router.push('/dashboard/staff/teams?selected=CC')}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Title level={2} style={{ color: token.colorPrimary, margin: 0 }}>
              CC Leaderboard
            </Title>
            <Text style={{ color: token.colorTextDescription }}>Theo dõi hiệu suất, thưởng và thu nhập của CC</Text>
          </div>

          <Space wrap className="responsive-toolbar cc-report-toolbar" size={10}>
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
              className="cc-report-period"
            />
            {activeTab !== 'cb' && activeTab !== 'campaign' && (
              <div className="cc-toolbar-filter-cluster" aria-label="Bộ lọc báo cáo CC">
                <ToolbarToggle
                  label="VAT 8%"
                  aria-label="Công tắc VAT 8%"
                  checked={includeVat}
                  onChange={setIncludeVat}
                  className="cc-toolbar-vat-toggle text-amber-500 dark:text-amber-300"
                />
              </div>
            )}
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'bonus', label: 'Cấu hình thưởng CC' },
                  { key: 'team', label: 'Quản lý nhân sự CC' },
                ],
                onClick: ({ key }) => {
                  if (key === 'bonus') setCcBonusConfigOpen(true);
                  if (key === 'team') router.push('/dashboard/staff/teams?selected=CC');
                },
              }}
            >
              <span>
                <TableSettingsTrigger
                  title="Cấu hình CC"
                  data-ui="cc-settings-trigger"
                  className="!border-[var(--mos-accent)] !text-[var(--mos-accent-text)] hover:!bg-[var(--mos-accent-soft)]"
                />
              </span>
            </Dropdown>
          </Space>
        </div>
      )}

      {/* 4 MAIN TABS */}
      {isMobileTier ? (
        <div className="min-w-0">{activeTabContent}</div>
      ) : (
        <Card
          variant="outlined"
          style={{ background: token.colorBgContainer, borderColor: token.colorBorderSecondary }}
          styles={{ body: { padding: '12px 16px 16px 16px' } }}
          className="shadow-sm rounded-xl dashboard-main-tabs-card"
        >
          <Tabs activeKey={activeTab} onChange={handleTabChange} items={tabItems} size="large" destroyOnHidden />
        </Card>
      )}

      <CcThuongConfigModal
        open={ccBonusConfigOpen}
        onClose={() => setCcBonusConfigOpen(false)}
        onSaveSuccess={() => setCcBonusConfigVersion((version) => version + 1)}
      />
    </div>
  );
}
