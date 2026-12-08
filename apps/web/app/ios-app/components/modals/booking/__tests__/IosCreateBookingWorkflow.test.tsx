import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getVietnamDateYmd, type IosBookingItem } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { IosCreateBookingSheet } from '../IosCreateBookingSheet';
import { addDaysToYmd } from '../iosCreateBookingHelpers';
import { Screen14ThermalReceiptDone } from '../../../screens/Screen14ThermalReceiptDone';

vi.mock('../../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

const MOCK_SERVICES = [
  {
    serviceId: 8,
    serviceName: 'Tháo Mi (Removal)',
    serviceGroup: 'LashesTop',
    serviceType: 'Removal',
    price: 100000,
    durationMinute: 30,
  },
  {
    serviceId: 1,
    serviceName: 'Classic 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 550000,
    durationMinute: 90,
  },
  {
    serviceId: 11,
    serviceName: 'Dặm Classic 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Retain',
    price: 350000,
    durationMinute: 60,
  },
  {
    serviceId: 4,
    serviceName: 'HyperLight 4X',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 770000,
    durationMinute: 70,
  },
];

function makeBaseBooking(overrides: Partial<IosBookingItem> = {}): IosBookingItem {
  return {
    id: 5001,
    orderNumber: '#5001',
    customerId: 8001,
    customerName: 'Chị Ngọc Anh',
    customerPhone: '0909•••123',
    customerVisits: 4,
    customerNote: '',
    timeSlot: '10:30 (90m)',
    serviceName: 'Classic 1D',
    serviceType: 'Normal',
    servicePrice: 550000,
    serviceDuration: 90,
    assignedStaffId: 46272,
    assignedStaffName: 'Thảo Ly',
    status: 'DONE',
    ...overrides,
  };
}

describe('IosCreateBookingWorkflow (Grill-me 6-Branch Upgrades)', () => {
  const todayVn = getVietnamDateYmd();

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient.ios, 'getServiceCatalog').mockResolvedValue({
      success: true,
      services: MOCK_SERVICES,
    });
    vi.spyOn(apiClient.ios, 'getAssignableStaff').mockResolvedValue({
      success: true,
      staff: [
        { staffId: 46272, displayName: 'Thảo Ly', tier: 'CVL', storeId: 6 },
        { staffId: 52648, displayName: 'Hân Em Bé', tier: 'CVLL', storeId: 6 },
      ],
    });
    vi.spyOn(apiClient.ios, 'checkStaffConflicts').mockResolvedValue({
      success: true,
      conflicts: [],
    });
    vi.spyOn(apiClient.ios, 'lookupCustomers').mockResolvedValue({
      success: true,
      customers: [],
    });
    vi.spyOn(apiClient.ios, 'lookupReferrerByPhone').mockResolvedValue({
      success: false,
      error: 'Không tìm thấy',
    });
  });

  it('excludes Removal from LASH_SERVICE tab and never defaults to Tháo Mi', async () => {
    const createSpy = vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: false,
      bookingId: 777001,
      customerId: 9001,
      booking: makeBaseBooking({ id: 777001, status: 'INCOMING' }),
    });
    const onCreated = vi.fn();

    render(
      <IosCreateBookingSheet
        isOpen
        initialBookingKind="LASH_SERVICE"
        onClose={() => {}}
        isSimulationMode={false}
        selectedStoreId={6}
        targetDate={todayVn}
        actorStaffId={37790}
        actorStaffName="Diễm Hương"
        actorRole="CC"
        onCreated={onCreated}
      />
    );

    await waitFor(() => expect(screen.getByText('Classic 1D')).toBeTruthy());
    // Tháo Mi service row is excluded from LASH_SERVICE list
    expect(screen.queryByText('Tháo Mi (Removal)')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    fireEvent.change(screen.getByPlaceholderText(/Chị Bảo Ngọc/i), { target: { value: 'Chị Lan Anh' } });
    fireEvent.change(screen.getByPlaceholderText(/090xxxxxxx/i), { target: { value: '0909888777' } });

    // Primary Walk-in CTA triggers CHECKIN_NOW
    fireEvent.click(screen.getByRole('button', { name: /TẠO & ĐÓN KHÁCH NGAY/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 1,
        serviceName: 'Classic 1D',
        assignedStaffId: 0, // CC defaults to Đầu tua
        bookingChannel: 'WalkIn',
      })
    );
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ id: 777001 }),
      expect.objectContaining({ postAction: 'CHECKIN_NOW' })
    );
  });

  it('Walk-in secondary CTA submits STAY_LOBBY', async () => {
    vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: true,
      bookingId: 900777,
      customerId: 950777,
      booking: makeBaseBooking({ id: 900777, status: 'INCOMING' }),
    });
    const onCreated = vi.fn();

    render(
      <IosCreateBookingSheet
        isOpen
        initialBookingKind="LASH_SERVICE"
        onClose={() => {}}
        isSimulationMode
        selectedStoreId={6}
        targetDate={todayVn}
        actorStaffId={52648}
        actorRole="CVL"
        onCreated={onCreated}
      />
    );

    await waitFor(() => expect(screen.getByText('Classic 1D')).toBeTruthy());
    expect(screen.getByTestId('cvl-locked-staff-pill')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    fireEvent.change(screen.getByPlaceholderText(/Chị Bảo Ngọc/i), { target: { value: 'Chị Thảo Vy' } });
    fireEvent.click(screen.getByRole('button', { name: /Chỉ lưu vào Sảnh chờ/i }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(onCreated).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ postAction: 'STAY_LOBBY', targetDateYmd: todayVn })
    );
  });

  it('auto-prefills phone from search query when switching to New Customer and shows duplicate phone warning + Combo suggestion', async () => {
    const existingCustomer = {
      customerId: 8888,
      fullName: 'Chị Mỹ Duyên',
      maskedPhone: '0908•••999',
      customerVisits: 6,
      hasActiveCombo: true,
      comboName: 'Combo HyperLight 4X',
      comboServiceId: 4,
      remainingSessions: 3,
      naturalLashRecorded: true,
    };

    const lookupSpy = vi.spyOn(apiClient.ios, 'lookupCustomers').mockImplementation(async (q: string) => ({
      success: true,
      customers: q.includes('0908999999') ? [existingCustomer] : [],
    }));

    render(
      <IosCreateBookingSheet
        isOpen
        onClose={() => {}}
        isSimulationMode={false}
        selectedStoreId={6}
        targetDate={todayVn}
        actorStaffId={37790}
        actorRole="CC"
        onCreated={vi.fn()}
      />
    );

    const searchInput = screen.getByPlaceholderText(/Nhập SĐT hoặc Tên khách/i);
    fireEvent.change(searchInput, { target: { value: '0908111222' } });
    await waitFor(() => expect(lookupSpy).toHaveBeenCalledWith('0908111222'));

    // Click "+ Tạo Khách Mới (Lần 1)" -> phone input auto-prefilled with 0908111222
    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    const phoneInput = screen.getByPlaceholderText(/090xxxxxxx/i) as HTMLInputElement;
    expect(phoneInput.value).toBe('0908111222');

    // Type an existing customer's phone -> duplicate warning appears with 1-tap switch
    fireEvent.change(phoneInput, { target: { value: '0908999999' } });
    await waitFor(() => expect(screen.getByTestId('duplicate-phone-warning')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Chọn khách quen này/i }));

    await waitFor(() => expect(screen.getByText('Khớp gói Combo')).toBeTruthy());
  });

  it('CC sees soft overlap warning when assigning a busy specialist without blocking submit', async () => {
    const createSpy = vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: true,
      bookingId: 900888,
      customerId: 950888,
      booking: makeBaseBooking({ id: 900888, assignedStaffId: 46272, status: 'INCOMING' }),
    });

    const existingBooking = makeBaseBooking({
      id: 3001,
      assignedStaffId: 46272,
      bookingDateYmd: todayVn,
      timeSlot: '15:00 (70m)',
      serviceDuration: 70,
      status: 'INCOMING',
    });

    render(
      <IosCreateBookingSheet
        isOpen
        onClose={() => {}}
        isSimulationMode
        selectedStoreId={6}
        targetDate={todayVn}
        actorStaffId={37790}
        actorRole="CC"
        existingBookings={[existingBooking]}
        onCreated={vi.fn()}
      />
    );

    await waitFor(() => expect(screen.getByLabelText('Chọn Chuyên Viên phân công')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Đặt hẹn giờ khác/i }));
    fireEvent.change(screen.getByLabelText('Chọn Chuyên Viên phân công'), { target: { value: '46272' } });

    await waitFor(() => expect(screen.getByTestId('staff-overlap-warning')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    fireEvent.change(screen.getByPlaceholderText(/Chị Bảo Ngọc/i), { target: { value: 'Chị Vẫn Lưu' } });
    fireEvent.click(screen.getByRole('button', { name: /TẠO LỊCH MÔ PHỎNG NGAY/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ assignedStaffId: 46272 })));
  });

  it('Re-book mode locks customer, defaults +21 days with +2/+3/+4 tuần chips, suggests Retain after Normal, and submits STAY_RECEIPT', async () => {
    const createSpy = vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: false,
      bookingId: 777999,
      customerId: 8001,
      booking: makeBaseBooking({ id: 777999, status: 'INCOMING', serviceName: 'Dặm Classic 1D' }),
    });
    const onCreated = vi.fn();

    const completedBooking = makeBaseBooking({
      id: 5001,
      customerName: 'Chị Ngọc Anh',
      serviceName: 'Classic 1D',
      serviceType: 'Normal',
      assignedStaffId: 46272,
      assignedStaffName: 'Thảo Ly',
    });

    render(
      <IosCreateBookingSheet
        isOpen
        onClose={() => {}}
        isSimulationMode={false}
        selectedStoreId={6}
        targetDate={todayVn}
        actorStaffId={37790}
        actorRole="CC"
        rebookFromBooking={completedBooking}
        onCreated={onCreated}
      />
    );

    await waitFor(() => expect(screen.getByText('Gợi ý Dặm sau Nối mới')).toBeTruthy());
    expect(screen.getByText('Chị Ngọc Anh')).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+2 tuần/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+3 tuần/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+4 tuần/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /XÁC NHẬN ĐẶT LỊCH KẾ TIẾP/i }));

    const expectedDate21 = addDaysToYmd(todayVn, 21);
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        customerMode: 'EXISTING',
        existingCustomerId: 8001,
        date: expectedDate21,
        serviceId: 11,
        serviceName: 'Dặm Classic 1D',
        assignedStaffId: 46272,
      })
    );
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ id: 777999 }),
      expect.objectContaining({ postAction: 'STAY_RECEIPT', targetDateYmd: expectedDate21 })
    );
  });

  it('Screen14ThermalReceiptDone renders Re-book CTA and confirmed banner', () => {
    const onOpenRebook = vi.fn();
    const { rerender } = render(
      <Screen14ThermalReceiptDone booking={makeBaseBooking()} onFinishOrder={vi.fn()} onOpenRebook={onOpenRebook} />
    );

    const cta = screen.getByTestId('rebook-next-visit-cta-receipt');
    fireEvent.click(cta);
    expect(onOpenRebook).toHaveBeenCalledTimes(1);

    rerender(
      <Screen14ThermalReceiptDone
        booking={makeBaseBooking()}
        onFinishOrder={vi.fn()}
        onOpenRebook={onOpenRebook}
        rebookedNextSummary={{
          bookingId: 777999,
          dateYmd: '2026-12-29',
          timeSlot: '10:30 (60m)',
          serviceName: 'Dặm Classic 1D',
          staffName: 'Thảo Ly',
        }}
      />
    );

    expect(screen.getByTestId('rebook-confirmed-banner')).toBeTruthy();
    expect(screen.getByText(/29\/12 lúc 10:30/i)).toBeTruthy();
  });
});
