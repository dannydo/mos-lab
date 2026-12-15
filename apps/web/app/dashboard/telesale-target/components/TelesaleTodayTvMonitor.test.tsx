import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TelesaleTodayTvMonitorCard } from './TelesaleTodayTvMonitorCard';
import { TelesaleTvMonitorFullscreen } from './TelesaleTvMonitorFullscreen';
import { TelesaleTargetOverview } from '@mos-lab/shared';

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    telesaleTarget: {
      getTvJournal: vi.fn().mockResolvedValue({
        totalEvents: 0,
        voiceSuccess: 0,
        voiceError: 0,
        overlaySuccess: 0,
        overlayError: 0,
        latestEventTime: null,
        events: [],
      }),
      syncTvJournal: vi.fn().mockResolvedValue({ success: true, count: 0 }),
    },
  },
}));

const mockOverview: TelesaleTargetOverview = {
  month: '2026-10',
  updatedAt: '2026-10-06T12:00:00Z',
  teamMonth: {
    doneTarget: 468,
    doneActual: 120,
    comboLiveDoneActual: 15,
    bookTarget: 650,
    bookActual: 180,
    workDaysTotal: 26,
    workDaysElapsed: 6,
    workDaysRemaining: 20,
    periodStatus: 'IN_PROGRESS',
    pacingStatus: 'ON_TRACK',
    pacingStatusLabel: 'Đúng nhịp',
    expectedProgressRate: 0.23,
    expectedDone: 108,
    expectedBook: 150,
    gapDone: 12,
    gapBook: 30,
    remainingDone: 348,
    remainingBook: 470,
    dailyRequiredDone: 18,
    dailyRequiredBook: 24,
    pacingDaysElapsed: 6,
    pacingDaysTotal: 26,
    pacingRatio: 0.23,
    isPacingOnTrack: true,
  },
  teamDaily: {
    date: '2026-10-06',
    doneTarget: 18,
    doneActual: 14,
    comboLiveDoneActual: 2,
    bookTarget: 25,
    bookActual: 19,
  },
  staffTargets: [
    {
      legacyStaffId: 50670,
      name: 'Bích Phượng',
      avatarUrl: 'https://avatar/phuong.jpg',
      doneTarget: 150,
      doneActual: 45,
      doneToday: 4,
      bookToday: 6,
      bookContributionPercent: 32,
      isTopBookToday: true,
      callTargetDaily: 83,
      callActualToday: 75,
      pickupActualToday: 24,
    },
    {
      legacyStaffId: 52648,
      name: 'Thuý Kiều',
      avatarUrl: null,
      doneTarget: 100,
      doneActual: 30,
      doneToday: 2,
      bookToday: 3,
      bookContributionPercent: 16,
      isTopBookToday: false,
      callTargetDaily: 83,
      callActualToday: 60,
      pickupActualToday: 18,
    },
  ],
  dailyAction: {
    callTargetPerStaff: 40,
    bookTargetPerDay: 25,
    totalCallsToday: 120,
    totalBookingsToday: 19,
  },
  workSchedule: {
    morning: {
      timeRange: '08:00 - 12:00',
      title: 'Ca sáng',
      subTitle: 'Gọi khách hàng',
      isActive: true,
    },
    afternoon: {
      timeRange: '13:00 - 17:00',
      title: 'Ca chiều',
      subTitle: 'Chốt lịch',
      isActive: false,
    },
  },
  pipelineStages: [],
};

describe('TelesaleTodayTvMonitorCard', () => {
  it('renders TV Monitor header and high contrast metrics for Done and Book', () => {
    const handleOpenFullscreen = vi.fn();
    render(<TelesaleTodayTvMonitorCard overview={mockOverview} onOpenFullscreen={handleOpenFullscreen} />);

    expect(screen.getByText('TV MONITOR HÔM NAY')).toBeInTheDocument();
    expect(screen.getByText('CHECK-IN KHÁCH LẺ')).toBeInTheDocument();
    expect(screen.getByText('BOOK HÔM NAY')).toBeInTheDocument();

    // Actual numbers
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('/ 18')).toBeInTheDocument();
    expect(screen.getByText('19')).toBeInTheDocument();
    expect(screen.getByText('/ 25')).toBeInTheDocument();

    // TV Journal button on card (MOS-BUG-90)
    const journalCardButton = screen.getByTestId('tv-journal-card-button');
    expect(journalCardButton).toBeInTheDocument();
    fireEvent.click(journalCardButton);
    expect(screen.getByText(/NHẬT KÝ TV MONITOR · GIÁM SÁT LIVE EVENTS/i)).toBeInTheDocument();

    // Open TV fullscreen button
    const openTvButton = screen.getByRole('button', { name: /Mở TV/i });
    expect(openTvButton).toBeInTheDocument();
    fireEvent.click(openTvButton);
    expect(handleOpenFullscreen).toHaveBeenCalledTimes(1);
  });

  it('renders daily snapshots strip with subtle styling and handles date click for journal', () => {
    const overviewWithSnapshots: TelesaleTargetOverview = {
      ...mockOverview,
      dailySnapshots: [
        {
          date: '2026-10-06',
          dayDisplay: 'Hôm nay (06/10)',
          bookActual: 19,
          bookTarget: 25,
          bookPercent: 76,
          bookTier: 'rose',
          checkinActual: 14,
          checkinTarget: 18,
          checkinPercent: 78,
          checkinTier: 'rose',
          isToday: true,
        },
        {
          date: '2026-10-05',
          dayDisplay: '05/10',
          bookActual: 27,
          bookTarget: 25,
          bookPercent: 108,
          bookTier: 'emerald',
          checkinActual: 18,
          checkinTarget: 18,
          checkinPercent: 100,
          checkinTier: 'emerald',
          isToday: false,
        },
      ],
    };

    render(<TelesaleTodayTvMonitorCard overview={overviewWithSnapshots} />);

    expect(screen.getByText(/SNAPSHOT CÁC NGÀY QUA/i)).toBeInTheDocument();
    expect(screen.queryByText('Hôm nay (06/10)')).not.toBeInTheDocument();
    expect(screen.getByText('05/10')).toBeInTheDocument();
    expect(screen.getByText('27/25 (108%)')).toBeInTheDocument();
    expect(screen.getByText('18/18 (100%)')).toBeInTheDocument();

    // Click on 05/10 row opens journal
    fireEvent.click(screen.getByText('05/10'));
    expect(screen.getByText(/NHẬT KÝ TV MONITOR · GIÁM SÁT LIVE EVENTS/i)).toBeInTheDocument();
  });
});

