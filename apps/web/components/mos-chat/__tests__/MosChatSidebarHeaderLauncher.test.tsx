import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MosChatSidebarHeader } from '../components/MosChatSidebarHeader';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/chat',
  useRouter: () => ({
    push: mockPush,
  }),
}));

vi.mock('../../../hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => 'desktop',
}));

function buildBaseProps(
  overrides: Partial<React.ComponentProps<typeof MosChatSidebarHeader>> = {}
): React.ComponentProps<typeof MosChatSidebarHeader> {
  return {
    isMobile: false,
    setMobileActiveView: vi.fn(),
    presence: 'active' as const,
    setPresence: vi.fn(),
    currentUser: { id: 6, username: 'khai.nguyen@wingslashes.com', displayName: 'Nguyễn Quang Khải', role: 'admin' },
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
    sidebarFilter: 'all' as const,
    setSidebarFilter: vi.fn(),
    activeSubtab: 'chat' as const,
    setActiveSubtab: vi.fn(),
    visibleConversations: [],
    uniqueTasks: [],
    getEffectiveUnreadCount: () => 0,
    renderUserAvatarNode: () => <span data-testid="avatar" />,
    token: {
      colorText: '#ffffff',
      colorTextSecondary: '#94a3b8',
      colorTextTertiary: '#64748b',
    },
    surfaceBg: '#0e131f',
    surfaceRaised: '#161f33',
    borderColor: 'rgba(255,255,255,0.1)',
    ...overrides,
  };
}

describe('MosChatSidebarHeader launcher behavior (MOS-BUG-273)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    window.localStorage.clear();
  });

  it('does not invoke onClose when clicking Báo lỗi & Góp ý or navigating in standalone /chat mode', () => {
    const onClose = vi.fn();
    const bugListener = vi.fn();
    window.addEventListener('mos:open-bug-report', bugListener);

    try {
      render(<MosChatSidebarHeader {...buildBaseProps({ standalone: true, onClose })} />);

      fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
      const panel = screen.getByTestId('mos-app-launcher-panel');
      fireEvent.click(panel.querySelector('[data-launcher-footer="feedback"]')!);

      expect(bugListener).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();

      // Re-open and navigate to another route in standalone /chat mode -> router.push runs, onClose is NOT called
      fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
      const reopenedPanel = screen.getByTestId('mos-app-launcher-panel');
      fireEvent.click(reopenedPanel.querySelector('[data-launcher-app="general"]')!);

      expect(mockPush).toHaveBeenCalledWith('/dashboard');
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('mos:open-bug-report', bugListener);
    }
  });

  it('keeps embedded chat drawer open on Báo lỗi & Góp ý, but closes drawer on route navigation', () => {
    const onClose = vi.fn();
    const bugListener = vi.fn();
    window.addEventListener('mos:open-bug-report', bugListener);

    try {
      render(<MosChatSidebarHeader {...buildBaseProps({ standalone: false, onClose })} />);

      fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
      const panel = screen.getByTestId('mos-app-launcher-panel');
      fireEvent.click(panel.querySelector('[data-launcher-footer="feedback"]')!);

      expect(bugListener).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('mos-app-launcher-btn'));
      const reopenedPanel = screen.getByTestId('mos-app-launcher-panel');
      fireEvent.click(reopenedPanel.querySelector('[data-launcher-app="general"]')!);

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/dashboard');
    } finally {
      window.removeEventListener('mos:open-bug-report', bugListener);
    }
  });
});
