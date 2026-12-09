import type mysql from 'mysql2/promise';
import {
  canAccessIosConsultationApp,
  IosCreateCustomerNotePayload,
  IosCreateCustomerNoteResponse,
  IosCustomerNoteItem,
  IosCustomerNoteSource,
  IosNoteAuthorRole,
  isAdminOrSuperAdminRole,
  SafeAny,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import type { IosAuthContext } from './ios-auth.service.js';
import { resolveStaffAvatar } from './ios-bookings-formatters.js';
import { formatDaysAgoLabel, toVnDateParts } from './ios-customer-history.mapper.js';
import {
  appendNoteText,
  CVL_NOTE_FIELD_KEY,
  ensureOrderNoteBookingAttributes,
  evaluateCvlCustomerNoteScope,
  getSimCustomerNotesKey,
  loadSimulationCustomerNotes,
  ORDER_NOTE_FIELD_KEY,
  resolveAuthorRoleFromTier,
  resolveStaffNoteRolesBatch,
  SIM_CUSTOMER_NOTES_KEY_PREFIX,
  verifyCvlScopeForCreateNote,
} from './ios-customer-notes.helper.js';
import { CrmConfigStoreAdapter, createMysqlConfigStore, defaultIosOverrideRepo } from './ios-overrides.service.js';

export { CVL_NOTE_FIELD_KEY, evaluateCvlCustomerNoteScope, ORDER_NOTE_FIELD_KEY, SIM_CUSTOMER_NOTES_KEY_PREFIX };

export interface CustomerNotesServiceDeps {
  getPool?: () => mysql.Pool;
  overrideRepo?: Pick<typeof defaultIosOverrideRepo, 'loadBookingOverride'>;
  simStore?: CrmConfigStoreAdapter;
  resolveStaffRoles?: (staffIds: number[]) => Promise<Map<number, IosNoteAuthorRole>>;
  now?: () => Date;
}

export interface CreateCustomerNoteResult {
  statusCode: number;
  payload: IosCreateCustomerNoteResponse;
}

export function mapRawUserNoteRow(
  row: mysql.RowDataPacket,
  now: Date = new Date(),
  staffRolesMap?: Map<number, IosNoteAuthorRole>
): IosCustomerNoteItem {
  const vnParts = toVnDateParts(row.date_created);
  const noteFieldKey = String(row.note_field_key || 'note');
  const staffId = row.created_staff_id ? Number(row.created_staff_id) : undefined;
  const authorRole: IosNoteAuthorRole | null =
    (staffId ? staffRolesMap?.get(staffId) : null) ??
    (noteFieldKey === CVL_NOTE_FIELD_KEY ? 'CVL' : noteFieldKey === ORDER_NOTE_FIELD_KEY ? 'CC' : null);
  const source: IosCustomerNoteSource =
    noteFieldKey === CVL_NOTE_FIELD_KEY || authorRole === 'CVL' || authorRole === 'CVLL' ? 'CVL' : 'CRM';
  const rawAvatar = row.staff_avatar ? String(row.staff_avatar) : null;

  return {
    id: Number(row.id || 0),
    customerId: Number(row.user_id || 0),
    note: String(row.note || '').trim(),
    noteFieldKey,
    source,
    ...(authorRole ? { authorRole } : {}),
    isSticky: Boolean(Number(row.is_sticky || 0)),
    isIssue: Boolean(Number(row.is_issue || 0)),
    dateCreated: vnParts.iso,
    dateDisplay: vnParts.dateDisplay,
    timeDisplay: vnParts.timeDisplay,
    daysAgoLabel: vnParts.dateKey ? formatDaysAgoLabel(vnParts.dateKey, now) : '',
    staffId,
    staffName: String(row.staff_name || (source === 'CVL' ? 'Chuyên Viên' : 'System')).trim(),
    staffAvatar: resolveStaffAvatar(rawAvatar) || rawAvatar || null,
    branchName: row.branch_name ? String(row.branch_name).trim() : null,
    ...(row.order_id ? { orderId: Number(row.order_id) } : {}),
    ...(row.order_number ? { orderNumber: String(row.order_number).trim() } : {}),
  };
}

/**
 * Batch-load recent handover notes (`order_note` + legacy active `cvl_note`) for a list of customers.
 * Prioritizes `is_sticky DESC, COALESCE(date_updated, date_created) DESC` and caps at 5 items per customer.
 */
export async function listIosCustomerCvlNotesBatch(
  pool: mysql.Pool,
  customerIds: number[],
  now: Date = new Date(),
  deps?: Pick<CustomerNotesServiceDeps, 'resolveStaffRoles'>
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
         un.date_updated,
         COALESCE(up.full_name, 'Chuyên Viên') AS staff_name,
         up.avatar AS staff_avatar,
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
       ORDER BY un.is_sticky DESC, COALESCE(un.date_updated, un.date_created) DESC, un.id DESC`,
      [...uniqueIds, ORDER_NOTE_FIELD_KEY, CVL_NOTE_FIELD_KEY]
    );

    const staffIds = rows.map((r) => Number(r.created_staff_id || 0)).filter((id) => id > 0);
    const staffRolesMap = await (deps?.resolveStaffRoles || resolveStaffNoteRolesBatch)(staffIds);

    for (const row of rows) {
      const uid = Number(row.user_id || 0);
      if (!uid) continue;
      const list = result.get(uid) || [];
      if (list.length >= 5) continue;
      const mapped = mapRawUserNoteRow(row, now, staffRolesMap);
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
 * Load all notes (`cvl_note`, `note`, `order_note`) for a customer in CustomerHistoryAndSpendingSheet.
 */
export async function listIosCustomerAllNotes(
  pool: mysql.Pool,
  customerId: number,
  options?: { sim?: boolean; actorStaffId?: number; now?: Date },
  deps?: Pick<CustomerNotesServiceDeps, 'simStore' | 'resolveStaffRoles'>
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
    const staffIds = rows.map((r) => Number(r.created_staff_id || 0)).filter((id) => id > 0);
    const staffRolesMap = await (deps?.resolveStaffRoles || resolveStaffNoteRolesBatch)(staffIds);
    dbNotes = rows.map((r) => mapRawUserNoteRow(r, now, staffRolesMap)).filter((item) => item.note.length > 0);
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

/**
 * Append-only creation of a CVL Note for a customer after checkout (or anytime for authorized actors).
 * Allowed even when the order is already SETTLED_COMPLETED and across any date.
 */
export async function createIosCustomerNote(
  authUser: IosAuthContext,
  customerId: number,
  payload: IosCreateCustomerNotePayload,
  deps?: CustomerNotesServiceDeps
): Promise<CreateCustomerNoteResult> {
  if (
    !canAccessIosConsultationApp(authUser.careerTier || authUser.role, authUser.teamCodes, authUser.isTrainingMentee)
  ) {
    return {
      statusCode: 403,
      payload: { success: false, error: 'Tài khoản không có quyền truy cập /ios-app (UI-010).' },
    };
  }

  if (!Number.isFinite(customerId) || customerId <= 0) {
    return {
      statusCode: 400,
      payload: { success: false, error: 'Mã khách hàng không hợp lệ.' },
    };
  }

  const trimmedNote = String(payload?.note || '').trim();
  if (!trimmedNote) {
    return {
      statusCode: 400,
      payload: { success: false, error: 'Nội dung ghi chú không được để trống.' },
    };
  }
  if (trimmedNote.length > 500) {
    return {
      statusCode: 400,
      payload: { success: false, error: 'Ghi chú tối đa 500 ký tự.' },
    };
  }

  const now = (deps?.now || (() => new Date()))();
  const isAdmin = authUser.careerTier === 'ADMIN' || isAdminOrSuperAdminRole(authUser.role || '');
  const isCvlStrict = authUser.careerTier === 'CVL' && !isAdmin;
  const actorStaffId = Number(authUser.legacyStaffId || authUser.id || 0);
  const isSim = Boolean(payload?.simulationMode);
  const overrideRepo = deps?.overrideRepo || defaultIosOverrideRepo;
  const pool = (deps?.getPool || getLegacyPool)();

  if (isCvlStrict) {
    const allowed = await verifyCvlScopeForCreateNote(
      pool,
      actorStaffId,
      customerId,
      payload?.bookingId ? Number(payload.bookingId) : undefined,
      isSim,
      overrideRepo
    );
    if (!allowed) {
      return {
        statusCode: 403,
        payload: {
          success: false,
          error: 'CVL chỉ được thêm ghi chú cho khách Đầu tua hoặc khách do chính mình phục vụ (UI-010).',
        },
      };
    }
  }

  const vnParts = toVnDateParts(now);
  const isSticky = Boolean(payload?.isSticky);
  const staffName = authUser.displayName || 'Chuyên Viên';
  const actorAuthorRole: IosNoteAuthorRole = resolveAuthorRoleFromTier(authUser.careerTier, authUser.role) ?? 'CVL';
  const actorSource: IosCustomerNoteSource = actorAuthorRole === 'CVL' || actorAuthorRole === 'CVLL' ? 'CVL' : 'CRM';
  const BRANCH_FALLBACK_NAMES: Record<number, string> = {
    1: 'CMT8',
    2: 'PXL',
    6: 'Đề Thám',
    11: 'Kỳ Đồng',
    15: 'Him Lam',
    16: 'Estella Place',
  };
  let resolvedStoreId = Number(authUser.clientStoreId || 6);
  const resolveBranchName = (sid: number) => BRANCH_FALLBACK_NAMES[sid] || 'Đề Thám';

  if (isSim) {
    const branchName = resolveBranchName(resolvedStoreId);
    const simStore = deps?.simStore || createMysqlConfigStore();
    const existingSim = await loadSimulationCustomerNotes(simStore, actorStaffId, customerId);
    const simOrderId = payload?.bookingId && Number(payload.bookingId) > 0 ? Number(payload.bookingId) : undefined;
    const simFieldKey = simOrderId ? ORDER_NOTE_FIELD_KEY : CVL_NOTE_FIELD_KEY;
    const existingMatchIdx = simOrderId
      ? existingSim.findIndex((item) => item.orderId === simOrderId && item.noteFieldKey === ORDER_NOTE_FIELD_KEY)
      : -1;

    if (existingMatchIdx >= 0) {
      const existingItem = existingSim[existingMatchIdx];
      const mergedSim: IosCustomerNoteItem = {
        ...existingItem,
        note: appendNoteText(existingItem.note, trimmedNote),
        isSticky: Boolean(existingItem.isSticky) || isSticky,
        source: actorSource,
        authorRole: actorAuthorRole,
        dateCreated: vnParts.iso,
        dateDisplay: vnParts.dateDisplay,
        timeDisplay: vnParts.timeDisplay,
        daysAgoLabel: 'Hôm Nay',
      };
      const nextSim = [mergedSim, ...existingSim.filter((_, idx) => idx !== existingMatchIdx)].slice(0, 50);
      await simStore.upsert(getSimCustomerNotesKey(actorStaffId, customerId), JSON.stringify(nextSim));
      return { statusCode: 200, payload: { success: true, note: mergedSim } };
    }

    const simNote: IosCustomerNoteItem = {
      id: Date.now(),
      customerId,
      note: trimmedNote,
      noteFieldKey: simFieldKey,
      source: actorSource,
      authorRole: actorAuthorRole,
      isSticky,
      isIssue: false,
      dateCreated: vnParts.iso,
      dateDisplay: vnParts.dateDisplay,
      timeDisplay: vnParts.timeDisplay,
      daysAgoLabel: 'Hôm Nay',
      staffId: actorStaffId || undefined,
      staffName,
      staffAvatar: null,
      branchName,
      ...(simOrderId ? { orderId: simOrderId } : {}),
    };
    const nextSim = [simNote, ...existingSim].slice(0, 50);
    await simStore.upsert(getSimCustomerNotesKey(actorStaffId, customerId), JSON.stringify(nextSim));
    return { statusCode: 200, payload: { success: true, note: simNote } };
  }

  const groupKey = Math.floor(now.getTime() / 1000).toString();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let validOrderId: number | null = null;
    if (payload?.bookingId && Number(payload.bookingId) > 0) {
      const [orderCheck] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT id, client_store_id FROM `order` WHERE id = ? LIMIT 1',
        [Number(payload.bookingId)]
      );
      if (orderCheck.length > 0) {
        validOrderId = Number(orderCheck[0].id);
        if (orderCheck[0].client_store_id) {
          resolvedStoreId = Number(orderCheck[0].client_store_id);
        }
      }
    }

    let validStaffId: number | null = null;
    if (authUser.legacyStaffId && Number(authUser.legacyStaffId) > 0) {
      const [staffCheck] = await conn.query<mysql.RowDataPacket[]>('SELECT id FROM `user` WHERE id = ? LIMIT 1', [
        Number(authUser.legacyStaffId),
      ]);
      if (staffCheck.length > 0) {
        validStaffId = Number(staffCheck[0].id);
      }
    }

    const branchName = resolveBranchName(resolvedStoreId);

    if (validOrderId !== null) {
      const [existingRows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT id, note, is_sticky, attribute_group_key, created_staff_id, date_created
         FROM user_note
         WHERE order_id = ? AND note_field_key = ?
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE`,
        [validOrderId, ORDER_NOTE_FIELD_KEY]
      );

      if (existingRows.length > 0) {
        const existing = existingRows[0];
        const existingId = Number(existing.id);
        const mergedNote = appendNoteText(existing.note, trimmedNote);
        const mergedSticky = Number(existing.is_sticky || 0) === 1 || isSticky ? 1 : 0;
        const effectiveGroupKey = existing.attribute_group_key ? String(existing.attribute_group_key) : groupKey;

        await conn.query(
          `UPDATE user_note
           SET note = ?, is_sticky = ?, is_disabled = 1, attribute_group_key = ?, date_updated = NOW()
           WHERE id = ?`,
          [mergedNote, mergedSticky, effectiveGroupKey, existingId]
        );
        await ensureOrderNoteBookingAttributes(conn, existingId, effectiveGroupKey);
        await conn.commit();

        const updatedItem: IosCustomerNoteItem = {
          id: existingId,
          customerId,
          note: mergedNote,
          noteFieldKey: ORDER_NOTE_FIELD_KEY,
          source: actorSource,
          authorRole: actorAuthorRole,
          isSticky: Boolean(mergedSticky),
          isIssue: false,
          dateCreated: vnParts.iso,
          dateDisplay: vnParts.dateDisplay,
          timeDisplay: vnParts.timeDisplay,
          daysAgoLabel: 'Hôm Nay',
          staffId: validStaffId ?? (actorStaffId || undefined),
          staffName,
          staffAvatar: null,
          branchName,
          orderId: validOrderId,
        };
        return { statusCode: 200, payload: { success: true, note: updatedItem } };
      }

      const [insertResult] = await conn.query<mysql.ResultSetHeader>(
        `INSERT INTO user_note (
           client_id, client_business_id, user_id, order_id, created_staff_id,
           note_field_key, note, attribute_group_key, is_sticky, is_issue, is_disabled,
           date_created, date_updated
         ) VALUES (11, 1, ?, ?, ?, ?, ?, ?, ?, 0, 1, NOW(), NOW())`,
        [customerId, validOrderId, validStaffId, ORDER_NOTE_FIELD_KEY, trimmedNote, groupKey, isSticky ? 1 : 0]
      );
      const newNoteId = Number(insertResult.insertId || 0);
      if (newNoteId > 0) {
        await conn.query(
          `INSERT INTO item_attribute_value (
             client_id, client_business_id, type, item_id, attribute_id,
             attribute_option_id, attribute_option_value, group_key, date_created
           ) VALUES
           (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW()),
           (11, 1, 'user-note-attribute', ?, 24, 120, 'Booking', ?, NOW())`,
          [newNoteId, groupKey, newNoteId, groupKey]
        );
      }
      await conn.commit();

      const createdOrderNote: IosCustomerNoteItem = {
        id: newNoteId,
        customerId,
        note: trimmedNote,
        noteFieldKey: ORDER_NOTE_FIELD_KEY,
        source: actorSource,
        authorRole: actorAuthorRole,
        isSticky,
        isIssue: false,
        dateCreated: vnParts.iso,
        dateDisplay: vnParts.dateDisplay,
        timeDisplay: vnParts.timeDisplay,
        daysAgoLabel: 'Hôm Nay',
        staffId: validStaffId ?? (actorStaffId || undefined),
        staffName,
        staffAvatar: null,
        branchName,
        orderId: validOrderId,
      };
      return { statusCode: 200, payload: { success: true, note: createdOrderNote } };
    }

    const [insertResult] = await conn.query<mysql.ResultSetHeader>(
      `INSERT INTO user_note (
         client_id, client_business_id, user_id, order_id, created_staff_id,
         note_field_key, note, attribute_group_key, is_sticky, is_issue, is_disabled,
         date_created, date_updated
       ) VALUES (11, 1, ?, ?, ?, ?, ?, ?, ?, 0, 0, NOW(), NOW())`,
      [customerId, null, validStaffId, CVL_NOTE_FIELD_KEY, trimmedNote, groupKey, isSticky ? 1 : 0]
    );
    const newNoteId = Number(insertResult.insertId || 0);
    if (newNoteId > 0) {
      await conn.query(
        `INSERT INTO item_attribute_value (
           client_id, client_business_id, type, item_id, attribute_id,
           attribute_option_id, attribute_option_value, group_key, date_created
         ) VALUES
         (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW()),
         (11, 1, 'user-note-attribute', ?, 24, 119, 'Note', ?, NOW())`,
        [newNoteId, groupKey, newNoteId, groupKey]
      );
    }
    await conn.commit();

    const createdItem: IosCustomerNoteItem = {
      id: newNoteId,
      customerId,
      note: trimmedNote,
      noteFieldKey: CVL_NOTE_FIELD_KEY,
      source: actorSource,
      authorRole: actorAuthorRole,
      isSticky,
      isIssue: false,
      dateCreated: vnParts.iso,
      dateDisplay: vnParts.dateDisplay,
      timeDisplay: vnParts.timeDisplay,
      daysAgoLabel: 'Hôm Nay',
      staffId: validStaffId ?? (actorStaffId || undefined),
      staffName,
      staffAvatar: null,
      branchName,
    };
    return { statusCode: 200, payload: { success: true, note: createdItem } };
  } catch (err: SafeAny) {
    try {
      await conn.rollback();
    } catch {
      // ignore rollback error
    }
    return {
      statusCode: 500,
      payload: { success: false, error: err?.message || 'Không thể lưu ghi chú.' },
    };
  } finally {
    conn.release();
  }
}
