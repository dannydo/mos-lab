import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IosGoogleMapsReviewCard } from '../survey/IosGoogleMapsReviewCard';
import type { BookingItem } from '../../../state/mockData';
import { apiClient } from '../../../../../lib/api-client';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn(async () => 'data:image/png;base64,MOCK_QR'),
  },
}));

vi.mock('../../../../../lib/api-client', () => ({
  apiClient: {
    fmMaps: {
      getIosOrderContext: vi.fn(),
      claimReview: vi.fn(),
    },
  },
}));

const LIVE_BOOKING = {
  id: 336925,
  orderNumber: 'BK-336925',
  customerName: 'Chị Ngọc',
  customerPhone: '0901.xxx.xxx',
  customerId: 100,
  customerVisits: 2,
  customerNote: '',
  timeSlot: '10:00 - 11:30',
  serviceName: 'Classic 120',
  servicePrice: 650000,
  serviceDuration: 75,
  status: 'SERVICING',
  orderState: 'Completed',
  assignedStaffId: 1003,
  assignedStaffName: 'CV C',
} as BookingItem;

describe('IosGoogleMapsReviewCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not render when rating is below 5 or booking is demo', () => {
    const { container: c1 } = render(<IosGoogleMapsReviewCard booking={LIVE_BOOKING} rating={4} />);
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(
      <IosGoogleMapsReviewCard booking={{ ...LIVE_BOOKING, id: 900_000_001 }} rating={5} />
    );
    expect(c2.firstChild).toBeNull();
  });

  it('renders QR code and allows quick 5-star claim for live order', async () => {
    vi.mocked(apiClient.fmMaps.getIosOrderContext).mockResolvedValue({
      orderId: 336925,
      branchCode: 'dt',
      storeName: 'Đề Thám',
      eligible: true,
      ineligibleReason: null,
      googleReviewUrl: 'https://search.google.com/local/writereview?placeid=TEST',
      attributedFmStaffId: 52086,
      attributedFmName: 'FM Lan',
      attributionReason: 'FM_CONSULTATION',
      existingClaim: null,
    });

    vi.mocked(apiClient.fmMaps.claimReview).mockResolvedValue({
      id: 1,
      reviewerName: 'Ngọc Anh',
    } as any);

    render(<IosGoogleMapsReviewCard booking={LIVE_BOOKING} rating={5} />);

    await waitFor(() => {
      expect(screen.getByTestId('ios-gmaps-review-card')).toBeTruthy();
      expect(screen.getByText(/FM Lan/)).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('ios-gmaps-open-claim-btn'));
    fireEvent.change(screen.getByPlaceholderText(/Tên tài khoản Google/i), {
      target: { value: 'Ngọc Anh' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận 5★/i }));

    await waitFor(() => {
      expect(apiClient.fmMaps.claimReview).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 336925,
          source: 'IOS_CLAIM',
          reviewerName: 'Ngọc Anh',
        })
      );
      expect(screen.getByTestId('ios-gmaps-claimed-badge')).toBeTruthy();
    });
  });
});
