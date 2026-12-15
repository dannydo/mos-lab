import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { App as AntdApp } from 'antd';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { MosCalendarEventDto } from '@mos-lab/shared';
import { ThemeProvider } from '../../../context/ThemeContext';
import { MosChatProvider } from '../context/MosChatContext';
import { MosChatMobileApp } from '../mobile/MosChatMobileApp';
import { MosChatMobilePortalShell } from '../components/MosChatMobilePortalShell';

const {
  mockPush,
  mockBootstrap,
  mockListEvents,
  mockGetEvent,
  mockCreateEvent,
  mockParseMessage,
  mockCheckConflicts,
  mockListDelegations,
  mockListSavedLocations,
  mockRsvpEvent,
  mockApproveEvent,
} = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockBootstrap: vi.fn(),
  mockListEvents: vi.fn(),
  mockGetEvent: vi.fn(),
  mockCreateEvent: vi.fn(),
  mockParseMessage: vi.fn(),
  mockCheckConflicts: vi.fn(),
  mockListDelegations: vi.fn(),
  mockListSavedLocations: vi.fn(),
  mockRsvpEvent: vi.fn(),
  mockApproveEvent: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  }),
  usePathname: () => '/dashboard/today',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../../../hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => 'mobile',
}));

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    chat: {
      bootstrap: (...args: unknown[]) => mockBootstrap(...args),
      markAsRead: vi.fn().mockResolvedValue({ success: true }),
      sendMessage: vi.fn().mockResolvedValue({ success: true }),
      reactToMessage: vi.fn().mockResolvedValue({ success: true }),
      togglePinMessage: vi.fn().mockResolvedValue({ success: true }),
      deleteMessage: vi.fn().mockResolvedValue({ success: true }),
      editMessage: vi.fn().mockResolvedValue({ success: true }),
      listActiveCalls: vi.fn().mockResolvedValue({ success: true, activeCalls: [], pendingSignals: [] }),
    },
    calendar: {
      listEvents: (...args: unknown[]) => mockListEvents(...args),
      getEvent: (...args: unknown[]) => mockGetEvent(...args),
      createEvent: (...args: unknown[]) => mockCreateEvent(...args),
      updateEvent: vi.fn().mockResolvedValue({ success: true }),
      cancelEvent: vi.fn().mockResolvedValue({ success: true }),
      rsvpEvent: (...args: unknown[]) => mockRsvpEvent(...args),
      approveEvent: (...args: unknown[]) => mockApproveEvent(...args),
      parseMessage: (...args: unknown[]) => mockParseMessage(...args),
      checkConflicts: (...args: unknown[]) => mockCheckConflicts(...args),
      listDelegations: (...args: unknown[]) => mockListDelegations(...args),
      listSavedLocations: (...args: unknown[]) => mockListSavedLocations(...args),
      saveLocation: vi.fn().mockResolvedValue({ success: true, locations: [] }),
      deleteSavedLocation: vi.fn().mockResolvedValue({ success: true, locations: [] }),
      getIcsDownloadUrl: (id: string) => `/api/calendar/events/${id}/ics`,
    },
    ai: {
      listSessions: vi.fn().mockResolvedValue({ sessions: [] }),
    },
  },
  resolveApiBaseUrl: () => 'http://localhost:4101/api',
  resolveMediaUrl: (u: string) => u,
}));

const NOW_ISO = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
const END_ISO = new Date(Date.now() + 3 * 3600 * 1000).toISOString();

const SAMPLE_EVENT: MosCalendarEventDto = {
  id: 'evt-mobile-1',
  title: 'Họp vận hành sáng',
  description: 'Kiểm tra lịch hẹn đầu ngày',
  startAt: NOW_ISO,
  endAt: END_ISO,
  allDay: false,
  timezone: 'Asia/Ho_Chi_Minh',
  color: 'amber',
  category: 'MEETING',
  locationType: 'MOS_VOICE_CALL',
  locationLabel: 'Shop Operations',
  meetingUrl: null,
  conversationId: 'space-cc',
  conversationName: 'Shop Operations',
  sourceMessageId: null,
  isPrivate: false,
  sendEmailInvite: false,
  status: 'CONFIRMED',
  recurrenceFreq: 'NONE',
  recurrenceInterval: 1,
  recurrenceByDay: null,
  recurrenceUntil: null,
  recurrenceParentId: null,
  reminderMinutes: [30, 10],
  sequence: 0,
  creatorStaffId: 6,
  creatorName: 'Nguyễn Quang Khải',
  onBehalfOfStaffId: null,
  onBehalfOfName: null,
  approvalStatus: 'APPROVED',
  approvalNote: null,
  approvedAt: null,
  externalGuests: [],
  attendees: [
    {
      staffId: 6,
      staffName: 'Nguyễn Quang Khải',
      staffRole: 'admin',
      staffAvatar: null,
      isOrganizer: true,
      attendeeRole: 'HOST',
      rsvpStatus: 'ACCEPTED',
      rsvpNote: null,
      respondedAt: NOW_ISO,
    },
  ],
  rsvpSummary: { total: 1, accepted: 1, declined: 0, maybe: 0, pending: 0 },
  canEdit: true,
  createdAt: NOW_ISO,
  updatedAt: NOW_ISO,
};

