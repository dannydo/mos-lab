import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DEFAULT_CAREER_PROGRESSION_CONFIG, type StaffCareerStatus } from '@mos-lab/shared';
import { RealStaffSimulationCard } from '../components/RealStaffSimulationCard';
import {
  computeAdditionalTippedCustomersNeeded,
  computeQuestMetricsSummary,
  resolveTargetRequirements,
} from '../components/real-staff-simulation-card/simulationTypesAndHelpers';

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    career: {
      getCvPlusRewards: vi.fn().mockResolvedValue(null),
    },
  },
}));

function buildCamTienStatus(overrides?: Partial<StaffCareerStatus['metrics']>): StaffCareerStatus {
  return {
    staffId: 99,
    staffName: 'Cẩm Tiên',
    currentRole: 'CV',
    targetRole: 'CV_PLUS',
    status: 'IN_PROGRESS',
    period: 'last_30_days',
    targetOrders: 330,
    metrics: {
      ordersCount: 366,
      periodOrders: 107,
      fixCount: 0,
      fixRate: 0,
      totalTip: 1_959_160,
      tipRatioAboveShop: -0.041,
      staffTipRate: 0.355,
      shopTipRate: 0.37,
      targetTipRate: 0.389,
      tippedOrdersCount: 38,
      storeId: 16,
      branchName: 'Estella Place',
      branchCode: 'EP',
      happinessIndex: 0.71,
      happyCount: 56,
      totalHi: 79,
      bananaCount: 29,
      bananaBalance: 500,
      selfComboCount: 8,
      selfComboRate: 0.08,
      monthsInRole: 6,
      qaAudit: {
        totalAudits: 0,
        requiredAudits: 4,
        passedAudits: 0,
        failedAudits: 0,
        weeklyAuditRate: 0,
        hasFailedAudit: false,
        isPassed: false,
        latestResult: 'PENDING',
      },
      ...overrides,
    },
    qualifiedQuests: {
      foundationCompleted: false,
      bossTrialCompleted: false,
      qaAuditCompleted: false,
      allPassed: false,
    },
    recommendedAction: 'CONTINUE_TRAINING',
  };
}

