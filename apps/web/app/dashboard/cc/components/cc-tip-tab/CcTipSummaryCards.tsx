'use client';

import React from 'react';
import { Card, Col, Row } from 'antd';
import { DollarSign, Gift } from 'lucide-react';
import type { CcTipLeaderboardResponse } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import { formatCompactVND } from '~/lib/format-utils';
import CcPeriodComparison, { CcForecastSubtext } from '../CcPeriodComparison';

interface CcTipSummaryCardsProps {
  summary: CcTipLeaderboardResponse['summary'];
  projectedTotalCcTipBonus: number;
  projectedTotalCustomerTip: number;
  isDayMode: boolean;
  isPastPeriod: boolean;
  periodNoun: string;
  elapsedRatioPercent: number;
}

export function CcTipSummaryCards({
  summary,
  projectedTotalCcTipBonus,
  projectedTotalCustomerTip,
  isPastPeriod,
  periodNoun,
  elapsedRatioPercent,
}: CcTipSummaryCardsProps) {
  const hasComparison = Boolean(summary.comparison);

  return (
    <Row gutter={[16, 16]} className="cc-tip-summary-row">
      <Col xs={24} sm={12}>
        <Card
          variant="outlined"
          className="h-full shadow-lg border border-amber-500/20 bg-gradient-to-br from-amber-500/10 to-transparent rounded-xl"
        >
          <div className="flex h-full flex-col justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                ∑ Thưởng CC Tip (20%)
              </div>
              <div className="flex items-center gap-2">
                <AppIcon icon={Gift} size={22} className="text-amber-500 shrink-0" />
                <span className="tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                  {formatCompactVND(Number(summary.totalCcTipBonus || 0))}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-2">
                Thực nhận 20% tiền tip từ khách hàng
              </div>
              <CcPeriodComparison
                comparison={summary.comparison}
                currentValue={summary.totalCcTipBonus}
                previousValue={summary.comparison?.totalCcTipBonus || 0}
                formatter={formatCompactVND}
              />
            </div>
            <CcForecastSubtext
              projectedValue={projectedTotalCcTipBonus}
              hasComparison={hasComparison}
              isPastPeriod={isPastPeriod}
              periodNoun={periodNoun}
              elapsedRatioPercent={elapsedRatioPercent}
            />
          </div>
        </Card>
      </Col>

      <Col xs={24} sm={12}>
        <Card
          variant="outlined"
          className="h-full shadow-lg border border-purple-500/20 bg-gradient-to-br from-purple-500/10 to-transparent rounded-xl"
        >
          <div className="flex h-full flex-col justify-between">
            <div>
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1">∑ Tip</div>
              <div className="flex items-center gap-2">
                <AppIcon icon={DollarSign} size={22} className="text-purple-500 shrink-0" />
                <span className="tabular-nums text-2xl font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                  {formatCompactVND(Number(summary.totalCustomerTip || 0))}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-2">
                Tổng số tiền tip khách hàng để lại
              </div>
              <CcPeriodComparison
                comparison={summary.comparison}
                currentValue={summary.totalCustomerTip}
                previousValue={summary.comparison?.totalCustomerTip || 0}
                formatter={formatCompactVND}
              />
            </div>
            <CcForecastSubtext
              projectedValue={projectedTotalCustomerTip}
              hasComparison={hasComparison}
              isPastPeriod={isPastPeriod}
              periodNoun={periodNoun}
              elapsedRatioPercent={elapsedRatioPercent}
            />
          </div>
        </Card>
      </Col>
    </Row>
  );
}
