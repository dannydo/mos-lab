'use client';

import React from 'react';
import { Card, Col, Row } from 'antd';
import type { CcXoayReportResponse } from '@mos-lab/shared';
import { formatCompactVND } from '~/lib/format-utils';
import CcPeriodComparison, { CcForecastSubtext } from '../CcPeriodComparison';

interface CcXoaySummaryCardsProps {
  summary?: CcXoayReportResponse['summary'];
  projectedCheckins: number;
  projectedPoints: number;
  projectedBonus: number;
  isMonthMode: boolean;
  isDayMode: boolean;
  isPastPeriod: boolean;
  periodNoun: string;
  elapsedRatioPercent: number;
}

export function CcXoaySummaryCards({
  summary,
  projectedCheckins,
  projectedPoints,
  projectedBonus,
  isPastPeriod,
  periodNoun,
  elapsedRatioPercent,
}: CcXoaySummaryCardsProps) {
  const totalCheckins = summary?.totalCheckins || 0;
  const totalPoints = summary?.totalPoints || 0;
  const totalBonus = summary?.totalBonus || 0;
  const hasComparison = Boolean(summary?.comparison);

  return (
    <Row gutter={[12, 12]} className="cc-xoay-summary-row">
      <Col xs={24} sm={8}>
        <Card size="small" variant="outlined" className="h-full shadow-sm rounded-xl">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">∑ Lượt CC Xoay</div>
          <div className="flex items-baseline gap-1.5">
            <span className="tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {totalCheckins.toLocaleString('vi-VN')}
            </span>
            <span className="text-sm font-medium text-slate-600 dark:text-slate-400">lượt</span>
          </div>
          <CcPeriodComparison
            comparison={summary?.comparison}
            currentValue={totalCheckins}
            previousValue={summary?.comparison?.totalCheckins || 0}
            formatter={(value) => `${value.toLocaleString('vi-VN')} lượt`}
          />
          <CcForecastSubtext
            projectedValue={projectedCheckins}
            formatter={(value) => `${value.toLocaleString('vi-VN')} lượt`}
            hasComparison={hasComparison}
            isPastPeriod={isPastPeriod}
            periodNoun={periodNoun}
            elapsedRatioPercent={elapsedRatioPercent}
          />
        </Card>
      </Col>

      <Col xs={24} sm={8}>
        <Card size="small" variant="outlined" className="h-full shadow-sm rounded-xl">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">∑ Điểm CC</div>
          <div className="tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {totalPoints.toLocaleString('vi-VN')}
          </div>
          <CcPeriodComparison
            comparison={summary?.comparison}
            currentValue={totalPoints}
            previousValue={summary?.comparison?.totalPoints || 0}
            formatter={(value) => value.toLocaleString('vi-VN')}
          />
          <CcForecastSubtext
            projectedValue={projectedPoints}
            formatter={(value) => `${value.toLocaleString('vi-VN')} pts`}
            hasComparison={hasComparison}
            isPastPeriod={isPastPeriod}
            periodNoun={periodNoun}
            elapsedRatioPercent={elapsedRatioPercent}
          />
        </Card>
      </Col>

      <Col xs={24} sm={8}>
        <Card size="small" variant="outlined" className="h-full shadow-sm rounded-xl">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">∑ Thưởng CC Xoay</div>
          <div className="tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {formatCompactVND(Number(totalBonus))}
          </div>
          <CcPeriodComparison
            comparison={summary?.comparison}
            currentValue={totalBonus}
            previousValue={summary?.comparison?.totalBonus || 0}
            formatter={formatCompactVND}
          />
          <CcForecastSubtext
            projectedValue={projectedBonus}
            formatter={formatCompactVND}
            hasComparison={hasComparison}
            isPastPeriod={isPastPeriod}
            periodNoun={periodNoun}
            elapsedRatioPercent={elapsedRatioPercent}
          />
        </Card>
      </Col>
    </Row>
  );
}
