import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { MosChatConversation } from '@mos-lab/shared';
import { AI_COPILOT_CONV_ID } from '../constants/chat-constants';
import {
  formatSidebarPreviewText,
  renderSidebarDisplayName,
  selectVisibleSectionItems,
} from '../utils/sidebar-display-helpers';
import { MosChatSidebarHeader } from '../components/MosChatSidebarHeader';
import { MosChatSidebar, type MosChatSidebarSection } from '../components/MosChatSidebar';

vi.mock('next/navigation', () => ({
  usePathname: () => '/chat',
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

vi.mock('../../../hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => 'desktop',
}));

function makeConversation(id: string, overrides: Partial<MosChatConversation> = {}): MosChatConversation {
  return {
    id,
    name: `User ${id}`,
    type: 'dm',
    avatar: '',
    color: '#3b82f6',
    subtitle: 'Tin nhắn',
    unreadCount: 0,
    updatedAt: new Date().toISOString(),
    messages: [
      {
        id: `m-${id}`,
        conversationId: id,
        senderId: 101,
        senderName: `User ${id}`,
        senderRole: 'Staff',
        text: `Hello ${id}`,
        timeLabel: '10:00',
        createdAt: new Date().toISOString(),
      },
    ],
    ...overrides,
  };
}

function buildHeaderProps(
  overrides: Partial<React.ComponentProps<typeof MosChatSidebarHeader>> = {}
): React.ComponentProps<typeof MosChatSidebarHeader> {
  return {
    isMobile: false,
    setMobileActiveView: vi.fn(),
    presence: 'active',
    setPresence: vi.fn(),
    currentUser: { id: 99, username: 'danny@wingslashes.com', displayName: 'Danny Do', role: 'admin' },
    isDannyAccount: false,
    accessConfig: { allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] },
    userPrefs: {
      customSections: [],
      pinnedIds: [],
      hiddenIds: [],
      mutedIds: [],
      manualUnreadIds: [],
      collapsedSections: {},
      unreadOnlySections: {},
      sectionOrder: [],
      conversationOrder: {},
    },
    onOpenAccessConfigModal: vi.fn(),
    onOpenSidebarCustomizeModal: vi.fn(),
    onOpenNewRoomModal: vi.fn(),
    onClose: vi.fn(),
    searchQuery: '',
    setSearchQuery: vi.fn(),
    sidebarFilter: 'all',
    setSidebarFilter: vi.fn(),
    activeSubtab: 'chat',
    setActiveSubtab: vi.fn(),
    sidebarDensity: 'comfortable',
    onChangeSidebarDensity: vi.fn(),
    visibleConversations: [],
    uniqueTasks: [],
    getEffectiveUnreadCount: () => 0,
    renderUserAvatarNode: () => <span data-testid="avatar" />,
    isDark: true,
    token: {
      colorText: '#ffffff',
      colorTextSecondary: '#94a3b8',
      colorTextTertiary: '#64748b',
    },
    surfaceBg: '#0e131f',
    surfaceRaised: '#161f33',
    borderColor: 'rgba(255,255,255,0.1)',
    accentColor: '#d4a84b',
    ...overrides,
  };
}

