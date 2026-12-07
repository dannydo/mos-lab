import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { calendarRoutes } from './calendar.routes.js';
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

  it('blocks non-admin POST /api/calendar/events with 403 while allowing invited RSVP', async () => {
    const app = Fastify();
    const mockRow = createMockEventRow();

    app.decorate('prisma', {
      crm: {
        crmCalendarEvent: {
          findMany: async () => [mockRow],
          findUnique: async () => mockRow,
        },
        crmCalendarAttendee: {
          update: async () => ({ ...mockRow.attendees[1], rsvpStatus: 'ACCEPTED' }),
        },
        crmStaff: {
          findUnique: async () => ({ id: 3, displayName: 'Ngọc Hân', username: 'han', role: 'cvl' }),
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

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events',
      headers: { 'x-test-role': 'cvl', 'x-test-id': '3' },
      payload: {
        title: 'Unauthorized',
        startAt: '2026-12-08T01:00:00.000Z',
        endAt: '2026-12-08T02:00:00.000Z',
        attendeeStaffIds: [3],
      },
    });
    assert.equal(createRes.statusCode, 403);

    const rsvpRes = await app.inject({
      method: 'POST',
      url: '/api/calendar/events/cal-mock-1/rsvp',
      headers: { 'x-test-role': 'cvl', 'x-test-id': '3' },
      payload: { rsvpStatus: 'ACCEPTED' },
    });
    assert.equal(rsvpRes.statusCode, 200);
    await app.close();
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
});
