import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '~/lib/api-client';
import { IosCreateBookingSheet } from '../../modals/booking/IosCreateBookingSheet';
import { Screen11ProductUpsell } from '../Screen11ProductUpsell';
import { Screen12CheckoutBilling } from '../Screen12CheckoutBilling';
import type { BookingItem } from '../../../state/mockData';
import { computeFreshBillingLineTotals } from '../../../state/iosBillingMath';

vi.mock('../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

function makeLogBooking(overrides: Partial<BookingItem> = {}): BookingItem {
  return {
    id: 888001,
    orderNumber: 'BK-888001',
    customerId: 998001,
    customerName: 'Chị Phương Anh',
    customerPhone: '0909888001',
    customerVisits: 5,
    customerNote: 'Lịch log bán gói (khách không làm mi)',
    diamondBalance: 0,
    timeSlot: '14:30 (15m)',
    time12h: '2:30 PM',
    serviceDuration: 15,
    serviceName: 'Lịch Log Bán Gói (Không làm mi)',
    servicePrice: 0,
    serviceType: 'Log',
    isPackageSaleOnly: true,
    assignedStaffId: 46272,
    assignedStaffName: 'Thảo Ly',
    assignedStaffTier: 'CVL',
    checkInStaffId: 46272,
    checkInStaffName: 'Thảo Ly',
    checkOutStaffId: 46272,
    checkOutStaffName: 'Thảo Ly',
    status: 'SERVICING',
    progress: { currentStep: 12, elapsedSeconds: 0, timerRunning: false },
    comboLiveStatus: {
      isComboLive: true,
      upsellOpportunity: false,
      comboName: 'Combo Cũ Đang Còn',
      remainingSessions: 2,
      normalRemaining: 1,
      retainRemaining: 1,
    },
    ...overrides,
  };
}

describe('MOS-BUG-277: Bán gói không làm mi (Lịch Log) Frontend Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient.ios, 'getServiceCatalog').mockResolvedValue({
      success: true,
      services: [
        { serviceId: 77, serviceName: 'HyperLight 4X 770', serviceGroup: 'LashesTop', price: 770000, durationMinute: 70 },
      ],
    });
    vi.spyOn(apiClient.ios, 'lookupCustomers').mockResolvedValue({
      success: true,
      customers: [],
    });
    vi.spyOn(apiClient.ios, 'getPromotions').mockResolvedValue({
      success: true,
      promotions: [],
    });
  });

  it('IosCreateBookingSheet opens in PACKAGE_SALE_LOG mode, hides lash picker, and submits serviceType Log with 0đ price', async () => {
    const createSpy = vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: true,
      bookingId: 900123456,
      customerId: 950123456,
      booking: makeLogBooking({ id: 900123456 }),
    });
    const onCreated = vi.fn();

    render(
      <IosCreateBookingSheet
        isOpen
        initialBookingKind="PACKAGE_SALE_LOG"
        onClose={() => {}}
        isSimulationMode
        selectedStoreId={6}
        targetDate="2026-11-29"
        actorStaffId={46272}
        onCreated={onCreated}
      />
    );

    expect(screen.getByText(/Lịch Log Bán Gói · Không làm mi/i)).toBeTruthy();
    expect(screen.queryByText(/Dịch vụ nối mi dự kiến/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    fireEvent.change(screen.getByPlaceholderText(/Chị Bảo Ngọc/i), { target: { value: 'Chị Bảo Châu' } });
    fireEvent.click(screen.getByRole('button', { name: /TẠO LỊCH LOG BÁN GÓI/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceType: 'Log',
        isPackageSaleOnly: true,
        servicePrice: 0,
        serviceDuration: 15,
      })
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('Screen11ProductUpsell preserves 100% sessions and 0đ lash charge in Log mode', () => {
    const onGoToBilling = vi.fn();
    render(
      <Screen11ProductUpsell
        booking={makeLogBooking()}
        actor={{
          staffId: 46272,
          name: 'Thảo Ly',
          tier: 'CVL',
          avatar: '',
          badgeLabel: 'CVL',
        }}
        onBack={() => {}}
        onGoToBilling={onGoToBilling}
        onOpenAddUnderMink={() => {}}
      />
    );

    expect(screen.getByTestId('package-sale-log-upsell-banner')).toBeTruthy();
    expect(screen.queryByTestId('add-under-mink-cta-upsell')).toBeNull();

    // Select a combo package from card -> verify 0đ (Không làm mi · Lịch Log)
    fireEvent.click(screen.getByRole('button', { name: /Mua gói Combo/i }));
    expect(screen.getByText(/Không làm mi · Lịch Log/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Checkout$/i }));
    expect(onGoToBilling).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedCombo: expect.objectContaining({
          todaySingleServiceWaived: false,
          todayUsageMode: 'RETAIL_OR_VOUCHER',
        }),
        comboRedemption: null,
      })
    );
  });

  it('Screen12CheckoutBilling & computeFreshBillingLineTotals bill only the combo + VAT with 0đ lash charge', () => {
    const logBookingWithCombo = makeLogBooking({
      selectedCombo: {
        id: 'hyperlight-4x-4t1',
        name: 'Combo HyperLight 4X (3+1)',
        price: 2310000,
        bonus: 20000,
        sessions: 4,
        ruleName: '3 tặng 1',
        todaySingleServiceWaived: false,
        todayUsageMode: 'RETAIL_OR_VOUCHER',
      },
    });

    const totals = computeFreshBillingLineTotals(logBookingWithCombo);
    expect(totals.serviceTotal).toBe(0);
    expect(totals.comboTotal).toBe(2310000);
    expect(totals.vatAmount).toBe(Math.round(2310000 * 0.08));

    render(
      <Screen12CheckoutBilling
        booking={logBookingWithCombo}
        actor={{
          staffId: 46272,
          name: 'Thảo Ly',
          tier: 'CVL',
          avatar: '',
          badgeLabel: 'CVL',
        }}
        onBack={() => {}}
        onChoosePayment={() => {}}
        onEditService={() => {}}
        onOpenAddUnderMink={() => {}}
      />
    );

    expect(screen.queryByLabelText('Đổi dịch vụ')).toBeNull();
    expect(screen.queryByTestId('add-under-mink-cta-checkout')).toBeNull();
    expect(screen.getAllByText('2.310.000đ').length).toBeGreaterThanOrEqual(1);
  });
});
