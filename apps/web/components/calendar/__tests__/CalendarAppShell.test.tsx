import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { App as AntdApp } from 'antd';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  fromVnDateParts,
  toVnDateParts,
  type MosCalendarOccurrenceDto,
  type MosCalendarTaskOverlayItem,
} from '@mos-lab/shared';
import { CalendarAppShell } from '../CalendarAppShell';

const {
  mockPush,
  mockListEvents,
  mockGetEvent,
  mockUpdateTask,
  mockMakeCall,
  mockCreateConversation,
  mockStartCall,
  mockListSavedLocations,
  mockSaveLocation,
  mockDeleteSavedLocation,
  mockListDelegations,
  mockApproveEvent,
} = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockListEvents: vi.fn(),
  mockGetEvent: vi.fn(),
  mockUpdateTask: vi.fn(),
  mockMakeCall: vi.fn(),
  mockCreateConversation: vi.fn(),
  mockStartCall: vi.fn(),
  mockListSavedLocations: vi.fn(),
  mockSaveLocation: vi.fn(),
  mockDeleteSavedLocation: vi.fn(),
  mockListDelegations: vi.fn(),
  mockApproveEvent: vi.fn(),
}));

vi.mock('../../../context/OmiCallContext', () => ({
  useOmiCall: () => ({
    canAccessOmiCall: true,
    makeCall: mockMakeCall,
  }),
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
      listSavedLocations: (...args: unknown[]) => mockListSavedLocations(...args),
      saveLocation: (...args: unknown[]) => mockSaveLocation(...args),
      deleteSavedLocation: (...args: unknown[]) => mockDeleteSavedLocation(...args),
      listDelegations: (...args: unknown[]) => mockListDelegations(...args),
      upsertDelegation: vi.fn().mockResolvedValue({ success: true }),
      deleteDelegation: vi.fn().mockResolvedValue({ success: true }),
      approveEvent: (...args: unknown[]) => mockApproveEvent(...args),
    },
    chat: {
      bootstrap: vi.fn().mockResolvedValue({
        conversations: [{ id: 'space-cvl', type: 'space', name: 'Nhóm CVL', memberIds: [1, 22] }],
        staffDirectory: [
          { id: 1, displayName: 'Danny Do', role: 'super_admin' },
          { id: 22, displayName: 'Thảo Ly', role: 'cvl', phone: '0909123456' },
        ],
      }),
      updateTask: (...args: unknown[]) => mockUpdateTask(...args),
      createConversation: (...args: unknown[]) => mockCreateConversation(...args),
      listActiveCalls: vi.fn().mockResolvedValue({ success: true, activeCalls: [], pendingSignals: [] }),
      startCall: (...args: unknown[]) => mockStartCall(...args),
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
const timedTaskDue = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 15, 0, 0).toISOString();
const missionDue = fromVnDateParts(todayParts.year, todayParts.month, todayParts.day, 0, 0, 0).toISOString();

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
        staffAvatar: 'https://cdn.wingslashes.com/danny.jpg',
        isOrganizer: true,
        attendeeRole: 'HOST',
        rsvpStatus: 'ACCEPTED',
        rsvpNote: null,
        respondedAt: null,
      },
      {
        staffId: 22,
        staffName: 'Thảo Ly',
        staffRole: 'cvl',
        staffAvatar: null,
        isOrganizer: false,
        attendeeRole: 'INVITED',
        rsvpStatus: 'PENDING',
        rsvpNote: null,
        respondedAt: null,
      },
      {
        staffId: 33,
        staffName: 'Minh Anh',
        staffRole: 'cc',
        staffAvatar: null,
        isOrganizer: false,
        attendeeRole: 'AUDIENCE',
        rsvpStatus: 'ACCEPTED',
        rsvpNote: null,
        respondedAt: null,
      },
    ],
    rsvpSummary: { total: 3, accepted: 2, maybe: 0, declined: 0, pending: 1 },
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
    locationType: 'PHYSICAL_LOCATION',
    locationLabel: 'Highlands Coffee Q1',
    meetingUrl: 'https://maps.app.goo.gl/F43rxDoWZ6F9pZo99',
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

