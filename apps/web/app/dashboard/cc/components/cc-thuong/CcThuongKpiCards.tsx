import React from 'react';
import { Card, Tooltip } from 'antd';
import { DollarSign, Gift, ShoppingCart, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import dayjs from 'dayjs';
import { formatCompactVND } from '~/lib/format-utils';
import { AppIcon } from '~/components/ui';
import { CcForecastSubtext, computeCcComparisonTrend, getCcComparisonModeLabel } from '../CcPeriodComparison';
import type { CcThuongSummary } from './useCcThuongData';

type ComparisonMetric = 'totalComboSales' | 'totalProductSales' | 'totalSingleSales' | 'totalSales' | 'totalCcBonus';

interface CcThuongKpiCardsProps {
  isMobile: boolean;
  dailyBonusKpiColumns: number;
  includeVat: boolean;
  summary: CcThuongSummary | null;
  totalComboSales: number;
  salonComboSales?: number;
  totalProductSales: number;
  totalSingleSales: number;
  totalSales: number;
  totalCcBonus: number;
  projectedComboSales: number;
  projectedProductSales: number;
  projectedSingleSales: number;
  projectedTotalSales: number;
  projectedCcBonus: number;
  elapsedRatioPercent: number;
  isPastPeriod: boolean;
  periodNoun: string;
}

export const CcThuongKpiCards: React.FC<CcThuongKpiCardsProps> = ({
  isMobile,
  dailyBonusKpiColumns,
  includeVat,
  summary,
  totalComboSales,
  salonComboSales,
  totalProductSales,
  totalSingleSales,
  totalSales,
  totalCcBonus,
  projectedComboSales,
  projectedProductSales,
  projectedSingleSales,
  projectedTotalSales,
  projectedCcBonus,
  elapsedRatioPercent,
  isPastPeriod,
  periodNoun,
}) => {
  const dailyBonusKpiCardStyles = isMobile ? { body: { padding: 12 } } : undefined;
  const subtextSizeClass = isMobile ? 'text-[10px] leading-[1.35]' : 'text-xs';
  const gridClass =
    dailyBonusKpiColumns === 2
      ? 'grid-cols-2 gap-2'
      : dailyBonusKpiColumns === 3
        ? 'grid-cols-3 gap-3'
        : 'grid-cols-5 gap-3';

  const renderComparisonSubtext = (currentValue: number, metric: ComparisonMetric) => {
    const comparison = summary?.comparison;
    if (!comparison) return null;

    // The visible revenue figures respect the VAT switch, while Daily Bonus
    // remains a net bonus amount. Prefer canonical actualGross/actualNet from
    // the backend when available so comparison matches /dashboard/today exactly.
    let previousValue: number;
    if (metric === 'totalCcBonus') {
      previousValue = Math.round(comparison.totalCcBonus);
    } else if (comparison.actualComboGross !== undefined) {
      const actualMap: Record<Exclude<ComparisonMetric, 'totalCcBonus'>, number> = {
        totalComboSales: includeVat ? comparison.actualComboGross || 0 : comparison.actualComboNet || 0,
        totalProductSales: includeVat ? comparison.actualProductGross || 0 : comparison.actualProductNet || 0,
        totalSingleSales: includeVat ? comparison.actualSingleGross || 0 : comparison.actualSingleNet || 0,
        totalSales: includeVat ? comparison.actualTotalGross || 0 : comparison.actualTotalNet || 0,
      };
      previousValue = Math.round(actualMap[metric]);
    } else {
      const rawPreviousValue =
        metric === 'totalSales'
          ? comparison.totalComboSales + comparison.totalProductSales + comparison.totalSingleSales
          : comparison[metric];
      previousValue = Math.round(rawPreviousValue * (includeVat ? 1.08 : 1));
    }
    const { trend, percentage } = computeCcComparisonTrend(currentValue, previousValue);
    const modeLabel = getCcComparisonModeLabel(comparison.mode);
    const trendClass =
      trend === 'positive'
        ? 'text-emerald-600 dark:text-emerald-400'
        : trend === 'negative'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-slate-500 dark:text-slate-400';

    return (
      <Tooltip
        title={`So với cùng kỳ ${modeLabel} (${dayjs(comparison.dateFrom).format('DD/MM')} – ${dayjs(comparison.dateTo).format('DD/MM/YYYY')}): ${Math.round(previousValue).toLocaleString('vi-VN')} đ`}
      >
        <div
          className={`${subtextSizeClass} mt-2 flex items-center justify-between gap-2 border-t border-slate-300/60 dark:border-slate-700/30 pt-1.5 cursor-help`}
        >
          <span className={`tabular-nums inline-flex items-center gap-1 font-semibold whitespace-nowrap ${trendClass}`}>
            {trend === 'positive' ? (
              <AppIcon icon={TrendingUp} size={12} aria-hidden />
            ) : trend === 'negative' ? (
              <AppIcon icon={TrendingDown} size={12} aria-hidden />
            ) : null}
            {percentage}
          </span>
          <span className="tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Kỳ trước: {formatCompactVND(previousValue)}
          </span>
        </div>
      </Tooltip>
    );
  };

  const salonComboNet =
    summary?.salonComboNet !== undefined
      ? Math.round(summary.salonComboNet)
      : !includeVat && salonComboSales !== undefined
        ? Math.round(salonComboSales)
        : undefined;
  const ccComboNet =
    summary?.actualComboNet !== undefined
      ? Math.round(summary.actualComboNet)
      : !includeVat
        ? Math.round(totalComboSales)
        : undefined;
  const hasSalonComboDiff =
    (salonComboNet !== undefined &&
      ccComboNet !== undefined &&
      Math.abs(salonComboNet - ccComboNet) >= 1000) ||
    (salonComboSales !== undefined && Math.abs(Math.round(salonComboSales) - Math.round(totalComboSales)) >= 1000);
  const salonDeltaNet =
    salonComboNet !== undefined && ccComboNet !== undefined ? Math.max(0, salonComboNet - ccComboNet) : undefined;
  const displaySalonNet =
    salonComboNet ??
    (salonComboSales !== undefined ? Math.round(includeVat ? salonComboSales / 1.08 : salonComboSales) : undefined);
  const comboVatLabel = includeVat ? 'Đã gồm VAT 8%' : 'Chưa VAT 8%';

  const cards: Array<{
    metric: ComparisonMetric;
    title: React.ReactNode;
    value: number;
    projected: number;
    valueColorClass: string;
    cardBorderClass?: string;
    icon: LucideIcon;
    scopeNote?: React.ReactNode;
  }> = [
    {
      metric: 'totalComboSales',
      title: (
        <Tooltip
          title={
            hasSalonComboDiff && displaySalonNet !== undefined
              ? `Nhóm CC Active (${comboVatLabel}): ${Math.round(totalComboSales).toLocaleString('vi-VN')} đ${
                  includeVat && ccComboNet !== undefined ? ` (${ccComboNet.toLocaleString('vi-VN')} đ chưa VAT)` : ''
                }. Toàn salon ($CB Live, chưa VAT 8%): ${displaySalonNet.toLocaleString('vi-VN')} đ${
                  salonDeltaNet !== undefined && salonDeltaNet >= 1000
                    ? ` (gồm +${salonDeltaNet.toLocaleString('vi-VN')} đ Ngoài CC / Training CC-006)`
                    : ''
                }.`
              : `Doanh thu Combo nhóm CC Active (${comboVatLabel}).`
          }
        >
          <span className="inline-flex items-center gap-1.5 cursor-help">
            <span>Doanh Thu Combo</span>
            <span className="rounded px-1 py-0.2 text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-300">
              Nhóm CC
            </span>
          </span>
        </Tooltip>
      ),
      value: totalComboSales,
      projected: projectedComboSales,
      valueColorClass: 'text-blue-500 dark:text-blue-400',
      icon: Gift,
      scopeNote:
        hasSalonComboDiff && displaySalonNet !== undefined ? (
          <div
            data-testid="cc-combo-salon-reconciliation"
            className={`${subtextSizeClass} mt-1.5 rounded-lg border border-blue-200/80 bg-blue-50/75 px-2 py-1 text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300 tabular-nums`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="truncate font-medium">$CB Live Net:</span>
              <span className="font-bold whitespace-nowrap">{formatCompactVND(displaySalonNet)}</span>
            </div>
            {salonDeltaNet !== undefined && salonDeltaNet >= 1000 ? (
              <div className="text-[10.5px] text-slate-600 dark:text-slate-400 truncate">
                +{formatCompactVND(salonDeltaNet).replace(/\s*đ$/, '')} Ngoài CC / CVL
              </div>
            ) : null}
          </div>
        ) : null,
    },
    {
      metric: 'totalProductSales',
      title: 'Doanh Thu Sản Phẩm',
      value: totalProductSales,
      projected: projectedProductSales,
      valueColorClass: 'text-purple-700 dark:text-purple-400',
      icon: ShoppingCart,
    },
    {
      metric: 'totalSingleSales',
      title: 'Doanh Thu Single',
      value: totalSingleSales,
      projected: projectedSingleSales,
      valueColorClass: 'text-orange-600 dark:text-orange-400',
      icon: Sparkles,
    },
    {
      metric: 'totalSales',
      title: (
        <Tooltip title="Tổng doanh thu nhóm CC Active (Combo + Sản phẩm + Single)">
          <span className="cursor-help">∑ Doanh Thu</span>
        </Tooltip>
      ),
      value: totalSales,
      projected: projectedTotalSales,
      valueColorClass: 'text-green-600 dark:text-green-400',
      icon: TrendingUp,
    },
    {
      metric: 'totalCcBonus',
      title: '∑ Thưởng CC Bonus',
      value: totalCcBonus,
      projected: projectedCcBonus,
      valueColorClass: 'text-amber-500',
      cardBorderClass: 'border-amber-500/70',
      icon: DollarSign,
    },
  ];

  return (
    <div className={`cc-daily-bonus-stat-grid mb-4 w-full grid ${gridClass}`}>
      {cards.map((card) => (
        <Card
          key={card.metric}
          variant="outlined"
          className={`shadow-sm rounded-xl flex flex-col justify-between min-w-0 ${card.cardBorderClass || ''}`}
          styles={dailyBonusKpiCardStyles}
        >
          <div>
            <div className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{card.title}</div>
            <div
              className={`inline-flex items-center gap-1.5 font-bold tabular-nums whitespace-nowrap ${
                isMobile ? 'text-xl' : 'text-2xl'
              } ${card.valueColorClass}`}
            >
              <AppIcon icon={card.icon} size="md" aria-hidden />
              <span>{formatCompactVND(card.value)}</span>
            </div>
            {card.scopeNote}
          </div>
          {renderComparisonSubtext(card.value, card.metric)}
          <CcForecastSubtext
            projectedValue={card.projected}
            isPastPeriod={isPastPeriod}
            periodNoun={periodNoun}
            elapsedRatioPercent={elapsedRatioPercent}
            hasComparison={Boolean(summary?.comparison)}
            isMobile={isMobile}
          />
        </Card>
      ))}
    </div>
  );
};
