import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { IosCustomerHistoryResponse } from '@mos-lab/shared';
import { CustomerHistoryAndSpendingSheet } from '../CustomerHistoryAndSpendingSheet';
import { Screen03ConsultationMatrix } from '../../screens/Screen03ConsultationMatrix';
import { Screen02CheckInProfile } from '../../screens/Screen02CheckInProfile';
import type { BookingItem } from '../../../state/mockData';
import { apiClient } from '~/lib/api-client';

vi.mock('../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    ios: {
      getCustomerHistory: vi.fn(),
    },
  },
}));

const MOCK_HISTORY_RESPONSE: IosCustomerHistoryResponse = {
  success: true,
  customerId: 33732,
  customerName: 'Thanh',
  customerPhone: '******6746',
  customerCode: 'W936746',
  summary: {
    totalSpent: 1425600,
    completedVisits: 2,
    totalBookings: 3,
    canceledBookings: 0,
    fixCount: 1,
    avgSpendPerVisit: 712800,
    diamondBalance: 150,
    totalDiamondEarned: 20,
    totalDiamondUsed: 100,
    totalDebt: 0,
    lastVisitDate: '16/11/2026',
    firstVisitDate: '07/10/2026',
  },
  visits: [
    {
      orderId: 9001,
      orderNumber: '#9001',
      bookingDateStart: '2026-11-16T06:00:00.000Z',
      dateDisplay: '16/11/2026',
      timeDisplay: '13:00',
      daysAgoLabel: 'Hôm Nay',
      orderState: 'New',
      statusLabel: 'Lịch mới',
      statusTone: 'upcoming',
      serviceName: 'Combo 10 tặng 6 - Hyperlight 770',
      services: [{ name: 'Combo 10 tặng 6 - Hyperlight 770', price: 770000 }],
      isFixOrder: false,
      bookingNote: 'Tư vấn gói combo mới',
      ccNote: 'Không hiển thị khi chưa completed',
      branchId: 16,
      branchName: 'Estella Place',
      staffNames: ['Minh Anh'],
      staffAvatars: [],
      diamondEarned: 0,
      diamondUsed: 0,
      totalPrice: 770000,
      paidAmount: 0,
      discountAmount: 0,
      prepaidAmount: 0,
      debtAmount: 0,
      tipAmount: 0,
      paymentMethodLabel: '0 đ',
    },
    {
      orderId: 8002,
      orderNumber: '#8002',
      bookingDateStart: '2026-10-07T07:00:00.000Z',
      dateDisplay: '07/10/2026',
      timeDisplay: '14:00',
      daysAgoLabel: '40 ngày trước',
      orderState: 'Completed',
      statusLabel: 'Hoàn thành',
      statusTone: 'completed',
      serviceName: 'Hyperlight 770 (Combo)',
      services: [{ name: 'Hyperlight 770 (Combo)', price: 770000, isComboUsed: true }],
      isFixOrder: false,
      bookingNote: null,
      branchId: 6,
      branchName: 'De Tham',
      staffNames: ['Minh Anh'],
      staffAvatars: [],
      diamondEarned: 10,
      diamondUsed: 100,
      totalPrice: 770000,
      paidAmount: 712800,
      discountAmount: 0,
      prepaidAmount: 0,
      debtAmount: 0,
      tipAmount: 50000,
      paymentMethodLabel: 'Thẻ POS',
    },
    {
      orderId: 8001,
      orderNumber: '#8001',
      bookingDateStart: '2026-09-10T04:00:00.000Z',
      dateDisplay: '10/09/2026',
      timeDisplay: '11:00',
      daysAgoLabel: '67 ngày trước',
      orderState: 'Completed',
      statusLabel: 'Hoàn thành',
      statusTone: 'completed',
      serviceName: 'Fix dặm mi',
      services: [{ name: 'Fix dặm mi', price: 712800, isFix: true }],
      isFixOrder: true,
      bookingNote: 'Fix góc ngoài',
      ccNote: 'Cb 3r\n-MD: chị không làm, đổi qua sauna\n-CB: 1n 1/10/24',
      ccNoteStaffName: 'Nguyễn Quang Khải',
      branchId: 16,
      branchName: 'Estella Place',
      staffNames: ['Thảo Vy'],
      staffAvatars: [],
      diamondEarned: 10,
      diamondUsed: 0,
      totalPrice: 712800,
      paidAmount: 712800,
      discountAmount: 0,
      prepaidAmount: 0,
      debtAmount: 0,
      tipAmount: 0,
      paymentMethodLabel: 'Chuyển khoản',
    },
  ],
  payments: [
    {
      orderId: 8002,
      orderNumber: '#8002',
      bookingDateStart: '2026-10-07T07:00:00.000Z',
      dateDisplay: '07/10/2026',
      timeDisplay: '14:00',
      daysAgoLabel: '40 ngày trước',
      orderState: 'Completed',
      statusLabel: 'Hoàn thành',
      statusTone: 'completed',
      serviceName: 'Hyperlight 770 (Combo)',
      services: [],
      isFixOrder: false,
      bookingNote: null,
      branchId: 6,
      branchName: 'De Tham',
      staffNames: ['Minh Anh'],
      staffAvatars: [],
      diamondEarned: 10,
      diamondUsed: 100,
      totalPrice: 770000,
      paidAmount: 712800,
      discountAmount: 0,
      prepaidAmount: 0,
      debtAmount: 0,
      tipAmount: 50000,
      paymentMethodLabel: 'Thẻ POS',
    },
  ],
  fixVisits: [
    {
      orderId: 8001,
      orderNumber: '#8001',
      bookingDateStart: '2026-09-10T04:00:00.000Z',
      dateDisplay: '10/09/2026',
      timeDisplay: '11:00',
      daysAgoLabel: '67 ngày trước',
      orderState: 'Completed',
      statusLabel: 'Hoàn thành',
      statusTone: 'completed',
      serviceName: 'Fix dặm mi',
      services: [],
      isFixOrder: true,
      bookingNote: 'Fix góc ngoài',
      ccNote: 'Cb 3r\n-MD: chị không làm, đổi qua sauna\n-CB: 1n 1/10/24',
      ccNoteStaffName: 'Nguyễn Quang Khải',
      branchId: 16,
      branchName: 'Estella Place',
      staffNames: ['Thảo Vy'],
      staffAvatars: [],
      diamondEarned: 10,
      diamondUsed: 0,
      totalPrice: 712800,
      paidAmount: 712800,
      discountAmount: 0,
      prepaidAmount: 0,
      debtAmount: 0,
      tipAmount: 0,
      paymentMethodLabel: 'Chuyển khoản',
    },
  ],
  diamondTransactions: [
    {
      id: 7002,
      orderId: 8002,
      amount: -100,
      balanceAfter: 150,
      dateCreated: '2026-10-07T08:00:00.000Z',
      dateDisplay: '07/10/2026',
      timeDisplay: '15:00',
      daysAgoLabel: '40 ngày trước',
      note: 'Đổi 100 KC trừ hóa đơn',
      branchName: 'De Tham',
      type: 'SPEND',
    },
  ],
};