const MOCK_TASKS: MosCalendarTaskOverlayItem[] = [
  {
    id: 'task-15h',
    title: 'Gửi báo cáo KPI CVL',
    source: 'CHAT_TASK',
    conversationId: 'space-cvl',
    conversationName: 'Nhóm CVL',
    sourceMessageId: 'msg-88',
    assigneeId: 1,
    assigneeName: 'Danny Do',
    dueAt: timedTaskDue,
    hasSpecificTime: true,
    priority: 'HIGH',
    done: false,
  },
  {
    id: 'task-other',
    title: 'Kiểm kho Estella',
    source: 'CHAT_TASK',
    conversationId: 'space-cvl',
    conversationName: 'Nhóm CVL',
    assigneeId: 22,
    assigneeName: 'Thảo Ly',
    dueAt: timedTaskDue,
    hasSpecificTime: true,
    priority: 'NORMAL',
    done: false,
  },
  {
    id: 'mission-401',
    title: '[#401] Fix Calendar Notification',
    source: 'MOS_MISSION',
    conversationId: '',
    conversationName: 'mOS Mission',
    missionId: 401,
    missionStatus: 'IN_PROGRESS',
    assigneeId: 1,
    assigneeName: 'Danny Do',
    dueAt: missionDue,
    hasSpecificTime: false,
    priority: 'P1',
    done: false,
  },
];

const MOCK_UNSCHEDULED_TASKS: MosCalendarTaskOverlayItem[] = [
  {
    id: 'task-nodate',
    title: 'Soạn checklist đào tạo mới',
    source: 'CHAT_TASK',
    conversationId: 'space-cvl',
    conversationName: 'Nhóm CVL',
    assigneeId: 1,
    assigneeName: 'Danny Do',
    dueAt: null,
    hasSpecificTime: false,
    priority: 'URGENT',
    done: false,
  },
];

function renderShell(user: { id: number; role: string; displayName: string }) {
  return render(
    <AntdApp>
      <CalendarAppShell currentUser={user} />
    </AntdApp>
  );
}

