import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MosCalendarEventDto } from '../types/mos-calendar.js';
import {
  buildCalendarIcsContent,
  buildGoogleCalendarAddUrl,
  expandCalendarOccurrences,
  isCalendarHttpUrl,
  resolvePhysicalLocationMapUrl,
} from './calendar-export.js';

function makeBaseEvent(overrides: Partial<MosCalendarEventDto> = {}): MosCalendarEventDto {
  return {
    id: 'cal_test_1',
    title: 'Họp CV Lông',
    description: 'Trao đổi quy trình & chất lượng dịch vụ',
    startAt: '2026-12-08T00:30:00.000Z', // 07:30 VN (UTC+7) Tuesday
    endAt: '2026-12-08T01:30:00.000Z', // 08:30 VN
    allDay: false,
    timezone: 'Asia/Ho_Chi_Minh',
    color: 'amber',
    category: 'CVL_SESSION',
    locationType: 'MOS_VOICE_CALL',
    locationLabel: 'Phòng họp CV Lông',
    meetingUrl: null,
    conversationId: 'space-cvl',
    conversationName: 'CV Lông',
    sourceMessageId: 'msg-1',
    chatMessageId: 'msg-2',
    isPrivate: false,
    status: 'CONFIRMED',
    recurrenceFreq: 'NONE',
    recurrenceInterval: 1,
    recurrenceByDay: null,
    recurrenceUntil: null,
    recurrenceParentId: null,
    recurrenceExceptionDate: null,
    reminderMinutes: [30, 10],
    sendEmailInvite: false,
    sequence: 0,
    creatorStaffId: 1,
    creatorName: 'Danny Do',
    createdAt: '2026-12-07T11:00:00.000Z',
    updatedAt: '2026-12-07T11:00:00.000Z',
    attendees: [
      {
        staffId: 1,
        staffName: 'Danny Do',
        staffRole: 'super_admin',
        staffEmail: 'danny@wingslashes.com',
        rsvpStatus: 'ACCEPTED',
        isOrganizer: true,
      },
      {
        staffId: 2,
        staffName: 'Nguyễn Quang Khải',
        staffRole: 'admin',
        staffEmail: 'khai@wingslashes.com',
        rsvpStatus: 'PENDING',
        isOrganizer: false,
      },
    ],
    rsvpSummary: { total: 2, accepted: 1, maybe: 0, declined: 0, pending: 1 },
    ...overrides,
  };
}

