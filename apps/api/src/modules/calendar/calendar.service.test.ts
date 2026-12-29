import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { calendarRoutes } from './calendar.routes.js';
import { mapPrismaCalendarEventToDto, resolveAttendeeCreateInputs } from './calendar-helpers.service.js';
import { runCalendarReminderTick } from './calendar-reminder.scheduler.js';
import { canUserViewCalendarEvent, checkCalendarConflicts, hasSpecificVnTime } from './calendar.service.js';

function createMockEventRow(overrides: Partial<SafeAny> = {}): SafeAny {
  return {
    id: 'cal-mock-1',
    title: 'Họp CV Lông',
    description: null,
    startAt: new Date('2026-12-08T00:30:00.000Z'),
    endAt: new Date('2026-12-08T01:30:00.000Z'),
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'amber',
    category: 'CVL_SESSION',
    locationType: 'MOS_VOICE_CALL',
    locationLabel: 'Phòng CV Lông',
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
    createdAt: new Date('2026-12-07T09:00:00.000Z'),
    updatedAt: new Date('2026-12-07T09:00:00.000Z'),
    attendees: [
      {
        staffId: 1,
        staffName: 'Danny Do',
        staffRole: 'super_admin',
        staffAvatar: null,
        staffEmail: 'danny@wingslashes.com',
        rsvpStatus: 'ACCEPTED',
        rsvpNote: null,
        respondedAt: new Date('2026-12-07T09:00:00.000Z'),
        isOrganizer: true,
      },
      {
        staffId: 3,
        staffName: 'Ngọc Hân',
        staffRole: 'cvl',
        staffAvatar: null,
        staffEmail: null,
        rsvpStatus: 'PENDING',
        rsvpNote: null,
        respondedAt: null,
        isOrganizer: false,
      },
    ],
    ...overrides,
  };
}

