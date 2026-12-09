import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateMultiComboTierBonus,
  getComboPackagesForCategoryAndVolume,
  getUnderLashComboPackages,
  checkWelcomeComboEligibility,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { ComboCatalogConsultModal } from '../ComboCatalogConsultModal';
import { Screen11ProductUpsell } from '../Screen11ProductUpsell';
import { Screen12CheckoutBilling } from '../Screen12CheckoutBilling';
import { Screen14ThermalReceiptDone } from '../Screen14ThermalReceiptDone';
import { PostCheckoutComboSheet } from '../post-checkout/PostCheckoutComboSheet';
import { thermalPrinterService } from '../../../services/thermalPrinterService';
import type { BookingItem } from '../../../state/mockData';

const WELCOME_OK = checkWelcomeComboEligibility({ customerVisits: 1, lashHistoryDates: [] });
const MINK_770_PKGS = getComboPackagesForCategoryAndVolume({
  categoryId: 'FlawlessMink',
  volume: 770,
  welcomeEligibility: WELCOME_OK,
  includeVvipPass: false,
});
const IVY_4L_PKGS = getComboPackagesForCategoryAndVolume({
  categoryId: 'IvyLight_4L',
  volume: 880,
  welcomeEligibility: WELCOME_OK,
  includeVvipPass: false,
});
const UNDER_PKGS = getUnderLashComboPackages(WELCOME_OK);

const MINK_4_1 = MINK_770_PKGS.find((p) => p.ruleName.includes('4 tặng')) || MINK_770_PKGS[0];
const IVY_4_1 = IVY_4L_PKGS.find((p) => p.ruleName.includes('4 tặng')) || IVY_4L_PKGS[1] || IVY_4L_PKGS[0];
const UNDER_4_1 = UNDER_PKGS.find((p) => p.ruleName.includes('4 tặng')) || UNDER_PKGS[1] || UNDER_PKGS[0];

function makeMultiComboBooking(overrides: Partial<BookingItem> = {}): BookingItem {
  const upperItem1 = {
    id: MINK_4_1.id,
    name: MINK_4_1.displayName,
    price: MINK_4_1.comboPrice,
    quantity: 2,
    bonus: calculateMultiComboTierBonus(
      [
        { price: MINK_4_1.comboPrice, quantity: 2 },
        { price: IVY_4_1.comboPrice, quantity: 1 },
      ],
      [{ price: UNDER_4_1.comboPrice, quantity: 1 }]
    ).totalBonus,
    sessions: MINK_4_1.totalSessions,
    ruleName: MINK_4_1.ruleName,
    categoryId: MINK_4_1.categoryId,
    categoryName: MINK_4_1.categoryName,
    volume: MINK_4_1.volume,
    paidNewCount: MINK_4_1.comboNewCount,
    paidRefillCount: MINK_4_1.comboRefillCount,
    bonusNewCount: MINK_4_1.bonusNewCount,
    bonusRefillCount: MINK_4_1.bonusRefillCount,
    validityMonths: MINK_4_1.validityMonths,
    todaySingleServiceWaived: true,
    todayUsageMode: 'USE_NEW_COMBO' as const,
    dateExpired: '2027-06-09',
    dateExpiredDisplay: '09/06/2027',
  };
  const upperItem2 = {
    id: IVY_4_1.id,
    name: IVY_4_1.displayName,
    price: IVY_4_1.comboPrice,
    quantity: 1,
    bonus: 0,
    sessions: IVY_4_1.totalSessions,
    ruleName: IVY_4_1.ruleName,
    categoryId: IVY_4_1.categoryId,
    categoryName: IVY_4_1.categoryName,
    volume: IVY_4_1.volume,
    paidNewCount: IVY_4_1.comboNewCount,
    paidRefillCount: IVY_4_1.comboRefillCount,
    bonusNewCount: IVY_4_1.bonusNewCount,
    bonusRefillCount: IVY_4_1.bonusRefillCount,
    validityMonths: IVY_4_1.validityMonths,
    todaySingleServiceWaived: false,
    todayUsageMode: 'RETAIL_OR_VOUCHER' as const,
    dateExpired: '2027-01-01',
    dateExpiredDisplay: '01/01/2027',
  };
  const underItem = {
    id: UNDER_4_1.id,
    name: UNDER_4_1.displayName,
    price: UNDER_4_1.comboPrice,
    quantity: 1,
    bonus: 0,
    sessions: UNDER_4_1.totalSessions,
    ruleName: UNDER_4_1.ruleName,
    validityMonths: UNDER_4_1.validityMonths,
    todaySingleServiceWaived: false,
    todayUsageMode: 'RETAIL_OR_VOUCHER' as const,
    dateExpired: '2027-02-01',
    dateExpiredDisplay: '01/02/2027',
  };

  return {
    id: 551001,
    orderNumber: 'BK-551001',
    customerId: 8812,
    customerName: 'Chị Thảo Vy',
    customerPhone: '0909555666',
    customerVisits: 3,
    customerNote: '',
    diamondBalance: 0,
    timeSlot: '15:00',
    serviceName: 'Flawless Mink 770',
    servicePrice: 770000,
    serviceDuration: 75,
    serviceType: 'Normal',
    assignedStaffId: 4001,
    assignedStaffName: 'Minh Anh',
    assignedStaffTier: 'CVL',
    checkInStaffId: 4001,
    checkInStaffName: 'Minh Anh',
    checkInStaffTier: 'CVL',
    checkOutStaffId: 4001,
    checkOutStaffName: 'Minh Anh',
    checkOutStaffTier: 'CVL',
    status: 'SERVICING',
    attributes: {
      material: 'FlawlessMink',
      volume: '770',
      count: '140 sợi',
      style: 'Baby Doll',
      curl: 'C',
      length: '10-12mm',
      thickness: '0.05',
    },
    selectedCombo: upperItem1,
    selectedCombos: [upperItem1, upperItem2],
    selectedUnderCombo: underItem,
    selectedUnderCombos: [underItem],
    ...overrides,
  };
}