describe('Career Path Tip Customers Needed', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  describe('computeAdditionalTippedCustomersNeeded', () => {
    it('calculates consecutive tipped customers needed for Cam Tien (38/107 -> 44/113, +6 customers)', () => {
      const result = computeAdditionalTippedCustomersNeeded({
        tippedOrdersCount: 38,
        totalOrdersCount: 107,
        targetTipRate: 0.389,
        isAlreadyPassed: false,
      });

      expect(result).toEqual({
        additionalCustomersNeeded: 6,
        projectedTippedCount: 44,
        projectedTotalOrders: 113,
        projectedTipRatePercent: 38.9,
      });
    });

    it('returns 0 additional customers when already passed', () => {
      const result = computeAdditionalTippedCustomersNeeded({
        tippedOrdersCount: 45,
        totalOrdersCount: 107,
        targetTipRate: 0.389,
        isAlreadyPassed: true,
      });

      expect(result?.additionalCustomersNeeded).toBe(0);
    });

    it('handles 0 orders gracefully by requiring 1 consecutive tipped customer', () => {
      const result = computeAdditionalTippedCustomersNeeded({
        tippedOrdersCount: 0,
        totalOrdersCount: 0,
        targetTipRate: 0.389,
        isAlreadyPassed: false,
      });

      expect(result).toEqual({
        additionalCustomersNeeded: 1,
        projectedTippedCount: 1,
        projectedTotalOrders: 1,
        projectedTipRatePercent: 100,
      });
    });

    it('returns null when targetTipRate >= 1 (impossible guard)', () => {
      const result = computeAdditionalTippedCustomersNeeded({
        tippedOrdersCount: 10,
        totalOrdersCount: 20,
        targetTipRate: 1.0,
        isAlreadyPassed: false,
      });

      expect(result).toBeNull();
    });

    it('tracks dynamic What-If slider changes in simTipCustomersNeeded while preserving actual tipCustomersNeeded', () => {
      const status = buildCamTienStatus();
      const targetReq = resolveTargetRequirements(DEFAULT_CAREER_PROGRESSION_CONFIG, false);

      const untouched = computeQuestMetricsSummary({
        status,
        targetReq,
        isTargetCvPlusPlus: false,
        localOrders: 366,
        sliderTipRate: 35.5,
      });
      expect(untouched.tipCustomersNeeded).toBe(6);
      expect(untouched.simTipCustomersNeeded).toBe(6);

      const raised = computeQuestMetricsSummary({
        status,
        targetReq,
        isTargetCvPlusPlus: false,
        localOrders: 366,
        sliderTipRate: 37.5,
      });
      expect(raised.tipCustomersNeeded).toBe(6);
      expect(raised.simTipCustomersNeeded).toBeLessThan(6);
      expect(raised.simTipCustomersNeeded).toBeGreaterThan(0);

      const passed = computeQuestMetricsSummary({
        status,
        targetReq,
        isTargetCvPlusPlus: false,
        localOrders: 366,
        sliderTipRate: 40,
      });
      expect(passed.tipCustomersNeeded).toBe(6);
      expect(passed.simTipCustomersNeeded).toBe(0);
    });
  });

  describe('RealStaffSimulationCard synchronized tip customers needed UI', () => {
    it('shows consecutive tipped customers needed across Gate 3 (collapsed & expanded), What-If Slider 4, and Mobile Badge, and fixes 38/107 denominator', async () => {
      const status = buildCamTienStatus();

      render(
        <RealStaffSimulationCard
          status={status}
          config={DEFAULT_CAREER_PROGRESSION_CONFIG}
          sliderOrders={366}
          setSliderOrders={vi.fn()}
          sliderCombo={8}
          setSliderCombo={vi.fn()}
        />
      );

      // Wait for useEffect syncing sliderTipRate to 35.5%
      await waitFor(() => {
        const gate3 = document.getElementById('gate-card-3');
        expect(gate3?.textContent).toContain('Cần thêm 6 khách tip liên tiếp');
      });

      // What-If Slider 4 shows synchronized count
      expect(screen.getAllByText(/Cần thêm 6 khách tip liên tiếp/i).length).toBeGreaterThanOrEqual(2);

      // Mobile quest badge shows +6 khách tip
      const mobileBadge = screen.getByTestId('badge-quest-tip');
      expect(mobileBadge.textContent).toContain('+6 khách tip');

      // Expand Gate 3
      fireEvent.click(screen.getByText(/3\. Tip > 5% TB Estella Place/i));

      const gate3 = document.getElementById('gate-card-3');
      expect(gate3?.textContent).toContain('38/107 ca');
      expect(gate3?.textContent).not.toContain('38/366 ca');

      const banner = screen.getByTestId('tip-customers-needed-banner');
      expect(banner.textContent).toContain('6 khách tip liên tiếp');
      expect(banner.textContent).toContain('44/113 ca (38.9%)');
    });

    it('hides tip-customers-needed banner and shows Vượt chuẩn when staff already meets tip target', async () => {
      const passedStatus = buildCamTienStatus({
        tippedOrdersCount: 45,
        periodOrders: 107,
        staffTipRate: 0.421,
        tipRatioAboveShop: 0.138,
        shopTipRate: 0.37,
        targetTipRate: 0.389,
      });

      render(
        <RealStaffSimulationCard
          status={passedStatus}
          config={DEFAULT_CAREER_PROGRESSION_CONFIG}
          sliderOrders={366}
          setSliderOrders={vi.fn()}
          sliderCombo={8}
          setSliderCombo={vi.fn()}
        />
      );

      await waitFor(() => {
        const gate3 = document.getElementById('gate-card-3');
        expect(gate3?.textContent).toContain('42.1%');
      });

      fireEvent.click(screen.getByText(/3\. Tip > 5% TB Estella Place/i));

      const gate3 = document.getElementById('gate-card-3');
      expect(gate3?.textContent).toContain('45/107 ca');
      expect(gate3?.textContent).toContain('✓ Vượt chuẩn');
      expect(screen.queryByTestId('tip-customers-needed-banner')).toBeNull();
    });
  });
});
