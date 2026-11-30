import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DEFAULT_CAREER_PROGRESSION_CONFIG, type StaffCareerStatus } from '@mos-lab/shared';
import { computeHudMetrics } from '../career-path.constants';
import { RealStaffSimulationCard } from '../components/RealStaffSimulationCard';
import {
  computeQuestMetricsSummary,
  resolveTargetRequirements,
} from '../components/real-staff-simulation-card/simulationTypesAndHelpers';
import { formatHiPercent, getHiStatus } from '../components/staff-career-selector/staffCareerMetrics';

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    career: {
      getCvPlusRewards: vi.fn().mockResolvedValue(null),
    },
  },
}));

function buildStaffStatus(happinessIndex: number | null): StaffCareerStatus {
  return {
    staffId: 62,
    staffName: 'Tuyết Ngọc ☘️',
    currentRole: 'CV',
    targetRole: 'CV_PLUS',
    status: 'IN_PROGRESS',
    period: 'last_30_days',
    targetOrders: 330,
    metrics: {
      ordersCount: 329,
      periodOrders: 100,
      fixCount: 0,
      fixRate: 0,
      totalTip: 1_500_000,
      tipRatioAboveShop: 0.08,
      staffTipRate: 0.442,
      shopTipRate: 0.409,
      targetTipRate: 0.429,
      tippedOrdersCount: 44,
      storeId: 16,
      branchName: 'Estella Place',
      branchCode: 'EP',
      happinessIndex,
      happyCount: happinessIndex === null ? 0 : Math.round(happinessIndex * 100),
      totalHi: happinessIndex === null ? 0 : 100,
      bananaCount: 30,
      bananaBalance: 433,
      selfComboCount: 8,
      selfComboRate: 0.097,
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

describe('Career Path HI Consistency (Desktop vs iPhone)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('evaluates boundary HI 0.696 (< 0.7) consistently as NOT passed across Desktop selector, Quest Summary, HUD, and iPhone badge', () => {
    expect(formatHiPercent(0.696)).toBe(69.6);
    expect(getHiStatus(0.696, 0.7)).toBe('near');

    const status = buildStaffStatus(0.696);
    const targetReq = resolveTargetRequirements(DEFAULT_CAREER_PROGRESSION_CONFIG, false);
    const quest = computeQuestMetricsSummary({
      status,
      targetReq,
      isTargetCvPlusPlus: false,
      localOrders: 329,
      sliderTipRate: 44.2,
    });

    expect(quest.isHiPassed).toBe(false);
    expect(quest.hiPercent).toBe(69.6);
    expect(quest.hiGapPercent).toBe(0.4);

    const hudItems = computeHudMetrics(status.metrics, 'CV_PLUS', DEFAULT_CAREER_PROGRESSION_CONFIG);
    const hiHud = hudItems?.find((item) => item.id === 5);
    expect(hiHud?.isPassed).toBe(false);
    expect(hiHud?.value).toBe('69.6%');
    expect(hiHud?.tooltip).toContain('chuẩn ≥ 70%');

    render(
      <RealStaffSimulationCard
        status={status}
        config={DEFAULT_CAREER_PROGRESSION_CONFIG}
        sliderOrders={329}
        setSliderOrders={vi.fn()}
        sliderCombo={10}
        setSliderCombo={vi.fn()}
      />
    );

    const mobileHiBadge = screen.getByTestId('badge-quest-hi');
    expect(mobileHiBadge.textContent).toContain('69.6%');
    expect(mobileHiBadge.textContent).toContain('Thiếu 0.4%');

    const gate5 = document.getElementById('gate-card-5');
    expect(gate5?.textContent).toContain('5. Chỉ số HI ≥ 70%');
    expect(gate5?.textContent).toContain('69.6%');
    expect(gate5?.textContent).toContain('CẦN GẮN KẾT');
  });

  it('evaluates exact threshold HI 0.7 as passed across all views', () => {
    expect(formatHiPercent(0.7)).toBe(70);
    expect(getHiStatus(0.7, 0.7)).toBe('passed');

    const status = buildStaffStatus(0.7);
    const targetReq = resolveTargetRequirements(DEFAULT_CAREER_PROGRESSION_CONFIG, false);
    const quest = computeQuestMetricsSummary({
      status,
      targetReq,
      isTargetCvPlusPlus: false,
      localOrders: 329,
      sliderTipRate: 44.2,
    });

    expect(quest.isHiPassed).toBe(true);
    expect(quest.hiPercent).toBe(70);
    expect(quest.hiGapPercent).toBeNull();

    render(
      <RealStaffSimulationCard
        status={status}
        config={DEFAULT_CAREER_PROGRESSION_CONFIG}
        sliderOrders={329}
        setSliderOrders={vi.fn()}
        sliderCombo={10}
        setSliderCombo={vi.fn()}
      />
    );

    const mobileHiBadge = screen.getByTestId('badge-quest-hi');
    expect(mobileHiBadge.textContent).toContain('70%');
    expect(mobileHiBadge.textContent).toContain('✓ HI ≥ 70%');
  });

  it('preserves genuine 0% HI instead of falling back to 75%', () => {
    expect(formatHiPercent(0)).toBe(0);
    expect(getHiStatus(0, 0.7)).toBe('failed');
  });

  it('renders null HI as missing data (— / Chưa có HI) rather than fabricating a passing score', () => {
    expect(formatHiPercent(null)).toBeNull();
    expect(getHiStatus(null, 0.7)).toBe('none');

    const status = buildStaffStatus(null);
    const targetReq = resolveTargetRequirements(DEFAULT_CAREER_PROGRESSION_CONFIG, false);
    const quest = computeQuestMetricsSummary({
      status,
      targetReq,
      isTargetCvPlusPlus: false,
      localOrders: 329,
      sliderTipRate: 44.2,
    });

    expect(quest.isHiPassed).toBe(false);
    expect(quest.hiPercent).toBeNull();
    expect(quest.hiGapPercent).toBeNull();

    render(
      <RealStaffSimulationCard
        status={status}
        config={DEFAULT_CAREER_PROGRESSION_CONFIG}
        sliderOrders={329}
        setSliderOrders={vi.fn()}
        sliderCombo={10}
        setSliderCombo={vi.fn()}
      />
    );

    const mobileHiBadge = screen.getByTestId('badge-quest-hi');
    expect(mobileHiBadge.textContent).toContain('—');
    expect(mobileHiBadge.textContent).toContain('Chưa có HI');

    const gate5 = document.getElementById('gate-card-5');
    expect(gate5?.textContent).toContain('CHƯA CÓ HI');
  });
});
