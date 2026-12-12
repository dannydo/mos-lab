import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MaiAgentContextProvider, useMaiAgentActions } from '../../../context/MaiAgentContext';
import { GlobalMaiSidebar } from '../GlobalMaiSidebar';
import { AskMaiHeaderButton } from '../AskMaiHeaderButton';
import { ThemeProvider } from '../../../context/ThemeContext';

const mockSendMessage = vi.fn();
const mockListSessions = vi.fn();
const mockGetSession = vi.fn();
const mockDeleteSession = vi.fn();
const mockListAgModels = vi.fn();
const mockExecuteAiTool = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/marketing-hub',
}));

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    ai: {
      sendMessage: (...args: unknown[]) => mockSendMessage(...args),
      listSessions: (...args: unknown[]) => mockListSessions(...args),
      getSession: (...args: unknown[]) => mockGetSession(...args),
      deleteSession: (...args: unknown[]) => mockDeleteSession(...args),
      listAgModels: (...args: unknown[]) => mockListAgModels(...args),
    },
    marketingHub: {
      executeAiTool: (...args: unknown[]) => mockExecuteAiTool(...args),
    },
  },
}));

function ContextHarness({
  campaignId = 42,
  campaignName = 'IKONIC Welcome Offer 40% OFF',
  activeTab = 'overview',
}: {
  campaignId?: number;
  campaignName?: string;
  activeTab?: string;
}) {
  const { setMaiActiveContext, toggleSidebar } = useMaiAgentActions();
  return (
    <div>
      <AskMaiHeaderButton isOpen={false} themeMode="dark" onClick={toggleSidebar} />
      <button
        type="button"
        onClick={() =>
          setMaiActiveContext({
            module: 'marketing-hub',
            moduleLabel: 'Marketing & Sales Hub',
            activeTab,
            activeCampaignId: campaignId,
            activeCampaignName: campaignName,
          })
        }
      >
        Chọn IKONIC
      </button>
      <GlobalMaiSidebar />
    </div>
  );
}

