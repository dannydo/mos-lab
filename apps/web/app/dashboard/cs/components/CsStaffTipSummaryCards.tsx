'use client';

import React, { useMemo } from 'react';
import { Card, Row, Col, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { DollarSign, Gift, Heart } from 'lucide-react';
import { calculateFractionToday, type ReportComparisonMode } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import PeriodComparison from '../../../../components/ui/PeriodComparison';
import type { usePreviousReportPeriod } from '../../../../hooks/usePreviousReportPeriod';

interface SummaryTotals {
  tippedBookingsCount: number;
  totalCustomerTip: number;
  totalCsTipBonus: number;
}

interface CsStaffTipSummaryCardsProps {
  summary: SummaryTotals;
  previousSummary: SummaryTotals | null;
  previousPeriod: ReturnType<typeof usePreviousReportPeriod>;
  dateRange: [dayjs.Dayjs, dayjs.Dayjs] | null;
  comparisonMode: ReportComparisonMode;
  formatCurrency: (val: number) => string;
}

export default function CsStaffTipSummaryCards({
  summary,
  previousSummary,
  previousPeriod,
  dateRange,
  comparisonMode,
  formatCurrency,
}: CsStaffTipSummaryCardsProps) {
  const isDayMode = comparisonMode === 'day';
  const periodNoun = comparisonMode === 'week' ? 'tuần' : 'tháng';

  const elapsedRatioPercent = useMemo(() => {
    const now = dayjs();
    const currentHour = now.hour();
    const fractionToday = calculateFractionToday(currentHour);

    const start = dateRange?.[0]
      ? dayjs(dateRange[0])
      : dayjs().startOf(comparisonMode === 'week' ? 'isoWeek' : 'month');
    const end = dateRange?.[1] ? dayjs(dateRange[1]) : dayjs().endOf(comparisonMode === 'week' ? 'isoWeek' : 'month');

    if (now.isBefore(start, 'day')) return 0.1;
    if (now.isAfter(end, 'day')) return 100;

    const totalDays = end.diff(start, 'day') + 1;
    const daysPassed = now.diff(start, 'day');
    const elapsedDays = daysPassed + fractionToday;
    const r = Math.min(1.0, Math.max(0.001, elapsedDays / totalDays));
    return Math.round(r * 1000) / 10;
  }, [dateRange, comparisonMode]);

  const isPastPeriod = elapsedRatioPercent >= 100;
  const ratio = (elapsedRatioPercent || 100) / 100;

  const projectedTippedBookings = Math.round((summary.tippedBookingsCount || 0) / (ratio || 1));
  const projectedCustomerTip = Math.round((summary.totalCustomerTip || 0) / (ratio || 1));
  const projectedCsTipBonus = Math.round((summary.totalCsTipBonus || 0) / (ratio || 1));

  const renderForecastSubtext = (projectedVal: number, unit = '') => {
    if (isDayMode || !projectedVal) return null;

    if (isPastPeriod) {
      return (
        <Tooltip title={`Dữ liệu ${periodNoun} đã chốt (100% thời gian)`}>
          <div className="text-xs font-medium text-slate-500 mt-2 flex items-center justify-between border-t border-slate-700/20 pt-1.5 cursor-help opacity-70">
            <span>Thực tế chốt {periodNoun}:</span>
            <span className="tabular-nums font-medium text-slate-400 whitespace-nowrap">
              {unit === 'đ' ? formatCurrency(projectedVal) : `${projectedVal.toLocaleString('vi-VN')} ${unit}`}
            </span>
          </div>
        </Tooltip>
      );
    }

    return (
      <Tooltip
        title={`Đã trôi qua ${elapsedRatioPercent.toFixed(1)}% thời gian ${periodNoun} (Ca 09:00 - 21:00 + 2h buffer checkout)`}
      >
        <div className="text-xs font-medium text-slate-400 mt-2 flex items-center justify-between border-t border-slate-700/30 pt-1.5 cursor-help">
          <span role="img" aria-label={`Dự kiến cuối ${periodNoun}`} className="shrink-0 text-sm leading-none">
            🔮
          </span>
          <span className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            ~{unit === 'đ' ? formatCurrency(projectedVal) : `${projectedVal.toLocaleString('vi-VN')} ${unit}`}
          </span>
        </div>
      </Tooltip>
    );
  };

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} sm={12} md={8}>
        <Card className="shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 uppercase mb-1">Đơn Đặt Được Khách Tip</div>
          <div className="flex items-center gap-2 text-2xl font-bold tabular-nums text-pink-500">
            <AppIcon icon={Heart} size="md" />
            <span>{summary.tippedBookingsCount.toLocaleString('vi-VN')}</span>
          </div>
          <PeriodComparison
            comparison={previousPeriod?.comparison}
            currentValue={summary.tippedBookingsCount}
            previousValue={previousSummary?.tippedBookingsCount || 0}
            formatter={(value) => `${value.toLocaleString('vi-VN')} đơn`}
          />
          {renderForecastSubtext(projectedTippedBookings, 'đơn')}
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8}>
        <Card className="shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 uppercase mb-1">∑ Tip Khách Cho</div>
          <div className="flex items-center gap-2 text-2xl font-bold tabular-nums text-violet-500">
            <AppIcon icon={Gift} size="md" />
            <span>{formatCurrency(summary.totalCustomerTip)}</span>
          </div>
          <PeriodComparison
            comparison={previousPeriod?.comparison}
            currentValue={summary.totalCustomerTip}
            previousValue={previousSummary?.totalCustomerTip || 0}
            formatter={formatCurrency}
          />
          {renderForecastSubtext(projectedCustomerTip, 'đ')}
        </Card>
      </Col>
      <Col xs={24} sm={12} md={8}>
        <Card className="shadow-sm border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
          <div className="text-xs font-semibold text-slate-500 uppercase mb-1">∑ Thưởng CS Tip (% Share)</div>
          <div className="flex items-center gap-2 text-2xl font-bold tabular-nums text-pink-600 dark:text-pink-400">
            <AppIcon icon={DollarSign} size="md" />
            <span>{formatCurrency(summary.totalCsTipBonus)}</span>
          </div>
          <PeriodComparison
            comparison={previousPeriod?.comparison}
            currentValue={summary.totalCsTipBonus}
            previousValue={previousSummary?.totalCsTipBonus || 0}
            formatter={formatCurrency}
          />
          {renderForecastSubtext(projectedCsTipBonus, 'đ')}
        </Card>
      </Col>
    </Row>
  );
}
