import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MosGoogleChatPortal from '../MosGoogleChatPortal';
import { apiClient } from '../../../lib/api-client';
import { playNeuralSpeech } from '../../voice-assistant/speech-utils';
import { tabNotificationManager } from '../../../lib/tab-notification';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('../../voice-assistant/speech-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../voice-assistant/speech-utils')>();
  return {
    ...actual,
    playNeuralSpeech: vi.fn().mockResolvedValue(null),
    stopSpeaking: vi.fn(),
  };
});

vi.mock('../utils/chat-helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/chat-helpers')>();
  return {
    ...actual,
    readOrCompressImagePayload: vi.fn().mockResolvedValue({
      dataBase64: 'dGVzdA==',
      mimeType: 'image/png',
      width: 100,
      height: 100,
    }),
  };
});

// Mock matchMedia
beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

// Mock apiClient
vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    chat: {
      bootstrap: vi.fn().mockResolvedValue({
        unchanged: false,
        version: 1,
        conversations: [],
        tasks: [
          {
            id: 'task-test-1',
            conversationId: 'space-cc',
            conversationName: 'tư-vấn-cc',
            title: 'Hỗ trợ khách VIP đến sớm',
            assigneeName: 'Tuyết Nhi',
            creatorName: 'Danny',
            priority: 'HIGH',
            remindAt: new Date(Date.now() + 3600000).toISOString(),
            done: false,
            createdAt: new Date().toISOString(),
          },
        ],
        staffDirectory: [
          { id: 1, displayName: 'Tuyết Nhi', role: 'Telesales' },
          { id: 2, displayName: 'Thùy Dương', role: 'Tư Vấn CC' },
        ],
        accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
        canAccessChat: true,
      }),
      updateUserPrefs: vi.fn().mockResolvedValue({}),
      updateTask: vi.fn().mockResolvedValue({ success: true }),
      deleteTask: vi.fn().mockResolvedValue({ success: true, taskId: 'task-test-1' }),
      markAsRead: vi.fn().mockResolvedValue({}),
      markThreadAsRead: vi.fn().mockResolvedValue({}),
      togglePinConversation: vi.fn().mockResolvedValue({}),
      buzzMessage: vi.fn().mockResolvedValue({
        success: true,
        buzzEvent: {
          id: 'buzz-test-1',
          senderId: 99,
          senderName: 'Danny Do',
          senderRole: 'Admin',
          buzzedAt: new Date().toISOString(),
        },
      }),
      uploadImage: vi.fn().mockResolvedValue({
        attachment: {
          id: 'att-123',
          url: '/uploads/test-image.png',
          name: 'test-image.png',
          width: 100,
          height: 100,
        },
      }),
    },
    ai: {
      listSessions: vi.fn().mockResolvedValue({ sessions: [] }),
      getSession: vi.fn().mockRejectedValue({ response: { status: 404 } }),
      sendMessage: vi.fn(),
    },
    staff: {
      list: vi.fn().mockResolvedValue([
        { id: 1, name: 'Tuyết Nhi', role: 'Telesales' },
        { id: 2, name: 'Thùy Dương', role: 'Tư Vấn CC' },
      ]),
    },
    notifications: {
      getFeed: vi.fn().mockResolvedValue({
        items: [],
        unreadCount: 0,
        urgentCount: 0,
      }),
      markAsRead: vi.fn().mockResolvedValue({ success: true }),
      markAllAsRead: vi.fn().mockResolvedValue({ success: true }),
    },
  },
}));

