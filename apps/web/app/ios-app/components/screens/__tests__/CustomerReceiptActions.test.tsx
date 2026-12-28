import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BookingItem } from '../../../state/mockData';
import { thermalPrinterService } from '../../../services/thermalPrinterService';
import { Screen14ThermalReceiptDone } from '../Screen14ThermalReceiptDone';

vi.mock('../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

const booking: BookingItem = {
  id: 302,
  orderNumber: 'QA-302',
  bookingDateYmd: '2026-12-28',
  storeId: 16,
  customerId: 1,
  customerName: 'PRIVATE_CUSTOMER',
  customerPhone: 'PRIVATE_PHONE',
  customerNote: 'PRIVATE_NOTE',
  assignedStaffName: 'PRIVATE_STAFF',
  customerVisits: 2,
  timeSlot: '10:00',
  status: 'DONE',
  serviceName: 'Classic 1D',
  servicePrice: 500000,
  serviceDuration: 50,
  selectedCombo: { id: 'a', name: 'Combo A', price: 1000000, sessions: 3, quantity: 2, bonus: 0 },
  selectedUnderCombos: [{ id: 'b', name: 'Combo B', price: 400000, sessions: 2, bonus: 0 }],
  cartProducts: [{ productId: 1, productName: 'Serum <img src=x>', price: 50000, quantity: 2 }],
  billing: {
    serviceTotal: 500000,
    productTotal: 100000,
    comboTotal: 2400000,
    subtotal: 3000000,
    promotionName: 'Ưu đãi tháng 12',
    promotionDiscountAmount: 100000,
    vatRate: 0.08,
    vatAmount: 232000,
    tipAmount: 50000,
    tipCvShare: 35000,
    tipCcShare: 10000,
    diamondUsed: 20,
    diamondDiscountAmount: 20000,
    grandTotal: 3162000,
    paymentMethod: 'CASH',
    settlementStatus: 'PENDING_COUNTER_SETTLEMENT',
    zaloConsent: { agreed: true, phone: 'PRIVATE_ZALO' },
  },
};

const printButton = () => screen.getByRole('button', { name: 'In AirPrint' });
const shareButton = () => screen.getByRole('button', { name: 'Chia sẻ bill' });
const sheet = () => document.getElementById('wings-customer-receipt');

afterEach(() => {
  window.dispatchEvent(new Event('afterprint'));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Bill cho khách ở bước hoàn tất', () => {
  it('prints and shares only the current customer receipt even when staff rewards are visible', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const finish = vi.fn();
    render(<Screen14ThermalReceiptDone booking={booking} onFinishOrder={finish} />);
    fireEvent.click(screen.getByTestId('ios-staff-visibility-toggle'));
    expect(document.body).toHaveTextContent('PRIVATE_STAFF');
    fireEvent.click(printButton());
    expect(print).toHaveBeenCalledTimes(1);
    expect(sheet()?.querySelector('img')).toBeNull();
    const printed = sheet()?.textContent;
    window.dispatchEvent(new Event('afterprint'));
    expect(sheet()).toBeNull();

    fireEvent.click(shareButton());
    await waitFor(() => expect(shareButton()).toBeEnabled());
    expect(share).toHaveBeenCalledTimes(1);
    for (const content of [printed, share.mock.calls[0][0].text]) {
      for (const value of [
        'WINGS LASHES',
        'ESTELLA PLACE',
        '#QA-302',
        '28/12/2026',
        'Classic',
        'Combo A ×2',
        '2.000.000 đ',
        'Combo B',
        '400.000 đ',
        'Serum <img src=x> ×2',
        '3.000.000 đ',
        'Ưu đãi tháng 12',
        '-100.000 đ',
        'VAT (8%)',
        '232.000 đ',
        '50.000 đ',
        '-20.000 đ',
        '3.162.000 đ',
        'Tiền mặt',
        'Chờ xác nhận thanh toán tại quầy',
      ])
        expect(content).toContain(value);
      expect(content).not.toMatch(/PRIVATE_|35\.000|TỔNG THƯỞNG|Check-in|Zalo/);
    }
    expect(finish).not.toHaveBeenCalled();
  });

  it.each([
    ['PENDING_COUNTER_SETTLEMENT', 'CheckOut', 'Chờ quầy xác nhận'],
    ['BRIDGE_DEFERRED', 'CheckOut', 'Chờ quầy xác nhận'],
    ['SETTLED_COMPLETED', 'Completed', 'Đã thu'],
  ] as const)('separates debt on printed and shared receipts for %s', async (settlementStatus, orderState, label) => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share });
    vi.spyOn(window, 'print').mockImplementation(() => {});
    const partial: BookingItem = {
      ...booking,
      orderState,
      billing: { ...booking.billing!, debtAmount: 300000, settlementStatus },
    };
    render(<Screen14ThermalReceiptDone booking={partial} onFinishOrder={vi.fn()} />);
    expect(screen.getByText(label).parentElement).toHaveTextContent('2.862.000 đ');
    fireEvent.click(printButton());
    const printed = sheet()?.textContent;
    window.dispatchEvent(new Event('afterprint'));
    fireEvent.click(shareButton());
    await waitFor(() => expect(shareButton()).toBeEnabled());
    for (const content of [printed, share.mock.calls[0][0].text]) {
      expect(content).toContain('Tổng thanh toán: 3.162.000 đ');
      expect(content).toContain(label);
      expect(content).toContain('2.862.000 đ');
      expect(content).toContain('Ghi nợ');
      expect(content).toContain('300.000 đ');
      expect(content).not.toContain('PRIVATE_');
    }
  });

  it('keeps cancellation silent and provides selectable text on share, clipboard or print failure', async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Hủy', 'AbortError'))
      .mockRejectedValueOnce(new Error());
    const writeText = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', { share, clipboard: { writeText } });
    const { rerender } = render(<Screen14ThermalReceiptDone booking={booking} onFinishOrder={vi.fn()} />);
    fireEvent.click(shareButton());
    await waitFor(() => expect(shareButton()).toBeEnabled());
    expect(screen.queryByLabelText('Bill cho khách')).toBeNull();
    fireEvent.click(shareButton());
    await screen.findByLabelText('Bill cho khách');
    const copy = screen.getByRole('button', { name: 'Sao chép bill' });
    fireEvent.click(copy);
    await screen.findByText(/Nhấn giữ/);
    fireEvent.click(copy);
    await screen.findByText('Đã sao chép bill.');
    expect(writeText).toHaveBeenCalledWith(share.mock.calls[0][0].text);
    rerender(
      <Screen14ThermalReceiptDone booking={{ ...booking, id: 303, orderNumber: 'QA-303' }} onFinishOrder={vi.fn()} />
    );
    expect(screen.queryByLabelText('Bill cho khách')).toBeNull();
    vi.spyOn(window, 'print').mockImplementation(() => {
      throw new Error();
    });
    fireEvent.click(printButton());
    expect(sheet()).toBeNull();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toContain('QA-303');
  });

  it('supports zero totals without Web Share and omits unfinished and training receipts', () => {
    vi.stubGlobal('navigator', {});
    const zero: BookingItem = {
      ...booking,
      orderNumber: '',
      selectedCombo: null,
      selectedUnderCombos: [],
      cartProducts: [],
      servicePrice: 0,
      billing: {
        subtotal: 0,
        serviceTotal: 0,
        productTotal: 0,
        tipAmount: 0,
        tipCvShare: 0,
        tipCcShare: 0,
        paymentMethod: 'VIETQR',
        grandTotal: 0,
      },
    };
    const { rerender } = render(<Screen14ThermalReceiptDone booking={zero} onFinishOrder={vi.fn()} />);
    fireEvent.click(shareButton());
    const bill = screen.getByRole<HTMLTextAreaElement>('textbox').value;
    expect(bill).toContain('#BK-302');
    expect(bill).toContain('Tổng thanh toán: 0 đ');
    expect(bill).not.toMatch(/770\.000|PRIVATE_/);
    for (const props of [
      { booking: { ...booking, billing: undefined } },
      { booking: { ...booking, status: 'SERVICING' as const } },
      { booking, isDemoMode: true },
      { booking, isSimulationMode: true },
      { booking, isReadOnlyMentorView: true },
    ]) {
      rerender(<Screen14ThermalReceiptDone {...props} onFinishOrder={vi.fn()} />);
      expect(screen.queryByRole('button', { name: 'In AirPrint' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Chia sẻ bill' })).toBeNull();
    }
  });

  it('uses the native print dialog for the AirPrint sample in settings', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    const previousType = thermalPrinterService.getActiveDevice().type;
    thermalPrinterService.setConnectionType('AIRPRINT');
    try {
      const result = await thermalPrinterService.printReceipt({
        orderId: 'TEST',
        storeName: 'QA',
        storeAddress: '',
        storePhone: '',
        dateStr: '',
        staffName: 'PRIVATE_STAFF',
        customerName: 'PRIVATE_CUSTOMER',
        services: [],
        subtotal: 0,
        discount: 0,
        tipAmount: 0,
        total: 0,
        paymentMethod: 'QA',
      });
      expect(result.message).toContain('hộp thoại');
      expect(print).toHaveBeenCalledOnce();
      expect(sheet()).toHaveTextContent('#TEST');
      expect(sheet()).not.toHaveTextContent('PRIVATE_');
    } finally {
      thermalPrinterService.setConnectionType(previousType);
    }
  });
});
