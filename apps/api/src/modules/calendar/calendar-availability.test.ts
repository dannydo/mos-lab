import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fromVnDateParts, toVnDateParts, type SafeAny } from '@mos-lab/shared';
import { checkCalendarConflictsAndAvailability, computeSuggestedFreeSlots } from './calendar-availability.service.js';

function createMockEventRow(overrides: Partial<SafeAny> = {}): SafeAny {
  return {
    id: 'cal-avail-1',
    title: 'Cuộc họp mật',
    description: null,
    startAt: fromVnDateParts(2026, 12, 10, 9, 0, 0),
    endAt: fromVnDateParts(2026, 12, 10, 11, 0, 0),
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'amber',
    category: 'MEETING',
    locationType: 'NONE',
    locationLabel: null,
    meetingUrl: null,
    conversationId: null,
    conversationName: null,
    sourceMessageId: null,
    chatMessageId: null,
    isPrivate: false,
    status: 'CONFIRMED',
    recurrenceFreq: 'NONE',
    recurrenceInterval: 1,
    recurrenceByDay: null,
    recurrenceUntil: null,
    recurrenceParentId: null,
    recurrenceExceptionDate: null,
    reminderMinutesJson: [30, 10],
    sendEmailInvite: false,
    sequence: 0,
    creatorStaffId: 1,
    creatorName: 'Danny Do',
    createdAt: new Date('2026-12-08T00:00:00.000Z'),
    updatedAt: new Date('2026-12-08T00:00:00.000Z'),
    attendees: [
      {
        staffId: 1,
        staffName: 'Danny Do',
        staffRole: 'super_admin',
        rsvpStatus: 'ACCEPTED',
        isOrganizer: true,
        attendeeRole: 'HOST',
      },
    ],
    ...overrides,
  };
}

