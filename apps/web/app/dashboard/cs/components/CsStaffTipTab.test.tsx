import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import CsStaffTipTab from './CsStaffTipTab';

const getStaffTipLeaderboardMock = vi.fn();
const getStaffTipDetailsMock = vi.fn();

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    cs: {
      getStaffTipLeaderboard: (...args: unknown[]) => getStaffTipLeaderboardMock(...args),
      getStaffTipDetails: (...args: unknown[]) => getStaffTipDetailsMock(...args),
    },
  },
}));

vi.mock('../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

vi.mock('~/hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => 'desktop',
}));

describe('CsStaffTipTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getStaffTipLeaderboardMock.mockResolvedValue({
      leaderboard: [
        {
          rank: 1,
          staffId: 52454,
          displayName: 'Phương Giao',
          avatar: null,
          store: 'EP',
          totalBookingsCount: 305,
          tippedBookingsCount: 139,
          singleCustomerTip: 8000000,
          comboCustomerTip: 3974000,
          totalCustomerTip: 11974000,
          totalCsTipBonus: 838180,
        },
        {
          rank: 2,
          staffId: 43554,
          displayName: 'Bảo Hân',
          avatar: null,
          store: 'DT',
          totalBookingsCount: 96,
          tippedBookingsCount: 51,
          singleCustomerTip: 4132800,
          comboCustomerTip: 0,
          totalCustomerTip: 4132800,
          totalCsTipBonus: 289296,
        },
      ],
      summary: {
        totalBookingsCount: 401,
        tippedBookingsCount: 190,
        totalCustomerTip: 16106800,
        totalCsTipBonus: 1127476,
      },
    });

    getStaffTipDetailsMock.mockResolvedValue({
      data: [
        {
          orderId: 339901,
          checkinTime: '2026-12-18T14:06:00Z',
          clientName: 'Khách Yến',
          clientAvatar: null,
          store: 'DT',
          staffId: 43554,
          staffName: 'Bảo Hân',
          staffAvatar: null,
          totalCustomerTip: 100000,
          csTipAmount: 7000,
          csTipPercentage: 7,
          isCombo: false,
          bookingCategory: 'SINGLE',
        },
      ],
      total: 1,
      summary: {
        totalBookingsCount: 1,
        tippedBookingsCount: 1,
        totalCustomerTip: 100000,
        totalCsTipBonus: 7000,
      },
    });
  });

  it('renders leaderboard and details and filters details when clicking a CS staff member', async () => {
    render(
      <CsStaffTipTab
        dateRange={[dayjs('2026-12-01'), dayjs('2026-12-31')]}
        selectedStore="ALL"
        comparisonMode="month"
      />
    );

    await waitFor(() => {
      expect(screen.getByText('CS Leaderboard - Tip')).toBeInTheDocument();
      expect(screen.getByText('Phương Giao')).toBeInTheDocument();
      expect(screen.getByText('Khách Yến')).toBeInTheDocument();
    });

    expect(screen.getByText(/· 7%/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Phương Giao'));

    await waitFor(() => {
      expect(getStaffTipDetailsMock).toHaveBeenCalledWith({
        staffId: '52454',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
        storeId: 'ALL',
      });
    });

    expect(screen.getByText('Đang lọc: Phương Giao')).toBeInTheDocument();
  });
});