const SAMPLE_BOOKING: BookingItem = {
  id: 9001,
  orderNumber: 'ORD-9001',
  customerName: 'Thanh',
  customerPhone: '******6746',
  customerId: 33732,
  customerVisits: 32,
  customerNote: '',
  serviceDuration: 60,
  serviceName: 'Hyperlight 770',
  serviceType: 'Normal',
  servicePrice: 770000,
  timeSlot: '13:00 - 14:00',
  time12h: '01:00 pm',
  status: 'CHECKED_IN',
  lashHistory: [],
  attributes: {
    material: 'HyperLight',
    style: 'Natural',
    volume: '2X',
    count: '70 fan',
    curl: 'C',
    length: '9-11mm',
    thickness: '0.07',
  },
};

describe('CustomerHistoryAndSpendingSheet (MOS-FEAT-235)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.ios.getCustomerHistory).mockResolvedValue(MOCK_HISTORY_RESPONSE);
  });

  it('loads and displays summary KPIs and switches across ALL, PAYMENTS, FIX, and REWARDS tabs', async () => {
    const handleClose = vi.fn();
    render(<CustomerHistoryAndSpendingSheet isOpen={true} onClose={handleClose} booking={SAMPLE_BOOKING} />);

    await waitFor(() => {
      expect(screen.getByText(/1\.425\.600 đ/)).toBeDefined();
    });

    expect(screen.getByText('2 hoàn thành')).toBeDefined();
    expect(screen.getByText('Combo 10 tặng 6 - Hyperlight 770')).toBeDefined();

    // Switch to THANH TOÁN
    fireEvent.click(screen.getByRole('tab', { name: /THANH TOÁN/i }));
    expect(screen.getByTestId('history-row-PAYMENTS-8002')).toBeDefined();
    expect(screen.getByText('Thẻ POS')).toBeDefined();

    // Switch to FIX
    fireEvent.click(screen.getByRole('tab', { name: /^FIX/i }));
    expect(screen.getByTestId('history-row-FIX-8001')).toBeDefined();

    // Switch to THƯỞNG
    fireEvent.click(screen.getByRole('tab', { name: /THƯỞNG/i }));
    expect(screen.getByText('Đổi 100 KC trừ hóa đơn')).toBeDefined();

    // Right-aligned [✕] close button works
    fireEvent.click(screen.getByRole('button', { name: 'Đóng lịch sử khách hàng' }));
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('opens customer history & spending sheet directly on ALL tab from Screen03ConsultationMatrix header button and visit badge', async () => {
    render(<Screen03ConsultationMatrix booking={SAMPLE_BOOKING} onBack={vi.fn()} onSave={vi.fn()} />);

    const openBtn = screen.getByTestId('open-customer-history-btn');
    fireEvent.click(openBtn);

    await waitFor(() => {
      expect(apiClient.ios.getCustomerHistory).toHaveBeenCalledWith(
        33732,
        expect.objectContaining({ bookingId: 9001 }),
        expect.any(Object)
      );
      expect(screen.getByText(/1\.425\.600 đ/)).toBeDefined();
    });

    const allTab = screen.getByRole('tab', { name: /TẤT CẢ/i });
    expect(allTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('history-row-ALL-8002')).toBeDefined();

    // Switch to THANH TOÁN tab and verify spending row
    fireEvent.click(screen.getByRole('tab', { name: /THANH TOÁN/i }));
    expect(screen.getByTestId('history-row-PAYMENTS-8002')).toBeDefined();

    // Close and re-open via LẦN 32 badge in header
    fireEvent.click(screen.getByRole('button', { name: 'Đóng lịch sử khách hàng' }));
    fireEvent.click(screen.getByRole('button', { name: /LẦN 32/i }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /TẤT CẢ/i }).getAttribute('aria-selected')).toBe('true');
    });
  });

  it('opens customer history & spending sheet on ALL tab from Screen02CheckInProfile and forwards isSimulationMode', async () => {
    render(
      <Screen02CheckInProfile booking={SAMPLE_BOOKING} isSimulationMode={true} onBack={vi.fn()} onCheckIn={vi.fn()} />
    );

    fireEvent.click(screen.getByTestId('checkin-header-history-btn'));

    await waitFor(() => {
      expect(apiClient.ios.getCustomerHistory).toHaveBeenCalledWith(
        33732,
        expect.objectContaining({ bookingId: 9001, sim: true }),
        expect.any(Object)
      );
      expect(screen.getByText(/1\.425\.600 đ/)).toBeDefined();
      expect(screen.getByRole('tab', { name: /TẤT CẢ/i }).getAttribute('aria-selected')).toBe('true');
    });
  });

  it('shows clear message when customerId is missing', () => {
    render(
      <CustomerHistoryAndSpendingSheet
        isOpen={true}
        initialTab="ALL"
        onClose={vi.fn()}
        booking={{ ...SAMPLE_BOOKING, customerId: 0 }}
      />
    );
    expect(screen.getByTestId('history-missing-customer-id')).toBeDefined();
  });

  it('uses dvh + safe-area sizing, touch-pan-y scroll body, and supports swipe-down, Escape, and backdrop dismiss [MOS-BUG-248]', async () => {
    const handleClose = vi.fn();
    render(
      <CustomerHistoryAndSpendingSheet
        isOpen={true}
        initialTab="ALL"
        isSimulationMode={true}
        onClose={handleClose}
        booking={SAMPLE_BOOKING}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/1\.425\.600 đ/)).toBeDefined();
    });

    const backdrop = screen.getByTestId('customer-history-backdrop');
    const sheet = screen.getByTestId('customer-history-sheet');
    const dragHandle = screen.getByTestId('customer-history-drag-handle');
    const scrollBody = screen.getByTestId('customer-history-scroll-body');

    expect(backdrop.className).toContain('overscroll-contain');
    expect(backdrop.className).toContain('env(safe-area-inset-top');
    expect(sheet.className).toContain('max-h-[88dvh]');
    expect(sheet.className).not.toContain('92vh');
    expect(scrollBody.className).toContain('touch-pan-y');
    expect(scrollBody.className).toContain('overscroll-contain');

    // Swiping down inside scrollBody while scrolled down (scrollTop > 0) must NOT dismiss
    Object.defineProperty(scrollBody, 'scrollTop', { value: 120, configurable: true });
    fireEvent.touchStart(scrollBody, { touches: [{ clientX: 180, clientY: 300 }] });
    fireEvent.touchMove(scrollBody, { touches: [{ clientX: 180, clientY: 430 }] });
    fireEvent.touchEnd(scrollBody);
    expect(handleClose).not.toHaveBeenCalled();

    // Swiping down on drag handle / header dismisses the modal
    fireEvent.touchStart(dragHandle, { touches: [{ clientX: 180, clientY: 120 }] });
    fireEvent.touchMove(dragHandle, { touches: [{ clientX: 180, clientY: 230 }] });
    fireEvent.touchEnd(dragHandle);
    expect(handleClose).toHaveBeenCalledTimes(1);

    // Swiping down inside scrollBody at scrollTop === 0 dismisses the modal
    Object.defineProperty(scrollBody, 'scrollTop', { value: 0, configurable: true });
    fireEvent.touchStart(scrollBody, { touches: [{ clientX: 180, clientY: 300 }] });
    fireEvent.touchMove(scrollBody, { touches: [{ clientX: 180, clientY: 420 }] });
    fireEvent.touchEnd(scrollBody);
    expect(handleClose).toHaveBeenCalledTimes(2);

    // Pressing Escape or tapping backdrop also dismisses
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(3);

    fireEvent.click(backdrop);
    expect(handleClose).toHaveBeenCalledTimes(4);
  });

  it('renders full CC consultant note directly under bookingNote only for completed visits [MOS-FEAT-249]', async () => {
    render(
      <CustomerHistoryAndSpendingSheet
        isOpen={true}
        initialTab="ALL"
        isSimulationMode={true}
        onClose={vi.fn()}
        booking={SAMPLE_BOOKING}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('history-cc-note-8001')).toBeDefined();
    });

    const ccNoteBox = screen.getByTestId('history-cc-note-8001');
    expect(ccNoteBox.textContent).toContain('Ghi chú CC / Tư vấn viên');
    expect(ccNoteBox.textContent).toContain('Nguyễn Quang Khải');
    expect(ccNoteBox.textContent).toContain('Cb 3r');
    expect(ccNoteBox.textContent).toContain('-MD: chị không làm, đổi qua sauna');
    expect(ccNoteBox.textContent).toContain('-CB: 1n 1/10/24');

    // Booking note appears right before the CC note block inside the same card
    const card8001 = screen.getByTestId('history-row-ALL-8001');
    const bookingNoteEl = screen.getByTestId('history-booking-note-8001');
    expect(Boolean(bookingNoteEl.compareDocumentPosition(ccNoteBox) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(card8001.innerHTML).not.toContain('line-clamp');

    // Upcoming booking must NOT render CC note block
    expect(screen.queryByTestId('history-cc-note-9001')).toBeNull();
    expect(screen.queryByText(/Không hiển thị khi chưa completed/)).toBeNull();
  });

  it('hides customer tip history for CVL/CC and shows it only when canViewTipHistory is allowed [MOS-FEAT-267]', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 22, role: 'cvl' }));
    vi.mocked(apiClient.ios.getCustomerHistory).mockResolvedValueOnce({
      ...MOCK_HISTORY_RESPONSE,
      canViewTipHistory: false,
    });

    const { rerender } = render(
      <CustomerHistoryAndSpendingSheet isOpen={true} initialTab="PAYMENTS" onClose={vi.fn()} booking={SAMPLE_BOOKING} />
    );

    await waitFor(() => {
      expect(screen.getByTestId('history-row-PAYMENTS-8002')).toBeDefined();
    });
    expect(screen.queryByText(/Tip: \+50\.000/)).toBeNull();

    window.localStorage.setItem('mos_user', JSON.stringify({ id: 1, role: 'fm' }));
    vi.mocked(apiClient.ios.getCustomerHistory).mockResolvedValueOnce({
      ...MOCK_HISTORY_RESPONSE,
      canViewTipHistory: true,
    });

    rerender(
      <CustomerHistoryAndSpendingSheet
        isOpen={true}
        initialTab="PAYMENTS"
        onClose={vi.fn()}
        booking={{ ...SAMPLE_BOOKING, id: 9002 }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Tip: \+50\.000 đ/)).toBeDefined();
    });
    window.localStorage.removeItem('mos_user');
  });

  it('respects Admin Role Switch (CVL) by passing role param and hiding customer tip history [MOS-FEAT-267]', async () => {
    window.localStorage.setItem('mos_user', JSON.stringify({ id: 6, role: 'admin' }));
    window.localStorage.setItem('mos_ios_selected_role', 'CVL');
    vi.mocked(apiClient.ios.getCustomerHistory).mockResolvedValueOnce({
      ...MOCK_HISTORY_RESPONSE,
      canViewTipHistory: false,
    });

    render(
      <CustomerHistoryAndSpendingSheet isOpen={true} initialTab="PAYMENTS" onClose={vi.fn()} booking={SAMPLE_BOOKING} />
    );

    await waitFor(() => {
      expect(screen.getByTestId('history-row-PAYMENTS-8002')).toBeDefined();
    });

    expect(apiClient.ios.getCustomerHistory).toHaveBeenCalledWith(
      33732,
      expect.objectContaining({ role: 'CVL' }),
      expect.anything()
    );
    expect(screen.queryByText(/Tip: \+50\.000/)).toBeNull();

    window.localStorage.removeItem('mos_user');
    window.localStorage.removeItem('mos_ios_selected_role');
  });

  it('renders Ghi chú CVL badge when visit ccNoteAuthorRole is CVL', async () => {
    vi.mocked(apiClient.ios.getCustomerHistory).mockResolvedValueOnce({
      ...MOCK_HISTORY_RESPONSE,
      visits: [
        {
          ...MOCK_HISTORY_RESPONSE.visits[1],
          orderId: 8010,
          orderNumber: '#8010',
          ccNote: '💎225 cb 15N\nchị còn 1 duo 19/4/27',
          ccNoteStaffName: 'HânEmBé',
          ccNoteAuthorRole: 'CVL',
        },
      ],
    });

    render(
      <CustomerHistoryAndSpendingSheet
        isOpen={true}
        initialTab="ALL"
        isSimulationMode={true}
        onClose={vi.fn()}
        booking={SAMPLE_BOOKING}
      />
    );

    await waitFor(() => {
      expect(screen.getByTestId('history-cc-note-8010')).toBeDefined();
    });
    const box = screen.getByTestId('history-cc-note-8010');
    expect(box.textContent).toContain('Ghi chú CVL');
    expect(box.textContent).toContain('HânEmBé');
    expect(box.textContent).toContain('💎225 cb 15N');
  });
});
