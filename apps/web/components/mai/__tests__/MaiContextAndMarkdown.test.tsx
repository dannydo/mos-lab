import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MaiAgentContextProvider, useMaiAgentActions } from '../../../context/MaiAgentContext';
import { formatMaiContextBadge, hasMaiContextChanged } from '../../../context/maiAgentHelpers';
import { captureActiveScreenSnapshot } from '../../../context/maiScreenSnapshot';
import { GlobalMaiSidebar } from '../GlobalMaiSidebar';
import { AskMaiHeaderButton } from '../AskMaiHeaderButton';
import { MaiMarkdownRenderer } from '../MaiMarkdownRenderer';
import { ThemeProvider } from '../../../context/ThemeContext';

const mockSendMessage = vi.fn();
const mockListSessions = vi.fn();
const mockGetSession = vi.fn();
const mockDeleteSession = vi.fn();
const mockListAgModels = vi.fn();
const mockExecuteAiTool = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/bk',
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

function BkHarness() {
  const { setMaiActiveContext, toggleSidebar } = useMaiAgentActions();
  return (
    <div>
      <AskMaiHeaderButton isOpen={false} themeMode="dark" onClick={toggleSidebar} />
      <main className="dashboard-content">
        <h2>BK Leaderboard</h2>
        <button
          type="button"
          onClick={() =>
            setMaiActiveContext({
              module: 'bk-report',
              moduleLabel: 'Báo cáo BK',
              activeTab: 'revenue',
              periodLabel: 'Tháng 12/2026',
              dateFrom: '2026-12-01',
              dateTo: '2026-12-31',
              workspaceSnapshot: {
                tab: 'revenue',
                summary: { completedOrdersCount: 153, totalRevenue: 94_530_000 },
                leaderboard: [{ displayName: 'Bích Phượng', completedOrdersCount: 63, totalRevenue: 44_310_000 }],
              },
            })
          }
        >
          Sync BK Revenue
        </button>
        <div className="ant-card">
          <div>Tổng Done</div>
          <div>153</div>
          <div>+23.4%</div>
        </div>
        <div className="ant-card">
          <table>
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Done</th>
                <th>Doanh thu Net</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Bích Phượng</td>
                <td>63</td>
                <td>44.31M</td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>
      <GlobalMaiSidebar />
    </div>
  );
}

