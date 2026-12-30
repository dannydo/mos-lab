'use client';

import '../../../components/cc-thu-nhap/cc-and-diamond.css';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Card, Tabs, Tooltip, theme, Typography, Space } from 'antd';
import {
  WalletOutlined,
  DashboardOutlined,
  MoneyCollectOutlined,
  SyncOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Gauge, Gift, RefreshCw, ShieldAlert, Wallet } from 'lucide-react';
import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import dynamic from 'next/dynamic';
import { isAdminOrSuperAdminRole } from '@mos-lab/shared';
import { AppIcon, ReportPeriodNavigator, TableSettingsTrigger } from '../../../components/ui';
import { useCcMobilePortrait } from '../cc/components/useCcMobilePortrait';
import { CvMobileShellHeader, type CvMobileTabOption } from './components/CvMobileShellHeader';

dayjs.extend(isoWeek);

const { Title, Text } = Typography;

const CvXoayTab = dynamic(() => import('./components/CvXoayTab'), { ssr: false });
const CvTipTab = dynamic(() => import('./components/CvTipTab'), { ssr: false });
const CvThuNhapTab = dynamic(() => import('./components/CvThuNhapTab'), { ssr: false });
const CvKyLuatTab = dynamic(() => import('./components/CvKyLuatTab'), { ssr: false });
const CvSpeedTab = dynamic(() => import('./components/cv-speed/CvSpeedTab').then((m) => ({ default: m.CvSpeedTab })), {
  ssr: false,
});

function CvTabLabel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <span className="cv-dashboard-tab-label">
      <Tooltip title={title}>{icon}</Tooltip>
      <span>{children}</span>
    </span>
  );
}

