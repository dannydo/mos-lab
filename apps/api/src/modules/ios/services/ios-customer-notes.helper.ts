import type mysql from 'mysql2/promise';
import { IosCustomerNoteItem, IosNoteAuthorRole, normalizeCvFeatherRole, SafeAny } from '@mos-lab/shared';
import { getCrmPool } from './db-pools.js';
import type { CrmConfigStoreAdapter, defaultIosOverrideRepo } from './ios-overrides.service.js';

export const SIM_CUSTOMER_NOTES_KEY_PREFIX = 'IOS_SIM_CUST_NOTES:';
export const ORDER_NOTE_FIELD_KEY = 'order_note';
export const CVL_NOTE_FIELD_KEY = 'cvl_note';

export function getSimCustomerNotesKey(staffId: number, customerId: number): string {
  return `${SIM_CUSTOMER_NOTES_KEY_PREFIX}${staffId}:${customerId}`;
}

export async function loadSimulationCustomerNotes(
  store: CrmConfigStoreAdapter,
  staffId: number,
  customerId: number
): Promise<IosCustomerNoteItem[]> {
  if (!staffId || !customerId) return [];
  try {
    const raw = await store.getOne(getSimCustomerNotesKey(staffId, customerId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IosCustomerNoteItem[]) : [];
  } catch {
    return [];
  }
}

/**
 * Check UI-010 scope for a CVL specialist accessing/adding notes for a customer.
 * Allowed when the CVL served any visit of the customer, is assigned/checked-in/out on the booking
 * (in DB or atomic override), or the booking is an unassigned active lobby queue item (Đầu tua).
 */
export function evaluateCvlCustomerNoteScope(params: {
  actorStaffId: number;
  requestedBookingId?: number;
  isSim?: boolean;
  orderRows: mysql.RowDataPacket[];
  serviceRows: mysql.RowDataPacket[];
  bookingOverride?: Record<string, SafeAny> | null;
}): boolean {
  const { actorStaffId, requestedBookingId, isSim, orderRows, serviceRows, bookingOverride } = params;
  const hasStaffTouch = (row: mysql.RowDataPacket) =>
    Number(row.assigned_staff_id || 0) === actorStaffId ||
    Number(row.check_in_staff_id || 0) === actorStaffId ||
    Number(row.check_out_staff_id || 0) === actorStaffId;

  if (requestedBookingId && requestedBookingId > 0) {
    if (bookingOverride) {
      const ovAssigned = Number(bookingOverride.assignedStaffId || 0);
      const ovIn = Number(bookingOverride.checkInStaffId || 0);
      const ovOut = Number(bookingOverride.checkOutStaffId || 0);
      if (ovAssigned === actorStaffId || ovIn === actorStaffId || ovOut === actorStaffId) {
        return true;
      }
    }

    const targetOrder = orderRows.find((r) => Number(r.order_id) === requestedBookingId);
    const targetServices = serviceRows.filter((s) => Number(s.order_id) === requestedBookingId);
    if (targetOrder) {
      const state = String(targetOrder.order_state || '').toLowerCase();
      const assignedOnOrder = Number(targetOrder.order_assigned_staff_id || 0);
      const assignedOnService = targetServices.some((s) => Number(s.assigned_staff_id || 0) > 0);
      const touchedByActor = assignedOnOrder === actorStaffId || targetServices.some(hasStaffTouch);
      const isUnassignedActive =
        assignedOnOrder === 0 &&
        !assignedOnService &&
        (state === 'new' || state === 'confirmed' || state === 'checkin');
      return touchedByActor || isUnassignedActive;
    }
    return Boolean(isSim);
  }

  const touchedBefore =
    orderRows.some((r) => Number(r.order_assigned_staff_id || 0) === actorStaffId) || serviceRows.some(hasStaffTouch);

  const hasUnassignedActive = orderRows.some((r) => {
    const oid = Number(r.order_id);
    const state = String(r.order_state || '').toLowerCase();
    if (state !== 'new' && state !== 'confirmed' && state !== 'checkin') return false;
    const orderAssigned = Number(r.order_assigned_staff_id || 0);
    const svcAssigned = serviceRows.some((s) => Number(s.order_id) === oid && Number(s.assigned_staff_id || 0) > 0);
    return orderAssigned === 0 && !svcAssigned;
  });

  return touchedBefore || hasUnassignedActive;
}

export async function verifyCvlScopeForCreateNote(
  pool: mysql.Pool,
  actorStaffId: number,
  customerId: number,
  bookingId: number | undefined,
  isSim: boolean,
  overrideRepo: Pick<typeof defaultIosOverrideRepo, 'loadBookingOverride'>
): Promise<boolean> {
  const bookingOverride =
    bookingId && bookingId > 0 ? await overrideRepo.loadBookingOverride(bookingId).catch(() => null) : null;

  const [orderRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT o.id AS order_id, o.order_state, o.assigned_staff_id AS order_assigned_staff_id
     FROM \`order\` o
     WHERE o.user_id = ?
     ORDER BY o.id DESC
     LIMIT 200`,
    [customerId]
  );

  const orderIds = orderRows.map((r) => Number(r.order_id)).filter((id) => id > 0);
  let serviceRows: mysql.RowDataPacket[] = [];
  if (orderIds.length > 0) {
    const placeholders = orderIds.map(() => '?').join(',');
    const [liveSvcRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT os.order_id, os.assigned_staff_id, os.check_in_staff_id, os.check_out_staff_id
       FROM order_service os
       WHERE os.order_id IN (${placeholders})`,
      orderIds
    );
    const [reportSvcRows] = await pool
      .query<mysql.RowDataPacket[]>(
        `SELECT ros.order_id, ros.assigned_staff_id, ros.check_in_staff_id, ros.check_out_staff_id
         FROM report_order_service ros
         WHERE ros.order_id IN (${placeholders})`,
        orderIds
      )
      .catch(() => [[] as mysql.RowDataPacket[], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]]);
    serviceRows = [...liveSvcRows, ...reportSvcRows];
  }

  return evaluateCvlCustomerNoteScope({
    actorStaffId,
    requestedBookingId: bookingId,
    isSim,
    orderRows,
    serviceRows,
    bookingOverride,
  });
}

export function resolveAuthorRoleFromTier(
  careerTier?: string | null,
  rawRole?: string | null
): IosNoteAuthorRole | null {
  const fromTier = normalizeCvFeatherRole(careerTier) || normalizeCvFeatherRole(rawRole);
  if (fromTier) return fromTier;
  const tierUpper = String(careerTier || '')
    .trim()
    .toUpperCase();
  const roleLower = String(rawRole || '')
    .trim()
    .toLowerCase();
  if (tierUpper === 'CC' || roleLower === 'cc') {
    return 'CC';
  }
  return null;
}

export async function resolveStaffNoteRolesBatch(
  staffIds: number[],
  crmPool?: mysql.Pool
): Promise<Map<number, IosNoteAuthorRole>> {
  const roleMap = new Map<number, IosNoteAuthorRole>();
  const uniqueIds = Array.from(new Set(staffIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)));
  if (uniqueIds.length === 0) return roleMap;

  try {
    const pool = crmPool ?? getCrmPool();
    const placeholders = uniqueIds.map(() => '?').join(',');
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT legacy_staff_id, role
       FROM crm_staff
       WHERE legacy_staff_id IN (${placeholders})`,
      uniqueIds
    );
    for (const row of rows) {
      const legacyId = Number(row.legacy_staff_id || 0);
      if (!legacyId) continue;
      const authorRole = resolveAuthorRoleFromTier(null, row.role ? String(row.role) : null);
      if (authorRole) {
        roleMap.set(legacyId, authorRole);
      }
    }
  } catch {
    // Non-blocking fallback when CRM pool is unavailable (e.g. isolated unit tests)
  }

  return roleMap;
}

export function appendNoteText(existingText: string | null | undefined, incomingText: string): string {
  const existing = String(existingText || '').trim();
  const incoming = String(incomingText || '').trim();
  if (!existing) return incoming;
  if (!incoming) return existing;
  if (existing.includes(incoming)) return existing;
  return `${existing}\n${incoming}`;
}

export async function ensureOrderNoteBookingAttributes(
  conn: Pick<mysql.PoolConnection, 'query'>,
  noteId: number,
  groupKey: string
): Promise<void> {
  if (!noteId || noteId <= 0) return;

  const [existingAttrs] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT id, attribute_id, attribute_option_id
     FROM item_attribute_value
     WHERE item_id = ? AND type = 'user-note-attribute'`,
    [noteId]
  );

  const attr23 = existingAttrs.find((a) => Number(a.attribute_id) === 23);
  const attr24 = existingAttrs.find((a) => Number(a.attribute_id) === 24);

  if (!attr23) {
    await conn.query(
      `INSERT INTO item_attribute_value (
         client_id, client_business_id, type, item_id, attribute_id,
         attribute_option_id, attribute_option_value, group_key, date_created
       ) VALUES (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW())`,
      [noteId, groupKey]
    );
  }

  if (!attr24) {
    await conn.query(
      `INSERT INTO item_attribute_value (
         client_id, client_business_id, type, item_id, attribute_id,
         attribute_option_id, attribute_option_value, group_key, date_created
       ) VALUES (11, 1, 'user-note-attribute', ?, 24, 120, 'Booking', ?, NOW())`,
      [noteId, groupKey]
    );
  } else if (Number(attr24.attribute_option_id) !== 120) {
    await conn.query(
      `UPDATE item_attribute_value
       SET attribute_option_id = 120, attribute_option_value = 'Booking'
       WHERE id = ?`,
      [Number(attr24.id)]
    );
  }
}
