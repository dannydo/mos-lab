import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, screen } from '@testing-library/react';
import { getCurrentVietnamMonth, resolveTelesaleTargetMonth, type TelesaleTargetOverview } from '@mos-lab/shared';

let mockSearchMonth: string | null = null;
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === 'month' ? mockSearchMonth : null),
  }),
}));

vi.mock('../../../../context/ThemeContext', () => ({
  useTheme: () => ({ themeMode: 'dark' }),
}));

const mockGetOverview = vi.fn();
const mockGetMonths = vi.fn();

vi.mock('../../../../lib/api-client', () => ({
  apiClient: {
    telesaleTarget: {
      getOverview: (...args: unknown[]) => mockGetOverview(...args),
      getMonths: (...args: unknown[]) => mockGetMonths(...args),
    },
  },
}));

vi.mock('../hooks/useTelesaleTvLiveCelebration', () => ({
  useTelesaleTvLiveCelebration: () => ({
    activeCelebration: null,
    isSpeaking: false,
    isFadingOut: false,
    settings: { fireworksEnabled: false, soundEnabled: false, volume: 0 },
    ingestLiveEvents: vi.fn(),
    checkMilestones: vi.fn(),
  }),
}));

vi.mock('../components/TelesaleTargetHeader', () => ({
  TelesaleTargetHeader: ({ selectedMonth }: { selectedMonth: string }) => (
    <div data-testid="telesale-header-month">{selectedMonth}</div>
  ),
}));
vi.mock('../components/TelesaleTvLiveCelebrationBanner', () => ({
  TelesaleTvLiveCelebrationBanner: () => null,
}));
vi.mock('../components/KpiOverviewCards', () => ({
  KpiTeamMonthCard: () => null,
  KpiStaffLeaderboardCard: () => null,
}));
vi.mock('../components/DataPipelineStages', () => ({
  DataPipelineStages: () => null,
}));
vi.mock('../components/TelesaleTodayTvMonitorCard', () => ({
  TelesaleTodayTvMonitorCard: () => null,
}));
vi.mock('../components/DailyActionSchedule', () => ({
  DailyActionSchedule: () => null,
}));
vi.mock('../components/TelesaleTargetOverlays', () => ({
  TelesaleTargetOverlays: () => null,
}));

import TelesaleTargetPage from '../page';

function createMockOverview(month: string): TelesaleTargetOverview {
  return {
    month,
    teamCode: 'BK_TELESALES',
    teamName: 'Telesales',
    updatedAt: `${month}-01T00:00:00.000Z`,
    teamMonth: {
      doneTarget: 450,
      doneActual: 100,
      bookTarget: 650,
      bookActual: 150,
      workDaysTotal: 26,
      workDaysElapsed: 5,
      workDaysRemaining: 21,
      periodStatus: 'IN_PROGRESS',
      pacingStatus: 'ON_TRACK',
      pacingStatusLabel: 'Đúng nhịp',
      pacingRatio: 1,
      isPacingOnTrack: true,
      dailyRequiredDone: 17,
      dailyRequiredBook: 24,
      expectedProgressRate: 0.2,
      expectedDone: 90,
      expectedBook: 130,
      gapDone: 10,
      gapBook: 20,
      remainingDone: 350,
      remainingBook: 500,
    },
    teamDaily: {
      date: `${month}-01`,
      doneTarget: 18,
      doneActual: 5,
      bookTarget: 25,
      bookActual: 8,
    },
    staffTargets: [],
    dailyAction: {
      callTargetPerStaff: 83,
      bookTargetPerDay: 25,
      totalCallsToday: 0,
      totalBookingsToday: 0,
    },
    workSchedule: {
      morning: { timeRange: '08:00 – 12:00', title: 'Sáng', subTitle: '', isActive: false },
      afternoon: { timeRange: '13:00 – 17:00', title: 'Chiều', subTitle: '', isActive: false },
    },
    pipelineStages: [],
  };
}

describe('getCurrentVietnamMonth & resolveTelesaleTargetMonth', () => {
  it('computes current Vietnam month accurately across UTC+7 month boundaries', () => {
    expect(getCurrentVietnamMonth(new Date('2026-11-30T16:59:59.999Z'))).toBe('2026-11');
    expect(getCurrentVietnamMonth(new Date('2026-11-30T17:00:00.000Z'))).toBe('2026-12');
  });

  it('defaults to current Vietnam month when month param is omitted or invalid, and preserves explicit valid months', () => {
    const fixedNow = new Date('2026-12-07T12:00:00.000Z');
    expect(resolveTelesaleTargetMonth(undefined, fixedNow)).toBe('2026-12');
    expect(resolveTelesaleTargetMonth(null, fixedNow)).toBe('2026-12');
    expect(resolveTelesaleTargetMonth('', fixedNow)).toBe('2026-12');
    expect(resolveTelesaleTargetMonth('invalid', fixedNow)).toBe('2026-12');
    expect(resolveTelesaleTargetMonth('2026-10', fixedNow)).toBe('2026-10');
  });
});

describe('TelesaleTargetPage default month', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchMonth = null;
    mockGetMonths.mockResolvedValue(['2026-10', '2026-11']);
    mockGetOverview.mockImplementation(async (month: string) => createMockOverview(month));
  });

  it('defaults to current Vietnam month when ?month query param is absent', async () => {
    const expectedMonth = getCurrentVietnamMonth();
    render(<TelesaleTargetPage />);

    await waitFor(() => {
      expect(mockGetOverview).toHaveBeenCalledWith(expectedMonth);
    });
    expect(screen.getByTestId('telesale-header-month').textContent).toBe(expectedMonth);
  });

  it('honors explicit ?month=2026-10 query param when provided', async () => {
    mockSearchMonth = '2026-10';
    render(<TelesaleTargetPage />);

    await waitFor(() => {
      expect(mockGetOverview).toHaveBeenCalledWith('2026-10');
    });
    expect(screen.getByTestId('telesale-header-month').textContent).toBe('2026-10');
  });
});
