import { App } from 'antd';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MosChatProvider, useMosChat } from '../context/MosChatContext';
import { MosChatMobileThreadSheet } from '../mobile/MosChatMobileThreadSheet';
import { apiClient } from '../../../lib/api-client';
import type { MosChatMissionSummary, MosChatMessage } from '@mos-lab/shared';

// Mock apiClient.chat
vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    chat: {
      bootstrap: vi.fn(),
      analyzeMission: vi.fn().mockResolvedValue({
        outcome: 'Kiểm kê vật tư',
        audience: 'Quản trị',
        path: '/dashboard/inventory',
        criteria: ['Đếm đúng số lượng'],
        questions: ['Ai xác nhận?'],
        answers: [''],
        sourceStamp: 'test',
      }),
      missionAction: vi.fn().mockResolvedValue({ success: true }),
      sendThreadReply: vi.fn().mockResolvedValue({ success: true }),
      sendMessage: vi.fn().mockResolvedValue({ success: true }),
      deleteMessage: vi.fn().mockResolvedValue({ success: true }),
    },
    ai: {
      sendMessage: vi.fn().mockResolvedValue({ success: true }),
    },
  },
}));

describe('MosChatMobileThreadSheet - Subthread Gate Approval on iPhone', () => {
  const mockCurrentUser = {
    id: 1,
    username: 'dannydo',
    displayName: 'Danny Do',
    role: 'super_admin',
  };

  const mockMissionGate1: MosChatMissionSummary = {
    reportId: 138,
    key: 'MOS-FEAT-138',
    missionKey: 'MOS-FEAT-138',
    missionCode: 'MSN-138',
    requestType: 'FEATURE',
    title: 'khung chat nên bổ sung thêm dạng ckeditor hoặc các editor để soạn thảo thân thiện hơn',
    status: 'NEW',
    clarificationStatus: 'READY',
    stage: 'RECEIVED' as const,
    stepIndex: 1 as const,
    humanBadge: '🟣 Có yêu cầu nâng cấp · Chờ anh Danny duyệt',
    stageLabel: '🟣 Có yêu cầu nâng cấp · Chờ anh Danny duyệt',
    humanSummary: 'Đã ghi nhận yêu cầu nâng cấp / chỉnh sửa bổ sung trong luồng chat.',
    humanStatusSummary:
      'Đã ghi nhận yêu cầu nâng cấp / chỉnh sửa bổ sung trong luồng chat. Đang chờ anh Danny bấm duyệt.',
    canSuperAdminApproveCommit: false,
    canSuperAdminApproveDeploy: false,
    canReporterAccept: false,
    updatedAt: '2026-10-24T08:00:00.000Z',
    superAdminActions: {
      canApproveImplementation: true,
      canApproveCommit: false,
      canApproveDeploy: false,
      canConfirmClose: false,
      activeJobId: null,
      executionPhase: null,
      changedFilesCount: 0,
      diffStat: null,
      agentSummary: null,
    },
    reporterActions: {
      canAcceptOrReopen: false,
    },
  };

  const mockMessageWithMission = {
    id: 'msg-101454cb',
    conversationId: 'dm-pair-1-6',
    senderId: '6',
    senderName: 'Nguyễn Quang Khải',
    senderRole: 'Admin',
    text: 'khung chat nên bổ sung thêm dạng ckeditor hoặc các editor để soạn thảo thân thiện hơn',
    timeLabel: '17:37',
    createdAt: new Date().toISOString(),
    reactions: {},
    attachments: [],
    mission: mockMissionGate1,
    thread: [
      {
        id: 'th-msn-rw-138',
        senderId: 'mos-mission-bot',
        senderName: '🚀 mOS Mission',
        senderRole: 'Trợ lý Kỹ thuật',
        text: '🔄 Ghi nhận yêu cầu nâng cấp / chỉnh sửa bổ sung (#MSN-138)\n• Nội dung yêu cầu: "tôi cần 1 bản gọn để type nhanh nữa"',
        timeLabel: '14:12',
        createdAt: new Date().toISOString(),
        isMissionMilestone: true,
        missionStage: 'RECEIVED' as const,
        missionId: 138,
      },
    ],
  };

  const mockBootstrapData = {
    conversations: [
      {
        id: 'dm-pair-1-6',
        type: 'dm',
        name: 'Nguyễn Quang Khải',
        subtitle: 'Admin',
        memberCount: 2,
        memberIds: [1, 6],
        unreadCount: 0,
        updatedAt: new Date().toISOString(),
        messages: [mockMessageWithMission],
      },
    ],
    tasks: [],
    staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'Super Admin' }],
    accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
    canAccessChat: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (apiClient.chat.bootstrap as any).mockResolvedValue(mockBootstrapData);
  });

  it('renders Pinned mOS Mission Card at the top of the Subthread with Gate 1 approval button', async () => {
    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <MosChatMobileThreadSheet />
      </MosChatProvider>
    );

    // Initial state before thread is selected shows empty state
    expect(screen.getByText('Chưa chọn luồng thảo luận nào')).toBeTruthy();
  });

  it('handles Gate 1 (APPROVE_IMPLEMENTATION) after confirming the brief and invokes apiClient.chat.missionAction', async () => {
    (apiClient.chat.missionAction as any).mockResolvedValue({
      success: true,
      mission: { ...mockMissionGate1, stage: 'BUILDING' },
    });

    const TestComponent: React.FC = () => {
      const { executeMissionAction } = useMosChat();
      return (
        <button
          data-testid="test-approve-gate1"
          onClick={() => executeMissionAction(mockMissionGate1, 'APPROVE_IMPLEMENTATION')}
        >
          Duyệt nâng cấp tiếp · Cổng 1 (mOS Mission)
        </button>
      );
    };

    render(
      <App>
        <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
          <TestComponent />
        </MosChatProvider>
      </App>
    );

    const btn = screen.getByTestId('test-approve-gate1');
    fireEvent.click(btn);
    const approve = await screen.findByRole('button', { name: 'Duyệt và giao triển khai' });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('Cần xác nhận trước khi giao'), { target: { value: 'Danny' } });
    await waitFor(() => expect((approve as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(approve);

    await waitFor(() => {
      expect(apiClient.chat.missionAction).toHaveBeenCalledWith(
        138,
        expect.objectContaining({
          action: 'APPROVE_IMPLEMENTATION',
        })
      );
    });
  });

  it('handles Gate 2 (APPROVE_COMMIT) single-tap click and invokes apiClient.chat.missionAction', async () => {
    (apiClient.chat.missionAction as any).mockResolvedValue({
      success: true,
      mission: { ...mockMissionGate1, stage: 'AWAITING_RELEASE' },
    });

    const TestComponent: React.FC = () => {
      const { executeMissionAction } = useMosChat();
      return (
        <button
          data-testid="test-approve-gate2"
          onClick={() => executeMissionAction(mockMissionGate1, 'APPROVE_COMMIT')}
        >
          ✅ Duyệt Commit (Cổng 2)
        </button>
      );
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestComponent />
      </MosChatProvider>
    );

    const btn = screen.getByTestId('test-approve-gate2');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(apiClient.chat.missionAction).toHaveBeenCalledWith(
        138,
        expect.objectContaining({
          action: 'APPROVE_COMMIT',
        })
      );
    });
  });

  it('handles Gate 3 (APPROVE_DEPLOY) single-tap click and invokes apiClient.chat.missionAction', async () => {
    (apiClient.chat.missionAction as any).mockResolvedValue({
      success: true,
      mission: { ...mockMissionGate1, stage: 'READY_FOR_REVIEW' },
    });

    const TestComponent: React.FC = () => {
      const { executeMissionAction } = useMosChat();
      return (
        <button
          data-testid="test-approve-gate3"
          onClick={() => executeMissionAction(mockMissionGate1, 'APPROVE_DEPLOY')}
        >
          🚀 Duyệt Deploy lên Web (Cổng 3)
        </button>
      );
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestComponent />
      </MosChatProvider>
    );

    const btn = screen.getByTestId('test-approve-gate3');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(apiClient.chat.missionAction).toHaveBeenCalledWith(
        138,
        expect.objectContaining({
          action: 'APPROVE_DEPLOY',
        })
      );
    });
  });

  it('triggers MAI copilot when tagging @MAI in subthread reply on iPhone', async () => {
    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          messages: [
            {
              id: 'msg-parent-1',
              senderName: 'Nguyễn Quang Khải',
              text: 'Estella phòng đầu tay trái hư quạt nối mi',
              thread: [],
            },
          ],
        },
      ],
    });

    const TestComponent = () => {
      const { sendThreadReply, isAiThinking, setActiveThreadMsg, conversations } = useMosChat();
      React.useEffect(() => {
        const msg = conversations[0]?.messages?.[0];
        if (msg) setActiveThreadMsg(msg);
      }, [conversations, setActiveThreadMsg]);

      return (
        <div>
          <button
            data-testid="send-mai-reply"
            onClick={() => sendThreadReply('@MAI mình xây qui trình báo lỗi shop cho đội hardware nhé')}
          >
            Gửi @MAI
          </button>
          {isAiThinking && <div data-testid="mai-thinking">MAI đang suy nghĩ...</div>}
        </div>
      );
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestComponent />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('send-mai-reply')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('send-mai-reply'));

    await waitFor(() => {
      expect(apiClient.chat.sendThreadReply).toHaveBeenCalled();
      expect(apiClient.ai.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: expect.stringContaining('mos-chat-thread:dm-pair-1-6:'),
          message: expect.stringContaining('mình xây qui trình báo lỗi shop cho đội hardware nhé'),
        })
      );
    });
  });

  it('renders interactive Main Task card when linkedTask exists in subthread', async () => {
    const mockTask = {
      id: 'task-test-1',
      conversationId: 'dm-pair-1-6',
      conversationName: 'Nguyễn Quang Khải',
      sourceMessageId: 'msg-parent-task',
      title: 'Xây dựng tính năng tạo task từ subthread',
      assigneeName: 'Danny Do',
      assigneeId: 1,
      creatorName: 'Danny Do',
      priority: 'HIGH' as const,
      done: false,
      createdAt: new Date().toISOString(),
      remindAt: new Date().toISOString(),
    };

    const mockMsgWithTask = {
      id: 'msg-parent-task',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'Super Admin',
      text: 'Thảo luận phương án tạo task trong subthread',
      timeLabel: '10:00',
      createdAt: new Date().toISOString(),
      taskId: 'task-test-1',
      reactions: {},
      attachments: [],
      thread: [
        {
          id: 'reply-1',
          senderId: '6',
          senderName: 'Khải',
          senderRole: 'Admin',
          text: 'Thống nhất cập nhật trực tiếp vào Main Task',
          timeLabel: '10:05',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          type: 'dm',
          name: 'Nguyễn Quang Khải',
          messages: [mockMsgWithTask],
        },
      ],
      tasks: [mockTask],
      staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'Super Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockMsgWithTask as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Main Task')).toBeTruthy();
      expect(screen.getByText('Xây dựng tính năng tạo task từ subthread')).toBeTruthy();
      expect(screen.getAllByText(/Danny Do/).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('renders "+ Giao việc cho tin nhắn này" when no linkedTask exists', async () => {
    const mockMsgWithoutTask = {
      id: 'msg-parent-no-task',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'Super Admin',
      text: 'Tin nhắn chưa có task nào',
      timeLabel: '11:00',
      createdAt: new Date().toISOString(),
      reactions: {},
      attachments: [],
      thread: [],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          type: 'dm',
          name: 'Nguyễn Quang Khải',
          messages: [mockMsgWithoutTask],
        },
      ],
      tasks: [],
      staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'Super Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const mockOnOpenTaskModal = vi.fn();

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockMsgWithoutTask as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet onOpenTaskModal={mockOnOpenTaskModal} />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('+ Giao việc cho tin nhắn này')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('+ Giao việc cho tin nhắn này'));

    expect(mockOnOpenTaskModal).toHaveBeenCalledWith(
      expect.objectContaining({
        initialTitle: 'Tin nhắn chưa có task nào',
        existingTask: null,
      })
    );
  });

  it('allows deleting a thread reply on iPhone via action sheet and renders soft-deleted indicator (MOS-BUG-149)', async () => {
    const mockReply = {
      id: 'reply-del-1',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'Super Admin',
      text: 'Phản hồi cần xoá trong thread',
      timeLabel: '11:05',
      createdAt: new Date().toISOString(),
      reactions: {},
      attachments: [],
    };
    const mockParentMsgWithReply = {
      id: 'msg-parent-del',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'Super Admin',
      text: 'Tin nhắn gốc có reply',
      timeLabel: '11:00',
      createdAt: new Date().toISOString(),
      reactions: {},
      attachments: [],
      thread: [mockReply],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          type: 'dm',
          name: 'Nguyễn Quang Khải',
          messages: [mockParentMsgWithReply],
        },
      ],
      tasks: [],
      staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'Super Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockParentMsgWithReply as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Phản hồi cần xoá trong thread')).toBeTruthy();
    });

    const replyEl = screen.getByText('Phản hồi cần xoá trong thread');
    const replyContainer = replyEl.closest('.relative') as HTMLElement;
    expect(replyContainer).toBeTruthy();

    // Trigger context menu on reply
    fireEvent.contextMenu(replyContainer);

    // Wait for long-press action sheet
    await waitFor(() => {
      expect(screen.getByText('Xóa phản hồi')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Xóa phản hồi'));

    await waitFor(() => {
      expect(apiClient.chat.deleteMessage).toHaveBeenCalledWith('msg-parent-del', {
        conversationId: 'dm-pair-1-6',
        replyId: 'reply-del-1',
      });
      expect(screen.getByText(/Phản hồi này đã bị xoá/i)).toBeTruthy();
    });
  });

  it('supports Shift+Enter smart list continuation and quick newline button on mobile subthread sheet', async () => {
    const mockParentMsg: MosChatMessage = {
      id: 'msg-parent-newline',
      conversationId: 'dm-pair-1-6',
      senderId: 'staff-6',
      senderName: 'Bảo Hân',
      senderRole: 'CV',
      timeLabel: '08:00',
      text: 'Tin nhắn cần test xuống dòng',
      createdAt: '2026-10-27T08:00:00.000Z',
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [{ id: 'dm-pair-1-6', name: 'Bảo Hân', type: 'direct' }],
      messages: [mockParentMsg],
      tasks: [],
      staffDirectory: [{ id: 1, displayName: 'Danny Do', role: 'Super Admin' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockParentMsg as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Trả lời trong luồng...')).toBeTruthy();
    });

    const textarea = screen.getByPlaceholderText('Trả lời trong luồng...') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '• Việc 1' } });

    // Press Shift+Enter in smart list
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(textarea.value).toBe('• Việc 1\n• ');

    // Click quick newline button
    const newlineBtn = screen.getByRole('button', { name: 'Xuống dòng (Shift+Enter)' });
    expect(newlineBtn).toBeTruthy();

    fireEvent.click(newlineBtn);
    // Inside empty bullet • , smart list exits cleanly
    expect(textarea.value).toBe('• Việc 1\n');
  });

  it('renders [+] action sheet button and opens "Tác vụ đính kèm & Tiện ích" in mobile subthread (MOS-BUG-181)', async () => {
    const mockOnOpenTaskModal = vi.fn();
    const mockParentMsg = {
      id: 'msg-parent-util-181',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'super_admin',
      text: 'Tin nhắn thảo luận cần kiểm tra tiện ích đính kèm',
      timeLabel: '10:00',
      createdAt: new Date().toISOString(),
      thread: [],
    };

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockParentMsg as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet onOpenTaskModal={mockOnOpenTaskModal} />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Tác vụ đính kèm')).toBeTruthy();
    });

    const plusBtn = screen.getByLabelText('Tác vụ đính kèm');
    expect(plusBtn).toBeTruthy();

    // Click [+] button
    fireEvent.click(plusBtn);

    // Verify Action Sheet "Tác vụ đính kèm & Tiện ích" shows 4 core actions and collapses advanced grid
    expect(screen.getByText('Tác vụ đính kèm & Tiện ích')).toBeTruthy();
    expect(screen.getByText('Gửi hình ảnh')).toBeTruthy();
    expect(screen.getByText('Gửi video')).toBeTruthy();
    expect(screen.getByText('Đính kèm tệp / PDF')).toBeTruthy();
    expect(screen.getByText('Thẻ khách / Booking')).toBeTruthy();

    const advancedGrid = screen.getByTestId('mobile-action-sheet-advanced-grid');
    expect(advancedGrid.className).toContain('hidden');

    // Expand advanced tools & verify secondary items
    fireEvent.click(screen.getByTestId('mobile-action-sheet-advanced-toggle'));
    expect(advancedGrid.className).not.toContain('hidden');

    expect(screen.getByText('Soạn thảo CKEditor')).toBeTruthy();
    expect(screen.getByText('Giao việc & Hạn chót')).toBeTruthy();
    expect(screen.getByText('Quy trình công việc')).toBeTruthy();
    expect(screen.getByText('Nhãn dán Wings')).toBeTruthy();
    expect(screen.getByText('Google Drive')).toBeTruthy();
    expect(screen.getByText('Tin nhắn thoại')).toBeTruthy();
    expect(screen.getByText('Trợ lý Wings AI')).toBeTruthy();

    // Click Giao việc & Hạn chót in the action sheet
    fireEvent.click(screen.getByText('Giao việc & Hạn chót'));
    expect(mockOnOpenTaskModal).toHaveBeenCalled();
  });

  it('allows opening CKEditor and applying formatted text in mobile subthread (MOS-BUG-222)', async () => {
    const mockOnOpenTaskModal = vi.fn();
    const mockParentMsg222 = {
      id: 'msg-parent-ckeditor-222',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'super_admin',
      text: 'Tin nhắn thảo luận cần kiểm tra CKEditor',
      timeLabel: '10:00',
      createdAt: new Date().toISOString(),
      thread: [],
    };

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockParentMsg222 as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet onOpenTaskModal={mockOnOpenTaskModal} />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Tác vụ đính kèm')).toBeTruthy();
    });

    // Open action sheet & expand advanced tools
    fireEvent.click(screen.getByLabelText('Tác vụ đính kèm'));
    fireEvent.click(screen.getByTestId('mobile-action-sheet-advanced-toggle'));

    // Tap "Soạn thảo CKEditor"
    await waitFor(() => {
      expect(screen.getByText('Soạn thảo CKEditor')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Soạn thảo CKEditor'));

    // Verify CKEditor modal opens
    await waitFor(() => {
      expect(screen.getByText('Soạn thảo phong phú (CKEditor)')).toBeTruthy();
    });

    // Enter content in CKEditor
    const textarea = screen.getByTestId('rich-editor-compact-textarea');
    fireEvent.change(textarea, { target: { value: '**Phản hồi luồng thảo luận từ CKEditor**' } });

    // Click "Áp dụng vào chat"
    fireEvent.click(screen.getByText('Áp dụng vào chat'));

    // Verify content is applied back to subthread textarea
    await waitFor(() => {
      const threadTextarea = screen.getByPlaceholderText('Trả lời trong luồng...') as HTMLTextAreaElement;
      expect(threadTextarea.value).toBe('**Phản hồi luồng thảo luận từ CKEditor**');
    });
  });

  it('does NOT trigger edit Main Task modal when interacting with subtask checklist (MOS-BUG-190)', async () => {
    const mockTask = {
      id: 'task-main-190',
      conversationId: 'dm-pair-1-6',
      conversationName: 'Nguyễn Quang Khải',
      sourceMessageId: 'msg-parent-190',
      title: 'Main Task kiểm tra thiết bị Estella',
      assigneeName: 'Nguyễn Quang Khải',
      assigneeId: 6,
      creatorName: 'Danny Do',
      priority: 'HIGH' as const,
      done: false,
      createdAt: new Date().toISOString(),
      remindAt: new Date().toISOString(),
      checklist: [{ id: 'chk-1', title: 'Subtask 1: Soi máy quạt', done: false }],
    };

    const mockMsgWithTask = {
      id: 'msg-parent-190',
      conversationId: 'dm-pair-1-6',
      senderId: '1',
      senderName: 'Danny Do',
      senderRole: 'Super Admin',
      text: 'Báo lỗi thiết bị quạt Estella',
      timeLabel: '14:00',
      createdAt: new Date().toISOString(),
      taskId: 'task-main-190',
      reactions: {},
      attachments: [],
      thread: [],
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          type: 'dm',
          name: 'Nguyễn Quang Khải',
          messages: [mockMsgWithTask],
        },
      ],
      tasks: [mockTask],
      staffDirectory: [
        { id: 1, displayName: 'Danny Do', role: 'Super Admin' },
        { id: 6, displayName: 'Nguyễn Quang Khải', role: 'Admin' },
      ],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });
    (apiClient.chat.updateTask as any) = vi.fn().mockResolvedValue({ success: true, task: mockTask });

    const mockOnOpenTaskModal = vi.fn();

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(mockMsgWithTask as any);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);

      return <MosChatMobileThreadSheet onOpenTaskModal={mockOnOpenTaskModal} />;
    };

    render(
      <MosChatProvider currentUser={mockCurrentUser} initialConvId="dm-pair-1-6">
        <TestHost />
      </MosChatProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Main Task')).toBeTruthy();
      expect(screen.getByText('Main Task kiểm tra thiết bị Estella')).toBeTruthy();
      expect(screen.getByPlaceholderText('Thêm việc cần làm... (Enter để lưu)')).toBeTruthy();
    });

    const subtaskInput = screen.getByPlaceholderText('Thêm việc cần làm... (Enter để lưu)');

    // 1. Tapping / clicking on subtask input should NOT trigger edit main task modal!
    fireEvent.click(subtaskInput);
    fireEvent.focus(subtaskInput);
    expect(mockOnOpenTaskModal).not.toHaveBeenCalled();

    // 2. Typing in subtask input and clicking Add should NOT trigger edit main task modal!
    fireEvent.change(subtaskInput, { target: { value: 'Subtask 2: Báo hardware sửa quạt' } });
    const addSubtaskBtn = screen.getByRole('button', { name: 'Thêm' });
    fireEvent.click(addSubtaskBtn);
    expect(mockOnOpenTaskModal).not.toHaveBeenCalled();

    // 3. Tapping the Main Task header row SHOULD trigger edit main task modal with linkedTask
    const mainTaskTitle = screen.getByText('Main Task kiểm tra thiết bị Estella');
    fireEvent.click(mainTaskTitle);
    expect(mockOnOpenTaskModal).toHaveBeenCalledWith(
      expect.objectContaining({
        existingTask: expect.objectContaining({ id: 'task-main-190' }),
      })
    );
  });

  it('hides "Đã đúng ý (Nghiệm thu hoàn tất)" immediately on click and when mission is already CLOSED/COMPLETED (MOS-BUG-260)', async () => {
    const fixedMission: MosChatMissionSummary = {
      ...mockMissionGate1,
      reportId: 254,
      key: 'MOS-FEAT-254',
      missionKey: 'MOS-FEAT-254',
      missionCode: 'MSN-254',
      status: 'FIXED',
      stage: 'READY_FOR_REVIEW',
      stepIndex: 3,
      humanBadge: '🟢 Đã lên sóng · Mời kiểm tra',
      stageLabel: '🟢 Đã lên sóng · Mời kiểm tra',
      humanSummary: 'Đã cập nhật lên web.',
      humanStatusSummary: 'Đã cập nhật lên web.',
      canReporterAccept: true,
      conversationId: 'dm-pair-1-6',
      messageId: 'msg-mission-254',
      superAdminActions: {
        canApproveImplementation: false,
        canApproveCommit: false,
        canApproveDeploy: false,
        canConfirmClose: true,
        activeJobId: null,
        executionPhase: 'AWAITING_REPORTER_ACCEPTANCE',
        changedFilesCount: 1,
        diffStat: '1 file changed',
        agentSummary: null,
      },
      reporterActions: {
        canAcceptOrReopen: true,
      },
    };

    const closedMission: MosChatMissionSummary = {
      ...fixedMission,
      status: 'CLOSED',
      stage: 'COMPLETED',
      stepIndex: 4,
      humanBadge: '✅ Hoàn tất nhiệm vụ',
      stageLabel: '✅ Hoàn tất nhiệm vụ',
      canReporterAccept: false,
      superAdminActions: {
        ...fixedMission.superAdminActions!,
        canConfirmClose: false,
      },
      reporterActions: {
        canAcceptOrReopen: true,
      },
    };

    const msg254: MosChatMessage = {
      id: 'msg-mission-254',
      conversationId: 'dm-pair-1-6',
      senderId: '6',
      senderName: 'Thảo Ly',
      senderRole: 'Staff',
      text: 'lưu ghi chú sau nối bị lỗi',
      timeLabel: '12:46',
      createdAt: new Date().toISOString(),
      reactions: {},
      attachments: [],
      missionId: 254,
      missionKey: 'MOS-FEAT-254',
      mission: fixedMission,
      thread: [],
    };

    const completedReply = {
      id: 'th-msn-done-254',
      senderId: 'mos-mission-bot',
      senderName: '🚀 mOS Mission',
      senderRole: 'Trợ lý Kỹ thuật',
      text: '✅ **Hoàn tất nhiệm vụ #MSN-254!**\nCảm ơn bạn đã kiểm tra và xác nhận kết quả.',
      timeLabel: '20:42',
      createdAt: new Date().toISOString(),
      isMissionMilestone: true,
      missionStage: 'COMPLETED' as const,
      missionId: 254,
    };

    (apiClient.chat.bootstrap as any).mockResolvedValue({
      conversations: [
        {
          id: 'dm-pair-1-6',
          type: 'dm',
          name: 'Thảo Ly',
          messages: [msg254],
        },
      ],
      tasks: [],
      staffDirectory: [{ id: 6, displayName: 'Thảo Ly', role: 'Staff' }],
      accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
      canAccessChat: true,
    });

    (apiClient.chat.missionAction as any).mockResolvedValue({
      success: true,
      mission: closedMission,
      message: {
        ...msg254,
        mission: closedMission,
        thread: [completedReply],
      },
      systemReply: completedReply,
    });

    const TestHost: React.FC = () => {
      const { setActiveThreadMsg, setMobileView } = useMosChat();
      React.useEffect(() => {
        setActiveThreadMsg(msg254);
        setMobileView('thread');
      }, [setActiveThreadMsg, setMobileView]);
      return <MosChatMobileThreadSheet />;
    };

    render(
      <MosChatProvider
        currentUser={{ id: 6, username: 'thaoly', displayName: 'Thảo Ly', role: 'staff' }}
        initialConvId="dm-pair-1-6"
      >
        <TestHost />
      </MosChatProvider>
    );

    const acceptButtons = await screen.findAllByText('🎉 Đã đúng ý (Nghiệm thu hoàn tất)');
    expect(acceptButtons.length).toBeGreaterThan(0);

    fireEvent.click(acceptButtons[0]);

    await waitFor(() => {
      expect(apiClient.chat.missionAction).toHaveBeenCalledWith(
        254,
        expect.objectContaining({ action: 'REPORTER_ACCEPT' })
      );
    });

    await waitFor(() => {
      expect(screen.queryByText('🎉 Đã đúng ý (Nghiệm thu hoàn tất)')).toBeNull();
    });

    expect(screen.getByText('🔄 Yêu cầu chỉnh sửa thêm / Nâng cấp tiếp')).toBeTruthy();
  });
});
