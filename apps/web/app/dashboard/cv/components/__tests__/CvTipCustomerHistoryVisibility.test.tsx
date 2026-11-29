import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import type { ResponsiveTier } from '@mos-lab/shared';
import CvTipTab from '../CvTipTab';
import { CvTipMobileDetailSheet } from '../cv-tip-tab/CvTipMobileDetailSheet';
import { apiClient } from '~/lib/api-client';

let mockTier: ResponsiveTier = 'desktop';
let mockViewportSize = { width: 1440, height: 900 };

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    kpi: {
      getCvTipLeaderboard: vi.fn(),
      getCvTipRecords: vi.fn(),
      getCvTipCustomerHistory: vi.fn(),
    },
  },
}));

vi.mock('~/context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'light' }),
}));

vi.mock('~/hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => mockTier,
  useViewportSize: () => mockViewportSize,
  getViewportSize: () => mockViewportSize,
}));

vi.mock('~/hooks/usePreviousReportPeriod', () => ({
  usePreviousReportPeriod: () => null,
}));

vi.mock('~/hooks/useTableConfig', () => ({
  useTableConfig: (_key: string, cols: unknown[]) => ({
    loading: false,
    columns: cols,
    rawConfig: [],
    configVisible: false,
    openConfig: vi.fn(),
    closeConfig: vi.fn(),
    saveConfig: vi.fn(),
    resetConfig: vi.fn(),
  }),
}));

const SAMPLE_LEADERBOARD = {
  leaderboard: [
    {
      rank: 1,
      technicianId: 47510,
      displayName: 'Tú Trinh',
      avatar: null,
      store: 'DT',
      totalVisits: 5,
      tippedVisits: 3,
      tipRatePercent: 60,
      totalCustomerTipAmount: 150000,
      totalCvTipBonus: 105000,
      targetCompletionRate: 100,
    },
  ],
  summary: {
    totalCvTipBonus: 105000,
    totalCustomerTip: 150000,
    avgTipRatePercent: 60,
    totalTippedVisits: 3,
    totalVisits: 5,
  },
};

const SAMPLE_RECORDS_SUMMARY = {
  totalVisits: 5,
  tippedVisits: 3,
  nonTippedVisits: 2,
  tipRatePercent: 60,
  totalCustomerTip: 150000,
  totalCvTipBonus: 105000,
};

const SAMPLE_RECORD = {
  orderId: 8001,
  serviceId: 12001,
  checkinTime: '2026-11-28 10:00:00',
  clientId: 33732,
  clientName: 'Ngọc Anh',
  store: 'DT',
  serviceName: 'Hyperlight 770',
  techName: 'Tú Trinh',
  avatar: null,
  totalCustomerTip: 50000,
  cvTipAmount: 35000,
  cvTipPercentage: 70,
  tipStatus: 'Tipped' as const,
};

describe('CV Tip Customer History Visibility [MOS-FEAT-267]', () => {
  const dateRange: [dayjs.Dayjs, dayjs.Dayjs] = [dayjs('2026-11-01'), dayjs('2026-11-30')];

  beforeEach(() => {
    mockTier = 'desktop';
    mockViewportSize = { width: 1440, height: 900 };
    vi.mocked(apiClient.kpi.getCvTipLeaderboard).mockResolvedValue(SAMPLE_LEADERBOARD);
    vi.mocked(apiClient.kpi.getCvTipCustomerHistory).mockResolvedValue({
      data: [
        {
          orderId: 8001,
          checkinTime: '2026-11-28 10:00:00',
          clientId: 33732,
          clientName: 'Ngọc Anh',
          store: 'DT',
          lashSets: 'Hyperlight 770',
          cvNames: 'Tú Trinh',
          ccInName: 'Minh Thư',
          ccOutName: 'Minh Thư',
          bookerName: 'Thuỳ Linh',
          totalCustomerTip: 50000,
          tipStatus: 'Tipped',
        },
      ],
      total: 1,
      summary: { totalVisits: 1, tippedVisits: 1, nonTippedVisits: 0 },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    window.localStorage.removeItem('mos_user');
  });

  it('hides customer "X/Y lần tip" button and blocks customer history modal for CVL', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 22, role: 'cvl' }));
    vi.mocked(apiClient.kpi.getCvTipRecords).mockResolvedValue({
      data: [SAMPLE_RECORD],
      total: 1,
      canViewCustomerTipHistory: false,
      summary: SAMPLE_RECORDS_SUMMARY,
    });

    render(<CvTipTab dateRange={dateRange} selectedStore="ALL" comparisonMode="month" />);

    await waitFor(() => {
      expect(screen.getByText('Ngọc Anh')).toBeInTheDocument();
    });

    expect(screen.queryByText(/lần tip/i)).toBeNull();
    expect(screen.queryByText(/Lịch sử ghé tiệm/i)).toBeNull();
    expect(apiClient.kpi.getCvTipCustomerHistory).not.toHaveBeenCalled();
  });

  it('shows customer "X/Y lần tip" button and opens customer history modal for FM', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 3, role: 'fm' }));
    vi.mocked(apiClient.kpi.getCvTipRecords).mockResolvedValue({
      data: [{ ...SAMPLE_RECORD, clientTippedVisits: 3, clientTotalVisits: 5 }],
      total: 1,
      canViewCustomerTipHistory: true,
      summary: SAMPLE_RECORDS_SUMMARY,
    });

    render(<CvTipTab dateRange={dateRange} selectedStore="ALL" comparisonMode="month" />);

    const triggerBtn = await screen.findByRole('button', { name: /3 trên 5 lượt ghé của Ngọc Anh/i });
    expect(triggerBtn).toBeInTheDocument();

    fireEvent.click(triggerBtn);

    await waitFor(() => {
      expect(apiClient.kpi.getCvTipCustomerHistory).toHaveBeenCalledWith({ clientId: 33732 });
      expect(screen.getByText(/Lịch sử ghé tiệm — Ngọc Anh/i)).toBeInTheDocument();
    });
  });

  it('disables opening customer history from CvTipMobileDetailSheet when canViewCustomerTip is false', async () => {
    const onOpenCustomerHistory = vi.fn();
    vi.mocked(apiClient.kpi.getCvTipRecords).mockResolvedValue({
      data: [SAMPLE_RECORD],
      total: 1,
      canViewCustomerTipHistory: false,
      summary: SAMPLE_RECORDS_SUMMARY,
    });

    render(
      <CvTipMobileDetailSheet
        open={true}
        onClose={vi.fn()}
        entry={SAMPLE_LEADERBOARD.leaderboard[0]}
        dateRange={dateRange}
        selectedStore="ALL"
        onOpenCustomerHistory={onOpenCustomerHistory}
        canViewCustomerTip={false}
      />
    );

    const rowName = await screen.findByText('Ngọc Anh');
    fireEvent.click(rowName);
    expect(onOpenCustomerHistory).not.toHaveBeenCalled();
  });
});