describe('MultiUpperComboFlow — Multi-Combo Cart & Combined CVL/CVLL Bonus', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ComboCatalogConsultModal allows stacking qty x2 and mixing upper + under combos into cart', () => {
    const onApplyComboCarts = vi.fn();
    render(
      <ComboCatalogConsultModal
        open
        onClose={vi.fn()}
        initialCategoryId="FlawlessMink"
        initialVolume={770}
        welcomeEligibility={WELCOME_OK}
        multiSelectMode
        onApplyComboCarts={onApplyComboCarts}
      />
    );

    const addFocusedBtn = screen.getByText('Thêm vào giỏ');
    fireEvent.click(addFocusedBtn);

    const incBtn = screen.getByLabelText('Tăng số lượng gói');
    fireEvent.click(incBtn);
    expect(screen.getAllByText('×2').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText('IvyLight'));
    const secondAddBtn = screen.getByText('Thêm vào giỏ');
    fireEvent.click(secondAddBtn);

    fireEvent.click(screen.getByText('Mi Dưới'));
    const underAddBtn = screen.getByText('Thêm vào giỏ');
    fireEvent.click(underAddBtn);

    fireEvent.click(screen.getByText('Áp Dụng (4)'));
    expect(onApplyComboCarts).toHaveBeenCalledTimes(1);
    const payload = onApplyComboCarts.mock.calls[0][0];
    expect(payload.upperCart).toHaveLength(2);
    expect(payload.upperCart[0].quantity).toBe(2);
    expect(payload.underCart).toHaveLength(1);
  });

  it('Screen11ProductUpsell forwards multi-combo selectedCombos & selectedUnderCombos on checkout', () => {
    const booking = makeMultiComboBooking();
    const onGoToBilling = vi.fn();
    render(
      <Screen11ProductUpsell
        booking={booking}
        actor={{ staffId: 4001, name: 'Minh Anh', tier: 'CVL', badgeLabel: 'CVL' }}
        onBack={vi.fn()}
        onGoToBilling={onGoToBilling}
      />
    );

    expect(screen.getByText(/Giỏ Gói Mi Trên/i)).toBeTruthy();
    expect(screen.getByText('3 gói')).toBeTruthy();
    fireEvent.click(screen.getByText('CHỐT ĐƠN & THANH TOÁN'));
    expect(onGoToBilling).toHaveBeenCalledTimes(1);
    const billingPayload = onGoToBilling.mock.calls[0][0];
    expect(billingPayload?.selectedCombos).toHaveLength(2);
    expect(billingPayload?.selectedCombos?.[0].quantity).toBe(2);
    expect(billingPayload?.selectedUnderCombos).toHaveLength(1);
  });

  it('Screen12CheckoutBilling renders multi-upper & under combos with qty stepper and increments total', () => {
    const booking = makeMultiComboBooking();
    const onUpdateCombos = vi.fn();
    render(
      <Screen12CheckoutBilling
        booking={booking}
        actor={{ staffId: 4001, name: 'Minh Anh', tier: 'CVL', badgeLabel: 'CVL' }}
        onBack={vi.fn()}
        onChoosePayment={vi.fn()}
        onUpdateCombos={onUpdateCombos}
      />
    );

    expect(screen.getByTestId('checkout-selected-upper-combo-row')).toBeTruthy();
    expect(screen.getByTestId('checkout-extra-upper-combo-row-1')).toBeTruthy();
    expect(screen.getByTestId('checkout-add-more-upper-combo-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('checkout-inc-upper-combo-qty-btn'));
    expect(onUpdateCombos).toHaveBeenCalled();
    const latestUpdate = onUpdateCombos.mock.calls[onUpdateCombos.mock.calls.length - 1][0];
    expect(latestUpdate.selectedCombos[0].quantity).toBe(3);
  });

  it('Screen14ThermalReceiptDone shows every combo line item with qty & combined 4-package CVL bonus', () => {
    const booking = makeMultiComboBooking({
      status: 'DONE',
      billing: {
        paymentMethod: 'VIETQR',
        subtotal: MINK_4_1.comboPrice * 2 + IVY_4_1.comboPrice + UNDER_4_1.comboPrice,
        serviceTotal: 0,
        comboTotal: MINK_4_1.comboPrice * 2 + IVY_4_1.comboPrice + UNDER_4_1.comboPrice,
        productTotal: 0,
        vatRate: 0.08,
        tipAmount: 0,
        tipCvShare: 0,
        tipCcShare: 0,
        diamondUsed: 0,
        diamondDiscountAmount: 0,
        grandTotal: Math.round((MINK_4_1.comboPrice * 2 + IVY_4_1.comboPrice + UNDER_4_1.comboPrice) * 1.08),
      },
    });

    render(
      <Screen14ThermalReceiptDone
        booking={booking}
        actor={{ staffId: 4001, name: 'Minh Anh', tier: 'CVL', badgeLabel: 'CVL' }}
        onFinishOrder={vi.fn()}
      />
    );

    const expectedBonus = calculateMultiComboTierBonus(booking.selectedCombos || [], booking.selectedUnderCombos || []);
    expect(screen.getByText(/×2/)).toBeTruthy();
    expect(screen.getByText(/2\.2\./)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/Hiện thông tin nhân viên/i));
    expect(screen.getByText(/Thưởng chốt Combo \(4 gói gộp\):/)).toBeTruthy();
    expect(screen.getAllByText(`+${Math.round(expectedBonus.totalBonus / 1000)}`).length).toBeGreaterThanOrEqual(1);

    const escBytes = thermalPrinterService.generateEscPosCommands({
      orderId: booking.orderNumber,
      customerName: booking.customerName,
      staffName: 'Minh Anh',
      storeName: 'CN DE THAM',
      storeAddress: '159A De Tham',
      storePhone: '0900',
      dateStr: '09/12/2026',
      services: [
        { name: 'Combo Mink 4+1', price: MINK_4_1.comboPrice * 2, qty: 2 },
        { name: 'Combo IvyLight 4+1', price: IVY_4_1.comboPrice, qty: 1 },
      ],
      subtotal: MINK_4_1.comboPrice * 2 + IVY_4_1.comboPrice,
      discount: 0,
      tipAmount: 0,
      total: MINK_4_1.comboPrice * 2 + IVY_4_1.comboPrice,
      paymentMethod: 'VietQR',
    });
    const decoded = new TextDecoder().decode(escBytes);
    expect(decoded).toContain('Combo Mink 4+1 x2');
  });

  it('PostCheckoutComboSheet allows multi-combo adjustment and submits selectedCombos', async () => {
    vi.spyOn(apiClient.ios, 'listCheckoutEligibleStaff').mockResolvedValue({
      success: true,
      staff: [{ staffId: 4001, name: 'Minh Anh', tier: 'CVL', storeId: 1 }],
    });
    const execSpy = vi.spyOn(apiClient.ios, 'executeBookingAction').mockResolvedValue({
      success: true,
      booking: {},
    } as any);

    const booking = makeMultiComboBooking({
      status: 'DONE',
      bookingDateYmd: new Date().toISOString().slice(0, 10),
      billing: {
        paymentMethod: 'VIETQR',
        subtotal: 0,
        serviceTotal: 0,
        productTotal: 0,
        tipAmount: 0,
        tipCvShare: 0,
        tipCcShare: 0,
        diamondUsed: 0,
        diamondDiscountAmount: 0,
        grandTotal: 1000000,
        settlementStatus: 'SETTLED_COMPLETED',
      },
    });

    render(
      <PostCheckoutComboSheet
        open
        onClose={vi.fn()}
        booking={booking}
        actor={{ staffId: 4001, name: 'Minh Anh', tier: 'CVL', badgeLabel: 'CVL' }}
        isAdmin
      />
    );

    expect(screen.getByText('Giỏ gói Combo điều chỉnh')).toBeTruthy();
    const submitBtn = screen.getByRole('button', { name: /Lưu|Gửi|Xác nhận/i });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(execSpy).toHaveBeenCalledTimes(1));
    const submittedPayload = execSpy.mock.calls[0][0] as any;
    expect(submittedPayload.action).toBe('SUBMIT_POST_CHECKOUT_ADJUSTMENT');
    expect(submittedPayload.selectedCombos).toHaveLength(2);
    expect(submittedPayload.selectedCombos[0].quantity).toBe(2);
  });
});
