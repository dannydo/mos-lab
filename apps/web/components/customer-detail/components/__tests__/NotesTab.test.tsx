import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NotesTab } from '../NotesTab';
import { buildProcessedTimelineGroups } from '../timeline-view/timeline-view-utils';
import { buildNotesByBookingMap } from '../bookings-tab/bookingsTabHelpers';

describe('MOS-BUG-275: NotesTab and timeline/booking note deduplication', () => {
  it('renders call_log, booking_note, and user_note items while restricting pin buttons to user_note', () => {
    const onPinToggle = vi.fn(async () => {});
    const notes = [
      {
        id: 30031634,
        source: 'call_log',
        callType: 'OUTBOUND',
        note: 'chị đang bận ùi nha',
        dateCreated: '2026-11-22T02:27:15.000Z',
        staffName: 'Booker D',
        isSticky: false,
      },
      {
        id: 40338865,
        source: 'booking_note',
        orderId: 338865,
        note: '4/11 4h gọi kbm',
        dateCreated: '2026-11-04T17:00:00.000+07:00',
        staffName: 'Booker B',
        isSticky: false,
      },
      {
        id: 696680,
        source: 'user_note',
        noteFieldKey: 'note',
        note: '23d kbm',
        dateCreated: '2026-08-01T09:36:48.000Z',
        staffName: 'Telesales A',
        isSticky: false,
      },
    ];

    render(<NotesTab notes={notes} themeMode="light" onPinToggle={onPinToggle} />);

    expect(screen.getByText('Cuộc gọi đi')).toBeInTheDocument();
    expect(screen.getByText('chị đang bận ùi nha')).toBeInTheDocument();
    expect(screen.getByText('Ghi chú đặt lịch')).toBeInTheDocument();
    expect(screen.getByText('4/11 4h gọi kbm')).toBeInTheDocument();
    expect(screen.getByText('23d kbm')).toBeInTheDocument();

    // Only user_note item should expose the pin button
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
  });

  it('does not duplicate call_log or booking_note entries in TimelineViewTab or BookingCard attachment map', () => {
    const bookings = [
      {
        id: 338865,
        bookingDate: '2026-11-04T17:00:00.000+07:00',
        bookingNote: '4/11 4h gọi kbm',
        orderState: 'New',
        bookerName: 'Booker B',
      },
    ];
    const calls = [
      {
        id: 31634,
        callType: 'OUTBOUND',
        note: 'chị đang bận ùi nha',
        createdAt: '2026-11-22T02:27:15.000Z',
        staffName: 'Booker D',
      },
    ];
    const notes = [
      {
        id: 30031634,
        source: 'call_log',
        noteFieldKey: 'call_note',
        note: 'chị đang bận ùi nha',
        dateCreated: '2026-11-22T02:27:15.000Z',
        staffName: 'Booker D',
      },
      {
        id: 40338865,
        source: 'booking_note',
        orderId: 338865,
        noteFieldKey: 'booking_note',
        note: '4/11 4h gọi kbm',
        dateCreated: '2026-11-04T17:00:00.000+07:00',
        staffName: 'Booker B',
      },
      {
        id: 696680,
        source: 'user_note',
        noteFieldKey: 'note',
        note: '23d kbm',
        dateCreated: '2026-08-01T09:36:48.000Z',
        staffName: 'Telesales A',
      },
    ];

    const timeline = buildProcessedTimelineGroups({
      bookings,
      notes,
      calls,
      activeSegment: 'all',
    });
    const allTimelineNotes = timeline.processedGroups.flatMap((g) => g.notes);
    expect(allTimelineNotes).toHaveLength(3);

    const attachedMap = buildNotesByBookingMap(notes, bookings);
    expect(attachedMap.get('338865') || []).toHaveLength(0);
  });
});
