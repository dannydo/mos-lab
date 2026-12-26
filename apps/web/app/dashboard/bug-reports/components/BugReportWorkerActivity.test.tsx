import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BugReportSummary, RequestClassifierWorkerHealth } from '@mos-lab/shared';
import { InboxWorkerLiveBar } from './BugReportWorkerActivity';

afterEach(() => {
  cleanup();
});

describe('InboxWorkerLiveBar', () => {
  const mockOnOpen = vi.fn();
  const mockOnRefresh = vi.fn();

  const sampleReports = [
    {
      id: 5,
      requestType: 'BUG',
      title: 'Bug số 5 cần sửa',
      description: 'Mô tả bug 5',
      status: 'IN_PROGRESS',
      priority: 'P2',
      reporter: { id: 1, displayName: 'Danny', role: 'ADMIN', avatarUrl: null },
      createdAt: '2026-09-20T00:00:00.000Z',
      updatedAt: '2026-09-20T00:00:00.000Z',
      clarification: { status: 'READY', summary: null, clarifiedAt: null },
      agentProgress: { stage: 'IMPLEMENTING', note: null, updatedAt: '2026-09-20T00:00:00.000Z' },
    },
  ] as unknown as BugReportSummary[];

  it('renders both Zorin AG and Mac AG workers with 2-slot pills', () => {
    const healthWithDualWorkers = {
      state: 'ONLINE',
      lastHeartbeatAt: '2026-09-21T03:00:00.000Z',
      workers: {
        agWin: {
          id: 'AG_WIN',
          name: 'Zorin AG',
          isOnline: true,
          lastSeenAt: '2026-09-21T03:00:00.000Z',
          activeCodingCount: 1,
          maxCodingSlots: 2,
          activeTask: {
            ticketId: 5,
            ticketKey: 'MOS-BUG-5',
            phase: 'DEPLOYING',
            startedAt: '2026-09-21T02:50:00.000Z',
            lastProgressAt: '2026-09-21T02:59:00.000Z',
          },
        },
        agMac: {
          id: 'AG_MAC',
          name: 'Mac AG',
          isOnline: false,
          lastSeenAt: null,
          activeCodingCount: 0,
          maxCodingSlots: 2,
          activeTask: null,
        },
        ag: {
          id: 'AG',
          name: 'Antigravity (AG)',
          isOnline: true,
          lastSeenAt: '2026-09-21T03:00:00.000Z',
          activeCodingCount: 1,
          maxCodingSlots: 4,
          activeTask: null,
        },
        codex: {
          id: 'IDE',
          name: 'Codex IDE',
          isOnline: false,
          lastSeenAt: null,
          activeTask: null,
        },
      },
    } as unknown as RequestClassifierWorkerHealth;

    render(
      <InboxWorkerLiveBar
        reports={sampleReports}
        onOpen={mockOnOpen}
        liveWorker={null}
        health={healthWithDualWorkers}
        loading={false}
        error={null}
        onRefresh={mockOnRefresh}
      />
    );

    // Dual-AG short worker names & slots
    expect(screen.getByText('Zorin AG')).toBeDefined();
    expect(screen.getByText('Mac AG')).toBeDefined();
    expect(screen.queryByText('Codex')).toBeNull();
    expect(screen.getByText('1/2 slot')).toBeDefined();
    expect(screen.getByText('0/2 slot')).toBeDefined();

    // Online and Offline status badges
    expect(screen.getByText('Online')).toBeDefined();
    expect(screen.getByText('Offline')).toBeDefined();

    // Active ticket MOS-BUG-5 is rendered and clickable
    const ticketButton = screen.getByText('MOS-BUG-5');
    expect(ticketButton).toBeDefined();
    fireEvent.click(ticketButton);
    expect(mockOnOpen).toHaveBeenCalledWith(5);
  });

  it('renders idle ready states when both Zorin AG and Mac AG are online', () => {
    const healthIdleOnline = {
      state: 'ONLINE',
      lastHeartbeatAt: '2026-09-21T03:00:00.000Z',
      workers: {
        agWin: {
          id: 'AG_WIN',
          name: 'Zorin AG',
          isOnline: true,
          lastSeenAt: '2026-09-21T03:00:00.000Z',
          activeCodingCount: 0,
          maxCodingSlots: 2,
          activeTask: null,
        },
        agMac: {
          id: 'AG_MAC',
          name: 'Mac AG',
          isOnline: true,
          lastSeenAt: '2026-09-21T03:00:00.000Z',
          activeCodingCount: 0,
          maxCodingSlots: 2,
          activeTask: null,
        },
        ag: {
          id: 'AG',
          name: 'Antigravity (AG)',
          isOnline: true,
          lastSeenAt: '2026-09-21T03:00:00.000Z',
          activeTask: null,
        },
        codex: {
          id: 'IDE',
          name: 'Codex IDE',
          isOnline: false,
          lastSeenAt: null,
          activeTask: null,
        },
      },
    } as unknown as RequestClassifierWorkerHealth;

    render(
      <InboxWorkerLiveBar
        reports={sampleReports}
        onOpen={mockOnOpen}
        liveWorker={null}
        health={healthIdleOnline}
        loading={false}
        error={null}
        onRefresh={mockOnRefresh}
      />
    );

    const onlineElements = screen.getAllByText('Online');
    expect(onlineElements).toHaveLength(2);
  });

  it('handles refresh button clicks and displays errors', () => {
    render(
      <InboxWorkerLiveBar
        reports={[]}
        onOpen={mockOnOpen}
        liveWorker={null}
        health={null}
        loading={false}
        error="Network timeout"
        onRefresh={mockOnRefresh}
      />
    );

    const refreshBtn = screen.getByRole('button');
    fireEvent.click(refreshBtn);
    expect(mockOnRefresh).toHaveBeenCalledTimes(1);
  });
});

it('keeps all four switches independent of the node heartbeat and limits controls to managers', () => {
  const toggle = vi.fn();
  const controls: NonNullable<Parameters<typeof InboxWorkerLiveBar>[0]['controls']> = {
    workers: [
      { id: 'CODEX_MAC', enabled: true, ready: true, lastSeenAt: null },
      { id: 'AG_MAC', enabled: true, ready: false, lastSeenAt: null },
      { id: 'CODEX_ZORIN', enabled: false, ready: true, lastSeenAt: null },
      { id: 'AG_ZORIN', enabled: false, ready: false, lastSeenAt: null },
    ],
    pending: null,
    error: '',
    toggle,
    refresh: vi.fn(),
  };
  const props = {
    controls,
    reports: [],
    onOpen: vi.fn(),
    liveWorker: null,
    health: null,
    loading: false,
    error: null,
    onRefresh: vi.fn(),
  };
  const view = render(<InboxWorkerLiveBar {...props} canManage />);
  expect(screen.getAllByRole('switch')).toHaveLength(4);
  expect(screen.getAllByText('Online')).toHaveLength(1);
  expect(screen.getAllByText('Offline')).toHaveLength(1);
  expect(screen.getAllByText('Đã tắt')).toHaveLength(2);
  fireEvent.click(screen.getByRole('switch', { name: 'Codex Zorin' }));
  expect(toggle).toHaveBeenCalledWith('CODEX_ZORIN', true);
  fireEvent.click(screen.getByRole('switch', { name: 'Antigravity Mac' }));
  expect(toggle).toHaveBeenCalledWith('AG_MAC', false);
  view.rerender(<InboxWorkerLiveBar {...props} canManage={false} />);
  expect(screen.queryAllByRole('switch')).toHaveLength(0);
});
