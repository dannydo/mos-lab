import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { IncomingBookingCard } from '../IncomingBookingCard';
import { getDoneBookingSummary } from '../incomingBookingHelpers';
import { buildChoosePaymentBookingUpdate, buildGoToBillingBookingUpdate } from '../../../../state/iosBillingCheckoutBuilders';
import type { BookingItem } from '../../../../state/mockData';

vi.mock('../../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

function makeHien340714Booking(overrides: Partial<BookingItem> = {}): BookingItem {
  return {
    id: 340714,
    orderNumber: 'BK-69',
    customerName: 'Hiền',
    customerPhone: '579159',
    customerId: 32516,
    customerVisits: 69,
    customerNote: '4/12 ib nhắc lịch',
    timeSlot: '12:00 - 13:06',
    time12h: '12:00 pm',
    serviceName: 'Ivylight 3L-5L 1440K (90 nhịp)',
    serviceType: 'Normal',
    servicePrice: 1440000,
    serviceDuration: 54,
    upgradePrice: 910000,
    cvRotationPoints: 59,
    status: 'DONE',
    orderState: 'Completed',
    assignedStaffId: 47510,
    assignedStaffName: 'HânEmBé',
    checkInStaffId: 34295,
    checkInStaffName: 'Thục Nghi',
    checkOutStaffId: 47510,
    checkOutStaffName: 'HânEmBé',
    selectedUpperComboBalanceId: 82589,
    comboLiveStatus: {
      isComboLive: true,
      comboName: '❖ Hyperlight 880 10+6',
      remainingSessions: 9,
      normalRemaining: 3,
      retainRemaining: 6,
      upsellOpportunity: false,
    },
    comboRedemption: {
      balanceId: 82589,
      redeemSession: true,
      comboName: '❖ Hyperlight 880 10+6',
      deductedBucket: 'PAID_NEW',
      typeConversionSurcharge: 0,
      upgradeVolumeSurcharge: 560000,
      totalCustomerPayToday: 560000,
      recognizedRevenueToday: 1440000,
      remainingAfterToday: 9,
      explanation: 'Trừ 1 lượt Nối mới · Phụ thu nâng cấp +560.000đ',
      totalSessions: 11,
      paidRemaining: 7,
      bonusRemaining: 2,
    },
    billing: {
      subtotal: 560000,
      vatRate: 0.08,
      vatAmount: 44800,
      serviceTotal: 560000,
      comboTotal: 0,
      productTotal: 0,
      paymentMethod: 'VIETQR',
      paymentBreakdown: { vietqrAmount: 654800, posAmount: 0, cashAmount: 0 },
      settlementStatus: 'SETTLED_COMPLETED',
      tipAmount: 50000,
      tipCvShare: 45000,
      tipCcShare: 0,
      grandTotal: 654800,
    },
    ...overrides,
  };
}

describe('MOS-BUG-285: Done card amount matches Checkout/Receipt billing', () => {
  it('shows +560K instead of stale consultation +910K when comboRedemption + billing are 560.000đ', () => {
    const booking = makeHien340714Booking();
    const summary = getDoneBookingSummary(booking);

    expect(summary.upgradeOrPaidAmount).toBe(560000);
    expect(summary.tipAmount).toBe(50000);
    expect(summary.grandTotal).toBe(654800);

    const { container } = render(
      <IncomingBookingCard
        booking={booking}
        idx={0}
        bookingSegment="DONE"
        dateOffset={0}
        now={new Date('2026-12-04T14:15:00+07:00')}
        isCvll={false}
        isAdmin={false}
        onSelectBooking={vi.fn()}
        onOpenLockedModal={vi.fn()}
        onOpenCustomerDetail={vi.fn()}
        onOpenRevertModal={vi.fn()}
      />
    );

    expect(container.textContent).toContain('+560K');
    expect(container.textContent).not.toContain('+910K');
    expect(container.textContent).toContain('50K');
  });

  it('uses net after promotion discount for settled single-service orders and 0d for free combo + tip', () => {
    const discounted = getDoneBookingSummary(
      makeHien340714Booking({
        id: 340700,
        serviceName: 'HyperLight 550K (50 fan)',
        servicePrice: 550000,
        upgradePrice: 0,
        comboLiveStatus: { isComboLive: false, comboName: '', remainingSessions: 0, upsellOpportunity: true },
        comboRedemption: null,
        billing: {
          subtotal: 550000,
          vatRate: 0.08,
          vatAmount: 30800,
          promotionDiscountAmount: 165000,
          serviceDiscountAmount: 165000,
          comboDiscountAmount: 0,
          productDiscountAmount: 0,
          serviceTotal: 550000,
          comboTotal: 0,
          productTotal: 0,
          paymentMethod: 'VIETQR',
          settlementStatus: 'SETTLED_COMPLETED',
          tipAmount: 0,
          tipCvShare: 0,
          tipCcShare: 0,
          grandTotal: 415800,
        },
      })
    );
    expect(discounted.upgradeOrPaidAmount).toBe(385000);

    const freeComboWithTip = getDoneBookingSummary(
      makeHien340714Booking({
        id: 340636,
        serviceName: 'Dặm HyperLight 340K (50 fan)',
        serviceType: 'Retain',
        servicePrice: 340000,
        upgradePrice: 0,
        comboRedemption: {
          balanceId: 81170,
          redeemSession: true,
          comboName: '❖ Hyperlight 550 7+3',
          deductedBucket: 'PAID_REFILL',
          typeConversionSurcharge: 0,
          upgradeVolumeSurcharge: 0,
          totalCustomerPayToday: 0,
          recognizedRevenueToday: 390000,
          remainingAfterToday: 5,
          explanation: 'Trừ 1 lượt Dặm Refill',
          totalSessions: 7,
          paidRemaining: 4,
          bonusRemaining: 1,
        },
        billing: {
          subtotal: 0,
          vatRate: 0.08,
          vatAmount: 0,
          serviceTotal: 0,
          comboTotal: 0,
          productTotal: 0,
          paymentMethod: 'CASH',
          settlementStatus: 'SETTLED_COMPLETED',
          tipAmount: 50000,
          tipCvShare: 45000,
          tipCcShare: 0,
          grandTotal: 50000,
        },
      })
    );
    expect(freeComboWithTip.upgradeOrPaidAmount).toBe(0);
    expect(freeComboWithTip.tipAmount).toBe(50000);
  });

  it('reconciles stale upgradePrice in buildGoToBillingBookingUpdate and buildChoosePaymentBookingUpdate', () => {
    const actor = { staffId: 47510, name: 'HânEmBé', tier: 'CVL' as const, badgeLabel: 'CVL' };
    const staleBooking = makeHien340714Booking({ status: 'SERVICING', billing: undefined });

    const { nextBooking: billingBooking } = buildGoToBillingBookingUpdate(staleBooking, undefined, actor);
    expect(billingBooking.upgradePrice).toBe(560000);
    expect(billingBooking.billing?.serviceTotal).toBe(560000);

    const { nextBooking: doneBooking } = buildChoosePaymentBookingUpdate(billingBooking, {
      method: 'VIETQR',
      chosenTip: 50000,
      actor,
      completedAt: '2026-12-04T07:13:31.032Z',
    });
    expect(doneBooking.upgradePrice).toBe(560000);
    expect(doneBooking.billing?.grandTotal).toBe(654800);
    expect(getDoneBookingSummary(doneBooking).upgradeOrPaidAmount).toBe(560000);
  });
});