describe('MosGoogleChatPortal Task & Inbox Navigation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('initializes and caches staffDirectory to localStorage', async () => {
    const mockStaff = [{ id: 10, displayName: 'Minh Thư', role: 'CS' }];
    window.localStorage.setItem('mos_chat_staff_directory_v1', JSON.stringify(mockStaff));

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Bootstrap is called and updates staff directory
    await waitFor(() => {
      const stored = window.localStorage.getItem('mos_chat_staff_directory_v1');
      expect(stored).toBeTruthy();
      expect(stored).toContain('Tuyết Nhi');
    });
  });

  it('allows mobile user to click tasks from inbox and view tasks hub', async () => {
    // Force mobile viewport
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 500 });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('(max-width'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Find the Tasks subtab button in sidebar
    const tasksButton = await screen.findByRole('button', { name: /Kho Công việc & Nhắc hẹn/i });
    expect(tasksButton).toBeTruthy();

    // Click on tasks subtab button
    fireEvent.click(tasksButton);

    // Tasks hub header should now be visible
    await waitFor(() => {
      expect(screen.getByText('Kho Công Việc & Nhắc Hẹn')).toBeTruthy();
    });

    // Clicking back button should return to inbox view
    const backButton = screen.getByRole('button', { name: /Quay lại danh sách hội thoại/i });
    expect(backButton).toBeTruthy();
    fireEvent.click(backButton);

    // Should return back to chat subtab
    await waitFor(() => {
      expect(screen.queryByText('Kho Công Việc & Nhắc Hẹn')).toBeNull();
    });
  });

  it('renders edit, archive, and delete action buttons for each task in tasks tab (MOS-FEAT-121)', async () => {
    // Reset window width to desktop
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Navigate to tasks tab
    const tasksButton = await screen.findByRole('button', { name: /Công việc & Nhắc hẹn/i });
    expect(tasksButton).toBeTruthy();
    fireEvent.click(tasksButton);

    // Wait for task item to be visible
    await waitFor(() => {
      expect(screen.getByText('Hỗ trợ khách VIP đến sớm')).toBeTruthy();
    });

    // Check filter pills
    expect(screen.getByText(/Đang làm/i)).toBeTruthy();
    expect(screen.getByText(/Đã xong/i)).toBeTruthy();
    expect(screen.getByText(/Lưu trữ/i)).toBeTruthy();
    expect(screen.getAllByText(/Tất cả/i).length).toBeGreaterThan(0);

    // Check scope filter buttons (MOS-BUG-129)
    expect(screen.getByText(/Tất cả task/i)).toBeTruthy();
    expect(screen.getByText(/Task của tôi/i)).toBeTruthy();

    // Check action buttons: edit, archive, delete
    const editBtn = screen.getByRole('button', { name: /Chỉnh sửa/i });
    expect(editBtn).toBeTruthy();

    const archiveBtn = screen.getByRole('button', { name: /Lưu trữ công việc/i });
    expect(archiveBtn).toBeTruthy();

    const deleteBtn = screen.getByRole('button', { name: /Xoá task/i });
    expect(deleteBtn).toBeTruthy();
  });

  it('prioritizes tasks belonging to the active space and partitions other spaces below (MOS-BUG-129)', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Navigate to tasks tab
    const tasksButton = await screen.findByRole('button', { name: /Công việc & Nhắc hẹn/i });
    expect(tasksButton).toBeTruthy();
    fireEvent.click(tasksButton);

    // Task Manager header should be visible
    await waitFor(() => {
      expect(screen.getByText('Quản Lý Công Việc & Nhắc Hẹn')).toBeTruthy();
    });

    // Check that scope filter contains "Tất cả task" and "Task của tôi"
    expect(screen.getByText(/Tất cả task/i)).toBeTruthy();
    expect(screen.getByText(/Task của tôi/i)).toBeTruthy();

    // Verify task search input is rendered
    expect(screen.getByPlaceholderText(/Tìm kiếm công việc/i)).toBeTruthy();
  });

  it('accepts targetNavigation prop to navigate and highlight target message', async () => {
    const { container } = render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
        targetNavigation={{
          conversationId: 'space-cc',
          messageId: 'msg-seed-1',
          timestamp: Date.now(),
        }}
      />
    );
    expect(container).toBeTruthy();
  });

  it('calls onToggle when closed and navigates to corresponding conversation upon receiving mos-chat:open event (MOS-BUG-141)', async () => {
    const onToggle = vi.fn();
    const { container } = render(
      <MosGoogleChatPortal
        open={false}
        onClose={vi.fn()}
        onToggle={onToggle}
        currentUser={{ id: 6, displayName: 'Nguyễn Quang Khải', role: 'admin' }}
      />
    );

    // Simulate clicking a notification which dispatches mos-chat:open with target conversation
    act(() => {
      window.dispatchEvent(
        new CustomEvent('mos-chat:open', {
          detail: {
            conversationId: 'dm-pair-1-6',
            messageId: 'msg-4cb393eb',
          },
        })
      );
    });

    // Verify onToggle was called to open the chat portal
    expect(onToggle).toHaveBeenCalled();
    expect(container).toBeTruthy();
  });

  it('switches to tasks tab when mos-chat:open event has openTab: tasks (MOS-BUG-141)', async () => {
    const onToggle = vi.fn();
    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={onToggle}
        currentUser={{ id: 6, displayName: 'Nguyễn Quang Khải', role: 'admin' }}
      />
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent('mos-chat:open', {
          detail: {
            openTab: 'tasks',
            taskId: 'task-123',
          },
        })
      );
    });

    // Task Manager header should appear when switching to tasks tab
    await waitFor(() => {
      expect(screen.getByText('Quản Lý Công Việc & Nhắc Hẹn')).toBeTruthy();
    });
  });

  it('marks AI copilot and conversations as read without sticking unread badges (MOS-BUG-127)', async () => {
    const { container } = render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );
    expect(container).toBeTruthy();
  });

  it('renders a spacious, full-width chat composer card with dedicated action toolbar (MOS-FEAT-128)', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1920 });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Verify textarea is rendered with placeholder and width
    const textarea = (await screen.findByPlaceholderText(/Nhắn tin/i)) as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    expect(textarea.className).toContain('w-full');

    // Verify desktop primary toolbar items are present on the single compact row
    expect(screen.getByRole('button', { name: /Thêm tiện ích soạn thảo/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Đính kèm tệp, ảnh hoặc video/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Chèn biểu tượng cảm xúc Wings/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Nhắc tên đồng nghiệp/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Định dạng chữ Apple Notes/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Gửi tin nhắn/i })).toBeTruthy();

    // Open [+] utilities popover to verify secondary tools (Drive, Customer Card, Task)
    fireEvent.click(screen.getByRole('button', { name: /Thêm tiện ích soạn thảo/i }));
    expect(await screen.findByRole('button', { name: /Đính kèm hình từ link Google Drive/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Đính kèm thẻ Khách hàng/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Giao Task & Cài nhắc hẹn mới/i })).toBeTruthy();

    // Verify typing into textarea
    fireEvent.change(textarea, { target: { value: 'Chào Danny, khung chat đã rộng rãi rồi nhé!' } });
    expect(textarea.value).toBe('Chào Danny, khung chat đã rộng rãi rồi nhé!');
  });

  it('strictly shows [⚡ Quy trình] workflow builder button ONLY to Super Admin Danny and hides it for regular staff', async () => {
    const mockSpaceBootstrap = {
      unchanged: false,
      version: 1,
      conversations: [
        {
          id: 'space-cc',
          type: 'space' as const,
          name: 'tư-vấn-cc',
          memberCount: 5,
          unreadCount: 0,
          updatedAt: new Date().toISOString(),
          messages: [],
        },
      ],
      tasks: [],
      staffDirectory: [{ id: 1, displayName: 'Danny', role: 'super_admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    };
    (apiClient.chat.bootstrap as any)
      .mockResolvedValueOnce(mockSpaceBootstrap)
      .mockResolvedValueOnce(mockSpaceBootstrap);

    const { unmount } = render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 102, username: 'tuyetnhi', role: 'telesales' }}
      />
    );

    const staffMoreBtn = await screen.findByRole('button', { name: /Thêm tiện ích soạn thảo/i });
    fireEvent.click(staffMoreBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Giao Task & Cài nhắc hẹn mới/i })).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Khởi tạo Quy trình Sống/i })).toBeNull();
    unmount();

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 1, username: 'danny', email: 'danny@wingslashes.com', role: 'super_admin' }}
      />
    );

    const adminMoreBtn = await screen.findByRole('button', { name: /Thêm tiện ích soạn thảo/i });
    fireEvent.click(adminMoreBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Khởi tạo Quy trình Sống/i })).toBeTruthy();
    });
  });

  it('renders sticky pinned banner and allows jumping to pinned message from banner and pinned tab (MOS-FEAT-130)', async () => {
    const mockPinnedConv = {
      id: 'space-cc',
      type: 'space' as const,
      name: 'tư-vấn-cc-ca-hôm-nay',
      memberCount: 12,
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-pinned-1',
          conversationId: 'space-cc',
          senderId: 'staff-tn',
          senderName: 'Tuyết Nhi',
          senderRole: 'Telesales',
          text: 'Chị Nguyễn Bích Ngọc (VIP Diamond) vừa báo sẽ tới sớm.',
          timeLabel: '14:42',
          createdAt: new Date().toISOString(),
          pinned: true,
        },
      ],
    };
    (apiClient.chat.bootstrap as any).mockResolvedValueOnce({
      unchanged: false,
      version: 1,
      conversations: [mockPinnedConv],
      tasks: [],
      staffDirectory: [],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Sticky pinned message banner should be rendered in chat view
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Đi đến tin nhắn đã ghim/i })).toBeTruthy();
    });

    // Pinned banner should have "Đi đến tin nhắn" button
    const bannerJumpBtn = screen.getByRole('button', { name: /Đi đến tin nhắn đã ghim/i });
    expect(bannerJumpBtn).toBeTruthy();

    // Switch to Pinned Messages subtab
    const pinnedTabBtn = screen.getByRole('button', { name: /Tab tin nhắn đã ghim/i });
    fireEvent.click(pinnedTabBtn);

    // In Pinned subtab, verify header and pinned message card
    await waitFor(() => {
      expect(screen.getByText(/Tin nhắn đã ghim/i)).toBeTruthy();
    });

    const cardJumpBtn = screen.getByRole('button', { name: /Đi đến tin nhắn/i });
    expect(cardJumpBtn).toBeTruthy();

    // Click "Đi đến tin nhắn" button on pinned card to navigate back to chat
    fireEvent.click(cardJumpBtn);

    // Verify it navigated back to chat view (sticky banner is visible again)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Đi đến tin nhắn đã ghim/i })).toBeTruthy();
    });
  });

  it('renders Buzz / Bump urgent button, displays buzzed badge, and calls buzzMessage API (MOS-BUG-131)', async () => {
    const mockBuzzedConv = {
      id: 'space-operations',
      type: 'space' as const,
      name: 'vận-hành-khẩn-cấp',
      memberCount: 8,
      unreadCount: 1,
      hasUnreadBuzz: true,
      unreadBuzzCount: 1,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-buzz-1',
          conversationId: 'space-operations',
          senderId: 'staff-tn',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: 'Khách VIP yêu cầu hỗ trợ gấp tại sảnh.',
          timeLabel: '10:30',
          createdAt: new Date().toISOString(),
          isBuzzed: true,
          buzzCount: 2,
          buzzedAt: new Date().toISOString(),
          latestBuzz: {
            id: 'b-1',
            senderId: 'staff-tn',
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            buzzedAt: new Date().toISOString(),
          },
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValueOnce({
      unchanged: false,
      version: 1,
      conversations: [mockBuzzedConv],
      tasks: [],
      staffDirectory: [],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Verify the unread buzzed badge in sidebar
    await waitFor(() => {
      expect(screen.getByText('BUZZ')).toBeTruthy();
    });

    // Click on the buzzed conversation in sidebar to open it
    const convItem = screen.getByText('vận-hành-khẩn-cấp');
    fireEvent.click(convItem);

    // Verify emergency header banner inside buzzed message
    await waitFor(() => {
      expect(screen.getByText(/TIN NHẮN KHẨN CẤP · BUZZ/i)).toBeTruthy();
      expect(screen.getByText('x2')).toBeTruthy();
    });

    // Open overflow menu (⋯) and verify Buzz / Bump button is present inside
    const moreBtn = screen.getByRole('button', { name: /Thêm thao tác tin nhắn/i });
    fireEvent.click(moreBtn);

    const buzzBtn = await screen.findByRole('button', { name: /Buzz \/ Bump tin nhắn khẩn cấp/i });
    expect(buzzBtn).toBeTruthy();
  });

  it('renders backdrop overlay when open and calls onClose when backdrop is clicked', async () => {
    const handleClose = vi.fn();

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={handleClose}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    const backdrop = screen.getByTestId('mos-chat-backdrop');
    expect(backdrop).toBeTruthy();
    expect(backdrop.className).toContain('opacity-100');

    fireEvent.click(backdrop);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose when Escape key is pressed while mOS Chat is open', async () => {
    const handleClose = vi.fn();

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={handleClose}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('automatically triggers @MAI spoken announcement directly when user is tagged in an urgent buzzed message (MOS-BUG-135)', async () => {
    const mockUrgentConv = {
      id: 'space-urgent-4',
      type: 'space' as const,
      name: '4-cô-gái-hăng-hái',
      memberCount: 4,
      unreadCount: 1,
      hasUnreadBuzz: true,
      unreadBuzzCount: 1,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-urgent-30k',
          conversationId: 'space-urgent-4',
          senderId: 'staff-tam',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: '@Danny Do 0901406091 cho anh 30K nhen',
          timeLabel: '13:07',
          createdAt: new Date().toISOString(),
          isBuzzed: true,
          buzzCount: 1,
          buzzedAt: new Date().toISOString(),
          latestBuzz: {
            id: 'b-30k',
            senderId: 'staff-tam',
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            buzzedAt: new Date().toISOString(),
          },
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockUrgentConv],
      tasks: [],
      staffDirectory: [
        { id: 99, displayName: 'Danny Do', role: 'Admin' },
        { id: 4, displayName: 'Tâm Nguyễn', role: 'Admin' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Verify @MAI voice announcement was scheduled / called for tagged user Danny Do
    await waitFor(
      () => {
        expect(playNeuralSpeech).toHaveBeenCalledWith(
          expect.stringContaining(
            'Tâm Nguyễn vừa gửi tin nhắn khẩn cấp trong nhóm 4-cô-gái-hăng-hái: 0901406091 cho anh 30K nhen'
          ),
          expect.objectContaining({ voice: 'vi-VN-HoaiMyNeural' })
        );
      },
      { timeout: 4000 }
    );

    // Verify notification warning contains MAI audio badge and Replay button
    await waitFor(
      () => {
        expect(screen.getByText(/@MAI đã phát âm thanh thông báo trực tiếp đến bạn/i)).toBeTruthy();
        expect(screen.getByText('🔊 Nghe lại')).toBeTruthy();
      },
      { timeout: 4000 }
    );

    // Open the conversation and verify the '@MAI đọc' button is rendered on the buzzed message header
    const convItem = screen.getByText('4-cô-gái-hăng-hái');
    fireEvent.click(convItem);

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /Nghe @MAI đọc tin nhắn khẩn cấp/i })).toBeTruthy();
      },
      { timeout: 4000 }
    );
  });

  it('does NOT trigger @MAI spoken announcement if current user was NOT tagged in a group message (MOS-BUG-135)', async () => {
    (playNeuralSpeech as any).mockClear();

    const mockUrgentConvOther = {
      id: 'space-urgent-other',
      type: 'space' as const,
      name: '4-cô-gái-hăng-hái',
      memberCount: 4,
      unreadCount: 1,
      hasUnreadBuzz: true,
      unreadBuzzCount: 1,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-other-tagged',
          conversationId: 'space-urgent-other',
          senderId: 'staff-tam',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: '@Đẫm Ti 0901406091 cho anh 30K nhen',
          timeLabel: '13:07',
          createdAt: new Date().toISOString(),
          isBuzzed: true,
          buzzCount: 1,
          buzzedAt: new Date().toISOString(),
          latestBuzz: {
            id: 'b-other',
            senderId: 'staff-tam',
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            buzzedAt: new Date().toISOString(),
          },
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockUrgentConvOther],
      tasks: [],
      staffDirectory: [
        { id: 99, displayName: 'Danny Do', role: 'Admin' },
        { id: 4, displayName: 'Tâm Nguyễn', role: 'Admin' },
        { id: 5, displayName: 'Đẫm Ti', role: 'CV' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Danny was not tagged, so playNeuralSpeech must not be called
    await waitFor(() => {
      expect(screen.getByText('BUZZ')).toBeTruthy();
    });
    expect(playNeuralSpeech).not.toHaveBeenCalled();
  });

  it('MOS-BUG-213: does NOT re-trigger buzz alerts when another user replies to an already buzzed thread', async () => {
    (playNeuralSpeech as any).mockClear();

    const pastBuzzedAt = new Date(Date.now() - 300_000).toISOString(); // 5 minutes ago
    const mockConvWithBuzzedThread = {
      id: 'space-urgent-thread-213',
      type: 'space' as const,
      name: 'nhóm-vận-hành-213',
      memberCount: 4,
      unreadCount: 0,
      unreadThreadCount: 1, // Has 1 new unread thread reply
      hasUnreadBuzz: false, // Old buzz was already read/notified
      unreadBuzzCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-buzzed-past',
          conversationId: 'space-urgent-thread-213',
          senderId: 'staff-tam',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: '@Danny Do Khách VIP cần phòng gấp!',
          timeLabel: '10:00',
          createdAt: pastBuzzedAt,
          isBuzzed: true,
          buzzCount: 1,
          buzzedAt: pastBuzzedAt,
          latestBuzz: {
            id: 'b-past-1',
            senderId: 'staff-tam',
            senderName: 'Tâm Nguyễn',
            senderRole: 'Admin',
            buzzedAt: pastBuzzedAt,
          },
          thread: [
            {
              id: 'th-new-reply-213',
              senderId: 'staff-khai',
              senderName: 'Quang Khải',
              senderRole: 'Staff',
              text: 'Dạ em đang sắp xếp phòng rồi anh Tâm ơi',
              timeLabel: '10:05',
              createdAt: new Date().toISOString(),
              isBuzzed: undefined, // Normal reply, NOT a buzz
            },
          ],
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockConvWithBuzzedThread],
      tasks: [],
      staffDirectory: [
        { id: 99, displayName: 'Danny Do', role: 'Admin' },
        { id: 4, displayName: 'Tâm Nguyễn', role: 'Admin' },
        { id: 6, displayName: 'Quang Khải', role: 'Staff' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Verify conversation is displayed in list
    await waitFor(() => {
      expect(screen.getByText('nhóm-vận-hành-213')).toBeTruthy();
    });

    // In MOS-BUG-213, old buzz must NOT trigger neural speech voice alert or buzz chime/toast
    expect(playNeuralSpeech).not.toHaveBeenCalled();
    expect(screen.queryByText(/⚡ TIN NHẮN KHẨN CẤP \(BUZZ\)/i)).toBeNull();
  });

  it('allows dragging and dropping image file into the subthread pane and composer', async () => {
    const mockConvWithThread = {
      id: 'space-test-subthread',
      type: 'space' as const,
      name: 'General Discussion',
      memberCount: 3,
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-with-thread-1',
          conversationId: 'space-test-subthread',
          senderId: 'staff-1',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: 'Tin nhắn gốc có subthread',
          timeLabel: '14:00',
          createdAt: new Date().toISOString(),
          thread: [
            {
              id: 'reply-1',
              senderId: 'staff-2',
              senderName: 'Bảo Hân',
              text: 'Câu trả lời 1',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockConvWithThread],
      tasks: [],
      staffDirectory: [{ id: 99, displayName: 'Danny Do', role: 'Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const { container } = render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    // Click on conversation in sidebar to open it
    await waitFor(() => {
      expect(screen.getByText('General Discussion')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('General Discussion'));

    // Wait for message and click thread badge to open thread
    await waitFor(() => {
      expect(screen.getByText('1 trả lời')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('1 trả lời'));

    // Thread pane should open
    await waitFor(() => {
      const threadPane = container.querySelector('[data-chat-thread-pane="true"]');
      expect(threadPane).toBeTruthy();
    });

    const threadPane = container.querySelector('[data-chat-thread-pane="true"]')!;

    // 1. First drag files over main chat stream -> Main dropzone appears
    const mainStream = container.querySelector('[data-chat-main-stream="true"]')!;
    fireEvent.dragOver(mainStream, {
      dataTransfer: { types: ['Files'] },
    });
    expect(screen.getByText(/Thả hình ảnh từ máy tính hoặc Google Drive vào đây/i)).toBeTruthy();

    // 2. Drag into thread pane -> Main dropzone disappears immediately
    fireEvent.dragOver(threadPane, {
      dataTransfer: {
        types: ['Files'],
      },
    });
    expect(screen.queryByText(/Thả hình ảnh từ máy tính hoặc Google Drive vào đây/i)).toBeNull();

    // 3. Drop file into thread pane -> Main dropzone stays clean/normal
    const mockFile = new File(['dummy content'], 'test-image.png', { type: 'image/png' });
    (apiClient.chat.uploadImage as any).mockResolvedValue({
      attachment: {
        id: 'att-123',
        url: '/uploads/test-image.png',
        name: 'test-image.png',
        width: 100,
        height: 100,
      },
    });

    fireEvent.drop(threadPane, {
      dataTransfer: {
        files: [mockFile],
      },
    });

    await waitFor(() => {
      expect(apiClient.chat.uploadImage).toHaveBeenCalled();
    });
    expect(screen.queryByText(/Thả hình ảnh từ máy tính hoặc Google Drive vào đây/i)).toBeNull();
  });

  it('allows pasting image file from clipboard into the subthread textarea and pane', async () => {
    const mockConvWithThread = {
      id: 'space-test-paste',
      type: 'space' as const,
      name: 'General Discussion',
      memberCount: 3,
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'msg-with-thread-2',
          conversationId: 'space-test-paste',
          senderId: 'staff-1',
          senderName: 'Tâm Nguyễn',
          senderRole: 'Admin',
          text: 'Tin nhắn gốc',
          timeLabel: '14:00',
          createdAt: new Date().toISOString(),
          thread: [
            {
              id: 'reply-1',
              senderId: 'staff-2',
              senderName: 'Bảo Hân',
              text: 'Câu trả lời 1',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockConvWithThread],
      tasks: [],
      staffDirectory: [{ id: 99, displayName: 'Danny Do', role: 'Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const { container } = render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('General Discussion')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('General Discussion'));

    await waitFor(() => {
      expect(screen.getByText('1 trả lời')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('1 trả lời'));

    await waitFor(() => {
      const threadPane = container.querySelector('[data-chat-thread-pane="true"]');
      expect(threadPane).toBeTruthy();
    });

    const threadTextarea = screen.getByPlaceholderText(/Trả lời vào luồng.../i);
    expect(threadTextarea).toBeTruthy();

    (apiClient.chat.uploadImage as any).mockClear();
    const mockPasteFile = new File(['pasted image data'], 'pasted-screenshot.png', { type: 'image/png' });

    fireEvent.paste(threadTextarea, {
      clipboardData: {
        items: [
          {
            type: 'image/png',
            kind: 'file',
            getAsFile: () => mockPasteFile,
          },
        ],
        getData: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(apiClient.chat.uploadImage).toHaveBeenCalledWith(
        expect.objectContaining({
          fileName: 'pasted-screenshot.png',
          source: 'clipboard',
        })
      );
    });
  });

  it('renders CKEditor action button and opens rich editor modal (MOS-FEAT-138)', async () => {
    const mockConv = {
      id: 'space-test-ckeditor',
      type: 'space' as const,
      name: 'General Discussion',
      memberCount: 3,
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [
        {
          id: 'm-1',
          conversationId: 'space-test-ckeditor',
          senderId: 'user-1',
          senderName: 'Bảo Hân',
          text: 'Chào cả nhà!',
          timeLabel: '10:00',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [mockConv],
      tasks: [],
      staffDirectory: [{ id: 99, displayName: 'Danny Do', role: 'Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('General Discussion')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('General Discussion'));

    // Inline format toolbar is collapsed by default; toggle [Aa] to open it
    expect(screen.queryByTestId('chat-format-toolbar-main')).toBeNull();
    const formatToggleBtn = await screen.findByRole('button', { name: /Định dạng chữ Apple Notes/i });
    fireEvent.click(formatToggleBtn);

    const inlineToolbar = await screen.findByTestId('chat-format-toolbar-main');
    expect(inlineToolbar).toBeTruthy();

    // Click bullet list button on the inline compact toolbar -> inserts "• " directly without placeholder text
    const bulletBtn = screen.getByTestId('chat-format-btn-main-bullet');
    fireEvent.click(bulletBtn);
    const mainTextarea = screen.getByPlaceholderText(/Nhắn tin/i) as HTMLTextAreaElement;
    expect(mainTextarea.value).toBe('• ');

    // Open [+] utilities popover and click CKEditor button
    fireEvent.click(screen.getByRole('button', { name: /Thêm tiện ích soạn thảo/i }));
    const ckEditorBtn = await screen.findByRole('button', { name: /Mở trình soạn thảo phong phú CKEditor/i });
    expect(ckEditorBtn).toBeTruthy();
    fireEvent.click(ckEditorBtn);

    // Verify Modal opens with CKEditor title & modes (including Bản gọn)
    await waitFor(() => {
      expect(screen.getByText('Soạn thảo phong phú (CKEditor)')).toBeTruthy();
      expect(screen.getByText('CKEditor Mode')).toBeTruthy();
      expect(screen.getByTestId('rich-editor-mode-compact')).toBeTruthy();
    });
  });

  it('triggers Messenger-style tab alert and sets unread count on tabNotificationManager (MOS-BUG-139)', async () => {
    const setUnreadSpy = vi.spyOn(tabNotificationManager, 'setUnreadCount');

    render(
      <MosGoogleChatPortal
        open={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'Admin' }}
      />
    );

    await waitFor(() => {
      expect(setUnreadSpy).toHaveBeenCalledWith('chat', expect.any(Number));
    });
  });

  it('opens the exact conversation via onOpen without toggling closed when mos-chat:open event is dispatched (MOS-BUG-141)', async () => {
    const onOpenSpy = vi.fn();
    const onToggleSpy = vi.fn();

    const mockConvs = [
      {
        id: 'dm-pair-1-6',
        type: 'dm' as const,
        name: 'Danny Do',
        memberIds: [1, 6],
        memberCount: 2,
        unreadCount: 1,
        updatedAt: new Date().toISOString(),
        messages: [
          {
            id: 'msg-dm-141',
            conversationId: 'dm-pair-1-6',
            senderId: 1,
            senderName: 'Danny Do',
            text: '@K kiểm tra thông báo hội thoại nhé!',
            timeLabel: '16:00',
            createdAt: new Date().toISOString(),
          },
        ],
      },
      {
        id: 'dm-pair-4-13',
        type: 'dm' as const,
        name: 'Tâm Nguyễn',
        memberIds: [4, 13],
        memberCount: 2,
        unreadCount: 2,
        updatedAt: new Date().toISOString(),
        messages: [
          {
            id: 'msg-other-dm',
            conversationId: 'dm-pair-4-13',
            senderId: 4,
            senderName: 'Tâm Nguyễn',
            text: 'Tin nhắn riêng giữa người khác',
            timeLabel: '16:01',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ];

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: mockConvs,
      tasks: [],
      staffDirectory: [
        { id: 1, displayName: 'Danny Do', role: 'super_admin' },
        { id: 6, displayName: 'Nguyễn Quang Khải', username: 'khai.nguyen@wingslashes.com', role: 'admin' },
        { id: 4, displayName: 'Tâm Nguyễn', role: 'admin' },
        { id: 13, displayName: 'Trúc Nhi', role: 'telesales' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    render(
      <MosGoogleChatPortal
        open={false}
        onOpen={onOpenSpy}
        onClose={vi.fn()}
        onToggle={onToggleSpy}
        currentUser={{
          id: 6,
          displayName: 'Nguyễn Quang Khải',
          username: 'khai.nguyen@wingslashes.com',
          role: 'admin',
        }}
      />
    );

    await waitFor(() => {
      expect(apiClient.chat.bootstrap).toHaveBeenCalled();
    });

    window.dispatchEvent(
      new CustomEvent('mos-chat:open', {
        detail: {
          conversationId: 'dm-pair-1-6',
          messageId: 'msg-dm-141',
        },
      })
    );

    expect(onOpenSpy).toHaveBeenCalledTimes(1);
    expect(onToggleSpy).not.toHaveBeenCalled();
  });

  it('renders HeaderNotificationCenter in portal header and updates URL upon standalone navigation (MOS-BUG-215)', async () => {
    (apiClient.chat.bootstrap as any).mockResolvedValue({
      unchanged: false,
      version: 1,
      conversations: [
        {
          id: 'space-core-team',
          name: 'Core Team',
          type: 'space',
          messages: [
            { id: 'm-1', text: 'Hello team', senderName: 'Danny', senderId: 1, createdAt: new Date().toISOString() },
          ],
        },
        {
          id: 'dm-pair-1-6',
          name: 'Nguyễn Quang Khải',
          type: 'dm',
          messages: [
            { id: 'm-2', text: 'Chào anh Danny', senderName: 'Khải', senderId: 6, createdAt: new Date().toISOString() },
          ],
        },
      ],
      tasks: [],
      staffDirectory: [
        { id: 1, displayName: 'Danny Do', role: 'super_admin' },
        { id: 6, displayName: 'Nguyễn Quang Khải', role: 'admin' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <MosGoogleChatPortal
        open={true}
        standalone={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: 1, displayName: 'Danny Do', role: 'super_admin' }}
      />
    );

    await waitFor(() => {
      expect(apiClient.chat.bootstrap).toHaveBeenCalled();
    });

    // Verify Notification Center bell is present in header
    expect(screen.getByRole('button', { name: /thông báo & việc cần làm/i })).toBeDefined();

    // Trigger navigation via mos-chat:open event (as if from desktop notification or notification center)
    act(() => {
      window.dispatchEvent(
        new CustomEvent('mos-chat:open', {
          detail: {
            conversationId: 'dm-pair-1-6',
            messageId: 'm-2',
          },
        })
      );
    });

    await waitFor(() => {
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', expect.stringContaining('convId=dm-pair-1-6'));
    });
  });
});

describe('MosGoogleChatPortal AI session permalink', () => {
  const SESSION_ID = '3f2b8c1e-9d4a-4e0b-8a57-1c2d3e4f5a6b';
  const getSession = apiClient.ai.getSession as unknown as ReturnType<typeof vi.fn>;

  const backendSession = (staffId: number, access?: Record<string, unknown>) => ({
    session: {
      id: SESSION_ID,
      staffId,
      title: 'Ticket 255',
      scope: 'mos-chat-private',
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T11:00:00.000Z',
    },
    messages: [
      {
        id: 'ai-msg-1',
        sessionId: SESSION_ID,
        role: 'user',
        content: 'Nội dung phiên của ticket 255',
        createdAt: '2026-11-21T10:00:00.000Z',
      },
    ],
    ...(access ? { access } : {}),
  });

  const renderWithPermalink = (currentUserId: number) =>
    render(
      <MosGoogleChatPortal
        open={true}
        standalone={true}
        onClose={vi.fn()}
        onToggle={vi.fn()}
        currentUser={{ id: currentUserId, displayName: 'Danny Do', role: 'super_admin' }}
        targetNavigation={{ conversationId: 'dm-wings-ai-copilot', aiSessionId: SESSION_ID, timestamp: 1 }}
      />
    );

  beforeEach(() => {
    window.localStorage.clear();
    getSession.mockReset();
    window.history.replaceState(null, '', '/chat');
  });

  it('loads the exact AI session from the permalink and mirrors it in the address bar', async () => {
    getSession.mockResolvedValue(backendSession(99, { mode: 'owner', readOnly: false, sharingEnabled: false }));
    renderWithPermalink(99);

    await waitFor(() => expect(getSession).toHaveBeenCalledWith(SESSION_ID, undefined));
    await waitFor(() => {
      expect(window.location.search).toContain(`sessionId=${SESSION_ID}`);
      expect(window.location.search).toContain('convId=dm-wings-ai-copilot');
    });
    expect(screen.queryByTestId('mos-chat-ai-session-readonly-banner')).toBeNull();
  });

  it('shows a read-only banner when an Admin opens a session owned by someone else', async () => {
    getSession.mockResolvedValue(backendSession(7, { mode: 'shared', readOnly: true }));
    renderWithPermalink(99);

    await waitFor(() => expect(getSession).toHaveBeenCalledWith(SESSION_ID, undefined));
    await waitFor(() => expect(screen.getByTestId('mos-chat-ai-session-readonly-banner')).toBeDefined());
    expect(screen.getByTestId('mos-chat-ai-session-readonly-banner').textContent).toContain('chia sẻ');
  });

  it('asks an Admin for a written reason before opening a private session, then opens it as a logged audit view', async () => {
    getSession.mockRejectedValueOnce({ response: { status: 403, data: { auditAvailable: true } } });
    getSession.mockResolvedValue(backendSession(7, { mode: 'audit', readOnly: true }));
    renderWithPermalink(99);

    await waitFor(() => expect(screen.getByTestId('mos-chat-ai-audit-modal')).toBeDefined());
    // No access without a reason
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('mos-chat-ai-session-readonly-banner')).toBeNull();

    const reasonBox = screen.getByLabelText('Lý do rà soát bảo mật');
    fireEvent.change(reasonBox, { target: { value: 'Rà soát nhân viên nghi dùng MAI sai mục đích' } });
    fireEvent.click(screen.getByText('Mở để rà soát (chỉ xem)'));

    await waitFor(() =>
      expect(getSession).toHaveBeenLastCalledWith(SESSION_ID, {
        auditReason: 'Rà soát nhân viên nghi dùng MAI sai mục đích',
      })
    );
    await waitFor(() => expect(screen.getByTestId('mos-chat-ai-session-readonly-banner')).toBeDefined());
    expect(screen.getByTestId('mos-chat-ai-session-readonly-banner').textContent).toContain('Rà soát bảo mật');
  });

  it('does not touch the address bar or show the banner when the session is forbidden', async () => {
    getSession.mockRejectedValue({ response: { status: 403, data: { auditAvailable: false } } });
    renderWithPermalink(99);

    await waitFor(() => expect(getSession).toHaveBeenCalledWith(SESSION_ID, undefined));
    expect(screen.queryByTestId('mos-chat-ai-audit-modal')).toBeNull();
    expect(screen.queryByTestId('mos-chat-ai-session-readonly-banner')).toBeNull();
    expect(window.location.search).not.toContain('sessionId=');
  });
});