describe('calendar-availability.service', () => {
  it('masks private conflicting event titles for non-participant non-super_admin viewers', async () => {
    const privateRow = createMockEventRow({ isPrivate: true, title: 'Đàm phán hợp đồng VIP' });
    const fakeFastify = {
      prisma: {
        crm: {
          crmCalendarEvent: { findMany: async () => [privateRow] },
          crmStaff: { findMany: async () => [{ id: 1, displayName: 'Danny Do' }] },
        },
      },
    } as SafeAny;

    const reqBody = {
      startAt: fromVnDateParts(2026, 12, 10, 9, 30, 0).toISOString(),
      endAt: fromVnDateParts(2026, 12, 10, 10, 30, 0).toISOString(),
      attendeeStaffIds: [1],
    };

    const outsideAdmin = await checkCalendarConflictsAndAvailability(fakeFastify, reqBody, { id: 2, role: 'admin' });
    assert.equal(outsideAdmin.conflicts.length, 1);
    assert.equal(outsideAdmin.conflicts[0]!.conflictingTitle, 'Bận (lịch riêng tư)');
    assert.equal(outsideAdmin.conflicts[0]!.conflictingEventId, '');
    assert.equal(outsideAdmin.conflicts[0]!.isPrivateMasked, true);
    assert.equal(outsideAdmin.attendeeAvailability?.[0]?.busyBlocks[0]?.title, 'Bận (lịch riêng tư)');

    const superAdminView = await checkCalendarConflictsAndAvailability(fakeFastify, reqBody, {
      id: 99,
      role: 'super_admin',
    });
    assert.equal(superAdminView.conflicts[0]!.conflictingTitle, 'Đàm phán hợp đồng VIP');
    assert.equal(superAdminView.conflicts[0]!.isPrivateMasked, false);

    const participantView = await checkCalendarConflictsAndAvailability(fakeFastify, reqBody, { id: 1, role: 'admin' });
    assert.equal(participantView.conflicts[0]!.conflictingTitle, 'Đàm phán hợp đồng VIP');
    assert.equal(participantView.conflicts[0]!.isPrivateMasked, false);
  });

  it('keeps all-day events non-blocking for both target check and stored events', async () => {
    const allDayRow = createMockEventRow({
      allDay: true,
      startAt: fromVnDateParts(2026, 12, 10, 0, 0, 0),
      endAt: fromVnDateParts(2026, 12, 10, 23, 59, 0),
    });
    const fakeFastify = {
      prisma: {
        crm: {
          crmCalendarEvent: { findMany: async () => [allDayRow] },
          crmStaff: { findMany: async () => [{ id: 1, displayName: 'Danny Do' }] },
        },
      },
    } as SafeAny;

    const timedAgainstAllDay = await checkCalendarConflictsAndAvailability(fakeFastify, {
      startAt: fromVnDateParts(2026, 12, 10, 10, 0, 0).toISOString(),
      endAt: fromVnDateParts(2026, 12, 10, 11, 0, 0).toISOString(),
      attendeeStaffIds: [1],
    });
    assert.equal(timedAgainstAllDay.conflicts.length, 0);
    assert.equal(timedAgainstAllDay.attendeeAvailability?.[0]?.status, 'FREE');

    const allDayRequest = await checkCalendarConflictsAndAvailability(fakeFastify, {
      startAt: fromVnDateParts(2026, 12, 10, 0, 0, 0).toISOString(),
      endAt: fromVnDateParts(2026, 12, 10, 23, 59, 0).toISOString(),
      allDay: true,
      attendeeStaffIds: [1],
    });
    assert.equal(allDayRequest.conflicts.length, 0);
    assert.equal(allDayRequest.suggestedSlots?.length, 0);
  });

  it('treats PENDING and MAYBE as Busy while excluding DECLINED and AUDIENCE', async () => {
    const row = createMockEventRow({
      attendees: [
        { staffId: 1, staffName: 'Pending User', staffRole: 'admin', rsvpStatus: 'PENDING', attendeeRole: 'INVITED' },
        { staffId: 2, staffName: 'Maybe User', staffRole: 'admin', rsvpStatus: 'MAYBE', attendeeRole: 'INVITED' },
        { staffId: 3, staffName: 'Declined User', staffRole: 'admin', rsvpStatus: 'DECLINED', attendeeRole: 'INVITED' },
        { staffId: 4, staffName: 'Audience User', staffRole: 'cc', rsvpStatus: 'ACCEPTED', attendeeRole: 'AUDIENCE' },
      ],
    });
    const fakeFastify = {
      prisma: {
        crm: {
          crmCalendarEvent: { findMany: async () => [row] },
          crmStaff: {
            findMany: async () => [
              { id: 1, displayName: 'Pending User' },
              { id: 2, displayName: 'Maybe User' },
              { id: 3, displayName: 'Declined User' },
              { id: 4, displayName: 'Audience User' },
            ],
          },
        },
      },
    } as SafeAny;

    const res = await checkCalendarConflictsAndAvailability(fakeFastify, {
      startAt: fromVnDateParts(2026, 12, 10, 9, 30, 0).toISOString(),
      endAt: fromVnDateParts(2026, 12, 10, 10, 30, 0).toISOString(),
      attendeeStaffIds: [1, 2, 3, 4],
    });

    assert.deepEqual(
      res.conflicts.map((c) => c.staffId),
      [1, 2]
    );
    assert.deepEqual(
      res.attendeeAvailability?.map((a) => [a.staffId, a.status]),
      [
        [1, 'BUSY'],
        [2, 'BUSY'],
        [3, 'FREE'],
        [4, 'FREE'],
      ]
    );
  });

  it('computes nearest free time slots skipping full-day busy block (01:15-20:45)', () => {
    const slots = computeSuggestedFreeSlots({
      requestedStartAt: fromVnDateParts(2026, 12, 10, 10, 0, 0).toISOString(),
      requestedEndAt: fromVnDateParts(2026, 12, 10, 11, 0, 0).toISOString(),
      busyIntervals: [
        {
          startAt: fromVnDateParts(2026, 12, 10, 1, 15, 0).toISOString(),
          endAt: fromVnDateParts(2026, 12, 10, 20, 45, 0).toISOString(),
        },
      ],
      maxSlots: 3,
    });

    assert.equal(slots.length, 3);
    const firstParts = toVnDateParts(slots[0]!.startAt);
    assert.equal(firstParts.ymd, '2026-12-11');
    assert.equal(firstParts.hour, 8);
    assert.equal(firstParts.minute, 0);
    assert.equal(slots[0]!.isSameDay, false);
  });
});