describe('calendar.service & routes security/scheduling invariants', () => {
  it('enforces strict attendee-only visibility for non-admin roles', () => {
    const eventDto: SafeAny = {
      id: 'cal-1',
      creatorStaffId: 1,
      attendees: [{ staffId: 1 }, { staffId: 3 }],
    };

    assert.equal(
      canUserViewCalendarEvent(eventDto, { id: 99, username: 'other', displayName: 'Other', role: 'cvl' as SafeAny }),
      false
    );
    assert.equal(
      canUserViewCalendarEvent(eventDto, { id: 3, username: 'han', displayName: 'Ngọc Hân', role: 'cvl' as SafeAny }),
      true
    );
    assert.equal(
      canUserViewCalendarEvent(eventDto, { id: 99, username: 'admin2', displayName: 'Admin 2', role: 'admin' }),
      true
    );
  });

  it('lets CVL create personal events, invite staff and RSVP while enforcing role and delegation limits', async (t) => {
    const app = Fastify();
    t.after(() => app.close());
    const mockRow = createMockEventRow();
    const creator = { id: 3, displayName: 'Ngọc Hân', username: 'han', role: 'cvl' };
    const guest = { id: 4, displayName: 'Lan', username: 'lan', role: 'cv' };

    app.decorate('prisma', {
      crm: {
        crmCalendarEvent: {
          create: async ({ data }: SafeAny) => createMockEventRow({ ...data, attendees: data.attendees.create }),
          findMany: async () => [mockRow],
          findUnique: async () => mockRow,
        },
        crmCalendarAttendee: {
          update: async () => ({ ...mockRow.attendees[1], rsvpStatus: 'ACCEPTED' }),
        },
        crmStaff: {
          findUnique: async () => creator,
          findMany: async () => [creator, guest],
        },
      },
    } as SafeAny);

    // Override authenticate/jwtVerify by injecting request.user in preHandler simulation
    app.addHook('onRequest', async (req) => {
      (req as SafeAny).jwtVerify = async () => {
        const roleHeader = String(req.headers['x-test-role'] || 'cvl');
        const idHeader = Number(req.headers['x-test-id'] || 3);
        req.user = { id: idHeader, username: 'testuser', displayName: 'Test User', role: roleHeader as SafeAny };
      };
    });

    await app.register(calendarRoutes, { prefix: '/api' });

    const createEvent = (role: string, payload: Record<string, unknown>) =>
      app.inject({
        method: 'POST',
        url: '/api/calendar/events',
        headers: { 'x-test-role': role, 'x-test-id': String(creator.id) },
        payload: {
          title: 'Lịch của Hân',
          startAt: '2026-12-08T01:00:00.000Z',
          endAt: '2026-12-08T02:00:00.000Z',
          ...payload,
        },
      });

    const personal = await createEvent('cvl', { category: 'PERSONAL', isPrivate: true });
    assert.equal(personal.statusCode, 201);
    const own = personal.json().event;
    assert.equal(own.creatorStaffId, creator.id);
    assert.equal(own.isPrivate, true);
    assert.equal(own.attendees.length, 1);
    assert.equal(own.attendees[0].staffId, creator.id);
    assert.equal(own.attendees[0].attendeeRole, 'HOST');

    const meeting = await createEvent('cv_plus', { attendeeStaffIds: [guest.id] });
    assert.equal(meeting.statusCode, 201);
    const invitee = meeting.json().event.attendees.find((a: { staffId: number }) => a.staffId === guest.id);
    assert.equal(invitee.attendeeRole, 'INVITED');
    assert.equal(invitee.rsvpStatus, 'PENDING');

    assert.equal((await createEvent('cvl', { onBehalfOfStaffId: guest.id })).statusCode, 403);
    assert.equal((await createEvent('cv', {})).statusCode, 403);
    assert.equal((await createEvent('cvll', {})).statusCode, 403);

    const rsvpRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events/cal-mock-1/rsvp',
      headers: { 'x-test-role': 'cvl', 'x-test-id': '3' },
      payload: { rsvpStatus: 'ACCEPTED' },
    });
    assert.equal(rsvpRes.statusCode, 200);
  });

  it('detects overlapping calendar conflicts for shared attendees', async () => {
    const mockRow = createMockEventRow();
    const fakeFastify = {
      prisma: {
        crm: {
          crmCalendarEvent: {
            findMany: async () => [mockRow],
          },
        },
      },
    } as SafeAny;

    const conflicts = await checkCalendarConflicts(fakeFastify, {
      startAt: '2026-12-08T01:00:00.000Z', // overlaps 00:30-01:30
      endAt: '2026-12-08T02:00:00.000Z',
      attendeeStaffIds: [3, 99],
    });

    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].staffId, 3);
    assert.equal(conflicts[0].conflictingTitle, 'Họp CV Lông');
  });

  it('deduplicates reminder ticks via CrmCalendarReminderLog unique constraint', async () => {
    const mockRow = createMockEventRow({
      startAt: new Date('2026-12-08T01:00:00.000Z'),
      endAt: new Date('2026-12-08T02:00:00.000Z'),
      reminderMinutesJson: [30],
    });

    const sentLogs = new Set<string>();
    const fakeFastify = {
      log: { warn: () => {} },
      prisma: {
        crm: {
          crmCalendarEvent: {
            findMany: async () => [mockRow],
          },
          crmCalendarReminderLog: {
            create: async ({ data }: SafeAny) => {
              const key = `${data.eventId}:${data.occurrenceDate}:${data.minutesBefore}`;
              if (sentLogs.has(key)) {
                throw new Error('Unique constraint failed');
              }
              sentLogs.add(key);
              return { id: 1, ...data };
            },
          },
          crmConfig: {
            findUnique: async () => null,
            upsert: async () => null,
          },
        },
      },
    } as SafeAny;

    // 30 minutes before 01:00Z is 00:30Z -> tick at 00:30:15Z triggers once
    const tickTime = new Date('2026-12-08T00:30:15.000Z');
    const firstRun = await runCalendarReminderTick(fakeFastify, tickTime);
    const secondRun = await runCalendarReminderTick(fakeFastify, tickTime);

    assert.equal(firstRun.triggeredCount, 1);
    assert.equal(secondRun.triggeredCount, 0);
  });

  it('detects specific Vietnam time slots vs all-day midnight/end-of-day tasks', () => {
    // 2026-12-08 00:00 VN = 2026-12-07T17:00:00Z
    assert.equal(hasSpecificVnTime('2026-12-07T17:00:00.000Z'), false);
    // 2026-12-08 23:59 VN = 2026-12-08T16:59:00Z
    assert.equal(hasSpecificVnTime('2026-12-08T16:59:00.000Z'), false);
    // 2026-12-08 15:00 VN = 2026-12-08T08:00:00Z
    assert.equal(hasSpecificVnTime('2026-12-08T08:00:00.000Z'), true);
  });

  it('normalizes legacy isOrganizer -> HOST, preserves AUDIENCE, sorts roles, and enriches avatars', () => {
    const mockRow = createMockEventRow({
      attendees: [
        {
          staffId: 9,
          staffName: 'Minh Anh',
          staffRole: 'cc',
          staffAvatar: null,
          rsvpStatus: 'ACCEPTED',
          isOrganizer: false,
          attendeeRole: 'AUDIENCE',
        },
        {
          staffId: 3,
          staffName: 'Ngọc Hân',
          staffRole: 'cvl',
          staffAvatar: null,
          rsvpStatus: 'PENDING',
          isOrganizer: false,
        },
        {
          staffId: 1,
          staffName: 'Danny Do',
          staffRole: 'super_admin',
          staffAvatar: null,
          rsvpStatus: 'ACCEPTED',
          isOrganizer: true,
          attendeeRole: 'INVITED', // legacy default
        },
      ],
    });

    const avatarMap = new Map<number, string | null>([
      [1, 'https://cdn.wingslashes.com/danny.jpg'],
      [3, 'https://cdn.wingslashes.com/han.jpg'],
    ]);

    const dto = mapPrismaCalendarEventToDto(mockRow, avatarMap);
    assert.deepEqual(
      dto.attendees.map((a) => [a.staffId, a.attendeeRole, a.isOrganizer, a.staffAvatar]),
      [
        [1, 'HOST', true, 'https://cdn.wingslashes.com/danny.jpg'],
        [3, 'INVITED', false, 'https://cdn.wingslashes.com/han.jpg'],
        [9, 'AUDIENCE', false, null],
      ]
    );
  });

  it('enforces HOST > INVITED > AUDIENCE deduplication precedence in resolveAttendeeCreateInputs', async () => {
    const fakeFastify = {
      prisma: {
        crm: {
          crmStaff: {
            findMany: async () => [
              {
                id: 1,
                displayName: 'Danny',
                username: 'danny',
                role: 'super_admin',
                avatarUrl: '/danny.jpg',
                email: null,
              },
              { id: 2, displayName: 'Co-Host', username: 'cohost', role: 'admin', avatarUrl: null, email: null },
              { id: 3, displayName: 'Ngọc Hân', username: 'han', role: 'cvl', avatarUrl: null, email: null },
              { id: 4, displayName: 'Khán Giả', username: 'kg', role: 'cc', avatarUrl: null, email: null },
            ],
          },
        },
      },
    } as SafeAny;

    const inputs = await resolveAttendeeCreateInputs(fakeFastify, [1, 2, 3], 1, {
      hostStaffIds: [1, 2],
      audienceStaffIds: [2, 3, 4],
    });

    assert.deepEqual(
      inputs.map((i) => ({ staffId: i.staffId, attendeeRole: i.attendeeRole, isOrganizer: i.isOrganizer })),
      [
        { staffId: 1, attendeeRole: 'HOST', isOrganizer: true },
        { staffId: 2, attendeeRole: 'HOST', isOrganizer: true },
        { staffId: 3, attendeeRole: 'INVITED', isOrganizer: false },
        { staffId: 4, attendeeRole: 'AUDIENCE', isOrganizer: false },
      ]
    );
  });

  it('excludes AUDIENCE attendees from conflict detection while checking HOST and INVITED', async () => {
    const mockRow = createMockEventRow({
      attendees: [
        {
          staffId: 1,
          staffName: 'Danny Do',
          staffRole: 'super_admin',
          rsvpStatus: 'ACCEPTED',
          isOrganizer: true,
          attendeeRole: 'HOST',
        },
        {
          staffId: 3,
          staffName: 'Ngọc Hân',
          staffRole: 'cvl',
          rsvpStatus: 'ACCEPTED',
          isOrganizer: false,
          attendeeRole: 'AUDIENCE',
        },
      ],
    });
    const fakeFastify = {
      prisma: {
        crm: {
          crmCalendarEvent: {
            findMany: async () => [mockRow],
          },
        },
      },
    } as SafeAny;

    const conflicts = await checkCalendarConflicts(fakeFastify, {
      startAt: '2026-12-08T01:00:00.000Z',
      endAt: '2026-12-08T02:00:00.000Z',
      hostStaffIds: [1],
      attendeeStaffIds: [3],
    });

    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].staffId, 1);
  });
});