function makeBootstrapPayload() {
  return {
    version: 1,
    conversations: [
      {
        id: 'space-cc',
        type: 'space',
        name: 'Shop Operations',
        subtitle: 'Kênh vận hành salon',
        color: '#d4a72c',
        memberCount: 2,
        memberIds: [6, 10],
        unreadCount: 0,
        updatedAt: NOW_ISO,
        messages: [
          {
            id: 'msg-plain-1',
            conversationId: 'space-cc',
            senderId: '10',
            senderName: 'Chuyên Viên Mai',
            senderRole: 'CV',
            text: 'Chiều mai 14h họp chốt lịch ca tối nhé anh Khải',
            timeLabel: '10:00',
            createdAt: NOW_ISO,
            reactions: {},
          },
          {
            id: 'msg-cal-1',
            conversationId: 'space-cc',
            senderId: '6',
            senderName: 'Nguyễn Quang Khải',
            senderRole: 'admin',
            text: 'Đã lên lịch họp mới',
            timeLabel: '10:05',
            createdAt: NOW_ISO,
            calendarEventId: SAMPLE_EVENT.id,
            calendarEvent: {
              eventId: SAMPLE_EVENT.id,
              title: SAMPLE_EVENT.title,
              description: SAMPLE_EVENT.description,
              startAt: SAMPLE_EVENT.startAt,
              endAt: SAMPLE_EVENT.endAt,
              allDay: false,
              timezone: 'Asia/Ho_Chi_Minh',
              color: 'amber',
              category: 'MEETING',
              locationType: 'MOS_VOICE_CALL',
              locationLabel: 'Shop Operations',
              meetingUrl: null,
              conversationId: 'space-cc',
              conversationName: 'Shop Operations',
              sourceMessageId: null,
              isPrivate: false,
              status: 'CONFIRMED',
              recurrenceFreq: 'NONE',
              recurrenceInterval: 1,
              recurrenceByDay: null,
              creatorStaffId: 6,
              creatorName: 'Nguyễn Quang Khải',
              attendees: SAMPLE_EVENT.attendees,
              rsvpSummary: SAMPLE_EVENT.rsvpSummary,
            },
            reactions: {},
          },
        ],
      },
    ],
    tasks: [],
    staffDirectory: [
      { id: 6, username: 'khai.nguyen@wingslashes.com', role: 'admin', displayName: 'Nguyễn Quang Khải' },
      { id: 10, username: 'mai_cv', role: 'CV', displayName: 'Chuyên Viên Mai' },
    ],
    userPrefs: { pinnedIds: [] },
  };
}

const ADMIN_USER_WITH_LEGACY_ID = {
  id: 6,
  legacyStaffId: 45103,
  username: 'khai.nguyen@wingslashes.com',
  displayName: 'Nguyễn Quang Khải',
  role: 'admin',
};

async function openSpaceAndSwitchToCalendar() {
  await waitFor(() => {
    expect(screen.getByText('Shop Operations')).toBeTruthy();
  });
  fireEvent.click(screen.getByText('Shop Operations'));
  await waitFor(() => {
    expect(screen.getByLabelText('Mở menu tùy chọn phòng chat')).toBeTruthy();
  });
  fireEvent.click(screen.getByLabelText('Mở menu tùy chọn phòng chat'));
  fireEvent.click(screen.getByLabelText('Xem lịch hẹn của nhóm'));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Tạo lịch hẹn/i })).toBeTruthy();
  });
}

