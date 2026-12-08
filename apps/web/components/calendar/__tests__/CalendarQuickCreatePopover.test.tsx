import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { App as AntdApp } from 'antd';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { fromVnDateParts } from '@mos-lab/shared';
import { CalendarQuickCreatePopover } from '../CalendarQuickCreatePopover';

const { mockCheckConflicts, mockCreateEvent } = vi.hoisted(() => ({
  mockCheckConflicts: vi.fn(),
  mockCreateEvent: vi.fn(),
}));

vi.mock('../../../lib/api-client', () => ({
  apiClient: {
    calendar: {
      checkConflicts: (...args: unknown[]) => mockCheckConflicts(...args),
      createEvent: (...args: unknown[]) => mockCreateEvent(...args),
      parseMessage: vi.fn(),
    },
  },
}));

describe('CalendarQuickCreatePopover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 780, configurable: true });
    mockCreateEvent.mockResolvedValue({
      success: true,
      event: {
        id: 'cal-created-1',
        title: 'Họp gấp',
        attendees: [],
      },
    });
  });

  it('clamps floating card inside viewport height with scrollable body and visible footer CTA when anchor is near bottom', async () => {
    mockCheckConflicts.mockResolvedValue({
      success: true,
      conflicts: [],
      attendeeAvailability: [
        { staffId: 1, staffName: 'Danny Do', status: 'FREE', conflictingCount: 0, busyBlocks: [] },
      ],
      suggestedSlots: [],
    });

    render(
      <AntdApp>
        <CalendarQuickCreatePopover
          open
          initialStartIso={fromVnDateParts(2026, 12, 10, 20, 30, 0).toISOString()}
          initialEndIso={fromVnDateParts(2026, 12, 10, 21, 30, 0).toISOString()}
          anchorRect={{ top: 730, left: 320, right: 500, bottom: 770, width: 180, height: 40 }}
          staffDirectory={[{ id: 1, displayName: 'Danny Do', username: 'danny', role: 'super_admin' }]}
          conversations={[]}
          currentStaffId={1}
          onClose={vi.fn()}
          onOpenFullModal={vi.fn()}
          onSaved={vi.fn()}
        />
      </AntdApp>
    );

    const dialog = screen.getByTestId('calendar-quick-create-popover');
    expect(dialog.className).toContain('max-h-[calc(100vh-24px)]');
    expect(dialog.className).toContain('flex-col');
    expect(Number.parseFloat(dialog.style.top || '0')).toBeLessThanOrEqual(780 - 470 - 12);
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument();
  });

  it('warns immediately on conflict, applies suggested free slot in 1 click, and requires confirmation to override', async () => {
    const busyStart = fromVnDateParts(2026, 12, 10, 10, 0, 0).toISOString();
    const busyEnd = fromVnDateParts(2026, 12, 10, 11, 0, 0).toISOString();
    const freeStart = fromVnDateParts(2026, 12, 11, 8, 0, 0).toISOString();
    const freeEnd = fromVnDateParts(2026, 12, 11, 9, 0, 0).toISOString();

    mockCheckConflicts.mockImplementation(async (payload: { startAt: string }) => {
      if (payload.startAt === freeStart) {
        return {
          success: true,
          conflicts: [],
          attendeeAvailability: [
            { staffId: 1, staffName: 'Danny Do', status: 'FREE', conflictingCount: 0, busyBlocks: [] },
          ],
          suggestedSlots: [],
        };
      }
      return {
        success: true,
        conflicts: [
          {
            staffId: 1,
            staffName: 'Danny Do',
            conflictingEventId: 'cal-1',
            conflictingTitle: 'x',
            startAt: fromVnDateParts(2026, 12, 10, 1, 15, 0).toISOString(),
            endAt: fromVnDateParts(2026, 12, 10, 20, 45, 0).toISOString(),
          },
        ],
        attendeeAvailability: [
          {
            staffId: 1,
            staffName: 'Danny Do',
            status: 'BUSY',
            conflictingCount: 1,
            busyBlocks: [
              {
                startAt: fromVnDateParts(2026, 12, 10, 1, 15, 0).toISOString(),
                endAt: fromVnDateParts(2026, 12, 10, 20, 45, 0).toISOString(),
                title: 'x',
                conflictingEventId: 'cal-1',
                isConflicting: true,
              },
            ],
          },
        ],
        suggestedSlots: [{ startAt: freeStart, endAt: freeEnd, label: 'T6 11/12 · 08:00–09:00', isSameDay: false }],
      };
    });

    render(
      <AntdApp>
        <CalendarQuickCreatePopover
          open
          initialStartIso={busyStart}
          initialEndIso={busyEnd}
          staffDirectory={[{ id: 1, displayName: 'Danny Do', username: 'danny', role: 'super_admin' }]}
          conversations={[]}
          currentStaffId={1}
          onClose={vi.fn()}
          onOpenFullModal={vi.fn()}
          onSaved={vi.fn()}
        />
      </AntdApp>
    );

    await waitFor(() => {
      expect(screen.getByTestId('availability-badge-1')).toHaveTextContent('Danny Do·Bận (1)');
    });
    expect(screen.getByText('Trùng lịch ngay lúc này (1):')).toBeInTheDocument();

    // Attempt save -> opens confirmation dialog instead of saving blindly
    fireEvent.change(screen.getByPlaceholderText('Thêm tiêu đề'), { target: { value: 'Họp gấp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn tạo lịch trùng (1)' }));

    await waitFor(() => {
      expect(screen.getAllByText('Xác nhận tạo/cập nhật lịch trùng (1)').length).toBeGreaterThan(0);
    });
    expect(mockCreateEvent).not.toHaveBeenCalled();

    // 1-click jump to suggested free slot inside confirm dialog clears conflict
    fireEvent.click(screen.getByRole('button', { name: /Chuyển nhanh sang giờ trống: T6 11\/12 · 08:00–09:00/ }));

    await waitFor(() => {
      expect(screen.getByTestId('availability-badge-1')).toHaveTextContent('Danny Do·Rảnh');
    });

    // Save now succeeds cleanly without conflict confirm dialog
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => {
      expect(mockCreateEvent).toHaveBeenCalledTimes(1);
    });
  });
});