describe('GlobalMaiSidebar & MaiAgentContextProvider', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    mockSendMessage.mockReset();
    mockListSessions.mockReset().mockResolvedValue({ sessions: [] });
    mockGetSession.mockReset();
    mockDeleteSession.mockReset();
    mockListAgModels.mockReset().mockResolvedValue({ models: [] });
    mockExecuteAiTool.mockReset();
  });

  it('toggles Global MAI Sidebar, displays personalized greeting & live IKONIC context badge', async () => {
    render(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 6, role: 'admin', displayName: 'Nguyễn Quang Khải', username: 'khai' }}>
          <ContextHarness />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    expect(screen.queryByTestId('global-mai-sidebar')).toBeNull();
    fireEvent.click(screen.getByTestId('ask-mai-header-btn'));

    const sidebar = await screen.findByTestId('global-mai-sidebar');
    expect(sidebar).toBeInTheDocument();
    expect(screen.getByTestId('mai-greeting-heading')).toHaveTextContent("What's next, Khải?");

    fireEvent.click(screen.getByText('Chọn IKONIC'));
    expect(screen.getByTestId('mai-context-badge')).toHaveTextContent(
      'Đang chia sẻ: Chiến dịch IKONIC Welcome Offer 40% OFF · Overview · Marketing & Sales Hub'
    );
  });

  it('supports slash / skills menu and sends context-aware prompt with executed tools & actions', async () => {
    mockSendMessage.mockResolvedValue({
      sessionId: 'sess-mai-1',
      source: 'fallback',
      session: {
        id: 'sess-mai-1',
        staffId: 6,
        title: 'Kiểm tra IKONIC',
        scope: 'mai-global-workspace',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      message: {
        id: 'msg-1',
        sessionId: 'sess-mai-1',
        role: 'assistant',
        content: 'Đã rà soát chiến dịch **IKONIC Welcome Offer 40% OFF**.',
        executedTools: [
          {
            id: 'tool-1',
            toolName: 'AUDIT_CAMPAIGN',
            label: 'Kiểm tra Launch Readiness',
            status: 'WARNING',
            summary: 'Thiếu 1 Launch Blocker chưa hoàn thành.',
          },
        ],
        suggestedActions: [
          {
            type: 'MARKETING_CREATE_TASK',
            label: 'Tạo task bổ sung cho IKONIC',
            payload: { campaignId: 42, title: 'Hoàn thiện Key Visual V2' },
          },
        ],
        createdAt: new Date().toISOString(),
      },
    });
    mockExecuteAiTool.mockResolvedValue({
      success: true,
      tool: 'CREATE_TASK',
      summary: 'Đã tạo task "Hoàn thiện Key Visual V2".',
    });

    render(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 6, role: 'admin', displayName: 'Nguyễn Quang Khải', username: 'khai' }}>
          <ContextHarness />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByTestId('ask-mai-header-btn'));
    fireEvent.click(screen.getByText('Chọn IKONIC'));

    const input = await screen.findByTestId('mai-composer-input');
    fireEvent.change(input, { target: { value: '/' } });
    expect(screen.getByTestId('mai-slash-skills-menu')).toBeInTheDocument();

    fireEvent.click(screen.getByText('/audit-campaign'));
    fireEvent.click(screen.getByTestId('mai-send-btn'));

    await waitFor(() => {
      expect(mockSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: 'mai-global-workspace',
          context: expect.objectContaining({
            module: 'marketing-hub',
            activeCampaignId: 42,
            activeCampaignName: 'IKONIC Welcome Offer 40% OFF',
          }),
        })
      );
    });

    expect(await screen.findByTestId('mai-executed-tool-card')).toHaveTextContent(
      'Thiếu 1 Launch Blocker chưa hoàn thành.'
    );

    const actionBtn = screen.getByRole('button', { name: 'Tạo task bổ sung cho IKONIC' });
    fireEvent.click(actionBtn);

    await waitFor(() => {
      expect(mockExecuteAiTool).toHaveBeenCalledWith(
        expect.objectContaining({
          tool: 'CREATE_TASK',
          campaignId: 42,
        })
      );
    });
  });

  it('hides Global MAI Sidebar for non-admin roles', () => {
    render(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 88, role: 'cv_plus', displayName: 'Thảo Ly', username: 'ly' }}>
          <GlobalMaiSidebar />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    expect(screen.queryByTestId('global-mai-sidebar')).toBeNull();
  });

  it('supports Pin, Expand, Close and isolates state across user switches', async () => {
    mockSendMessage.mockResolvedValue({
      sessionId: 'sess-user-6',
      source: 'fallback',
      session: {
        id: 'sess-user-6',
        staffId: 6,
        title: 'Phiên Khải',
        scope: 'mai-global-workspace',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      message: {
        id: 'msg-u6',
        sessionId: 'sess-user-6',
        role: 'assistant',
        content: 'Phản hồi riêng cho Khải.',
        createdAt: new Date().toISOString(),
      },
    });

    const { rerender } = render(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 6, role: 'admin', displayName: 'Nguyễn Quang Khải', username: 'khai' }}>
          <ContextHarness />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByTestId('ask-mai-header-btn'));
    const sidebar = await screen.findByTestId('global-mai-sidebar');
    expect(sidebar.className).toContain('fixed');

    fireEvent.click(screen.getByRole('button', { name: 'Ghim MAI Sidebar' }));
    expect(screen.getByTestId('global-mai-sidebar').className).toContain('sticky');

    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng MAI Sidebar' }));
    expect(screen.getByTestId('global-mai-sidebar').className).toContain('w-[min(96vw,1120px)]');

    const input = screen.getByTestId('mai-composer-input');
    fireEvent.change(input, { target: { value: 'Tóm tắt Hub' } });
    fireEvent.click(screen.getByTestId('mai-send-btn'));
    expect(await screen.findByText('Phản hồi riêng cho Khải.')).toBeInTheDocument();

    // Switching user must reset conversation state (no session leakage)
    rerender(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 1, role: 'super_admin', displayName: 'Danny Do', username: 'danny' }}>
          <ContextHarness />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.queryByText('Phản hồi riêng cho Khải.')).toBeNull();
    });

    // If user 1 opens sidebar, greeting uses Danny
    if (!screen.queryByTestId('global-mai-sidebar')) {
      fireEvent.click(screen.getByTestId('ask-mai-header-btn'));
    }
    expect(await screen.findByTestId('mai-greeting-heading')).toHaveTextContent("What's next, Do?");

    fireEvent.click(screen.getByRole('button', { name: 'Đóng MAI Sidebar' }));
    expect(screen.queryByTestId('global-mai-sidebar')).toBeNull();
  });
});
