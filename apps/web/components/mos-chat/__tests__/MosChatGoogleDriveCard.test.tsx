import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type {
  MosChatConversation,
  MosChatGoogleDriveEventCard,
  MosChatMessage,
  MosChatUserSidebarPrefs,
} from '@mos-lab/shared';
import { MosChatGoogleDriveCard } from '../components/MosChatGoogleDriveCard';
import { MosChatGoogleDriveTopBanner } from '../components/MosChatGoogleDriveHeaderAndBar';
import { computeSidebarSections } from '../utils/portal-sidebar-sections';

function makeMessage(driveEvent: MosChatGoogleDriveEventCard): MosChatMessage {
  return {
    id: `msg-${driveEvent.eventIndexId}`,
    conversationId: 'app-google-drive-1',
    senderId: 'app-google-drive-bot',
    senderName: 'Google Drive',
    senderRole: 'App',
    text: driveEvent.summaryText,
    timeLabel: '13:47',
    createdAt: driveEvent.eventOccurredAt,
    driveEvent,
  };
}

describe('MosChatGoogleDriveCard & APPS Sidebar Section', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders ACCESS_REQUEST card and invokes Share / Decline with selected Notify & Message', () => {
    const onAccessDecision = vi.fn();
    const onForwardMessage = vi.fn();
    const onCreateTaskFromMessage = vi.fn();
    const onQuickPreview = vi.fn();

    const card: MosChatGoogleDriveEventCard = {
      eventIndexId: 10,
      eventType: 'ACCESS_REQUEST',
      accountId: 1,
      accountEmail: 'danny@wingslashes.com',
      file: {
        id: 'sheet-1',
        name: '[VO] CS DASHBOARD',
        webViewLink: 'https://docs.google.com/spreadsheets/d/sheet-1/edit',
        iconKind: 'sheet',
      },
      actor: { name: 'Thành Trung Lam', email: 'trunglam2801@gmail.com' },
      summaryText: 'Asked for Viewer access',
      eventOccurredAt: '2026-05-18T06:47:00.000Z',
      accessRequest: { requestedRole: 'reader', status: 'PENDING' },
    };
    const msg = makeMessage(card);

    render(
      <MosChatGoogleDriveCard
        message={msg}
        driveEvent={card}
        isDark={true}
        actions={{
          onAccessDecision,
          onForwardMessage,
          onCreateTaskFromMessage,
          onQuickPreview,
        }}
      />
    );

    expect(screen.getAllByText('[VO] CS DASHBOARD').length).toBeGreaterThan(0);
    expect(screen.getByText('danny@wingslashes.com')).toBeInTheDocument();

    const msgInput = screen.getByPlaceholderText('Message (tuỳ chọn)');
    fireEvent.change(msgInput, { target: { value: 'Duyệt cho em nhé' } });

    const notifyCheckbox = screen.getByRole('checkbox');
    fireEvent.click(notifyCheckbox); // uncheck

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(onAccessDecision).toHaveBeenCalledWith(10, {
      decision: 'SHARE',
      role: 'reader',
      notify: false,
      message: 'Duyệt cho em nhé',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onAccessDecision).toHaveBeenCalledWith(10, {
      decision: 'DECLINE',
      message: 'Duyệt cho em nhé',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Xem nhanh' }));
    expect(onQuickPreview).toHaveBeenCalledWith(card, msg);

    fireEvent.click(screen.getByRole('button', { name: 'Chuyển tiếp' }));
    expect(onForwardMessage).toHaveBeenCalledWith(msg);

    fireEvent.click(screen.getByRole('button', { name: 'Tạo Task' }));
    expect(onCreateTaskFromMessage).toHaveBeenCalledWith(msg);
  });

  it('renders COMMENT_MENTION card and triggers inline reply and resolve', () => {
    const onCommentReply = vi.fn();
    const card: MosChatGoogleDriveEventCard = {
      eventIndexId: 22,
      eventType: 'COMMENT_MENTION',
      accountId: 2,
      accountEmail: 'danhdo@gmail.com',
      file: {
        id: 'doc-1',
        name: 'SOP Quy trình 2026',
        webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
        iconKind: 'doc',
      },
      actor: { name: 'Hong Bui', email: 'hong.bui@wingslashes.com' },
      summaryText: 'Commented on SOP',
      eventOccurredAt: '2026-05-19T08:00:00.000Z',
      comment: {
        commentId: 'c-99',
        quotedText: 'Điều khoản thưởng KPI',
        body: 'Anh check giúp em phần này nhé',
        isActionItem: true,
        resolved: false,
        replies: [],
      },
    };

    render(
      <MosChatGoogleDriveCard
        message={makeMessage(card)}
        driveEvent={card}
        isDark={false}
        actions={{ onCommentReply }}
      />
    );

    expect(screen.getByText(/Điều khoản thưởng KPI/)).toBeInTheDocument();
    const replyInput = screen.getByPlaceholderText('Trả lời bình luận trên Drive...');
    fireEvent.change(replyInput, { target: { value: 'Ok em, đã duyệt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));

    expect(onCommentReply).toHaveBeenCalledWith(22, {
      content: 'Ok em, đã duyệt',
      resolve: true,
    });
  });

  it('places type=app conversations under APPS section and hides APPS when empty', () => {
    const prefs: MosChatUserSidebarPrefs = {
      pinnedIds: [],
      mutedIds: [],
      hiddenIds: [],
      manualUnreadIds: [],
      collapsedSections: {},
      unreadOnlySections: {},
      sectionOrder: ['dm', 'spaces', 'apps'],
      customSections: [],
      conversationOrder: {},
    };
    const convs: MosChatConversation[] = [
      {
        id: 'space-cc',
        type: 'space',
        name: 'tư-vấn-cc',
        color: '#10b981',
        unreadCount: 0,
        messages: [],
        updatedAt: '2026-05-19T00:00:00.000Z',
      },
      {
        id: 'app-google-drive-1',
        type: 'app',
        appId: 'google_drive',
        name: 'Google Drive',
        color: '#0f9d58',
        participantStaffId: 1,
        unreadCount: 2,
        messages: [],
        updatedAt: '2026-05-19T00:00:00.000Z',
      },
    ];

    const sectionsWithApp = computeSidebarSections({
      userPrefs: prefs,
      searchQuery: '',
      sidebarFilter: 'all',
      filteredConversations: convs,
      sortConversationsForSection: (items) => items,
      getEffectiveUnreadCount: (c) => c.unreadCount,
    });

    const appsSection = sectionsWithApp.find((s) => s.id === 'apps');
    expect(appsSection).toBeDefined();
    expect(appsSection?.title).toBe('APPS');
    expect(appsSection?.items.map((c) => c.id)).toEqual(['app-google-drive-1']);

    const sectionsWithoutApp = computeSidebarSections({
      userPrefs: prefs,
      searchQuery: '',
      sidebarFilter: 'all',
      filteredConversations: convs.filter((c) => c.type !== 'app'),
      sortConversationsForSection: (items) => items,
      getEffectiveUnreadCount: (c) => c.unreadCount,
    });
    expect(sectionsWithoutApp.find((s) => s.id === 'apps')).toBeUndefined();
  });

  it('disables connect button when OAuth is unconfigured and only shows .env variable hint to Admins', () => {
    const { rerender } = render(
      <MosChatGoogleDriveTopBanner
        isDark={true}
        isAdmin={false}
        accounts={[]}
        needsReconnectAccounts={[]}
        oauthConfigured={false}
        loadingAccounts={false}
        onConnectAccount={vi.fn()}
        onOpenAccountsModal={vi.fn()}
      />
    );

    const connectBtn = screen.getByRole('button', { name: /Kết nối Google Drive/i });
    expect(connectBtn).toBeDisabled();
    expect(screen.queryByText(/GOOGLE_DRIVE_CLIENT_SECRET/)).not.toBeInTheDocument();
    expect(screen.getByText(/chờ quản trị viên hoàn tất cấu hình/i)).toBeInTheDocument();

    rerender(
      <MosChatGoogleDriveTopBanner
        isDark={true}
        isAdmin={true}
        accounts={[]}
        needsReconnectAccounts={[]}
        oauthConfigured={false}
        loadingAccounts={false}
        onConnectAccount={vi.fn()}
        onOpenAccountsModal={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: /Kết nối Google Drive/i })).toBeDisabled();
    expect(screen.getByText(/GOOGLE_DRIVE_CLIENT_SECRET/)).toBeInTheDocument();
  });

  it('renders dual Hybrid OAuth buttons, missing-scope warning, and connected empty state', () => {
    const onConnectAccount = vi.fn();
    const { rerender } = render(
      <MosChatGoogleDriveTopBanner
        isDark={true}
        isAdmin={true}
        accounts={[]}
        needsReconnectAccounts={[]}
        oauthConfigured={true}
        workspaceOAuthConfigured={true}
        personalOAuthConfigured={true}
        workspaceDomain="wingslashes.com"
        loadingAccounts={false}
        onConnectAccount={onConnectAccount}
        onOpenAccountsModal={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Kết nối @wingslashes\.com/i }));
    expect(onConnectAccount).toHaveBeenCalledWith('workspace');
    fireEvent.click(screen.getByRole('button', { name: /Gmail cá nhân/i }));
    expect(onConnectAccount).toHaveBeenCalledWith('personal');

    rerender(
      <MosChatGoogleDriveTopBanner
        isDark={true}
        accounts={[
          {
            id: 3,
            googleEmail: 'danhdo@gmail.com',
            status: 'ACTIVE',
            oauthClientMode: 'personal',
            missingRequiredScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
            connectedAt: '2026-12-13T12:00:00.000Z',
            gmailWatchActive: false,
            driveWatchActive: true,
          },
        ]}
        needsReconnectAccounts={[]}
        missingScopeAccounts={[
          {
            id: 3,
            googleEmail: 'danhdo@gmail.com',
            status: 'ACTIVE',
            oauthClientMode: 'personal',
            missingRequiredScopes: ['https://www.googleapis.com/auth/gmail.readonly'],
            connectedAt: '2026-12-13T12:00:00.000Z',
            gmailWatchActive: false,
            driveWatchActive: true,
          },
        ]}
        oauthConfigured={true}
        workspaceOAuthConfigured={true}
        personalOAuthConfigured={true}
        workspaceDomain="wingslashes.com"
        realtimePushConfigured={true}
        hasMessages={false}
        loadingAccounts={false}
        onConnectAccount={onConnectAccount}
        onOpenAccountsModal={vi.fn()}
      />
    );

    expect(screen.getByTestId('gdrive-missing-scope-banner')).toBeInTheDocument();
    expect(screen.getByTestId('gdrive-empty-connected-state')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cấp đủ quyền \(Select all\)/i }));
    expect(onConnectAccount).toHaveBeenLastCalledWith('personal');
  });
});