describe('CalendarAppShell (Google Calendar UX & Interactive Tasks)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockMakeCall.mockReset();
    mockCreateConversation.mockReset().mockResolvedValue({ success: true, conversation: { id: 'dm-22', type: 'dm' } });
    mockListSavedLocations.mockReset().mockResolvedValue({
      success: true,
      locations: [
        {
          id: 'loc-1',
          label: 'Highlands Coffee Estella',
          mapUrl: 'https://maps.app.goo.gl/SavedEstella',
          useCount: 4,
          lastUsedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    mockSaveLocation.mockReset().mockImplementation(async (payload: { label?: string; mapUrl?: string | null }) => {
      const saved = {
        id: 'loc-2',
        label: payload.label || 'Địa điểm mới',
        mapUrl: payload.mapUrl || null,
        useCount: 1,
        lastUsedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      return {
        success: true,
        location: saved,
        locations: [saved],
      };
    });
    mockDeleteSavedLocation.mockReset().mockResolvedValue({ success: true, locations: [] });
    mockListDelegations
      .mockReset()
      .mockResolvedValue({ success: true, myExecutives: [], mySecretaries: [], allDelegations: [] });
    mockApproveEvent.mockReset().mockResolvedValue({ success: true });
    mockStartCall.mockReset().mockResolvedValue({
      success: true,
      call: {
        callId: 'call-22',
        conversationId: 'dm-22',
        conversationName: 'Thảo Ly',
        conversationType: 'dm',
        status: 'RINGING',
        initiatorId: '1',
        initiatorName: 'Danny Do',
        targetStaffIds: ['1', '22'],
        participants: [{ staffId: '1', name: 'Danny Do', isMuted: false }],
        activeParticipantIds: ['1'],
        declinedStaffIds: [],
        mutedStaffIds: [],
        participantProfiles: [],
        startedAt: new Date().toISOString(),
      },
    });
    mockListEvents.mockReset().mockResolvedValue({
      success: true,
      occurrences: MOCK_OCCURRENCES,
      tasks: MOCK_TASKS,
      unscheduledTasks: MOCK_UNSCHEDULED_TASKS,
    });
    mockGetEvent.mockReset().mockResolvedValue({
      success: true,
      event: MOCK_OCCURRENCES[0],
    });
    mockUpdateTask.mockReset().mockResolvedValue({ success: true, task: { id: 'task-15h', done: true } });
  });

  it('renders Google Calendar top bar, launcher, left sidebar, events, tasks, missions, and unscheduled drawer for Super Admin', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    expect(screen.getByTestId('mos-app-launcher-btn')).toBeDefined();
    expect(screen.getByText('mOS Calendar')).toBeDefined();
    expect(screen.getByText('Hôm nay')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Mở mOS Chat' }));
    expect(mockPush).toHaveBeenCalledWith('/chat');
    expect(screen.getByText('Lịch của tôi')).toBeDefined();
    expect(screen.getByTestId('calendar-create-btn')).toBeDefined();
    expect(screen.getByText('Nhiệm vụ mOS Mission')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
      expect(screen.getByText('Gửi báo cáo KPI CVL')).toBeDefined();
      expect(screen.getByText('[#401] Fix Calendar Notification')).toBeDefined();
      expect(screen.getByText('Chưa đặt hạn (1)')).toBeDefined();
      expect(screen.getByText('Soạn checklist đào tạo mới')).toBeDefined();
      expect(screen.getByTestId('calendar-block-avatar-stack')).toBeDefined();
      expect(screen.getByAltText('Danny Do')).toBeDefined();
    });

    // Click event block to verify 3 grouped attendee sections (Host, Người được mời, Khán giả)
    fireEvent.click(screen.getByText('Họp CV Lông định kỳ'));
    const quickPopover = await screen.findByTestId('calendar-quick-view-popover');
    expect(quickPopover).toBeDefined();
    expect(screen.getByText('Host (1)')).toBeDefined();
    expect(screen.getByText('Người được mời (1)')).toBeDefined();
    expect(screen.getByText('Khán giả (1)')).toBeDefined();
    expect(screen.getByText('Minh Anh')).toBeDefined();

    // Verify 2 same-time tasks at 15:00 render with distinct non-overlapping vertical offsets
    const timedTaskEls = Array.from(document.querySelectorAll('[data-calendar-timed-task="true"]')) as HTMLElement[];
    expect(timedTaskEls.length).toBe(2);
    const tops = timedTaskEls.map((el) => parseFloat(el.style.top));
    expect(Math.abs(tops[1] - tops[0])).toBeGreaterThanOrEqual(26);

    // Click attendee pill (Thảo Ly) to open Direct Chat / mOS Voice / OmiCall menu
    fireEvent.click(screen.getByTestId('calendar-attendee-pill-22'));
    const omiBtn = await screen.findByTestId('attendee-action-omicall-22');
    expect(screen.getByTestId('attendee-action-chat-22')).toBeDefined();
    expect(screen.getByTestId('attendee-action-voice-22')).toBeDefined();
    fireEvent.click(omiBtn);
    expect(mockMakeCall).toHaveBeenCalledWith('0909123456', 'Thảo Ly', undefined, undefined, undefined, {
      autoEnableAdmin: true,
    });

    // Re-open attendee menu & click mOS Voice -> creates DM once, caches dm-22, and calls chat.startCall
    fireEvent.click(screen.getByTestId('calendar-attendee-pill-22'));
    const voiceBtn = await screen.findByTestId('attendee-action-voice-22');
    fireEvent.click(voiceBtn);
    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledTimes(1);
      expect(mockStartCall).toHaveBeenCalledWith({ conversationId: 'dm-22' });
    });

    // Re-open event quick popover -> click Thảo Ly -> click Direct Chat -> reuses cached dm-22 without duplicate POST
    fireEvent.click(screen.getByText('Họp CV Lông định kỳ'));
    await screen.findByTestId('calendar-quick-view-popover');
    fireEvent.click(screen.getByTestId('calendar-attendee-pill-22'));
    const chatBtn = await screen.findByTestId('attendee-action-chat-22');
    fireEvent.click(chatBtn);
    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/chat?convId=dm-22');
    });

    // Click physical location event to verify clickable Google Maps link & saved frequent locations in edit modal
    fireEvent.click(screen.getByText('Đào tạo kỹ thuật mới'));
    const mapsLink = (await screen.findByTestId('calendar-open-maps-link')) as HTMLAnchorElement;
    expect(mapsLink.href).toBe('https://maps.app.goo.gl/F43rxDoWZ6F9pZo99');
    expect(screen.getByText('Highlands Coffee Q1')).toBeDefined();

    // Open Edit modal -> verify saved location chip fills label/mapUrl and Lưu thường đến calls API
    fireEvent.click(screen.getByLabelText('Chỉnh sửa lịch hẹn'));
    const savedChip = await screen.findByTestId('saved-location-chip-loc-1');
    fireEvent.click(savedChip);
    const labelInput = screen.getByTestId('calendar-location-label-input') as HTMLInputElement;
    const urlInput = screen.getByTestId('calendar-location-url-input') as HTMLInputElement;
    expect(labelInput.value).toBe('Highlands Coffee Estella');
    expect(urlInput.value).toBe('https://maps.app.goo.gl/SavedEstella');

    fireEvent.change(labelInput, { target: { value: 'The Coffee House Q3' } });
    fireEvent.change(urlInput, { target: { value: 'https://maps.app.goo.gl/TchQ3' } });
    fireEvent.click(await screen.findByTestId('calendar-save-location-btn'));
    await waitFor(() => {
      expect(mockSaveLocation).toHaveBeenCalledWith({
        label: 'The Coffee House Q3',
        mapUrl: 'https://maps.app.goo.gl/TchQ3',
      });
    });
  });

  it('supports inline task done toggle, task quick popover with reschedule & jump-to-chat, and My Tasks filter', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    await waitFor(() => {
      expect(screen.getByText('Gửi báo cáo KPI CVL')).toBeDefined();
      expect(screen.getByText('Kiểm kho Estella')).toBeDefined();
    });

    // Inline tick-done calls chat.updateTask
    const tickBtn = screen.getByLabelText('Hoàn thành Gửi báo cáo KPI CVL');
    fireEvent.click(tickBtn);
    await waitFor(() => {
      expect(mockUpdateTask).toHaveBeenCalledWith('task-15h', { done: true });
    });

    // Click task block to open CalendarTaskQuickPopover and jump to Chat
    fireEvent.click(screen.getByText('Gửi báo cáo KPI CVL'));
    const popover = await screen.findByTestId('calendar-task-quick-popover');
    expect(popover).toBeDefined();
    expect(screen.getByText('Lưu hạn')).toBeDefined();
    fireEvent.click(screen.getByText('Mở trong mOS Chat'));
    expect(mockPush).toHaveBeenCalledWith('/chat?convId=space-cvl&tab=tasks&taskId=task-15h&msgId=msg-88');

    // Toggle "Chỉ việc của tôi" filters out tasks assigned to other staff (id 22)
    const myTasksLabel = screen.getByText('Chỉ việc của tôi').closest('label')!;
    fireEvent.click(myTasksLabel.querySelector('input[type="checkbox"]')!);
    await waitFor(() => {
      expect(screen.queryByText('Kiểm kho Estella')).toBeNull();
      expect(screen.getByText('Gửi báo cáo KPI CVL')).toBeDefined();
    });
  });

  it('switches between Day / Week / Month / Year / Agenda views via dropdown and keyboard shortcuts', async () => {
    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });

    fireEvent.click(screen.getByTestId('calendar-view-dropdown-btn'));
    const yearOption = document.querySelector('[data-view-option="year"]')!;
    fireEvent.click(yearOption);

    await waitFor(() => {
      expect(screen.getByText(`Năm ${todayParts.year}`)).toBeDefined();
      expect(screen.getByText('Tháng 12')).toBeDefined();
    });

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

    const trainingLabel = screen.getByText('Đào tạo / Coaching').closest('label')!;
    fireEvent.click(trainingLabel.querySelector('input[type="checkbox"]')!);

    await waitFor(() => {
      expect(screen.queryByText('Đào tạo kỹ thuật mới')).toBeNull();
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });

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

  it('lets CVL open quick create while keeping mOS Mission hidden', async () => {
    renderShell({ id: 22, role: 'cv_plus', displayName: 'Thảo Ly' });
    await screen.findByText('Họp CV Lông định kỳ');
    expect(screen.queryByText('Nhiệm vụ mOS Mission')).toBeNull();
    fireEvent.click(screen.getByTestId('calendar-create-btn'));
    expect(await screen.findByTestId('calendar-quick-create-popover')).toBeDefined();
  });

  it('hides create button and mOS Mission toggle while enforcing staff privacy notice for CV', async () => {
    renderShell({ id: 22, role: 'cv', displayName: 'Thảo Ly' });

    expect(screen.queryByTestId('calendar-create-btn')).toBeNull();
    expect(screen.queryByText('Nhiệm vụ mOS Mission')).toBeNull();
    expect(screen.getByText('Chế độ nhân sự: chỉ hiện lịch có mời bạn')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('Họp CV Lông định kỳ')).toBeDefined();
    });
  });

  it('optimistically updates popover done state, deduplicates rapid clicks, and rolls back on failure', async () => {
    let resolvePatch!: (v: unknown) => void;
    let rejectPatch!: (e: Error) => void;
    mockUpdateTask
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePatch = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectPatch = reject;
          })
      );

    renderShell({ id: 1, role: 'super_admin', displayName: 'Danny Do' });
    await waitFor(() => {
      expect(screen.getByText('Gửi báo cáo KPI CVL')).toBeDefined();
    });

    fireEvent.click(screen.getByText('Gửi báo cáo KPI CVL'));
    await screen.findByTestId('calendar-task-quick-popover');

    const toggleBtn = screen.getByRole('button', { name: 'Đánh dấu hoàn thành' });
    fireEvent.click(toggleBtn);
    fireEvent.click(toggleBtn); // rapid duplicate click while pending

    expect(mockUpdateTask).toHaveBeenCalledTimes(1);
    expect(mockUpdateTask).toHaveBeenCalledWith('task-15h', { done: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mở lại công việc' })).toBeDefined();
    });

    resolvePatch({ success: true, task: { id: 'task-15h', done: true } });

    await waitFor(() => {
      const reopenBtn = screen.getByRole('button', { name: 'Mở lại công việc' }) as HTMLButtonElement;
      expect(reopenBtn.disabled).toBe(false);
    });

    // Second click fails -> must roll back back to "Mở lại công việc"
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại công việc' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Đánh dấu hoàn thành' })).toBeDefined();
    });

    rejectPatch(new Error('Network error'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mở lại công việc' })).toBeDefined();
    });
  });

  it('allows Teacher to create events and lets Vy Đào switch to Danny Do executive calendar', async () => {
    const { unmount } = renderShell({ id: 34, role: 'teacher', displayName: 'Cô Lan' });
    expect(screen.getByTestId('calendar-create-btn')).toBeDefined();
    unmount();

    mockListDelegations.mockResolvedValueOnce({
      success: true,
      myExecutives: [
        {
          id: 1,
          executiveStaffId: 1,
          executiveName: 'Danny Do',
          executiveAvatarUrl: null,
          executiveRole: 'super_admin',
          secretaryStaffId: 65,
          secretaryName: 'Đào Trần Vũ Vy',
          secretaryAvatarUrl: null,
          secretaryRole: 'manager',
          canCreateConfirmed: true,
          canCreateProposed: true,
          canEditCancelWorkEvents: true,
          canRsvpOnBehalf: true,
          canViewPrivateDetails: false,
          isActive: true,
          createdAt: '2026-12-10T00:00:00.000Z',
        },
      ],
      mySecretaries: [],
      allDelegations: [],
    });

    renderShell({ id: 65, role: 'manager', displayName: 'Đào Trần Vũ Vy' });
    const execSwitchBtn = await screen.findByTestId('calendar-switch-exec-1');
    fireEvent.click(execSwitchBtn);
    await waitFor(() => {
      expect(mockListEvents).toHaveBeenCalledWith(expect.objectContaining({ targetStaffId: 1 }));
    });
  });
});
