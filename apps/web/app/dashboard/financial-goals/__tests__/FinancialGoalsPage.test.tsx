import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConfigProvider } from 'antd';
import FinancialGoalsPage from '../page';
import { apiClient } from '../../../../lib/api-client';
import { FinancialGoalsOverview } from '@mos-lab/shared';

// Mock next/navigation
const mockPush = vi.fn();
const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  useSearchParams: () => ({
    get: (param: string) => (param === 'month' ? '2026-11' : null),
  }),
}));

const mockOverview: FinancialGoalsOverview = {
  month: '2026-11',
  daysInMonth: 30,
  workDaysElapsed: 7,
  workDaysRemaining: 23,
  periodStatus: 'IN_PROGRESS',
  pacingRatio: 0.23,
  isConfigured: true,
  includeVat: true,
  config: {
    month: '2026-11',
    totalRevenueTarget: 900_000_000,
    comboRevenueTarget: 575_000_000,
    retailRevenueTarget: 275_000_000,
    productRevenueTarget: 50_000_000,
  },
  kpiMain: {
    key: 'total',
    label: 'Tổng Doanh Thu',
    target: 900_000_000,
    actual: 149_119_720,
    percent: 16.6,
    gap: -57_880_280,
    remaining: 750_880_280,
    surplus: 0,
    isAchieved: false,
    pacingStatus: 'BEHIND',
    pacingStatusLabel: 'Chậm nhịp',
    dailyRequired: 32_646_969,
    sharePercent: 100,
  },
  kpiSub: {
    combo: {
      key: 'combo',
      label: 'Doanh Thu Combo',
      target: 575_000_000,
      actual: 92_075_200,
      percent: 16.0,
      gap: -40_174_800,
      remaining: 482_924_800,
      surplus: 0,
      isAchieved: false,
      pacingStatus: 'BEHIND',
      pacingStatusLabel: 'Chậm nhịp',
      dailyRequired: 20_996_730,
      sharePercent: 61.7,
    },
    retail: {
      key: 'retail',
      label: 'Doanh Thu Khách Lẻ',
      target: 275_000_000,
      actual: 51_544_520,
      percent: 18.7,
      gap: -11_705_480,
      remaining: 223_455_480,
      surplus: 0,
      isAchieved: false,
      pacingStatus: 'BEHIND',
      pacingStatusLabel: 'Chậm nhịp',
      dailyRequired: 9_715_456,
      sharePercent: 34.6,
    },
    product: {
      key: 'product',
      label: 'Doanh Thu Sản Phẩm',
      target: 50_000_000,
      actual: 5_500_000,
      percent: 11.0,
      gap: -6_000_000,
      remaining: 44_500_000,
      surplus: 0,
      isAchieved: false,
      pacingStatus: 'BEHIND',
      pacingStatusLabel: 'Chậm nhịp',
      dailyRequired: 1_934_783,
      sharePercent: 3.7,
    },
  },
  dailyBreakdown: [
    {
      date: '2026-11-01',
      dayOfWeek: 'CN',
      totalRevenue: 33_691_680,
      comboRevenue: 26_298_000,
      retailRevenue: 7_393_680,
      productRevenue: 0,
      cumulativeTotal: 33_691_680,
      orderCount: 64,
    },
  ],
};

