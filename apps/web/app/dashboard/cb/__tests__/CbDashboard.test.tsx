import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { CbLiveTelemetryResponse } from '@mos-lab/shared';
import CbLiveTelemetryWidget from '../components/CbLiveTelemetryWidget';
import { CbTopRevenueCards } from '../components/cb-live-telemetry-widget/CbTopRevenueCards';
import CbDashboardPage from '../page';
import { apiClient } from '../../../../lib/api-client';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock('../../../../context/ThemeContext', () => ({
  useTheme: () => ({
    themeMode: 'dark',
    toggleTheme: vi.fn(),
  }),
}));

const buildMockTelemetryResponse = (): CbLiveTelemetryResponse => ({
  targets: {
    configured: true,
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA' as const,
    comboSalesTarget: 450_000_000,
    productSalesTarget: 10_000_000,
    totalSalesTarget: 460_000_000,
    dailyPlanPace: 14_838_710,
    greenFunnelBookTarget: 780,
    greenFunnelDoneTarget: 540,
    greenFunnelConversionTarget: 10.0,
    packageUsageDoneTarget: 1000,
    repeatComboSalesTarget: 349_000_000,
    aovPackageUsageTarget: 5_550_000,
    daysInMonth: 31,
  },
  revenue: {
    comboSalesNet: 53_100_000,
    productSalesNet: 1_000_000,
    debtCollectedNet: 4_199_667,
    debtCollectedOrderCount: 1,
    totalSalesNet: 58_299_667,
    comboOrderCount: 15,
    comboItemCount: 15,
    productOrderCount: 1,
    productItemCount: 1,
    comboAov: 3_540_000,
    comboAttainmentPercent: 11.8,
    productAttainmentPercent: 10.0,
    totalAttainmentPercent: 12.7,
    shortfallOrSurplus: -401_700_333,
    elapsedRatioPercent: 19.4,
    projectedComboSalesNet: 273_711_340,
    projectedProductSalesNet: 5_154_639,
    projectedTotalSalesNet: 300_513_747,
  },
  greenFunnel: {
    greenVisitsCount: 88,
    greenVisitsTarget: 540,
    greenComboOrdersCount: 10,
    closingRatePercent: 11.4,
    benchmarkRatePercent: 10.0,
    progressPercent: 16.3,
    status: 'EXCEEDING' as const,
    greenBookingsCount: 780,
  },
  retention: {
    balanceDeductionVisitsCount: 184,
    packageUsageNonGreenVisitsCount: 170,
    targetVisits: 1000,
    repurchaseOrdersCount: 5,
    repurchaseComboSalesNet: 21_400_000,
    uniquePaxCount: 165,
    progressPercent: 18.4,
  },
  attribution: {
    vongXanh: {
      sourceGroup: 'VONG_XANH' as const,
      name: '1. Vòng Xanh',
      doneVisitsCount: 88,
      comboOrderCount: 10,
      comboItemCount: 10,
      comboSalesNet: 31_700_000,
      comboAov: 3_170_000,
    },
    dungGoiNgoaiVx: {
      sourceGroup: 'DUNG_GOI_NGOAI_VX' as const,
      name: '2. Dùng Gói Ngoài VX',
      doneVisitsCount: 170,
      comboOrderCount: 5,
      comboItemCount: 5,
      comboSalesNet: 21_400_000,
      comboAov: 4_280_000,
    },
    leKhac: {
      sourceGroup: 'LE_KHAC' as const,
      name: '3. Khách Lẻ Khác',
      doneVisitsCount: 0,
      comboOrderCount: 0,
      comboItemCount: 0,
      comboSalesNet: 0,
      comboAov: 0,
    },
    totalComboSalesNet: 53_100_000,
    totalComboOrderCount: 15,
    totalDoneVisitsCount: 258,
    reconciliationStatus: 'MATCHED' as const,
  },
  daily: [
    {
      date: '2026-12-05',
      displayDate: '05/12',
      comboSalesNet: 20_600_000,
      productSalesNet: 400_000,
      totalSalesNet: 21_000_000,
      greenVisitsCount: 14,
      greenComboOrdersCount: 2,
      packageUsageVisitsCount: 40,
      packageUsageComboOrdersCount: 1,
      varianceToPace: 6_161_290,
      cumulativeSales: 47_200_000,
      targetCumulativeSales: 74_193_550,
      dailyPlanTarget: 14_838_710,
      isClosedDate: true,
    },
    {
      date: '2026-12-06',
      displayDate: '06/12',
      comboSalesNet: 11_100_000,
      productSalesNet: 0,
      totalSalesNet: 11_100_000,
      greenVisitsCount: 13,
      greenComboOrdersCount: 1,
      packageUsageVisitsCount: 28,
      packageUsageComboOrdersCount: 1,
      varianceToPace: -3_738_710,
      cumulativeSales: 58_300_000,
      targetCumulativeSales: 89_032_260,
      dailyPlanTarget: 14_838_710,
      isClosedDate: true,
    },
    {
      date: '2026-12-07',
      displayDate: '07/12',
      comboSalesNet: 0,
      productSalesNet: 0,
      totalSalesNet: 0,
      greenVisitsCount: 0,
      greenComboOrdersCount: 0,
      packageUsageVisitsCount: 0,
      packageUsageComboOrdersCount: 0,
      varianceToPace: 0,
      cumulativeSales: 58_300_000,
      targetCumulativeSales: 103_870_970,
      dailyPlanTarget: 14_838_710,
      isClosedDate: false,
    },
  ],
  forecast: {
    last7DaysAvg: 15_000_000,
    last7DaysTotal: 58_300_000,
    remainingDays: 25,
    forecastTotal: 433_300_000,
    forecastPercent: 94.2,
    forecastVariance: -26_700_000,
    summaryFormula: 'Thực tế lũy kế + 25 ngày còn lại × 15M/ngày',
    status: 'BORDERLINE' as const,
  },
  meta: {
    lastSyncAt: new Date().toISOString(),
    dateFrom: '2026-12-01',
    dateTo: '2026-12-31',
    month: '2026-12',
    isCurrentMonth: true,
    periodState: 'in_progress' as const,
    storeScope: 'DE_THAM_ESTELLA',
    pacingStatus: 'SÁT MỤC TIÊU' as const,
    uniquePaxPerVisit: 1.65,
    totalDoneVisits: 272,
  },
});

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    kpi: {
      getCbLiveTelemetry: vi.fn(),
      saveCbTargetConfig: vi.fn(),
      getCbDrilldown: vi.fn().mockResolvedValue([]),
    },
  },
}));