describe('MOS-BUG-294: Mobile Chat Calendar Creation & Overlay Stacking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBootstrap.mockResolvedValue(makeBootstrapPayload());
    mockListEvents.mockResolvedValue({ success: true, occurrences: [] });
    mockGetEvent.mockResolvedValue({ success: true, event: SAMPLE_EVENT });
    mockCreateEvent.mockResolvedValue({ success: true, event: SAMPLE_EVENT });
    mockParseMessage.mockResolvedValue({
      success: true,
      title: 'Họp chốt lịch ca tối',
      startAt: NOW_ISO,
      endAt: END_ISO,
      allDay: false,
      suggestedAttendeeStaffIds: [10],
      confidence: 'HIGH',
      matchedLabels: ['Chiều mai 14h'],
    });
    mockCheckConflicts.mockResolvedValue({
      success: true,
      conflicts: [],
      attendeeAvailability: [],
      suggestedSlots: [],
    });
    mockListDelegations.mockResolvedValue({ success: true, myExecutives: [] });
    mockListSavedLocations.mockResolvedValue({ success: true, locations: [] });
    mockRsvpEvent.mockResolvedValue({ success: true, event: SAMPLE_EVENT });
    mockApproveEvent.mockResolvedValue({ success: true, event: SAMPLE_EVENT });
  });

  it('mounts CalendarEventModal above embedded MosChatMobilePortalShell (zIndex 1550 > 1200)', async () => {
    render(
      <ThemeProvider>
        <AntdApp>
          <MosChatMobilePortalShell
            open={true}
            standalone={false}
            onClose={vi.fn()}
            currentUser={ADMIN_USER_WITH_LEGACY_ID}
            isDark={true}
            surfaceBg="#0f172a"
            textColor="#f8fafc"
          />
        </AntdApp>
      </ThemeProvider>
    );

    const shellSection = screen.getByLabelText('mOS Google Chat Workspace');
    expect(shellSection.style.zIndex).toBe('1200');

    await openSpaceAndSwitchToCalendar();
    fireEvent.click(screen.getByRole('button', { name: /Tạo lịch hẹn/i }));

    await waitFor(() => {
      expect(screen.getByText('Tạo lịch hẹn mới')).toBeTruthy();
    });

    const modalWrap = document.querySelector('.ant-modal-wrap') as HTMLElement | null;
    expect(modalWrap).not.toBeNull();
    expect(Number(modalWrap?.style.zIndex)).toBe(1550);
    expect(Number(modalWrap?.style.zIndex)).toBeGreaterThan(Number(shellSection.style.zIndex));
  });

  it('preserves typed title across parent re-renders and submits CRM staffId (6), not legacyStaffId (45103)', async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={ADMIN_USER_WITH_LEGACY_ID}>
            <MosChatMobileApp standalone={false} onClose={onClose} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    await openSpaceAndSwitchToCalendar();
    fireEvent.click(screen.getByRole('button', { name: /Tạo lịch hẹn/i }));

    const titleInput = (await screen.findByPlaceholderText(
      'Thêm tiêu đề cuộc họp (vd: Họp CV Lông)'
    )) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'Họp vận hành chi nhánh Q1' } });
    expect(titleInput.value).toBe('Họp vận hành chi nhánh Q1');

    // Re-render parent component with a new object reference for currentUser
    rerender(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={{ ...ADMIN_USER_WITH_LEGACY_ID }}>
            <MosChatMobileApp standalone={false} onClose={onClose} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    expect(
      (screen.getByPlaceholderText('Thêm tiêu đề cuộc họp (vd: Họp CV Lông)') as HTMLInputElement).value
    ).toBe('Họp vận hành chi nhánh Q1');

    fireEvent.click(screen.getByRole('button', { name: /Tạo lịch & Thông báo/i }));

    await waitFor(() => {
      expect(mockCreateEvent).toHaveBeenCalledTimes(1);
    });
    const payload = mockCreateEvent.mock.calls[0][0];
    expect(payload.title).toBe('Họp vận hành chi nhánh Q1');
    expect(payload.hostStaffIds).toEqual([6]);
    expect(payload.hostStaffIds).not.toContain(45103);
    expect(mockBootstrap.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('opens conflict confirmation modal above CalendarEventModal (zIndex >= 1600)', async () => {
    mockCheckConflicts.mockResolvedValue({
      success: true,
      conflicts: [
        {
          staffId: 6,
          staffName: 'Nguyễn Quang Khải',
          conflictingEventId: 'evt-other',
          conflictingTitle: 'Lịch trùng hiện có',
          startAt: NOW_ISO,
          endAt: END_ISO,
          isPrivateMasked: false,
        },
      ],
      attendeeAvailability: [],
      suggestedSlots: [],
    });

    render(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={ADMIN_USER_WITH_LEGACY_ID}>
            <MosChatMobileApp standalone={false} onClose={vi.fn()} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    await openSpaceAndSwitchToCalendar();
    fireEvent.click(screen.getByRole('button', { name: /Tạo lịch hẹn/i }));

    const titleInput = await screen.findByPlaceholderText('Thêm tiêu đề cuộc họp (vd: Họp CV Lông)');
    fireEvent.change(titleInput, { target: { value: 'Lịch kiểm tra trùng' } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Vẫn tạo lịch trùng/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Vẫn tạo lịch trùng/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Xác nhận tạo\/cập nhật lịch trùng/i).length).toBeGreaterThan(0);
    });

    const modalWraps = Array.from(document.querySelectorAll('.ant-modal-wrap')) as HTMLElement[];
    const zIndexes = modalWraps.map((el) => Number(el.style.zIndex));
    expect(zIndexes.some((z) => z >= 1600)).toBe(true);
  });

  it('opens CalendarEventDetailDrawer at zIndex 1550 when tapping a calendar card in mobile chat', async () => {
    render(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={ADMIN_USER_WITH_LEGACY_ID}>
            <MosChatMobileApp standalone={false} onClose={vi.fn()} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Shop Operations')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Shop Operations'));

    const cardHeading = await screen.findByText('Họp vận hành sáng');
    fireEvent.click(cardHeading);

    await waitFor(() => {
      expect(mockGetEvent).toHaveBeenCalledWith('evt-mobile-1');
    });

    await waitFor(() => {
      const drawerWraps = Array.from(document.querySelectorAll('.ant-drawer')) as HTMLElement[];
      expect(drawerWraps.some((el) => Number(el.style.zIndex) === 1550)).toBe(true);
    });
  });

  it('creates a pre-filled calendar event directly from a mobile chat message via reaction sheet', async () => {
    render(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={ADMIN_USER_WITH_LEGACY_ID}>
            <MosChatMobileApp standalone={false} onClose={vi.fn()} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Shop Operations')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Shop Operations'));

    const msgBubble = await screen.findByText('Chiều mai 14h họp chốt lịch ca tối nhé anh Khải');
    fireEvent.contextMenu(msgBubble);

    const createFromMsgBtn = await screen.findByText('Tạo lịch hẹn từ tin nhắn này');
    await act(async () => {
      fireEvent.click(createFromMsgBtn);
    });

    await waitFor(() => {
      expect(mockParseMessage).toHaveBeenCalledTimes(1);
    });
    const titleInput = (await screen.findByPlaceholderText(
      'Thêm tiêu đề cuộc họp (vd: Họp CV Lông)'
    )) as HTMLInputElement;
    expect(titleInput.value).toBe('Họp chốt lịch ca tối');
  });

  it('closes embedded chat overlay before navigating to full calendar and wraps DateTime pickers in relative containers', async () => {
    const onClose = vi.fn();
    render(
      <ThemeProvider>
        <AntdApp>
          <MosChatProvider currentUser={ADMIN_USER_WITH_LEGACY_ID}>
            <MosChatMobileApp standalone={false} onClose={onClose} />
          </MosChatProvider>
        </AntdApp>
      </ThemeProvider>
    );

    await openSpaceAndSwitchToCalendar();
    fireEvent.click(screen.getByRole('button', { name: /Tạo lịch hẹn/i }));

    const datePickerInput = await screen.findByLabelText('Ngày diễn ra');
    const startPickerInput = screen.getByLabelText('Giờ bắt đầu');
    const endPickerInput = screen.getByLabelText('Giờ kết thúc');

    expect(datePickerInput.closest('.relative')).not.toBeNull();
    expect(startPickerInput.closest('.relative')).not.toBeNull();
    expect(endPickerInput.closest('.relative')).not.toBeNull();

    // Close modal to click "Mở Lịch đầy đủ"
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    fireEvent.click(screen.getByRole('button', { name: /Mở Lịch đầy đủ/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/dashboard/calendar');
  });
});