describe('TelesaleTvMonitorFullscreen', () => {
  it('renders full TV Monitor screen with individual staff contribution section, sound settings, and TV journal button (MOS-BUG-90)', () => {
    const handleClose = vi.fn();
    const handleRefresh = vi.fn();

    render(
      <TelesaleTvMonitorFullscreen
        overview={mockOverview}
        open={true}
        onClose={handleClose}
        onRefresh={handleRefresh}
      />
    );

    expect(screen.getByText(/TELESALES TV MONITOR · WAR ROOM/i)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /CHECK-IN HÔM NAY/i }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('heading', { name: /BOOK HÔM NAY/i }).length).toBeGreaterThanOrEqual(1);

    // Book & Check-in Side Panels & Toggle Buttons
    expect(screen.getByTestId('tv-toggle-book-panel-button')).toBeInTheDocument();
    expect(screen.getByTestId('tv-toggle-checkin-panel-button')).toBeInTheDocument();
    expect(screen.getByTestId('tv-book-side-panel')).toBeInTheDocument();
    expect(screen.getByTestId('tv-checkin-side-panel')).toBeInTheDocument();

    // Individual Staff Contribution section
    expect(screen.getByText(/ĐÓNG GÓP CÁ NHÂN HÔM NAY · TELESALES EXECUTIVES/i)).toBeInTheDocument();
    expect(screen.getByText('Bích Phượng')).toBeInTheDocument();
    expect(screen.getByText('Thuý Kiều')).toBeInTheDocument();
    expect(screen.getByText('TOP BOOK')).toBeInTheDocument();
    expect(screen.getByText('32% Team')).toBeInTheDocument();
    expect(screen.getByText('16% Team')).toBeInTheDocument();

    // Sound settings button
    const soundButton = screen.getByTestId('tv-sound-settings-button');
    expect(soundButton).toBeInTheDocument();

    // TV Journal button (MOS-BUG-90)
    const journalButton = screen.getByTestId('tv-journal-button');
    expect(journalButton).toBeInTheDocument();
    fireEvent.click(journalButton);
    expect(screen.getByText(/NHẬT KÝ TV MONITOR · GIÁM SÁT LIVE EVENTS/i)).toBeInTheDocument();

    // Close button
    const closeButton = screen.getByRole('button', { name: /Đóng TV/i });
    expect(closeButton).toBeInTheDocument();
    fireEvent.click(closeButton);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('does not render anything when open=false', () => {
    const { container } = render(
      <TelesaleTvMonitorFullscreen overview={mockOverview} open={false} onClose={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('hides Quotes Manager button in TV popovers when canManageQuotes is false while preserving TV Journal for manager', () => {
    localStorage.setItem(
      'mos_user',
      JSON.stringify({ id: 12, role: 'manager', username: 'tamnguyen05011992@gmail.com' })
    );
    try {
      render(<TelesaleTodayTvMonitorCard overview={mockOverview} onOpenFullscreen={vi.fn()} canManageQuotes={false} />);
      expect(screen.getByTestId('tv-journal-card-button')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('tv-card-settings-button'));
      expect(screen.queryByText(/Quản lý thông điệp cổ vũ/i)).not.toBeInTheDocument();

      render(
        <TelesaleTvMonitorFullscreen overview={mockOverview} open={true} onClose={vi.fn()} canManageQuotes={false} />
      );
      expect(screen.getByTestId('tv-journal-button')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('tv-fullscreen-settings-button'));
      expect(screen.queryByText(/Quản lý thông điệp cổ vũ/i)).not.toBeInTheDocument();
    } finally {
      localStorage.removeItem('mos_user');
    }
  });
});
