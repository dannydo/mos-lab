import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { App as AntdApp } from 'antd';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fromVnDateParts, toVnDateParts, type MosCalendarOccurrenceDto } from '@mos-lab/shared';
import { CalendarAppShell } from '../CalendarAppShell';

const { mockPush, mockListEvents, mockGetEvent } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockListEvents: vi.fn(),
  mockGetEvent: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/calendar',
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../../../hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => 'desktop',
}));

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    calendar: {
      listEvents: (...args: unknown[]) => mockListEvents(...args),
      getEvent: (...args: unknown[]) => mockGetEvent(...args),
      rsvpEvent: vi.fn().mockResolvedValue({ success: true }),
      updateEvent: vi.fn().mockResolvedValue({ success: true }),
      cancelEvent: vi.fn().mockResolvedValue({ success: true }),
      createEvent: vi.fn().mockResolvedValue({ success: true }),
      parseMessage: vi.fn().mockResolvedValue({ success: true, title: 'Họp nhanh' }),
      checkConflicts: vi.fn().mockResolvedValue({ success: true, conflicts: [] }),
      getIcsDownloadUrl: (id: string) => `/api/calendar/events/${id}/ics`,
    },
    chat: {
      bootstrap: vi.fn().mockResolvedValue({
        conversations: [{ id: 'space-cvl', type: 'space', name: 'Nhóm CVL', memberIds: [1, 22] }],
        staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'super_admin' }],
      }),
    },
    notifications: {
      getFeed: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
    },
    menuAccess: {
      getSidebarVisibility: vi.fn().mockResolvedValue({ data: { visibility: { calendar: false } } }),
    },
  },
  resolveMediaUrl: (u: string) => u,
}));

const todayParts = toVnDateParts(new Date());
const sampleStart = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 10, 0, 0).toISOString();
const sampleEnd = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 11, 0, 0).toISOString();
const secondStart = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 14, 0, 0).toISOString();
const secondEnd = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 15, 0, 0).toISOString();

const MOCK_OCCURRENCES: MosCalendarOccurrenceDto[] = [
  {
    id: 'evt-cvl-1',
    occurrenceKey: `evt-cvl-1:${todayParts.ymd}`,
    occurrenceDate: todayParts.ymd,
    isRecurringInstance: false,
    seriesMasterId: 'evt-cvl-1',
    title: 'Họp CV Lông định kỳ',
    description: 'Review quy trình tư vấn mới',
    startAt: sampleStart,
    endAt: sampleEnd,
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'amber',
    category: 'CVL_SESSION',
    locationType: 'MOS_VOICE_CALL',
    locationLabel: 'mOS Voice Call',
    meetingUrl: null,
    conversationId: 'space-cvl',
    conversationName: 'Nhóm CVL',
    sourceMessageId: null,
    isPrivate: false,
    status: 'CONFIRMED',
    recurrenceFreq: 'NONE',
    recurrenceInterval: 1,
    recurrenceByDay: null,
    reminderMinutes: [30, 10],
    sendEmailInvite: false,
    sequence: 0,
    creatorStaffId: 1,
    creatorName: 'Danny Do',
    createdAt: sampleStart,
    updatedAt: sampleStart,
    attendees: [
      {
        staffId: 1,
        staffName: 'Danny Do',
        staffRole: 'super_admin',
        staffAvatar: null,
        isOrganizer: true,
        rsvpStatus: 'ACCEPTED',
        rsvpNote: null,
        respondedAt: null,
      },
      {
        staffId: 22,
        staffName: 'Thảo Ly',
        staffRole: 'cv_plus',
        staffAvatar: null,
        isOrganizer: false,
        rsvpStatus: 'PENDING',
        rsvpNote: null,
        respondedAt: null,
      },
    ],
    rsvpSummary: { total: 2, accepted: 1, maybe: 0, declined: 0, pending: 1 },
  },
  {
    id: 'evt-train-2',
    occurrenceKey: `evt-train-2:${todayParts.ymd}`,
    occurrenceDate: todayParts.ymd,
    isRecurringInstance: false,
    seriesMasterId: 'evt-train-2',
    title: 'Đào tạo kỹ thuật mới',
    description: null,
    startAt: secondStart,
    endAt: secondEnd,
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'violet',
    category: 'TRAINING',
    locationType: 'NONE',
    locationLabel: null,
    meetingUrl: null,
    conversationId: null,
    conversationName: null,
    sourceMessageId: null,
    isPrivate: true,
    status: 'CONFIRMED',
    recurrenceFreq: 'NONE',
    recurrenceInterval: 1,
    recurrenceByDay: null,
    reminderMinutes: [30, 10],
    sendEmailInvite: false,
    sequence: 0,
    creatorStaffId: 1,
    creatorName: 'Danny Do',
    createdAt: secondStart,
    updatedAt: secondStart,
    attendees: [],
    rsvpSummary: { total: 0, accepted: 0, maybe: 0, declined: 0, pending: 0 },
  },
];

