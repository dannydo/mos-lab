import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toVnDateParts, type MosChatStaffMember } from '@mos-lab/shared';
import { parseVietnameseCalendarMessage } from './calendar-parser.service.js';

const MOCK_STAFF: MosChatStaffMember[] = [
  { id: 1, displayName: 'Danny Do', username: 'dannydo', role: 'super_admin' },
  { id: 2, displayName: 'Nguyễn Quang Khải', username: 'khai', role: 'admin' },
  { id: 3, displayName: 'Ngọc Hân', username: 'ngochan', role: 'cvl' },
  { id: 4, displayName: 'Linh Chi', username: 'linhchi', role: 'cc' },
];

describe('parseVietnameseCalendarMessage', () => {
  it('parses Khải sample message in CVL group accurately (title, next Tuesday 07:30-08:30, attendees)', () => {
    // Monday 2026-12-07 16:27 VN (09:27Z)
    const refIso = '2026-12-07T09:27:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: 'Dạ @Danny Do em với chị Hân đăng ký họp CV Lông\n🕐: Thứ 3 07:30 sáng',
      referenceDateIso: refIso,
      senderStaffId: 2,
      conversationMemberIds: [1, 2, 3],
      staffDirectory: MOCK_STAFF,
    });

    assert.equal(result.confidence, 'HIGH');
    assert.ok(result.title.toLowerCase().includes('họp cv lông'));

    const startParts = toVnDateParts(result.startAt);
    const endParts = toVnDateParts(result.endAt);
    assert.equal(startParts.ymd, '2026-12-08'); // Next day is Tuesday 08/12/2026
    assert.equal(startParts.hour, 7);
    assert.equal(startParts.minute, 30);
    assert.equal(endParts.hour, 8);
    assert.equal(endParts.minute, 30);

    assert.ok(result.suggestedAttendeeStaffIds.includes(1)); // @Danny Do
    assert.ok(result.suggestedAttendeeStaffIds.includes(2)); // Sender Khải
    assert.ok(result.suggestedAttendeeStaffIds.includes(3)); // chị Hân
  });

  it('parses "ngày mai 14h-15h30" with explicit time range', () => {
    const refIso = '2026-12-07T09:00:00.000Z'; // 16:00 VN Dec 7
    const result = parseVietnameseCalendarMessage({
      text: 'Ngày mai 14h-15h30 họp review KPI cùng Linh Chi',
      referenceDateIso: refIso,
      senderStaffId: 1,
      staffDirectory: MOCK_STAFF,
    });

    const startParts = toVnDateParts(result.startAt);
    const endParts = toVnDateParts(result.endAt);
    assert.equal(startParts.ymd, '2026-12-08');
    assert.equal(startParts.hour, 14);
    assert.equal(startParts.minute, 0);
    assert.equal(endParts.hour, 15);
    assert.equal(endParts.minute, 30);
    assert.equal(result.confidence, 'HIGH');
  });

  it('parses explicit dd/mm and evening period ("20/12 7h tối")', () => {
    const refIso = '2026-12-07T03:00:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: 'Họp tổng kết tháng vào 20/12 lúc 7h tối',
      referenceDateIso: refIso,
      senderStaffId: 1,
      staffDirectory: MOCK_STAFF,
    });

    const startParts = toVnDateParts(result.startAt);
    assert.equal(startParts.ymd, '2026-12-20');
    assert.equal(startParts.hour, 19);
    assert.equal(startParts.minute, 0);
  });

  it('falls back gracefully when no date/time is present', () => {
    const refIso = '2026-12-07T09:00:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: 'Nhờ team chốt lịch trao đổi quy trình mới',
      referenceDateIso: refIso,
      senderStaffId: 2,
      staffDirectory: MOCK_STAFF,
    });

    assert.equal(result.confidence, 'LOW');
    assert.ok(result.suggestedAttendeeStaffIds.includes(2));
    assert.ok(result.startAt < result.endAt);
  });
});
