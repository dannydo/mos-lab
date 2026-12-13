import type mysql from 'mysql2/promise';
import type { IosCustomerNoteItem, IosCustomerNoteSource } from '@mos-lab/shared';
import { resolveStaffAvatar } from './ios-bookings-formatters.js';
import { formatDaysAgoLabel, toVnDateParts } from './ios-customer-history.mapper.js';

export const CVL_NOTE_FIELD_KEY = 'cvl_note';
export const ORDER_NOTE_FIELD_KEY = 'order_note';
export const MAX_IOS_CUSTOMER_NOTE_LENGTH = 1500;
export const CVL_STAFF_USER_GROUP_ID = 4;

export const BRANCH_FALLBACK_NAMES: Record<number, string> = {
  1: 'CMT8',
  2: 'PXL',
  6: 'Đề Thám',
  11: 'Kỳ Đồng',
  15: 'Him Lam',
  16: 'Estella Place',
};

export function resolveBranchName(storeId: number): string {
  return BRANCH_FALLBACK_NAMES[storeId] || 'Đề Thám';
}

export function resolveCustomerNoteSource(row: {
  note_field_key?: unknown;
  staff_group_id?: unknown;
}): IosCustomerNoteSource {
  const noteFieldKey = String(row.note_field_key || 'note');
  if (noteFieldKey === CVL_NOTE_FIELD_KEY) {
    return 'CVL';
  }
  if (noteFieldKey === ORDER_NOTE_FIELD_KEY) {
    return Number(row.staff_group_id) === CVL_STAFF_USER_GROUP_ID ? 'CVL' : 'CC';
  }
  return 'CRM';
}

/**
 * Append a new note line onto an existing booking order_note idempotently.
 */
export function appendBookingOrderNote(
  existingNote: string,
  newNote: string,
  staffName: string,
  actorLabel: 'CVL' | 'CC'
): string {
  const existingTrimmed = String(existingNote || '').trim();
  const newTrimmed = String(newNote || '').trim();
  if (!existingTrimmed) return newTrimmed;
  if (!newTrimmed) return existingTrimmed;

  const cleanStaffName = String(staffName || (actorLabel === 'CVL' ? 'Chuyên Viên' : 'Tư vấn viên')).trim();
  const labeledLine = `[${actorLabel} - ${cleanStaffName}]: ${newTrimmed}`;
  if (existingTrimmed.includes(newTrimmed) || existingTrimmed.includes(labeledLine)) {
    return existingTrimmed;
  }
  return `${existingTrimmed}\n${labeledLine}`;
}

export function mapRawUserNoteRow(row: mysql.RowDataPacket, now: Date = new Date()): IosCustomerNoteItem {
  const vnParts = toVnDateParts(row.date_created);
  const noteFieldKey = String(row.note_field_key || 'note');
  const source = resolveCustomerNoteSource({
    note_field_key: row.note_field_key,
    staff_group_id: row.staff_group_id,
  });
  const rawAvatar = row.staff_avatar ? String(row.staff_avatar) : null;
  const fallbackStaffName = source === 'CVL' ? 'Chuyên Viên' : source === 'CC' ? 'Tư vấn viên' : 'System';

  return {
    id: Number(row.id || 0),
    customerId: Number(row.user_id || 0),
    note: String(row.note || '').trim(),
    noteFieldKey,
    source,
    isSticky: Boolean(Number(row.is_sticky || 0)),
    isIssue: Boolean(Number(row.is_issue || 0)),
    dateCreated: vnParts.iso,
    dateDisplay: vnParts.dateDisplay,
    timeDisplay: vnParts.timeDisplay,
    daysAgoLabel: vnParts.dateKey ? formatDaysAgoLabel(vnParts.dateKey, now) : '',
    staffId: row.created_staff_id ? Number(row.created_staff_id) : undefined,
    staffName: String(row.staff_name || fallbackStaffName).trim(),
    staffAvatar: resolveStaffAvatar(rawAvatar) || rawAvatar || null,
    branchName: row.branch_name ? String(row.branch_name).trim() : null,
    ...(row.order_id ? { orderId: Number(row.order_id) } : {}),
    ...(row.order_number ? { orderNumber: String(row.order_number).trim() } : {}),
  };
}
