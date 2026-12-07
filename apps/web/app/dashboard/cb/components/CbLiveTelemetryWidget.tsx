'use client';

import React from 'react';
import type {
  CbDailyViewMode,
  CbDrilldownCategory,
  CbLiveTelemetryWidgetProps,
  CbStoreScope,
} from './cb-live-telemetry-widget/cb-live-telemetry-types';
import { useCbLiveTelemetry } from './cb-live-telemetry-widget/useCbLiveTelemetry';
import { CbTelemetryErrorState, CbTelemetryLoadingState } from './cb-live-telemetry-widget/CbTelemetryStatusStates';
import { CbHeaderControlBar } from './cb-live-telemetry-widget/CbHeaderControlBar';
import { CbTopRevenueCards } from './cb-live-telemetry-widget/CbTopRevenueCards';
import { CbAttributionCard } from './cb-live-telemetry-widget/CbAttributionCard';
import { CbFunnelTelemetryRow } from './cb-live-telemetry-widget/CbFunnelTelemetryRow';
import { CbDailyAnalysisTableCard } from './cb-live-telemetry-widget/CbDailyAnalysisTableCard';
import { CbMonthlyForecastCard } from './cb-live-telemetry-widget/CbMonthlyForecastCard';
import { CbTargetConfigDrawer } from './cb-live-telemetry-widget/CbTargetConfigDrawer';
import { CbDrilldownDrawer } from './cb-live-telemetry-widget/CbDrilldownDrawer';

export type { CbLiveTelemetryWidgetProps, CbStoreScope, CbDrilldownCategory, CbDailyViewMode };

export default function CbLiveTelemetryWidget({
  autoRefreshIntervalSec = 20,
  embedded = false,
  externalMonth,
}: CbLiveTelemetryWidgetProps = {}) {
  const {
    data,
    loading,
    error,
    isLive,
    setIsLive,
    selectedMonth,
    setSelectedMonth,
    storeScope,
    setStoreScope,
    secondsAgo,
    targetDrawerOpen,
    setTargetDrawerOpen,
    targetSaving,
    targetForm,
    drilldownDrawerOpen,
    setDrilldownDrawerOpen,
    drilldownLoading,
    drilldownItems,
    drilldownTitle,
    drilldownError,
    dailyViewMode,
    setDailyViewMode,
    displayedDailyRecords,
    dailyTotals,
    chartPoints,
    fetchTelemetry,
    handleOpenTargetConfig,
    handleSaveTargetConfig,
    handleOpenDrilldown,
  } = useCbLiveTelemetry(autoRefreshIntervalSec, externalMonth);

  if (loading && !data) {
    return <CbTelemetryLoadingState />;
  }

  if (error && !data) {
    return <CbTelemetryErrorState error={error} onRetry={fetchTelemetry} />;
  }

  if (!data) return null;

  const targets = data.targets;
  const isConfigured = targets.configured;
  const pacingStatus = data.meta.pacingStatus;
  const periodState = data.meta.periodState;
  const isFuturePeriod = periodState === 'future';
  const elapsedRatioPercent = data.revenue.elapsedRatioPercent ?? (periodState === 'closed' ? 100 : 50);

  return (
    <div className="space-y-3.5">
      {/* Compact Utility Bar (embedded syncs period from outer CC ReportPeriodNavigator) */}
      <CbHeaderControlBar
        embedded={embedded}
        selectedMonth={selectedMonth}
        onSelectMonth={setSelectedMonth}
        storeScope={storeScope}
        onSelectStoreScope={setStoreScope}
        isLive={isLive}
        onToggleLive={() => setIsLive(!isLive)}
        secondsAgo={secondsAgo}
        isFuturePeriod={isFuturePeriod}
        periodState={periodState}
        elapsedRatioPercent={elapsedRatioPercent}
        daysInMonth={targets.daysInMonth}
        targets={targets}
        onOpenTargetConfig={handleOpenTargetConfig}
      />

      {/* TIER 1: 4 TOP KPI CARDS */}
      <CbTopRevenueCards
        revenue={data.revenue}
        targets={targets}
        isConfigured={isConfigured}
        periodState={periodState}
        onOpenDrilldown={handleOpenDrilldown}
        onOpenTargetConfig={handleOpenTargetConfig}
      />

      {/* TIER 2: COMPACT STACKED ATTRIBUTION BAR */}
      {data.attribution && (
        <CbAttributionCard
          attribution={data.attribution}
          greenFunnel={data.greenFunnel}
          retention={data.retention}
          comboOrderCount={data.revenue.comboOrderCount}
        />
      )}

      {/* TIER 3: RUN-RATE CHART + VÒNG XANH & KHÁCH ĐANG DÙNG GÓI (WITH TIME PACE MARKER) */}
      <CbFunnelTelemetryRow
        chartPoints={chartPoints}
        isConfigured={isConfigured}
        revenue={data.revenue}
        targets={targets}
        greenFunnel={data.greenFunnel}
        retention={data.retention}
        elapsedRatioPercent={elapsedRatioPercent}
        daysInMonth={targets.daysInMonth}
        periodState={periodState}
        onOpenDrilldown={handleOpenDrilldown}
      />

      {/* TIER 4: DAILY ANALYSIS TABLE + FORECAST & UNIQUE PAX / PACING STATUS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <CbDailyAnalysisTableCard
          records={displayedDailyRecords}
          totalDaysCount={data.daily.length}
          dailyTotals={dailyTotals}
          dailyViewMode={dailyViewMode}
          onChangeDailyViewMode={setDailyViewMode}
          isConfigured={isConfigured}
          totalAttainmentPercent={data.revenue.totalAttainmentPercent}
        />

        <CbMonthlyForecastCard
          forecast={data.forecast}
          totalSalesTarget={targets.totalSalesTarget}
          isConfigured={isConfigured}
          uniquePaxCount={data.retention.uniquePaxCount}
          totalDoneVisits={data.meta.totalDoneVisits}
          uniquePaxPerVisit={data.meta.uniquePaxPerVisit}
          pacingStatus={pacingStatus}
          dailyPlanPace={targets.dailyPlanPace}
          packageUsageDoneTarget={targets.packageUsageDoneTarget}
          onOpenTargetConfig={handleOpenTargetConfig}
        />
      </div>

      {/* DRAWER CẤU HÌNH MỤC TIÊU */}
      <CbTargetConfigDrawer
        open={targetDrawerOpen}
        onClose={() => setTargetDrawerOpen(false)}
        form={targetForm}
        saving={targetSaving}
        onFinish={handleSaveTargetConfig}
        selectedMonth={selectedMonth}
        storeScope={storeScope}
        daysInMonth={targets.daysInMonth}
      />

      {/* DRAWER DRILLDOWN ĐƠN CHI TIẾT */}
      <CbDrilldownDrawer
        open={drilldownDrawerOpen}
        onClose={() => setDrilldownDrawerOpen(false)}
        title={drilldownTitle}
        loading={drilldownLoading}
        items={drilldownItems}
        error={drilldownError}
      />
    </div>
  );
}
