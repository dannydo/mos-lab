import type mysql from 'mysql2/promise';
import type { IosCustomerNoteItem, SafeAny } from '@mos-lab/shared';
import { CVL_NOTE_FIELD_KEY, mapRawUserNoteRow, ORDER_NOTE_FIELD_KEY } from './ios-customer-notes.mapper.js';
import { CrmConfigStoreAdapter, createMysqlConfigStore, defaultIosOverrideRepo } from './ios-overrides.service.js';

export const SIM_CUSTOMER_NOTES_KEY_PREFIX = 'IOS_SIM_CUST_NOTES:';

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

/**
 * Batch-load recent booking notes (`order_note` from CC/CVL + any active legacy `cvl_note`) for a list of customers.
 * Ordered newest-first and capped at 5 items per customer.
 */
export async function listIosCustomerCvlNotesBatch(
  pool: mysql.Pool,
  customerIds: number[],
  now: Date = new Date()
): Promise<Map<number, IosCustomerNoteItem[]>> {
  const result = new Map<number, IosCustomerNoteItem[]>();
  const uniqueIds = Array.from(new Set(customerIds.filter((id) => Number.isFinite(id) && id > 0)));
  if (uniqueIds.length === 0) return result;

  try {
    const placeholders = uniqueIds.map(() => '?').join(',');
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         un.id,
         un.user_id,
         un.order_id,
         o.order_number,
         un.note,
         un.note_field_key,
         un.is_sticky,
         un.is_issue,
         un.created_staff_id,
         un.date_created,
         COALESCE(up.full_name, 'Chuyên Viên') AS staff_name,
         up.avatar AS staff_avatar,
         up.user_group_id AS staff_group_id,
         csl.client_store_name AS branch_name
       FROM user_note un
       LEFT JOIN user_profile up ON up.user_id = un.created_staff_id
       LEFT JOIN \`order\` o ON o.id = un.order_id
       LEFT JOIN client_store_language csl
         ON csl.client_store_id = COALESCE(o.client_store_id, up.client_store_id)
        AND csl.language_id = 1
       WHERE un.user_id IN (${placeholders})
         AND (
           un.note_field_key = ?
           OR (un.note_field_key = ? AND un.is_disabled = 0)
         )
       ORDER BY un.date_created DESC, un.id DESC`,
      [...uniqueIds, ORDER_NOTE_FIELD_KEY, CVL_NOTE_FIELD_KEY]
    );

    for (const row of rows) {
      const uid = Number(row.user_id || 0);
      if (!uid) continue;
      const list = result.get(uid) || [];
      if (list.length >= 5) continue;
      const mapped = mapRawUserNoteRow(row, now);
      if (mapped.note) {
        list.push(mapped);
        result.set(uid, list);
      }
    }
  } catch {
    // Non-blocking enrichment fallback
  }

  return result;
}

/**
 * Load all notes (`order_note`, `cvl_note`, `note`) for a customer in CustomerHistoryAndSpendingSheet.
 */
export async function listIosCustomerAllNotes(
  pool: mysql.Pool,
  customerId: number,
  options?: { sim?: boolean; actorStaffId?: number; now?: Date },
  deps?: { simStore?: CrmConfigStoreAdapter }
): Promise<IosCustomerNoteItem[]> {
  if (!Number.isFinite(customerId) || customerId <= 0) return [];
  const now = options?.now || new Date();
  const simStore = deps?.simStore || createMysqlConfigStore();
  const simNotes =
    options?.sim && options?.actorStaffId
      ? await loadSimulationCustomerNotes(simStore, options.actorStaffId, customerId)
      : [];

  let dbNotes: IosCustomerNoteItem[] = [];
  try {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         un.id,
         un.user_id,
         un.order_id,
         o.order_number,
         un.note,
         un.note_field_key,
         un.is_sticky,
         un.is_issue,
         un.created_staff_id,
         un.date_created,
         COALESCE(up.full_name, 'System') AS staff_name,
         up.avatar AS staff_avatar,
         up.user_group_id AS staff_group_id,
         csl.client_store_name AS branch_name
       FROM user_note un
       LEFT JOIN user_profile up ON up.user_id = un.created_staff_id
       LEFT JOIN \`order\` o ON o.id = un.order_id
       LEFT JOIN client_store_language csl
         ON csl.client_store_id = COALESCE(o.client_store_id, up.client_store_id)
        AND csl.language_id = 1
       WHERE un.user_id = ?
         AND (un.is_disabled = 0 OR un.note_field_key = 'order_note')
       ORDER BY un.is_sticky DESC, un.date_created DESC, un.id DESC
       LIMIT 100`,
      [customerId]
    );
    dbNotes = rows.map((r) => mapRawUserNoteRow(r, now)).filter((item) => item.note.length > 0);
  } catch {
    dbNotes = [];
  }

  return [...simNotes, ...dbNotes].sort((a, b) => {
    if (a.isSticky !== b.isSticky) return a.isSticky ? -1 : 1;
    const ta = a.dateCreated ? new Date(a.dateCreated).getTime() : 0;
    const tb = b.dateCreated ? new Date(b.dateCreated).getTime() : 0;
    return tb - ta;
  });
}