function renderShell(user: { id: number; role: string; displayName: string }) {
  return render(
    <AntdApp>
      <CalendarAppShell currentUser={user} />
    </AntdApp>
  );
}

describe('CalendarAppShell (Google Calendar UX)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockListEvents.mockReset().mockResolvedValue({
      success: true,
      occurrences: MOCK_OCCURRENCES,
      tasks: [],
    });
    mockGetEvent.mockReset().mockResolvedValue({
      success: true,
      event: MOCK_OCCURRENCES[0],
    });
  });

  it('renders Google Calendar top bar, launcher, left sidebar, and events for Super Admin', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    expect(screen.getByTestId('mos-app-launcher-btn')).toBeDefined();
    expect(screen.getByText('mOS Calendar')).toBeDefined();
    expect(screen.getByText('Hôm nay')).toBeDefined();
    expect(screen.getByText('Lịch của tôi')).toBeDefined();
    expect(screen.getByTestId('calendar-create-btn')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
      expect(screen.getByText('Đào tạo kỹ thuật mới')).toBeDefined();
    });
  });

  it('switches between Day / Week / Month / Year / Agenda views via dropdown and keyboard shortcuts', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });

    // Open view dropdown and switch to Năm (Year)
    fireEvent.click(screen.getByTestId('calendar-view-dropdown-btn'));
    const yearOption = document.querySelector('[data-view-option="year"]')!;
    expect(yearOption).not.toBeNull();
    fireEvent.click(yearOption);

    await waitFor(() => {
      expect(screen.getByText(`Năm ${todayParts.year}`)).toBeDefined();
      expect(screen.getByText('Tháng 12')).toBeDefined();
    });

    // Keyboard shortcuts: M (Month), D (Day), A (Agenda), W (Week)
    fireEvent.keyDown(window, { key: 'm' });
    await waitFor(() => {
      expect(screen.getByTestId('calendar-view-dropdown-btn').textContent).toContain('Tháng');
    });

    fireEvent.keyDown(window, { key: 'd' });
    await waitFor(() => {
      expect(screen.getByTestId('calendar-view-dropdown-btn').textContent).toContain('Ngày');
    });

    fireEvent.keyDown(window, { key: 'a' });
    await waitFor(() => {
      expect(screen.getByTestId('calendar-view-dropdown-btn').textContent).toContain('Lịch biểu');
    });

    fireEvent.keyDown(window, { key: 'w' });
    await waitFor(() => {
      expect(screen.getByTestId('calendar-view-dropdown-btn').textContent).toContain('Tuần');
    });
  });

  it('filters events by category checkbox and tone-insensitive search input', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
      expect(screen.getByText('Đào tạo kỹ thuật mới')).toBeDefined();
    });

    // Uncheck "Đào tạo / Coaching"
    const trainingLabel = screen.getByText('Đào tạo / Coaching').closest('label')!;
    const trainingCheckbox = trainingLabel.querySelector('input[type="checkbox"]')!;
    fireEvent.click(trainingCheckbox);

    await waitFor(() => {
      expect(screen.queryByText('Đào tạo kỹ thuật mới')).toBeNull();
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });

    // Search tone-insensitively
    const searchInput = screen.getByLabelText('Tìm kiếm lịch hẹn');
    fireEvent.change(searchInput, { target: { value: 'khong ton tai' } });
    await waitFor(() => {
      expect(screen.queryByText('Họp CV Lông định kỳ')).toBeNull();
    });

    fireEvent.change(searchInput, { target: { value: 'hop cv long' } });
    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });
  });

  it('hides create button and shows staff privacy notice for non-admin CVL account', async () => {
    renderShell({ id: 22, role: 'cv_plus', displayName: 'Thảo Ly' });

    expect(screen.queryByTestId('calendar-create-btn')).toBeNull();
    expect(screen.getByText('Chế độ nhân sự: chỉ hiện lịch có mời bạn')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });
  });
});
