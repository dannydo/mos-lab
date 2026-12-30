'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card, Tabs } from 'antd';
import { Calendar, CheckCircle2, Gift } from 'lucide-react';
import dayjs, { type Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import { AppIcon, PageHeader, ReportPeriodNavigator, type ReportPeriodMode } from '~/components/ui';
import BkBookingTab from '../bk/components/BkBookingTab';
import BkDoneTab from '../bk/components/BkDoneTab';
import BkTipTab from '../bk/components/BkTipTab';

dayjs.extend(isoWeek);

const tabs = [
  { key: 'booking', label: 'Booking', icon: Calendar, Panel: BkBookingTab },
  { key: 'done', label: 'Done', icon: CheckCircle2, Panel: BkDoneTab },
  { key: 'tip', label: 'Tip', icon: Gift, Panel: BkTipTab },
];
const tabStorageKey = 'cskh-report-active-tab';

export default function CskhReportPage() {
  const [activeTab, setActiveTab] = useState<string>();
  const [mode, setMode] = useState<ReportPeriodMode>('month');
  const [anchor, setAnchor] = useState(() => dayjs());
  const [customRange, setCustomRange] = useState<[Dayjs, Dayjs]>();
  const dateRange = useMemo<[Dayjs, Dayjs]>(() => {
    const unit = mode === 'week' ? 'isoWeek' : mode;
    return customRange ?? [anchor.startOf(unit), anchor.endOf(unit)];
  }, [mode, anchor, customRange]);

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab') || localStorage.getItem(tabStorageKey);
    setActiveTab(tabs.find((item) => item.key === tab)?.key ?? 'booking');
  }, []);

  function selectTab(key: string) {
    setActiveTab(key);
    localStorage.setItem(tabStorageKey, key);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', key);
    window.history.replaceState(window.history.state, '', url);
  }

  function selectPeriod(date: Dayjs, range?: [Dayjs, Dayjs]) {
    setAnchor(date);
    setCustomRange(range);
  }

  const labels = {
    day: anchor.format('DD/MM/YYYY'),
    week: `Tuần ${anchor.isoWeek()} (${dateRange[0].format('DD/MM')} - ${dateRange[1].format('DD/MM')})`,
    month: `Tháng ${anchor.format('MM/YYYY')}`,
  };

  return (
    <div className="responsive-page responsive-workspace bk-page w-full space-y-4 tabular-nums">
      <PageHeader
        title="Báo Cáo CSKH"
        extra={
          <ReportPeriodNavigator
            mode={mode}
            value={anchor}
            label={labels[mode]}
            onModeChange={(value) => {
              setCustomRange(undefined);
              setMode(value);
            }}
            onPrevious={() => selectPeriod(anchor.subtract(1, mode))}
            onNext={() => selectPeriod(anchor.add(1, mode))}
            onValueChange={selectPeriod}
            rangeValue={dateRange}
            onRangeChange={(range) => selectPeriod(range[0], range)}
            className="bk-report-period"
          />
        }
      />
      <Card className="dashboard-main-tabs-card shadow-sm">
        <Tabs
          activeKey={activeTab}
          onChange={selectTab}
          destroyOnHidden
          className="custom-tabs"
          items={tabs.map(({ key, label, icon, Panel }) => ({
            key,
            label,
            icon: <AppIcon icon={icon} size="sm" />,
            children: activeTab === key && (
              <Panel
                report="cskhReport"
                dateRange={dateRange}
                selectedStore="ALL"
                selectedBooker="ALL"
                comparisonMode={mode}
              />
            ),
          }))}
        />
      </Card>
    </div>
  );
}
