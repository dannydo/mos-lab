import type mysql from 'mysql2/promise';
import {
  canAccessIosConsultationApp,
  IosCreateCustomerNotePayload,
  IosCreateCustomerNoteResponse,
  IosCustomerNoteItem,
  isAdminOrSuperAdminRole,
  SafeAny,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import type { IosAuthContext } from './ios-auth.service.js';
import { toVnDateParts } from './ios-customer-history.mapper.js';
import {
  appendBookingOrderNote,
  CVL_NOTE_FIELD_KEY,
  mapRawUserNoteRow,
  MAX_IOS_CUSTOMER_NOTE_LENGTH,
  ORDER_NOTE_FIELD_KEY,
  resolveBranchName,
  resolveCustomerNoteSource,
} from './ios-customer-notes.mapper.js';
import {
  evaluateCvlCustomerNoteScope,
  getSimCustomerNotesKey,
  listIosCustomerAllNotes,
  listIosCustomerCvlNotesBatch,
  loadSimulationCustomerNotes,
  SIM_CUSTOMER_NOTES_KEY_PREFIX,
  verifyCvlScopeForCreateNote,
} from './ios-customer-notes.repo.js';
import { CrmConfigStoreAdapter, createMysqlConfigStore, defaultIosOverrideRepo } from './ios-overrides.service.js';

export {
  appendBookingOrderNote,
  CVL_NOTE_FIELD_KEY,
  evaluateCvlCustomerNoteScope,
  listIosCustomerAllNotes,
  listIosCustomerCvlNotesBatch,
  mapRawUserNoteRow,
  MAX_IOS_CUSTOMER_NOTE_LENGTH,
  ORDER_NOTE_FIELD_KEY,
  resolveCustomerNoteSource,
  SIM_CUSTOMER_NOTES_KEY_PREFIX,
};

export interface CustomerNotesServiceDeps {
  getPool?: () => mysql.Pool;
  overrideRepo?: Pick<typeof defaultIosOverrideRepo, 'loadBookingOverride'>;
  simStore?: CrmConfigStoreAdapter;
  now?: () => Date;
}

export interface CreateCustomerNoteResult {
  statusCode: number;
  payload: IosCreateCustomerNoteResponse;
}

/**
 * Append-only creation of a Booking Note (`order_note`, `is_disabled = 1`) for a customer.
 * Appends onto the existing `order_note` if the booking already has one.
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
  if (trimmedNote.length > MAX_IOS_CUSTOMER_NOTE_LENGTH) {
    return {
      statusCode: 400,
      payload: { success: false, error: `Ghi chú tối đa ${MAX_IOS_CUSTOMER_NOTE_LENGTH} ký tự.` },
    };
  }

  const now = (deps?.now || (() => new Date()))();
  const isAdmin = authUser.careerTier === 'ADMIN' || isAdminOrSuperAdminRole(authUser.role || '');
  const isCvlStrict = authUser.careerTier === 'CVL' && !isAdmin;
  const actorLabel: 'CVL' | 'CC' = authUser.careerTier === 'CVL' || authUser.careerTier === 'CVLL' ? 'CVL' : 'CC';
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
  const isSticky = false;
  const staffName = authUser.displayName || (actorLabel === 'CVL' ? 'Chuyên Viên' : 'Tư vấn viên');
  let resolvedStoreId = Number(authUser.clientStoreId || 6);

  if (isSim) {
    const branchName = resolveBranchName(resolvedStoreId);
    const simStore = deps?.simStore || createMysqlConfigStore();
    const existingSim = await loadSimulationCustomerNotes(simStore, actorStaffId, customerId);
    const simBookingId = payload?.bookingId && Number(payload.bookingId) > 0 ? Number(payload.bookingId) : undefined;
    const existingIdx = simBookingId
      ? existingSim.findIndex((item) => item.orderId === simBookingId && item.noteFieldKey === ORDER_NOTE_FIELD_KEY)
      : -1;

    if (existingIdx >= 0) {
      const target = existingSim[existingIdx];
      const mergedNote = appendBookingOrderNote(target.note, trimmedNote, staffName, actorLabel);
      const updatedSim: IosCustomerNoteItem = {
        ...target,
        note: mergedNote,
        noteFieldKey: ORDER_NOTE_FIELD_KEY,
        source: actorLabel,
        isSticky: false,
        dateCreated: vnParts.iso,
        dateDisplay: vnParts.dateDisplay,
        timeDisplay: vnParts.timeDisplay,
        daysAgoLabel: 'Hôm Nay',
      };
      const nextSim = [updatedSim, ...existingSim.filter((_, idx) => idx !== existingIdx)].slice(0, 50);
      await simStore.upsert(getSimCustomerNotesKey(actorStaffId, customerId), JSON.stringify(nextSim));
      return { statusCode: 200, payload: { success: true, note: updatedSim, appended: true } };
    }

    const simNote: IosCustomerNoteItem = {
      id: Date.now(),
      customerId,
      note: trimmedNote,
      noteFieldKey: ORDER_NOTE_FIELD_KEY,
      source: actorLabel,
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
      ...(simBookingId ? { orderId: simBookingId } : {}),
    };
    const nextSim = [simNote, ...existingSim].slice(0, 50);
    await simStore.upsert(getSimCustomerNotesKey(actorStaffId, customerId), JSON.stringify(nextSim));
    return { statusCode: 200, payload: { success: true, note: simNote, appended: false } };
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
    if (!validOrderId && !(payload?.bookingId && Number(payload.bookingId) > 0)) {
      const [latestOrder] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT id, client_store_id FROM `order` WHERE user_id = ? ORDER BY id DESC LIMIT 1',
        [customerId]
      );
      if (latestOrder.length > 0) {
        validOrderId = Number(latestOrder[0].id);
        if (latestOrder[0].client_store_id) {
          resolvedStoreId = Number(latestOrder[0].client_store_id);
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

    if (validOrderId) {
      const [existingRows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT un.id, un.note, un.attribute_group_key, un.created_staff_id,
                COALESCE(up.full_name, '') AS existing_staff_name,
                up.user_group_id AS staff_group_id
         FROM user_note un
         LEFT JOIN user_profile up ON up.user_id = un.created_staff_id
         WHERE un.order_id = ? AND un.note_field_key = ?
         ORDER BY un.id ASC
         LIMIT 1
         FOR UPDATE`,
        [validOrderId, ORDER_NOTE_FIELD_KEY]
      );

      if (existingRows.length > 0) {
        const existing = existingRows[0];
        const existingId = Number(existing.id);
        const mergedNote = appendBookingOrderNote(String(existing.note || ''), trimmedNote, staffName, actorLabel);
        const effectiveGroupKey = String(existing.attribute_group_key || groupKey);

        await conn.query(
          `UPDATE user_note
           SET note = ?, attribute_group_key = COALESCE(attribute_group_key, ?), is_disabled = 1, is_sticky = 0, date_updated = NOW()
           WHERE id = ?`,
          [mergedNote, effectiveGroupKey, existingId]
        );

        const [existingAttrRows] = await conn.query<mysql.RowDataPacket[]>(
          `SELECT id, attribute_id, attribute_option_id
           FROM item_attribute_value
           WHERE type = 'user-note-attribute' AND item_id = ?`,
          [existingId]
        );
        const deptAttr = existingAttrRows.find((a) => Number(a.attribute_id) === 24);
        const normalAttr = existingAttrRows.find((a) => Number(a.attribute_id) === 23);
        if (!normalAttr) {
          await conn.query(
            `INSERT INTO item_attribute_value (
               client_id, client_business_id, type, item_id, attribute_id,
               attribute_option_id, attribute_option_value, group_key, date_created
             ) VALUES (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW())`,
            [existingId, effectiveGroupKey]
          );
        }
        if (!deptAttr) {
          await conn.query(
            `INSERT INTO item_attribute_value (
               client_id, client_business_id, type, item_id, attribute_id,
               attribute_option_id, attribute_option_value, group_key, date_created
             ) VALUES (11, 1, 'user-note-attribute', ?, 24, 120, 'Booking', ?, NOW())`,
            [existingId, effectiveGroupKey]
          );
        } else if (Number(deptAttr.attribute_option_id) !== 120) {
          await conn.query(
            `UPDATE item_attribute_value
             SET attribute_option_id = 120, attribute_option_value = 'Booking'
             WHERE id = ?`,
            [Number(deptAttr.id)]
          );
        }

        await conn.commit();

        const resolvedSource = existing.staff_group_id
          ? resolveCustomerNoteSource({ note_field_key: ORDER_NOTE_FIELD_KEY, staff_group_id: existing.staff_group_id })
          : actorLabel;
        const createdItem: IosCustomerNoteItem = {
          id: existingId,
          customerId,
          note: mergedNote,
          noteFieldKey: ORDER_NOTE_FIELD_KEY,
          source: resolvedSource,
          isSticky: false,
          isIssue: false,
          dateCreated: vnParts.iso,
          dateDisplay: vnParts.dateDisplay,
          timeDisplay: vnParts.timeDisplay,
          daysAgoLabel: 'Hôm Nay',
          staffId: existing.created_staff_id ? Number(existing.created_staff_id) : (validStaffId ?? undefined),
          staffName: String(existing.existing_staff_name || '').trim() || staffName,
          staffAvatar: null,
          branchName,
          orderId: validOrderId,
        };
        return { statusCode: 200, payload: { success: true, note: createdItem, appended: true } };
      }
    }

    const [insertResult] = await conn.query<mysql.ResultSetHeader>(
      `INSERT INTO user_note (
         client_id, client_business_id, user_id, order_id, created_staff_id,
         note_field_key, note, attribute_group_key, is_sticky, is_issue, is_disabled,
         date_created, date_updated
       ) VALUES (11, 1, ?, ?, ?, ?, ?, ?, 0, 0, 1, NOW(), NOW())`,
      [customerId, validOrderId, validStaffId, ORDER_NOTE_FIELD_KEY, trimmedNote, groupKey]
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

    const createdItem: IosCustomerNoteItem = {
      id: newNoteId,
      customerId,
      note: trimmedNote,
      noteFieldKey: ORDER_NOTE_FIELD_KEY,
      source: actorLabel,
      isSticky: false,
      isIssue: false,
      dateCreated: vnParts.iso,
      dateDisplay: vnParts.dateDisplay,
      timeDisplay: vnParts.timeDisplay,
      daysAgoLabel: 'Hôm Nay',
      staffId: validStaffId ?? (actorStaffId || undefined),
      staffName,
      staffAvatar: null,
      branchName,
      ...(validOrderId ? { orderId: validOrderId } : {}),
    };
    return { statusCode: 200, payload: { success: true, note: createdItem, appended: false } };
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