describe('FinancialGoalsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.spyOn(apiClient.financialGoals, 'getMonths').mockResolvedValue(['2026-11', '2026-10']);
    vi.spyOn(apiClient.financialGoals, 'getOverview').mockResolvedValue(mockOverview);
  });

  it('renders page with default VAT ON state and displays 149.119.720đ', async () => {
    render(<FinancialGoalsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Mục Tiêu Tài Chính – Tháng 11\/2026/i)).toBeDefined();
    });

    // Check VAT 8% toggle
    expect(screen.getByRole('switch', { name: /bật hoặc bỏ thuế vat 8%/i })).toBeDefined();
    expect(screen.getByText('Bật')).toBeDefined();

    // Check gross actuals
    expect(await screen.findByText('149.119.720đ')).toBeDefined();
    expect(screen.getAllByText('Đã gồm 8% VAT').length).toBeGreaterThanOrEqual(1);
  });

  it('toggles VAT OFF when user clicks the VAT toggle switch', async () => {
    const mockOverviewWithoutVat: FinancialGoalsOverview = {
      ...mockOverview,
      includeVat: false,
      kpiMain: {
        ...mockOverview.kpiMain,
        actual: 138_073_815,
      },
    };

    let resolveVat!: (data: FinancialGoalsOverview) => void;
    const pendingVat = new Promise<FinancialGoalsOverview>((resolve) => {
      resolveVat = resolve;
    });
    const getOverviewSpy = vi
      .spyOn(apiClient.financialGoals, 'getOverview')
      .mockResolvedValueOnce(mockOverview)
      .mockReturnValueOnce(pendingVat);

    render(<FinancialGoalsPage />);

    await waitFor(() => {
      expect(screen.getByText('149.119.720đ')).toBeDefined();
    });

    const vatToggle = screen.getByRole('switch', { name: /bật hoặc bỏ thuế vat 8%/i });
    expect(vatToggle.getAttribute('aria-checked')).toBe('true');

    // Click toggle to turn OFF VAT
    fireEvent.click(vatToggle);

    await waitFor(() => {
      expect(getOverviewSpy).toHaveBeenCalledWith('2026-11', false);
      expect(localStorage.getItem('financial_goals_include_vat')).toBe('false');
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining('vat=false'));
    });
    expect(screen.queryByText('149.119.720đ')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Đang tải');
    resolveVat(mockOverviewWithoutVat);
    expect(await screen.findByText('138.073.815đ')).toBeDefined();
  });

  it('keeps the latest month when a previous request completes late', async () => {
    let resolveNovember!: (data: FinancialGoalsOverview) => void;
    const november = new Promise<FinancialGoalsOverview>((resolve) => {
      resolveNovember = resolve;
    });
    vi.mocked(apiClient.financialGoals.getOverview)
      .mockReturnValueOnce(november)
      .mockResolvedValueOnce({
        ...mockOverview,
        month: '2026-12',
        kpiMain: { ...mockOverview.kpiMain, actual: 659_483_126 },
        kpiSub: {
          combo: { ...mockOverview.kpiSub.combo, actual: 461_863_150 },
          retail: { ...mockOverview.kpiSub.retail, actual: 191_508_863 },
          product: { ...mockOverview.kpiSub.product, actual: 6_111_113 },
        },
      });

    render(<FinancialGoalsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Tháng tiếp theo' }));
    await screen.findByText('659.483.126đ');
    await act(async () => resolveNovember(mockOverview));
    expect(screen.getByText('Tổng Doanh Thu Tháng 12/2026')).toBeDefined();
    for (const amount of ['659.483.126đ', '461.863.150đ', '191.508.863đ', '6.111.113đ']) {
      expect(screen.getByText(amount)).toBeDefined();
    }
    expect(screen.queryByText('149.119.720đ')).toBeNull();
  });

  it('hides the previous month on network failure and retries the selected month', async () => {
    vi.mocked(apiClient.financialGoals.getOverview)
      .mockResolvedValueOnce(mockOverview)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({ ...mockOverview, month: '2026-10' });

    render(<FinancialGoalsPage />);
    await screen.findByText('149.119.720đ');
    fireEvent.click(screen.getByRole('button', { name: 'Tháng trước' }));
    expect((await screen.findByRole('alert')).textContent).toContain('kiểm tra kết nối');
    expect(screen.queryByText('149.119.720đ')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Tổng Doanh Thu Tháng 10/2026')).toBeDefined();
    expect(apiClient.financialGoals.getOverview).toHaveBeenLastCalledWith('2026-10', true);
  });

  it('opens and closes FinancialGoalConfigModal when clicking the close icon', async () => {
    render(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <FinancialGoalsPage />
      </ConfigProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /cài đặt kpi/i }).hasAttribute('disabled')).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: /cài đặt kpi/i }));

    await waitFor(() => {
      expect(screen.getByText(/Cài Đặt Mục Tiêu Tài Chính Tháng 2026-11/i)).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /close/i }));

    await waitFor(() => {
      const wrap = document.querySelector('.ant-modal-wrap');
      expect(wrap === null || (wrap as HTMLElement).style.display === 'none').toBe(true);
    });
  });
});
