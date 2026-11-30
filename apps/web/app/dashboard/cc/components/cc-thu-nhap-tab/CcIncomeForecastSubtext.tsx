'use client';

import React from 'react';
import { CcForecastSubtext } from '../CcForecastSubtext';

interface CcIncomeForecastSubtextProps {
  projectedVal: number;
  isDayMode?: boolean;
  isPastPeriod: boolean;
  periodNoun: string;
  elapsedRatioPercent: number;
  isMobile: boolean;
  hasComparison?: boolean;
}

export function CcIncomeForecastSubtext({
  projectedVal,
  isPastPeriod,
  periodNoun,
  elapsedRatioPercent,
  isMobile,
  hasComparison = true,
}: CcIncomeForecastSubtextProps) {
  return (
    <CcForecastSubtext
      projectedValue={projectedVal}
      isPastPeriod={isPastPeriod}
      periodNoun={periodNoun}
      elapsedRatioPercent={elapsedRatioPercent}
      hasComparison={hasComparison}
      isMobile={isMobile}
      compact
      showWhenZero
    />
  );
}