describe('$CB Sales Command Board (MOS-FEAT-156)', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.mocked(apiClient.kpi.getCbLiveTelemetry).mockResolvedValue(buildMockTelemetryResponse());
    vi.mocked(apiClient.kpi.getCbDrilldown).mockResolvedValue([]);
  });

  it('renders standalone Sales Command Board with 4-tier layout, pace markers, and merged Unique Pax', async () => {
    render(<CbLiveTelemetryWidget />);

    expect(await screen.findByText('$CB SALES COMMAND BOARD')).toBeInTheDocument();
    expect(screen.getByText('DOANH SỐ GÓI')).toBeInTheDocument();
    expect(screen.getByText('SẢN PHẨM')).toBeInTheDocument();
    expect(screen.getByText('TỔNG DOANH SỐ')).toBeInTheDocument();
    expect(screen.getByText('NHỊP KẾ HOẠCH')).toBeInTheDocument();

    // Attribution stacked card without hardcoded 47 + 55 + 3
    expect(screen.getByText(/Đối Soát Nguồn Doanh Số Gói/i)).toBeInTheDocument();
    expect(screen.getByText(/Khớp 100% Ba Nguồn Gói/i)).toBeInTheDocument();
    expect(screen.queryByText('47 + 55 + 3 = 105')).toBeNull();

    // Funnel cards show time-elapsed markers and speed delta vs expected pace
    expect(screen.getByText('Vòng Xanh')).toBeInTheDocument();
    expect(screen.getByText('Khách Đang Dùng Gói')).toBeInTheDocument();
    expect(screen.getAllByTestId('funnel-time-marker')).toHaveLength(2);
    expect(screen.getByText('▼ -17')).toBeInTheDocument();
    expect(screen.getByText('⏱ Nhịp nay: 105 (19.4%)')).toBeInTheDocument();
    expect(screen.getByText('🔮 ~454')).toBeInTheDocument();
    expect(screen.getByText('≈ -10')).toBeInTheDocument();
    expect(screen.getByText('⏱ Nhịp nay: 194 (19.4%)')).toBeInTheDocument();
    expect(screen.getByText('🔮 ~948')).toBeInTheDocument();

    // Daily table defaults to TO_TODAY (hides future 07/12 row until Cả tháng clicked)
    expect(screen.getByText('Phân Tích Theo Ngày')).toBeInTheDocument();
    expect(screen.getByText('06/12')).toBeInTheDocument();
    expect(screen.queryByText('07/12')).toBeNull();
    fireEvent.click(screen.getByText('Cả tháng (3)'));
    expect(screen.getByText('07/12')).toBeInTheDocument();

    // Merged forecast + Unique Pax / Pacing Status card
    expect(screen.getByText('Dự Báo Chốt Tháng')).toBeInTheDocument();
    expect(screen.getByText(/Khách Hàng Duy Nhất/i)).toBeInTheDocument();
    expect(screen.getByText(/Cảnh Báo Nhịp/i)).toBeInTheDocument();
  });

  it('syncs externalMonth in embedded mode, removes duplicate banner, and prevents (i) click from opening drilldown', async () => {
    render(<CbLiveTelemetryWidget embedded externalMonth="2026-12" />);

    expect(await screen.findByText('Tháng 12/2026')).toBeInTheDocument();
    expect(screen.queryByText('$CB SALES COMMAND BOARD')).toBeNull();
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ĐT' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'EP' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ĐT+EP' })).toBeNull();
    expect(apiClient.kpi.getCbLiveTelemetry).toHaveBeenCalledWith({
      month: '2026-12',
      storeScope: 'DE_THAM_ESTELLA',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Chi tiết chỉ số Vòng Xanh' }));
    expect(apiClient.kpi.getCbDrilldown).not.toHaveBeenCalled();
  });

  it('renders the standalone Dashboard $CB page with collapsible MOS-002 canon details', async () => {
    render(<CbDashboardPage />);
    expect(await screen.findByText('$CB SALES COMMAND BOARD')).toBeInTheDocument();
    expect(screen.getByText(/Kinh Thánh Wings MOS-002/i)).toBeInTheDocument();
  });

  it('displays debt collection revenue inside Total Sales card and opens DEBT_COLLECTION drilldown (MOS-BUG-280)', () => {
    const onOpenDrilldown = vi.fn();
    render(
      <CbTopRevenueCards
        revenue={{
          comboSalesNet: 0,
          productSalesNet: 0,
          debtCollectedNet: 1_414_352,
          debtCollectedOrderCount: 1,
          totalSalesNet: 1_414_352,
          comboOrderCount: 0,
          comboItemCount: 0,
          productOrderCount: 0,
          productItemCount: 0,
          comboAov: 0,
          totalAttainmentPercent: 0,
        }}
        targets={{
          configured: false,
          month: '2026-12',
          storeScope: 'DE_THAM',
          comboSalesTarget: 0,
          productSalesTarget: 0,
          totalSalesTarget: 0,
          dailyPlanPace: 0,
          greenFunnelBookTarget: 780,
          greenFunnelDoneTarget: 540,
          greenFunnelConversionTarget: 10,
          packageUsageDoneTarget: 1000,
          repeatComboSalesTarget: 349_000_000,
          aovPackageUsageTarget: 5_550_000,
          daysInMonth: 31,
        }}
        isConfigured={false}
        periodState="in_progress"
        onOpenDrilldown={onOpenDrilldown}
      />
    );

    expect(screen.getByText('Gói + SP + Thu nợ')).toBeInTheDocument();
    expect(screen.getByText(/\+ Thu nợ cũ: 1\.414\.352 đ \(1 phiếu\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('TỔNG DOANH SỐ'));
    expect(onOpenDrilldown).toHaveBeenCalledWith('DEBT_COLLECTION', 'Danh sách Thu Nợ Hóa Đơn Cũ (Chưa VAT)');
  });

  it('opens drilldown drawer for DOANH SỐ GÓI and SẢN PHẨM and renders returned rows or error state (MOS-BUG-286)', async () => {
    const getCbDrilldownMock = vi.mocked(apiClient.kpi.getCbDrilldown);
    getCbDrilldownMock
      .mockResolvedValueOnce([
        {
          id: 340857,
          bookingDateStart: '2026-12-06 13:00',
          storeName: 'Estella Place',
          customerName: 'Amy',
          amountNet: 8800000,
          category: 'COMBO',
          details: 'Nguồn: Vòng Xanh • Flawless Mink 880',
        },
      ])
      .mockRejectedValueOnce(new Error('Lỗi tải dữ liệu sản phẩm'));

    render(<CbLiveTelemetryWidget />);
    await screen.findByText('DOANH SỐ GÓI');

    fireEvent.click(screen.getByText('DOANH SỐ GÓI'));
    expect(await screen.findByText('#340857 • Amy')).toBeInTheDocument();
    expect(screen.getByText('Nguồn: Vòng Xanh • Flawless Mink 880')).toBeInTheDocument();

    fireEvent.click(screen.getByText('SẢN PHẨM'));
    expect(await screen.findByText('Lỗi tải dữ liệu sản phẩm')).toBeInTheDocument();
    expect(screen.queryByText('#340857 • Amy')).not.toBeInTheDocument();
  });

  it('displays Nhóm CC (Daily Bonus) reconciliation inside DOANH SỐ GÓI when ccGroupComboSalesNet differs from Toàn salon (MOS-BUG-295)', () => {
    const mock = buildMockTelemetryResponse();
    mock.revenue.comboSalesNet = 180_724_000;
    mock.revenue.ccGroupComboSalesNet = 150_714_000;
    mock.revenue.nonCcComboSalesNet = 30_010_000;

    render(
      <CbTopRevenueCards
        revenue={mock.revenue}
        targets={mock.targets}
        isConfigured
        periodState="in_progress"
        onOpenDrilldown={vi.fn()}
      />
    );

    expect(screen.getByText('Toàn salon')).toBeInTheDocument();
    const rec = screen.getByTestId('cb-combo-cc-reconciliation');
    expect(rec.textContent).toContain('Daily Bonus (Nhóm CC)');
    expect(rec.textContent).toContain('150,7M');
    expect(rec.textContent).toContain('30,0M');
  });
});
