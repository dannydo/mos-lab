import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { computeCcComparisonTrend, getCcPeriodNoun } from '../CcPeriodComparison';
import { CcDiamondSummaryCards } from '../cc-diamond-tab/CcDiamondSummaryCards';
import { CcTipSummaryCards } from '../cc-tip-tab/CcTipSummaryCards';
import { CcXoaySummaryCards } from '../cc-xoay-tab/CcXoaySummaryCards';
import { CcThuongMobileSummaryStrip } from '../cc-thuong/CcThuongMobileSummaryStrip';
import CcIncomeSummaryCards from '~/components/cc-thu-nhap/CcIncomeSummaryCards';
import { CcIncomeForecastSubtext } from '../cc-thu-nhap-tab/CcIncomeForecastSubtext';

vi.mock('~/context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

afterEach(() => {
  cleanup();
});

describe('CC Period Comparison & Forecast Uniformity (MOS-FEAT-279)', () => {
  it('computes percentage trends and Vietnamese period nouns consistently', () => {
    expect(computeCcComparisonTrend(120, 100)).toEqual({
      difference: 20,
      trend: 'positive',
      percentage: '+20.0%',
    });
    expect(computeCcComparisonTrend(80, 100)).toEqual({
      difference: -20,
      trend: 'negative',
      percentage: '-20.0%',
    });
    expect(computeCcComparisonTrend(0, 0)).toEqual({
      difference: 0,
      trend: 'neutral',
      percentage: '0%',
    });
    expect(computeCcComparisonTrend(50, 0)).toEqual({
      difference: 50,
      trend: 'positive',
      percentage: 'Mới',
    });
    expect(getCcPeriodNoun('month')).toBe('tháng');
    expect(getCcPeriodNoun('week')).toBe('tuần');
    expect(getCcPeriodNoun('day')).toBe('ngày');
  });

  it('renders Kỳ trước and Dự kiến on all Diamond summary cards including zero-value bonus cards', () => {
    render(
      <CcDiamondSummaryCards
        comparison={{
          mode: 'month',
          dateFrom: '2026-10-01',
          dateTo: '2026-10-30',
          totalReferralGuests: 19,
          totalDiamondBonus: 0,
        }}
        totalReferrals={21}
        totalBonus={0}
        topCc={null}
        projectedReferrals={22}
        projectedBonus={0}
        isDayMode={false}
        isPastPeriod={false}
        periodNoun="tháng"
        elapsedRatioPercent={95}
      />
    );

    expect(screen.getByText('Kỳ trước: 19 khách')).toBeInTheDocument();
    expect(screen.getByText('~22 khách')).toBeInTheDocument();
    expect(screen.getAllByText('Dự kiến:').length).toBe(2);
    expect(screen.getByText(/~0\s*₫/)).toBeInTheDocument();
  });

  it('renders Kỳ trước and Dự kiến on Tip and Xoay summary cards even in day/week mode', () => {
    const { rerender } = render(
      <CcTipSummaryCards
        summary={{
          totalCcTipBonus: 8_000_000,
          totalCustomerTip: 40_000_000,
          avgTipRatePercent: 40,
          totalTippedVisits: 400,
          totalVisits: 1000,
          comparison: {
            mode: 'month',
            dateFrom: '2026-10-01',
            dateTo: '2026-10-30',
            totalCcTipBonus: 10_000_000,
            totalCustomerTip: 50_000_000,
            totalTippedVisits: 500,
            totalVisits: 1200,
          },
        }}
        projectedTotalCcTipBonus={8_500_000}
        projectedTotalCustomerTip={42_500_000}
        isDayMode
        isPastPeriod={false}
        periodNoun="ngày"
        elapsedRatioPercent={50}
      />
    );

    expect(screen.getByText('Kỳ trước: 10M đ')).toBeInTheDocument();
    expect(screen.getByText('Kỳ trước: 50M đ')).toBeInTheDocument();
    expect(screen.getByText('~8.5M đ')).toBeInTheDocument();
    expect(screen.getByText('~42.5M đ')).toBeInTheDocument();

    rerender(
      <CcXoaySummaryCards
        summary={{
          totalCheckins: 300,
          totalPoints: 9000,
          totalBonus: 1_200_000,
          comparison: {
            mode: 'month',
            dateFrom: '2026-10-01',
            dateTo: '2026-10-30',
            totalCheckins: 350,
            totalPoints: 10500,
            totalBonus: 1_500_000,
          },
        }}
        projectedCheckins={600}
        projectedPoints={18000}
        projectedBonus={2_400_000}
        isMonthMode={false}
        isDayMode={false}
        isPastPeriod={false}
        periodNoun="tuần"
        elapsedRatioPercent={50}
      />
    );

    expect(screen.getByText('~600 lượt')).toBeInTheDocument();
    expect(screen.getByText('~18.000 pts')).toBeInTheDocument();
    expect(screen.getByText('~2.4M đ')).toBeInTheDocument();
    expect(screen.getByText('Kỳ trước: 1.5M đ')).toBeInTheDocument();
  });

  it('renders Thu Nhập summary cards with uniform Kỳ trước + Dự kiến labels including 0đ cards', () => {
    render(
      <CcIncomeSummaryCards
        summary={{
          totalHourlyWage: 20_000_000,
          totalCcXoayBonus: 3_000_000,
          totalComboProductBonus: 2_000_000,
          totalMinigameBonus: 0,
          totalCcTipBonus: 8_000_000,
          totalExtraSupport: 0,
          totalTrainingMentorshipBonus: 0,
          totalHolidayBasePay: 0,
          totalHolidayPremiumPay: 0,
          totalHolidayPayrollAddition: 0,
          totalDiamondBonus: 0,
          grandTotalIncome: 33_000_000,
          comparison: {
            mode: 'month',
            dateFrom: '2026-10-01',
            dateTo: '2026-10-30',
            totalHourlyWage: 22_000_000,
            totalCcXoayBonus: 4_000_000,
            totalComboProductBonus: 2_500_000,
            totalMinigameBonus: 0,
            totalCcTipBonus: 9_000_000,
            totalDiamondBonus: 0,
            grandTotalIncome: 37_500_000,
          },
        }}
        projectedSummary={{
          projectedHourlyWage: 21_000_000,
          projectedCcXoayBonus: 3_200_000,
          projectedComboProductBonus: 2_100_000,
          projectedCcTipBonus: 8_400_000,
          projectedMinigameBonus: 0,
          projectedTotalIncome: 34_700_000,
        }}
        renderForecastSubtext={(val) => (
          <CcIncomeForecastSubtext
            projectedVal={val}
            isPastPeriod={false}
            periodNoun="tháng"
            elapsedRatioPercent={95}
            isMobile={false}
          />
        )}
        isDark
      />
    );

    expect(screen.getAllByText('Dự kiến:').length).toBe(6);
    expect(screen.queryByText(/Cuối tháng:/)).toBeNull();
    expect(screen.getByText('~34.7M đ')).toBeInTheDocument();
    expect(screen.getByText('Kỳ trước: 37.5M đ')).toBeInTheDocument();
  });

  it('renders mobile wallet strip comparison and forecast for Daily Bonus', () => {
    render(
      <CcThuongMobileSummaryStrip
        leaderboardData={[]}
        totalSales={550_000_000}
        totalCcBonus={2_400_000}
        projectedTotalSales={560_000_000}
        projectedCcBonus={2_500_000}
        isPastPeriod={false}
        isDayMode={false}
        includeVat
        comparison={{
          mode: 'month',
          dateFrom: '2026-10-01',
          dateTo: '2026-10-30',
          totalComboSales: 300_000_000,
          totalProductSales: 10_000_000,
          totalSingleSales: 190_000_000,
          totalSales: 500_000_000,
          totalCcBonus: 4_800_000,
          actualTotalGross: 794_000_000,
          actualTotalNet: 735_000_000,
        }}
      />
    );

    expect(screen.getByText(/KT 794M đ/)).toBeInTheDocument();
    expect(screen.getByText(/KT 4\.8M đ/)).toBeInTheDocument();
    expect(screen.getByText(/~560M đ/)).toBeInTheDocument();
    expect(screen.getByText(/~2\.5M đ/)).toBeInTheDocument();
  });
});