export default function CvReportPage() {
  const { token } = theme.useToken();
  const router = useRouter();
  const { tier: responsiveTier, showMobilePortrait } = useCcMobilePortrait();
  const [currentUser, setCurrentUser] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('mos_user');
      if (stored) {
        try {
          setCurrentUser(JSON.parse(stored));
        } catch (e) {
          console.error(e);
        }
      }
    }
  }, []);

  // Persistent Filters State
  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cv_view_mode');
      if (saved && ['month', 'week', 'day'].includes(saved)) {
        return saved as 'month' | 'week' | 'day';
      }
    }
    return 'month';
  });

  const [referenceDate, setReferenceDate] = useState<Dayjs>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cv_reference_date');
      if (saved) {
        const parsed = dayjs(saved);
        if (parsed.isValid()) return parsed;
      }
    }
    return dayjs();
  });

  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>(() => {
    if (typeof window !== 'undefined') {
      const savedRef = localStorage.getItem('cv_reference_date');
      const savedMode = localStorage.getItem('cv_view_mode') as 'month' | 'week' | 'day' | null;
      const ref = savedRef && dayjs(savedRef).isValid() ? dayjs(savedRef) : dayjs();
      const mode = savedMode && ['month', 'week', 'day'].includes(savedMode) ? savedMode : 'month';

      if (mode === 'month') return [ref.startOf('month'), ref.endOf('month')];
      if (mode === 'week') return [ref.startOf('isoWeek'), ref.endOf('isoWeek')];
      return [ref.startOf('day'), ref.endOf('day')];
    }
    return [dayjs().startOf('month'), dayjs().endOf('month')];
  });

  // CV reports are intentionally cross-store and cross-technician. These
  // constants prevent a stale local preference from becoming an invisible filter.
  const selectedStore = 'ALL';
  const selectedConsultant = 'ALL';

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      const savedTab = localStorage.getItem('cv_active_tab');
      const initialTab = tabParam || savedTab;

      if (initialTab && ['xoay', 'tip', 'thunhap', 'speed', 'kyluat'].includes(initialTab)) {
        return initialTab;
      }
    }
    return 'xoay';
  });

  // Sync state changes to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cv_active_tab', activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cv_view_mode', viewMode);
    }
  }, [viewMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('cv_reference_date', referenceDate.format('YYYY-MM-DD'));
    }
  }, [referenceDate]);

  // Update date range when viewMode or referenceDate changes
  useEffect(() => {
    if (viewMode === 'month') {
      setDateRange([referenceDate.startOf('month'), referenceDate.endOf('month')]);
    } else if (viewMode === 'week') {
      setDateRange([referenceDate.startOf('isoWeek'), referenceDate.endOf('isoWeek')]);
    } else {
      setDateRange([referenceDate.startOf('day'), referenceDate.endOf('day')]);
    }
  }, [viewMode, referenceDate]);

  // Navigate date backward / forward
  const handleNavigate = (direction: number) => {
    if (viewMode === 'month') {
      setReferenceDate((prev) => prev.add(direction, 'month'));
    } else if (viewMode === 'week') {
      setReferenceDate((prev) => prev.add(direction, 'week'));
    } else {
      setReferenceDate((prev) => prev.add(direction, 'day'));
    }
  };

  // Format label for period date button
  const getPeriodLabel = () => {
    if (viewMode === 'month') {
      return `Tháng ${referenceDate.format('MM/YYYY')}`;
    }
    if (viewMode === 'week') {
      const weekNum = referenceDate.isoWeek();
      return `Tuần ${weekNum} (${referenceDate.startOf('isoWeek').format('DD/MM')} - ${referenceDate.endOf('isoWeek').format('DD/MM/YYYY')})`;
    }
    return referenceDate.format('DD/MM/YYYY');
  };

  const handleTabChange = (key: string) => {
    setActiveTab(key);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cv_active_tab', key);
      const url = new URL(window.location.href);
      url.searchParams.set('tab', key);
      window.history.replaceState(null, '', url.pathname + url.search);
    }
  };

  const mobileTabs: CvMobileTabOption[] = [
    { key: 'xoay', label: 'Xoay', icon: <AppIcon icon={RefreshCw} size={13} /> },
    { key: 'tip', label: 'Tip', icon: <AppIcon icon={Gift} size={13} /> },
    { key: 'thunhap', label: 'Thu Nhập', icon: <AppIcon icon={Wallet} size={13} /> },
    { key: 'speed', label: 'Tốc Độ', icon: <AppIcon icon={Gauge} size={13} /> },
    { key: 'kyluat', label: 'Kỷ Luật', icon: <AppIcon icon={ShieldAlert} size={13} /> },
  ];

  const renderActiveTabContent = () => {
    if (activeTab === 'xoay') {
      return (
        <CvXoayTab
          dateRange={dateRange}
          selectedStore={selectedStore}
          selectedConsultant={selectedConsultant}
          comparisonMode={viewMode}
        />
      );
    }
    if (activeTab === 'tip') {
      return (
        <CvTipTab
          dateRange={dateRange}
          selectedStore={selectedStore}
          selectedConsultant={selectedConsultant}
          comparisonMode={viewMode}
        />
      );
    }
    if (activeTab === 'thunhap') {
      return (
        <CvThuNhapTab
          dateRange={dateRange}
          selectedStore={selectedStore}
          currentUser={currentUser}
          comparisonMode={viewMode}
        />
      );
    }
    if (activeTab === 'speed') {
      return <CvSpeedTab />;
    }
    return <CvKyLuatTab dateRange={dateRange} selectedStore={selectedStore} comparisonMode={viewMode} />;
  };

  const canManageCvConfig = isAdminOrSuperAdminRole(currentUser?.role as string);

  return (
    <div
      className={`responsive-page responsive-workspace cv-page w-full ${
        showMobilePortrait ? 'space-y-3' : 'space-y-6'
      }`}
    >
      {showMobilePortrait ? (
        <>
          <CvMobileShellHeader
            viewMode={viewMode}
            referenceDate={referenceDate}
            periodLabel={getPeriodLabel()}
            activeTab={activeTab}
            tabs={mobileTabs}
            hidePeriodControls={activeTab === 'speed'}
            showAdminSettings={canManageCvConfig}
            onViewModeChange={setViewMode}
            onNavigate={handleNavigate}
            onValueChange={setReferenceDate}
            onTabChange={handleTabChange}
            onOpenAdminSettings={() => router.push('/dashboard/staff/teams?selected=CV')}
          />
          <div className="pt-0.5">{renderActiveTabContent()}</div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Title level={2} style={{ color: token.colorPrimary, margin: 0 }}>
                CV Leaderboard
              </Title>
              <Text style={{ color: token.colorTextDescription }}>
                Theo dõi dữ liệu Xoay, Lương giờ, Tip và thu nhập live
              </Text>
            </div>

            <Space wrap className="responsive-toolbar cv-report-toolbar" size={10}>
              <ReportPeriodNavigator
                mode={viewMode}
                value={referenceDate}
                label={getPeriodLabel()}
                onModeChange={setViewMode}
                onPrevious={() => handleNavigate(-1)}
                onNext={() => handleNavigate(1)}
                onValueChange={setReferenceDate}
                rangeValue={dateRange}
                onRangeChange={setDateRange}
              />
              {canManageCvConfig && (
                <TableSettingsTrigger
                  title="Cấu hình CV"
                  onClick={() => router.push('/dashboard/staff/teams?selected=CV')}
                  className="!border-[var(--mos-accent)] !text-[var(--mos-accent-text)] hover:!bg-[var(--mos-accent-soft)]"
                />
              )}
            </Space>
          </div>

          <Card
            variant="outlined"
            style={{ background: token.colorBgContainer, borderColor: token.colorBorderSecondary }}
            styles={{ body: { padding: '12px 16px 16px 16px' } }}
            className="shadow-sm rounded-xl dashboard-main-tabs-card"
          >
            <Tabs
              activeKey={activeTab}
              onChange={handleTabChange}
              size={responsiveTier === 'mobile' ? 'small' : 'large'}
              className="custom-report-tabs"
              destroyOnHidden
              items={[
                {
                  key: 'xoay',
                  label: (
                    <CvTabLabel title="CV Xoay" icon={<SyncOutlined />}>
                      Xoay
                    </CvTabLabel>
                  ),
                  children:
                    activeTab === 'xoay' ? (
                      <CvXoayTab
                        dateRange={dateRange}
                        selectedStore={selectedStore}
                        selectedConsultant={selectedConsultant}
                        comparisonMode={viewMode}
                      />
                    ) : null,
                },
                {
                  key: 'tip',
                  label: (
                    <CvTabLabel title="CV Tip" icon={<MoneyCollectOutlined />}>
                      Tip
                    </CvTabLabel>
                  ),
                  children:
                    activeTab === 'tip' ? (
                      <CvTipTab
                        dateRange={dateRange}
                        selectedStore={selectedStore}
                        selectedConsultant={selectedConsultant}
                        comparisonMode={viewMode}
                      />
                    ) : null,
                },
                {
                  key: 'thunhap',
                  label: (
                    <CvTabLabel title="Thu nhập CV" icon={<WalletOutlined />}>
                      Thu Nhập
                    </CvTabLabel>
                  ),
                  children:
                    activeTab === 'thunhap' ? (
                      <CvThuNhapTab
                        dateRange={dateRange}
                        selectedStore={selectedStore}
                        currentUser={currentUser}
                        comparisonMode={viewMode}
                      />
                    ) : null,
                },
                {
                  key: 'speed',
                  label: (
                    <CvTabLabel title="Tốc độ CV" icon={<DashboardOutlined />}>
                      Tốc Độ
                    </CvTabLabel>
                  ),
                  children: activeTab === 'speed' ? <CvSpeedTab /> : null,
                },
                {
                  key: 'kyluat',
                  label: (
                    <CvTabLabel title="Kỷ luật CV" icon={<SafetyCertificateOutlined />}>
                      Kỷ Luật
                    </CvTabLabel>
                  ),
                  children:
                    activeTab === 'kyluat' ? (
                      <CvKyLuatTab dateRange={dateRange} selectedStore={selectedStore} comparisonMode={viewMode} />
                    ) : null,
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