describe('MosChatSidebar refactor helpers and components', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('strips markdown formatting noise from sidebar previews', () => {
    expect(formatSidebarPreviewText('**Chốt số liệu** `KPI` [Xem báo cáo](https://wings.vn)  > _chi tiết_')).toBe(
      'Chốt số liệu KPI Xem báo cáo > _chi tiết_'
    );
    expect(formatSidebarPreviewText('## Tiêu đề **quan trọng**')).toBe('Tiêu đề quan trọng');
  });

  it('replaces Unicode feather with vector SVG in sidebar display names', () => {
    const { container } = render(<div>{renderSidebarDisplayName('Tường Đoan \u{1FAB6}')}</div>);
    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.textContent).not.toContain('\u{1FAB6}');
    expect(container.textContent).toContain('Tường Đoan');
  });

  it('folds DM list above 8 items while always retaining priority rows', () => {
    const items = [
      makeConversation(AI_COPILOT_CONV_ID, { name: 'MAI' }),
      makeConversation('dm-self-99', { name: 'Danny Do (Ghi chú cho tôi)', isSelf: true }),
      makeConversation('dm-1'),
      makeConversation('dm-2'),
      makeConversation('dm-3'),
      makeConversation('dm-4'),
      makeConversation('dm-5'),
      makeConversation('dm-6'),
      makeConversation('dm-7'),
      makeConversation('dm-8'),
      makeConversation('dm-9-pinned'),
      makeConversation('dm-10-unread', { unreadCount: 3 }),
      makeConversation('dm-11-active'),
    ];

    const collapsed = selectVisibleSectionItems({
      sectionId: 'dm',
      items,
      activeConversationId: 'dm-11-active',
      pinnedIds: ['dm-9-pinned'],
      isExpanded: false,
      isSearching: false,
      unreadOnly: false,
      getEffectiveUnreadCount: (conv) => conv.unreadCount || 0,
    });

    expect(collapsed.canToggleExpand).toBe(true);
    expect(collapsed.visibleItems.map((c) => c.id)).toContain(AI_COPILOT_CONV_ID);
    expect(collapsed.visibleItems.map((c) => c.id)).toContain('dm-self-99');
    expect(collapsed.visibleItems.map((c) => c.id)).toContain('dm-9-pinned');
    expect(collapsed.visibleItems.map((c) => c.id)).toContain('dm-10-unread');
    expect(collapsed.visibleItems.map((c) => c.id)).toContain('dm-11-active');
    expect(collapsed.visibleItems).toHaveLength(8);
    expect(collapsed.hiddenCount).toBe(5);

    const expanded = selectVisibleSectionItems({
      sectionId: 'dm',
      items,
      activeConversationId: 'dm-11-active',
      pinnedIds: ['dm-9-pinned'],
      isExpanded: true,
      isSearching: false,
      unreadOnly: false,
      getEffectiveUnreadCount: (conv) => conv.unreadCount || 0,
    });
    expect(expanded.visibleItems).toHaveLength(items.length);
    expect(expanded.hiddenCount).toBe(0);
    expect(expanded.canToggleExpand).toBe(true);

    const searching = selectVisibleSectionItems({
      sectionId: 'dm',
      items,
      activeConversationId: 'dm-11-active',
      pinnedIds: ['dm-9-pinned'],
      isExpanded: false,
      isSearching: true,
      unreadOnly: false,
      getEffectiveUnreadCount: (conv) => conv.unreadCount || 0,
    });
    expect(searching.visibleItems).toHaveLength(items.length);
    expect(searching.canToggleExpand).toBe(false);

    const spaces = selectVisibleSectionItems({
      sectionId: 'spaces',
      items: items.map((c) => ({ ...c, type: 'space' })),
      activeConversationId: 'dm-11-active',
      pinnedIds: [],
      isExpanded: false,
      isSearching: false,
      unreadOnly: false,
      getEffectiveUnreadCount: () => 0,
    });
    expect(spaces.visibleItems).toHaveLength(items.length);
    expect(spaces.canToggleExpand).toBe(false);
  });

  it('enforces exclusive active filter tab, search clear button, and density toggle in header', () => {
    const setSearchQuery = vi.fn();
    const onChangeSidebarDensity = vi.fn();

    render(
      <MosChatSidebarHeader
        {...buildHeaderProps({
          sidebarFilter: 'unread',
          activeSubtab: 'tasks',
          searchQuery: 'khai',
          setSearchQuery,
          sidebarDensity: 'comfortable',
          onChangeSidebarDensity,
        })}
      />
    );

    expect(screen.getByRole('button', { name: /Kho Công việc & Nhắc hẹn/i }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Tin nhắn chưa đọc/i }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('button', { name: /Tất cả hội thoại/i }).getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Xoá tìm kiếm' }));
    expect(setSearchQuery).toHaveBeenCalledWith('');

    fireEvent.click(screen.getByRole('button', { name: 'Chuyển chế độ hiển thị danh sách' }));
    expect(onChangeSidebarDensity).toHaveBeenCalledWith('compact');
  });

  it('renders semantic aside and toggles folded DM rows in MosChatSidebar', () => {
    const dmItems = Array.from({ length: 11 }, (_, idx) =>
      makeConversation(`dm-${idx + 1}`, { name: `Nhân sự ${idx + 1}` })
    );
    const sidebarSections: MosChatSidebarSection[] = [
      {
        id: 'dm',
        title: 'DIRECT MESSAGES',
        isCustom: false,
        items: dmItems,
        totalCount: dmItems.length,
        unreadCount: 0,
        collapsed: false,
        unreadOnly: false,
      },
    ];

    render(
      <MosChatSidebar
        isMobile={false}
        mobileActiveView="inbox"
        setMobileActiveView={vi.fn()}
        sidebarWidth={280}
        setSidebarWidth={vi.fn()}
        isResizingTarget={null}
        setIsResizingTarget={vi.fn()}
        hoverResizeHandle={null}
        setHoverResizeHandle={vi.fn()}
        sidebarWidthRef={{ current: 280 }}
        persistPersonalLayout={vi.fn()}
        presence="active"
        setPresence={vi.fn()}
        currentUser={{ id: 99, displayName: 'Danny Do', role: 'admin' }}
        isDannyAccount={false}
        accessConfig={{ allowAllStaff: true, allowedGroupKeys: [], allowedStaffIds: [] }}
        userPrefs={{
          customSections: [],
          pinnedIds: [],
          hiddenIds: [],
          mutedIds: [],
          manualUnreadIds: [],
          collapsedSections: {},
          unreadOnlySections: {},
          sectionOrder: ['dm', 'spaces'],
          conversationOrder: {},
        }}
        onOpenAccessConfigModal={vi.fn()}
        onOpenSidebarCustomizeModal={vi.fn()}
        onOpenNewRoomModal={vi.fn()}
        searchQuery=""
        setSearchQuery={vi.fn()}
        sidebarFilter="all"
        setSidebarFilter={vi.fn()}
        activeSubtab="chat"
        setActiveSubtab={vi.fn()}
        sidebarSections={sidebarSections}
        visibleConversations={dmItems}
        activeConversation={dmItems[0]}
        uniqueTasks={[]}
        selectConversation={vi.fn()}
        togglePinConversation={vi.fn()}
        toggleManualUnreadConversation={vi.fn()}
        toggleMuteConversation={vi.fn()}
        moveConversationToSection={vi.fn()}
        moveConversationOrderInSection={vi.fn()}
        reorderConversationByDragDrop={vi.fn()}
        toggleCollapseSection={vi.fn()}
        toggleUnreadOnlySection={vi.fn()}
        handleMoveSectionOrder={vi.fn()}
        handleDeleteCustomSection={vi.fn()}
        handleLeaveOrJoinSpace={vi.fn(async () => {})}
        getEffectiveUnreadCount={() => 0}
        formatChatPreviewWithStickers={(t) => t || ''}
        isConversationParticipantOnline={() => false}
        isMessageFromCurrentUser={() => false}
        getMessageReadBreakdown={() => ({ seenBy: [], unseenBy: [] })}
        renderReadStatusCheckmark={() => null}
        renderUserAvatarNode={() => <span />}
        setDockedConvIds={vi.fn()}
        toggleHideConversation={vi.fn()}
        setActiveConvId={vi.fn()}
        setSpaceConfigModalOpen={vi.fn()}
        setEditingSectionId={vi.fn()}
        setEditingSectionName={vi.fn()}
        setQuickCreateSectionTargetConvId={vi.fn()}
        setQuickCreateSectionName={vi.fn()}
        setQuickCreateSectionModalOpen={vi.fn()}
        isDark={true}
        token={{
          colorText: '#ffffff',
          colorTextSecondary: '#94a3b8',
          colorTextTertiary: '#64748b',
        }}
        surfaceBg="#0e131f"
        surfaceRaised="#161f33"
        borderColor="rgba(255,255,255,0.1)"
        accentColor="#d4a84b"
      />
    );

    expect(screen.getByRole('complementary', { name: 'Danh sách hội thoại mOS Chat' })).toBeTruthy();
    expect(screen.queryByText('Nhân sự 11')).toBeNull();

    const expandBtn = screen.getByRole('button', { name: /Xem thêm 3 cuộc trò chuyện/i });
    fireEvent.click(expandBtn);
    expect(screen.getByText('Nhân sự 11')).toBeTruthy();

    const collapseBtn = screen.getByRole('button', { name: /Thu gọn/i });
    fireEvent.click(collapseBtn);
    expect(screen.queryByText('Nhân sự 11')).toBeNull();
  });
});
