import type mysql from 'mysql2/promise';
import {
  appendNoteText,
  CVL_NOTE_FIELD_KEY,
  ensureOrderNoteBookingAttributes,
  ORDER_NOTE_FIELD_KEY,
} from './ios-customer-notes.helper.js';

export interface CvlBackfillDiffSample {
  orderId: number;
  action: 'CONVERT_IN_PLACE' | 'MERGE_INTO_EXISTING';
  primaryNoteId: number;
  extraDisabledIds: number[];
  previewNote: string;
}

export interface CvlNotesBackfillSummary {
  apply: boolean;
  scannedRows: number;
  distinctOrders: number;
  convertedInPlace: number;
  mergedIntoExisting: number;
  extraRowsDisabled: number;
  skippedDuplicates: number;
  samples: CvlBackfillDiffSample[];
}

export async function runCvlNotesBackfill(
  pool: mysql.Pool,
  options: { apply: boolean; limit?: number }
): Promise<CvlNotesBackfillSummary> {
  const apply = Boolean(options.apply);
  const limit = options.limit && Number.isFinite(options.limit) && options.limit > 0 ? Math.floor(options.limit) : null;

  const sql = `
    SELECT id, user_id, order_id, note, is_sticky, attribute_group_key, created_staff_id, date_created
    FROM user_note
    WHERE note_field_key = ?
      AND order_id IS NOT NULL
      AND order_id > 0
      AND is_disabled = 0
    ORDER BY order_id ASC, id ASC
    ${limit ? 'LIMIT ?' : ''}
  `;
  const params: unknown[] = limit ? [CVL_NOTE_FIELD_KEY, limit] : [CVL_NOTE_FIELD_KEY];
  const [rows] = await pool.query<mysql.RowDataPacket[]>(sql, params);

  const byOrderId = new Map<number, mysql.RowDataPacket[]>();
  for (const row of rows) {
    const oid = Number(row.order_id || 0);
    if (!oid) continue;
    const list = byOrderId.get(oid) || [];
    list.push(row);
    byOrderId.set(oid, list);
  }

  const summary: CvlNotesBackfillSummary = {
    apply,
    scannedRows: rows.length,
    distinctOrders: byOrderId.size,
    convertedInPlace: 0,
    mergedIntoExisting: 0,
    extraRowsDisabled: 0,
    skippedDuplicates: 0,
    samples: [],
  };

  for (const [orderId, groupRows] of byOrderId.entries()) {
    const conn = apply ? await pool.getConnection() : null;
    const queryTarget: Pick<mysql.PoolConnection, 'query'> = conn ?? pool;

    try {
      if (conn) {
        await conn.beginTransaction();
      }

      const [existingRows] = await queryTarget.query<mysql.RowDataPacket[]>(
        `SELECT id, note, is_sticky, attribute_group_key
         FROM user_note
         WHERE order_id = ? AND note_field_key = ?
         ORDER BY id ASC
         LIMIT 1
         ${conn ? 'FOR UPDATE' : ''}`,
        [orderId, ORDER_NOTE_FIELD_KEY]
      );

      const fallbackGroupKey = String(Math.floor(Date.now() / 1000));

      if (existingRows.length === 0) {
        const primary = groupRows[0];
        const primaryId = Number(primary.id);
        const extraRows = groupRows.slice(1);
        const extraIds = extraRows.map((r) => Number(r.id)).filter((id) => id > 0);

        let mergedNote = String(primary.note || '').trim();
        let mergedSticky = Number(primary.is_sticky || 0) === 1 ? 1 : 0;
        for (const extra of extraRows) {
          mergedNote = appendNoteText(mergedNote, String(extra.note || ''));
          if (Number(extra.is_sticky || 0) === 1) mergedSticky = 1;
        }
        const effectiveGroupKey = primary.attribute_group_key ? String(primary.attribute_group_key) : fallbackGroupKey;

        if (conn) {
          await conn.query(
            `UPDATE user_note
             SET note_field_key = ?, note = ?, is_sticky = ?, is_disabled = 1, attribute_group_key = ?, date_updated = NOW()
             WHERE id = ?`,
            [ORDER_NOTE_FIELD_KEY, mergedNote, mergedSticky, effectiveGroupKey, primaryId]
          );
          await ensureOrderNoteBookingAttributes(conn, primaryId, effectiveGroupKey);

          if (extraIds.length > 0) {
            await conn.query(
              `UPDATE user_note
               SET is_disabled = 1, date_updated = NOW()
               WHERE id IN (${extraIds.map(() => '?').join(',')})`,
              extraIds
            );
          }
          await conn.commit();
        }

        summary.convertedInPlace += 1;
        summary.extraRowsDisabled += extraIds.length;
        if (summary.samples.length < 10) {
          summary.samples.push({
            orderId,
            action: 'CONVERT_IN_PLACE',
            primaryNoteId: primaryId,
            extraDisabledIds: extraIds,
            previewNote: mergedNote.slice(0, 140),
          });
        }
      } else {
        const existing = existingRows[0];
        const existingId = Number(existing.id);
        const groupIds = groupRows.map((r) => Number(r.id)).filter((id) => id > 0);
        let mergedNote = String(existing.note || '').trim();
        let mergedSticky = Number(existing.is_sticky || 0) === 1 ? 1 : 0;
        let addedAny = false;

        for (const r of groupRows) {
          const nextNote = appendNoteText(mergedNote, String(r.note || ''));
          if (nextNote !== mergedNote) {
            mergedNote = nextNote;
            addedAny = true;
          }
          if (Number(r.is_sticky || 0) === 1) mergedSticky = 1;
        }

        if (!addedAny && mergedSticky === Number(existing.is_sticky || 0)) {
          summary.skippedDuplicates += 1;
        }

        const effectiveGroupKey = existing.attribute_group_key
          ? String(existing.attribute_group_key)
          : fallbackGroupKey;

        if (conn) {
          await conn.query(
            `UPDATE user_note
             SET note = ?, is_sticky = ?, is_disabled = 1, attribute_group_key = ?, date_updated = NOW()
             WHERE id = ?`,
            [mergedNote, mergedSticky, effectiveGroupKey, existingId]
          );
          await ensureOrderNoteBookingAttributes(conn, existingId, effectiveGroupKey);
          if (groupIds.length > 0) {
            await conn.query(
              `UPDATE user_note
               SET is_disabled = 1, date_updated = NOW()
               WHERE id IN (${groupIds.map(() => '?').join(',')})`,
              groupIds
            );
          }
          await conn.commit();
        }

        summary.mergedIntoExisting += 1;
        summary.extraRowsDisabled += groupIds.length;
        if (summary.samples.length < 10) {
          summary.samples.push({
            orderId,
            action: 'MERGE_INTO_EXISTING',
            primaryNoteId: existingId,
            extraDisabledIds: groupIds,
            previewNote: mergedNote.slice(0, 140),
          });
        }
      }
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback error
        }
      }
      throw err;
    } finally {
      conn?.release();
    }
  }

  return summary;
}