describe('calendar-export utilities', () => {
  it('builds a valid Google Calendar deep-link URL with Asia/Ho_Chi_Minh timezone', () => {
    const url = buildGoogleCalendarAddUrl(makeBaseEvent());
    assert.ok(url.startsWith('https://calendar.google.com/calendar/render?'));
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('action'), 'TEMPLATE');
    assert.equal(parsed.searchParams.get('text'), 'Họp CV Lông');
    assert.equal(parsed.searchParams.get('ctz'), 'Asia/Ho_Chi_Minh');
    assert.equal(parsed.searchParams.get('dates'), '20261208T003000Z/20261208T013000Z');
  });

  it('builds RFC 5545 ICS content with VTIMEZONE, ATTENDEE, and VALARM', () => {
    const ics = buildCalendarIcsContent(makeBaseEvent({ recurrenceFreq: 'WEEKLY', recurrenceByDay: 'TU' }), {
      method: 'REQUEST',
    });
    assert.ok(ics.includes('BEGIN:VCALENDAR'));
    assert.ok(ics.includes('METHOD:REQUEST'));
    assert.ok(ics.includes('TZID:Asia/Ho_Chi_Minh'));
    assert.ok(ics.includes('DTSTART;TZID=Asia/Ho_Chi_Minh:20261208T073000'));
    assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=TU'));
    assert.ok(ics.includes('TRIGGER:-PT30M'));
    assert.ok(ics.includes('TRIGGER:-PT10M'));
    assert.ok(ics.includes('ATTENDEE;CN=Nguyễn Quang Khải;PARTSTAT=NEEDS-ACTION'));
    assert.ok(ics.includes('END:VCALENDAR'));
  });

  it('expands WEEKLY recurring events across multiple weeks and skips cancelled exceptions', () => {
    const master = makeBaseEvent({
      recurrenceFreq: 'WEEKLY',
      recurrenceByDay: 'TU',
    });
    const exceptions = new Map<string, MosCalendarEventDto>([
      [
        'cal_test_1:2026-12-15',
        makeBaseEvent({
          id: 'cal_exc_1',
          recurrenceParentId: 'cal_test_1',
          recurrenceExceptionDate: '2026-12-15',
          status: 'CANCELLED',
        }),
      ],
    ]);

    const occs = expandCalendarOccurrences(master, '2026-12-07T00:00:00.000Z', '2026-12-25T23:59:59.000Z', exceptions);
    assert.deepEqual(
      occs.map((o) => o.occurrenceDate),
      ['2026-12-08', '2026-12-22']
    );
  });

  it('expands DAILY and MONTHLY recurring events accurately', () => {
    const daily = makeBaseEvent({
      recurrenceFreq: 'DAILY',
      recurrenceInterval: 2,
    });
    const dailyOccs = expandCalendarOccurrences(daily, '2026-12-08T00:00:00.000Z', '2026-12-13T23:59:59.000Z');
    assert.deepEqual(
      dailyOccs.map((o) => o.occurrenceDate),
      ['2026-12-08', '2026-12-10', '2026-12-12']
    );

    const monthly = makeBaseEvent({
      recurrenceFreq: 'MONTHLY',
    });
    const monthlyOccs = expandCalendarOccurrences(monthly, '2026-12-01T00:00:00.000Z', '2027-02-28T23:59:59.000Z');
    assert.deepEqual(
      monthlyOccs.map((o) => o.occurrenceDate),
      ['2026-12-08', '2027-01-08', '2027-02-08']
    );
  });

  it('resolves physical location Google Maps URLs and labels Bản đồ in Google Calendar & ICS exports', () => {
    const gmapsShort = 'https://maps.app.goo.gl/F43rxDoWZ6F9pZo99';
    assert.equal(isCalendarHttpUrl(gmapsShort), true);
    assert.equal(isCalendarHttpUrl('Highlands Coffee, Q1'), false);

    assert.equal(resolvePhysicalLocationMapUrl('Highlands Coffee', gmapsShort), gmapsShort);
    assert.equal(resolvePhysicalLocationMapUrl(gmapsShort, null), gmapsShort);
    assert.equal(
      resolvePhysicalLocationMapUrl('123 Đề Thám, Q1', null),
      'https://www.google.com/maps/search/?api=1&query=123%20%C4%90%E1%BB%81%20Th%C3%A1m%2C%20Q1'
    );
    assert.equal(resolvePhysicalLocationMapUrl(null, null), null);

    const physicalEvent = makeBaseEvent({
      locationType: 'PHYSICAL_LOCATION',
      locationLabel: 'Highlands Coffee Q1',
      meetingUrl: gmapsShort,
    });
    const gcalUrl = new URL(buildGoogleCalendarAddUrl(physicalEvent));
    assert.equal(gcalUrl.searchParams.get('location'), 'Highlands Coffee Q1');
    assert.ok(gcalUrl.searchParams.get('details')?.includes(`Bản đồ: ${gmapsShort}`));

    const ics = buildCalendarIcsContent(physicalEvent);
    assert.ok(ics.includes('LOCATION:Highlands Coffee Q1'));
    assert.ok(ics.replace(/\r\n /g, '').includes(`Bản đồ: ${gmapsShort}`));
  });

  it('includes external guests and TENTATIVE status for PROPOSED events in ICS & occurrence expansion', () => {
    const proposedEvent = makeBaseEvent({
      status: 'PROPOSED',
      approvalStatus: 'PENDING',
      externalGuests: [{ name: 'Đối tác A', email: 'partner-a@example.com', organization: 'Partner Co' }],
    });
    const ics = buildCalendarIcsContent(proposedEvent, { method: 'REQUEST' });
    const unfolded = ics.replace(/\r\n /g, '');
    assert.ok(unfolded.includes('STATUS:TENTATIVE'));
    assert.ok(
      unfolded.includes(
        'ATTENDEE;CN=Đối tác A (Partner Co);PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:partner-a@example.com'
      )
    );

    const occs = expandCalendarOccurrences(proposedEvent, '2026-12-07T00:00:00.000Z', '2026-12-10T00:00:00.000Z');
    assert.equal(occs.length, 1);
    assert.equal(occs[0].status, 'PROPOSED');
  });
});
