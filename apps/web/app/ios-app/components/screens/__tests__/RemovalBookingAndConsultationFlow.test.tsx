import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '~/lib/api-client';
import { IosCreateBookingSheet } from '../../modals/booking/IosCreateBookingSheet';
import { Screen03ConsultationMatrix } from '../Screen03ConsultationMatrix';
import { Screen12CheckoutBilling } from '../Screen12CheckoutBilling';
import type { BookingItem } from '../../../state/mockData';
import { computeFreshBillingLineTotals } from '../../../state/iosBillingMath';

vi.mock('../../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

function makeRemovalBooking(overrides: Partial<BookingItem> = {}): BookingItem {
  return {
    id: 889001,
    orderNumber: 'BK-889001',
    customerId: 272829,
    customerName: 'Nhi',
    customerPhone: '0909272829',
    customerVisits: 9,
    customerNote: 'Khách book Tháo Mi',
    diamondBalance: 0,
    timeSlot: '11:00 (30m)',
    time12h: '11:00 AM',
    serviceDuration: 30,
    serviceName: 'Tháo Mi (Removal)',
    servicePrice: 100000,
    serviceType: 'Removal',
    assignedStaffId: 52648,
    assignedStaffName: 'HânEmBé',
    assignedStaffTier: 'CVL',
    checkInStaffId: 52648,
    checkInStaffName: 'HânEmBé',
    status: 'CHECKED_IN',
    attributes: {
      style: 'Doll',
      curl: 'C',
      length: '10 - 12 mm',
      thickness: '0.07 mm',
      naturalLashLength: '8 - 10mm',
      naturalLashThickness: '0.07 - 0.10mm',
      naturalLashCount: '60 - 80 sợi',
      naturalLashDensity: 'Trung bình',
      lashTrail: 'Bình thường',
      eyeShape: 'Mắt hạnh nhân',
      lashHealth: 'Khỏe',
      medicalProblem: 'Không có',
      isNewClientDiagnosticDone: true,
    },
    comboLiveStatus: {
      isComboLive: true,
      upsellOpportunity: false,
      comboName: 'Flawless Mink (15+0)',
      remainingSessions: 15,
      normalRemaining: 15,
      retainRemaining: 0,
    },
    ...overrides,
  };
}

describe('MOS-FEAT-283: Tháo Mi (Removal) Booking & Consultation Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient.ios, 'getServiceCatalog').mockResolvedValue({
      success: true,
      services: [
        {
          serviceId: 8,
          serviceName: 'Tháo Mi (Removal)',
          serviceGroup: 'LashesTop',
          serviceType: 'Removal',
          price: 100000,
          durationMinute: 30,
        },
        {
          serviceId: 77,
          serviceName: 'HyperLight 4X 770',
          serviceGroup: 'LashesTop',
          serviceType: 'Normal',
          price: 770000,
          durationMinute: 70,
        },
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

  it('IosCreateBookingSheet opens in REMOVAL mode and submits serviceType Removal with 100.000đ price & 30m duration', async () => {
    const createSpy = vi.spyOn(apiClient.ios, 'createBooking').mockResolvedValue({
      success: true,
      simulationMode: true,
      bookingId: 900889001,
      customerId: 950889001,
      booking: makeRemovalBooking({ id: 900889001 }),
    });
    const onCreated = vi.fn();

    render(
      <IosCreateBookingSheet
        isOpen
        initialBookingKind="REMOVAL"
        onClose={() => {}}
        isSimulationMode
        selectedStoreId={6}
        targetDate="2026-12-02"
        actorStaffId={52648}
        onCreated={onCreated}
      />
    );

    expect(screen.getByText(/Tháo Mi \(Removal\) · 30 phút/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Khách Mới/i }));
    fireEvent.change(screen.getByPlaceholderText(/Chị Bảo Ngọc/i), { target: { value: 'Chị Thảo Mi' } });
    fireEvent.click(screen.getByRole('button', { name: /TẠO LỊCH THÁO MI/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 8,
        serviceName: 'Tháo Mi (Removal)',
        serviceType: 'Removal',
        servicePrice: 100000,
        serviceDuration: 30,
      })
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('Screen03ConsultationMatrix allows selecting Tháo Mi, hides extension design steps, and saves 100.000đ without combo waiver', () => {
    const onSave = vi.fn();
    const booking = makeRemovalBooking({
      serviceType: 'Normal',
      serviceName: 'Flawless Mink 770',
      servicePrice: 770000,
    });

    render(
      <Screen03ConsultationMatrix
        booking={booking}
        actor={{
          staffId: 52648,
          name: 'HânEmBé',
          tier: 'CVL',
          avatar: '',
          badgeLabel: 'CVL',
        }}
        onBack={() => {}}
        onSave={onSave}
      />
    );

    const removalBtn = screen.getByRole('button', { name: /^Tháo Mi$/i });
    fireEvent.click(removalBtn);

    expect(screen.getByText(/Tháo Mi \(Removal\) · Chỉ tháo mi/i)).toBeTruthy();
    expect(screen.getByText('100.000 đ')).toBeTruthy();
    expect(screen.getByText(/\+8% VAT: 108\.000 đ/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /LƯU TƯ VẤN & BẮT ĐẦU THÁO MI/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.anything(),
      null,
      expect.objectContaining({
        skuName: 'Tháo Mi (Removal)',
        skuPrice: 100000,
        serviceType: 'Removal',
        cvPoints: 0,
      }),
      booking.id,
      null,
      undefined
    );
  });

  it('Screen12CheckoutBilling & computeFreshBillingLineTotals charge 100.000đ + 8% VAT for Removal even with live combo', () => {
    const removalBooking = makeRemovalBooking();
    const totals = computeFreshBillingLineTotals(removalBooking);
    expect(totals.serviceTotal).toBe(100000);
    expect(totals.vatAmount).toBe(8000);

    render(
      <Screen12CheckoutBilling
        booking={removalBooking}
        actor={{
          staffId: 52648,
          name: 'HânEmBé',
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

    expect(screen.getAllByText('100.000đ').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('108.000đ').length).toBeGreaterThanOrEqual(1);
  });
});

describe('MOS-BUG-304: tư vấn chỉnh mi', () => {
  it.each(['Fix', 'Adjust', 'Log'])('saves and restores %s with a live combo', async (serviceType) => {
    const onSave = vi.fn();
    const onAutoSaveDraft = vi.fn();
    const booking = makeRemovalBooking({ serviceType: 'Normal', serviceName: 'Flawless Mink', servicePrice: 770000 });
    const props = {
      onSave,
      onAutoSaveDraft,
      onBack: vi.fn(),
      actor: { staffId: 101, name: 'CV', tier: 'CVL' as const, avatar: '', badgeLabel: 'CVL' },
    };
    const view = render(<Screen03ConsultationMatrix booking={booking} {...props} />);
    const button = () => screen.getByRole('button', { name: new RegExp('^' + serviceType) });
    fireEvent.click(button());
    expect(button().getAttribute('aria-pressed')).toBe('true');
    const expected = { serviceType, skuPrice: 0, upgradePrice: 0, cvPoints: 0 };
    await waitFor(() => expect(onAutoSaveDraft.mock.calls[0]?.[2]).toMatchObject(expected), { timeout: 2500 });
    fireEvent.click(screen.getByRole('button', { name: /LƯU TƯ VẤN & BẮT ĐẦU LÀM MI/i }));
    expect(onSave.mock.calls[0][2]).toMatchObject(expected);
    const saved = {
      ...booking,
      serviceType,
      isPackageSaleOnly: false,
      serviceName: onSave.mock.calls[0][2].skuName,
      servicePrice: 0,
    };
    expect(computeFreshBillingLineTotals(saved).serviceTotal).toBe(0);
    view.unmount();
    render(<Screen03ConsultationMatrix booking={saved} {...props} />);
    expect(button().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Mới$/ }));
    expect(button().getAttribute('aria-pressed')).toBe('false');
  });
});