describe('MAI Context Awareness, Snapshot & Rich Markdown Renderer', () => {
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

  it('renders GFM Markdown tables, blockquotes, numbered lists, and bold/code inline', () => {
    const markdown = [
      '# Báo cáo đội Booking',
      '> Dữ liệu trực tiếp kỳ 12/2026',
      '',
      '| Nhân sự | Done | Doanh thu Net |',
      '| --- | --- | --- |',
      '| Bích Phượng | 63 | 44.31M |',
      '| Quốc Khánh | 51 | 30.83M |',
      '',
      '1. Kiểm tra **AOV** tăng trưởng `29.5%`.',
    ].join('\n');

    const { container } = render(<MaiMarkdownRenderer content={markdown} isDark={false} />);
    const table = container.querySelector('table');
    expect(table).not.toBeNull();
    expect(container.querySelectorAll('thead th')).toHaveLength(3);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(screen.getByText('Bích Phượng')).toBeInTheDocument();
    expect(screen.getByText('44.31M')).toHaveClass('tabular-nums');
    expect(container.querySelector('blockquote')).toHaveTextContent('Dữ liệu trực tiếp kỳ 12/2026');
    expect(screen.getByText('AOV').tagName).toBe('STRONG');
  });

  it('captures visible KPI cards and table rows from .dashboard-content while ignoring MAI sidebar & password inputs', () => {
    render(
      <div>
        <div className="dashboard-content">
          <h2>BK Leaderboard</h2>
          <div className="ant-card">
            <div>Tổng Done</div>
            <div>153</div>
            <div>+23.4%</div>
          </div>
          <div className="ant-card">
            <table>
              <thead>
                <tr>
                  <th>Nhân sự</th>
                  <th>Done</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Bích Phượng</td>
                  <td>63</td>
                </tr>
              </tbody>
            </table>
          </div>
          <input type="password" value="secret" readOnly />
        </div>
        <aside data-testid="global-mai-sidebar">
          <div className="ant-card">
            <div>Ignored Card</div>
            <div>999</div>
          </div>
        </aside>
      </div>
    );

    const snapshot = captureActiveScreenSnapshot();
    expect(snapshot).not.toBeNull();
    expect(snapshot?.title).toBe('BK Leaderboard');
    expect(snapshot?.kpis).toEqual([{ label: 'Tổng Done', value: '153', delta: '+23.4%' }]);
    expect(snapshot?.tables).toHaveLength(1);
    expect(snapshot?.tables[0].headers).toEqual(['Nhân sự', 'Done']);
    expect(snapshot?.tables[0].rows).toEqual([['Bích Phượng', '63']]);
    expect(JSON.stringify(snapshot)).not.toContain('Ignored Card');
    expect(JSON.stringify(snapshot)).not.toContain('secret');
  });

  it('does not trigger false context changes for structurally identical nested workspaceSnapshot', () => {
    const prev = {
      module: 'bk-report',
      workspaceSnapshot: {
        tab: 'revenue',
        summary: { totalRevenue: 94_530_000 },
        leaderboard: [{ displayName: 'Bích Phượng', totalRevenue: 44_310_000 }],
      },
    };
    const samePatch = {
      workspaceSnapshot: {
        tab: 'revenue',
        summary: { totalRevenue: 94_530_000 },
        leaderboard: [{ displayName: 'Bích Phượng', totalRevenue: 44_310_000 }],
      },
    };
    expect(hasMaiContextChanged(prev, samePatch)).toBe(false);
    expect(
      formatMaiContextBadge({
        module: 'bk-report',
        moduleLabel: 'Báo cáo BK',
        activeTab: 'revenue',
        periodLabel: 'Tháng 12/2026',
      })
    ).toBe('Báo cáo BK · Doanh thu · Tháng 12/2026');
  });

  it('supports BK context badge, /bk-report slash skill, live metrics pill, and BK_NAVIGATE_TAB action', async () => {
    const navListener = vi.fn();
    window.addEventListener('mos-bk:navigate', navListener);

    mockSendMessage.mockResolvedValue({
      sessionId: 'sess-bk-1',
      source: 'fallback',
      session: {
        id: 'sess-bk-1',
        staffId: 6,
        title: 'Báo cáo BK',
        scope: 'mai-global-workspace',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      message: {
        id: 'msg-bk-1',
        sessionId: 'sess-bk-1',
        role: 'assistant',
        content: '| Nhân sự | Done |\n| --- | --- |\n| Bích Phượng | 63 |',
        suggestedActions: [{ type: 'BK_NAVIGATE_TAB', label: 'Mở tab Booking', payload: { tab: 'booking' } }],
        createdAt: new Date().toISOString(),
      },
    });

    render(
      <ThemeProvider>
        <MaiAgentContextProvider user={{ id: 6, role: 'admin', displayName: 'Nguyễn Quang Khải', username: 'khai' }}>
          <BkHarness />
        </MaiAgentContextProvider>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByTestId('ask-mai-header-btn'));
    fireEvent.click(screen.getByText('Sync BK Revenue'));

    expect(await screen.findByTestId('mai-context-badge')).toHaveTextContent(
      'Đang chia sẻ: Báo cáo BK · Doanh thu · Tháng 12/2026'
    );
    await waitFor(() => {
      expect(screen.getByTestId('mai-live-metrics-pill')).toHaveTextContent('Live · 1 KPI · 1 nhân sự');
    });

    const input = screen.getByTestId('mai-composer-input');
    fireEvent.change(input, { target: { value: '/' } });
    expect(screen.getByText('/bk-report')).toBeInTheDocument();
    fireEvent.click(screen.getByText('/bk-report'));
    fireEvent.click(screen.getByTestId('mai-send-btn'));

    await waitFor(() => {
      expect(mockSendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          context: expect.objectContaining({
            module: 'bk-report',
            periodLabel: 'Tháng 12/2026',
            screenSnapshot: expect.objectContaining({
              title: 'BK Leaderboard',
            }),
          }),
        })
      );
    });

    const navBtn = await screen.findByRole('button', { name: 'Mở tab Booking' });
    fireEvent.click(navBtn);
    expect(navListener).toHaveBeenCalledTimes(1);
    window.removeEventListener('mos-bk:navigate', navListener);
  });
});
