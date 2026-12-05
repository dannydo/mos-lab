import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { IncomingBookingCard } from '../IncomingBookingCard';
import { getDoneBookingSummary } from '../incomingBookingHelpers';
import { buildChoosePaymentBookingUpdate, buildGoToBillingBookingUpdate } from '../../../../state/iosBillingCheckoutBuilders';
import { buildBookingsResponseSignature, mergeServerBookingsWithLocalState } from '../../../../state/iosBookingMerge';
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
  it('shows +605K (604.800d incl. VAT + 50K tip = 654.800d Receipt total) instead of stale +910K or pre-VAT +560K', () => {
    const booking = makeHien340714Booking();
    const summary = getDoneBookingSummary(booking);

    expect(summary.upgradeOrPaidAmount).toBe(604800);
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

    expect(container.textContent).toContain('+605K');
    expect(container.textContent).not.toContain('+910K');
    expect(container.textContent).not.toContain('+560K');
    expect(container.textContent).toContain('50K');
  });

  it('uses net after promo/diamond discount + VAT for settled orders and 0d for free combo + tip', () => {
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
    expect(discounted.upgradeOrPaidAmount).toBe(415800);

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

  it('syncs sold-combo Done card display with VAT and diamond discount (grandTotal - tipAmount)', () => {
    const comboWithDiamond = makeHien340714Booking({
      id: 340821,
      serviceName: 'Dặm Volume 2D 340K (80 fan)',
      servicePrice: 340000,
      upgradePrice: 0,
      selectedCombo: {
        id: 'Volume_2D:7_tặng_3:550',
        name: 'Combo 7 tặng 3 · Volume 2D 550',
        price: 3010000,
        bonus: 150000,
        sessions: 10,
      },
      billing: {
        subtotal: 3010000,
        vatRate: 0.08,
        vatAmount: 240800,
        serviceTotal: 0,
        comboTotal: 3010000,
        productTotal: 0,
        diamondUsed: 540,
        diamondDiscountAmount: 540000,
        paymentMethod: 'VIETQR',
        settlementStatus: 'SETTLED_COMPLETED',
        tipAmount: 0,
        tipCvShare: 0,
        tipCcShare: 0,
        grandTotal: 2710800,
      },
    });
    const summary = getDoneBookingSummary(comboWithDiamond);
    expect(summary.soldComboPrice).toBe(3010000);
    expect(summary.soldComboPaidAmount).toBe(2710800);

    const { container } = render(
      <IncomingBookingCard
        booking={comboWithDiamond}
        idx={0}
        bookingSegment="DONE"
        dateOffset={0}
        now={new Date('2026-12-05T18:00:00+07:00')}
        isCvll={false}
        isAdmin={false}
        onSelectBooking={vi.fn()}
        onOpenLockedModal={vi.fn()}
        onOpenCustomerDetail={vi.fn()}
        onOpenRevertModal={vi.fn()}
      />
    );
    expect(container.textContent).toContain('2.711K');
    expect(container.textContent).not.toContain('3.010K');
  });

  it('reconciles stale upgradePrice in buildGoToBillingBookingUpdate and buildChoosePaymentBookingUpdate and refreshes DONE polling merge', () => {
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
    expect(getDoneBookingSummary(doneBooking).upgradeOrPaidAmount).toBe(604800);

    // Server polling updates DONE billing & signature when backend values change
    const staleDone = makeHien340714Booking({
      billing: {
        subtotal: 910000,
        vatRate: 0.08,
        vatAmount: 72800,
        serviceTotal: 910000,
        comboTotal: 0,
        productTotal: 0,
        paymentMethod: 'VIETQR',
        settlementStatus: 'SETTLED_COMPLETED',
        tipAmount: 50000,
        tipCvShare: 45000,
        tipCcShare: 0,
        grandTotal: 1032800,
        completedAt: '2026-12-04T07:13:31.032Z',
      },
    });
    const freshServerDone = makeHien340714Booking({
      upgradePrice: 560000,
      billing: {
        ...makeHien340714Booking().billing!,
        completedAt: '2026-12-04T07:13:31.032Z',
      },
    });
    expect(
      buildBookingsResponseSignature({
        success: true,
        storeId: 16,
        counts: { incoming: 0, servicing: 0, done: 1, cancel: 0 },
        bookings: [staleDone as any],
      })
    ).not.toBe(
      buildBookingsResponseSignature({
        success: true,
        storeId: 16,
        counts: { incoming: 0, servicing: 0, done: 1, cancel: 0 },
        bookings: [freshServerDone as any],
      })
    );
    const merged = mergeServerBookingsWithLocalState([staleDone], [freshServerDone], 0, 16);
    expect(merged[0].billing?.grandTotal).toBe(654800);
    expect(merged[0].upgradePrice).toBe(560000);
    expect(getDoneBookingSummary(merged[0]).upgradeOrPaidAmount).toBe(604800);
  });
});
