import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { toVnDateParts, type MosChatStaffMember } from '@mos-lab/shared';
import { parseVietnameseCalendarMessage } from './calendar-parser.service.js';

const MOCK_STAFF: MosChatStaffMember[] = [
  { id: 1, displayName: 'Danny Do', username: 'dannydo', role: 'super_admin' },
  { id: 2, displayName: 'Nguyễn Quang Khải', username: 'khai', role: 'admin' },
  { id: 3, displayName: 'Ngọc Hân', username: 'ngochan', role: 'cvl' },
  { id: 4, displayName: 'Linh Chi', username: 'linhchi', role: 'cc' },
  { id: 5, displayName: 'Bảo Hân', username: 'baohan', role: 'admin' },
  { id: 6, displayName: 'Giang', username: 'giang', role: 'teacher' },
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

  it('preserves full Vietnamese diacritics and parses role-prefixed attendees from multi-line message', () => {
    // Tuesday 2026-12-08 15:47 VN (08:47Z)
    const refIso = '2026-12-08T08:47:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: 'Trao đổi về vai trò trách nhiệm và quyền lợi hiện tại của cô Giang Hồ trong giao đoạn sắp tới.\nLúc 17:00 hôm nay cùng HR Bảo Hân',
      referenceDateIso: refIso,
      senderStaffId: 1,
      conversationMemberIds: [1, 5, 6],
      staffDirectory: MOCK_STAFF,
    });

    assert.equal(
      result.title,
      'Trao đổi về vai trò trách nhiệm và quyền lợi hiện tại của cô Giang Hồ trong giao đoạn sắp tới'
    );
    assert.ok(!result.title.includes('t i'));
    assert.ok(!result.title.includes('đo n'));
    assert.ok(!result.title.includes('Lúc c'));
    assert.equal(result.confidence, 'HIGH');

    const startParts = toVnDateParts(result.startAt);
    const endParts = toVnDateParts(result.endAt);
    assert.equal(startParts.ymd, '2026-12-08');
    assert.equal(startParts.hour, 17);
    assert.equal(startParts.minute, 0);
    assert.equal(endParts.hour, 18);
    assert.equal(endParts.minute, 0);

    assert.ok(result.suggestedAttendeeStaffIds.includes(5)); // HR Bảo Hân
    assert.ok(result.suggestedAttendeeStaffIds.includes(6)); // cô Giang Hồ
  });

  it('does not corrupt Vietnamese words containing ạ, em, tối, sáng, một', () => {
    const refIso = '2026-12-08T02:00:00.000Z'; // 09:00 VN Dec 8
    const result = parseVietnameseCalendarMessage({
      text: 'Trao đổi tối ưu quy trình mạng tại đại lý một tuần nữa lúc 9 giờ sáng mai',
      referenceDateIso: refIso,
      senderStaffId: 1,
      staffDirectory: MOCK_STAFF,
    });

    assert.equal(result.title, 'Trao đổi tối ưu quy trình mạng tại đại lý một tuần nữa');
    const startParts = toVnDateParts(result.startAt);
    assert.equal(startParts.ymd, '2026-12-09'); // ngày mai (NOT +2 days from "một")
    assert.equal(startParts.hour, 9);
    assert.equal(startParts.minute, 0);
  });

  it('normalizes NFD decomposed Vietnamese input cleanly to NFC', () => {
    const nfdText = 'Họp tại chi nhánh quận 1 lúc 14h30 ngày mai'.normalize('NFD');
    const refIso = '2026-12-08T02:00:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: nfdText,
      referenceDateIso: refIso,
      senderStaffId: 1,
      staffDirectory: MOCK_STAFF,
    });

    assert.equal(result.title, 'Họp tại chi nhánh quận 1');
    assert.equal(result.title, result.title.normalize('NFC'));
  });

  it('truncates long titles (>140 chars) at word boundary without cutting mid-word', () => {
    const longTopic =
      'Trao đổi kế hoạch mở rộng chi nhánh mới và tối ưu hóa quy trình vận hành đào tạo chuyên viên tự chủ nâng cao chất lượng dịch vụ khách hàng toàn quốc';
    const refIso = '2026-12-08T02:00:00.000Z';
    const result = parseVietnameseCalendarMessage({
      text: `${longTopic} lúc 16:00 hôm nay`,
      referenceDateIso: refIso,
      senderStaffId: 1,
      staffDirectory: MOCK_STAFF,
    });

    assert.ok(result.title.length <= 140);
    const lastWord = result.title.split(' ').pop() || '';
    assert.ok(longTopic.split(' ').includes(lastWord), `Unexpected truncated word: ${lastWord}`);
  });
});
