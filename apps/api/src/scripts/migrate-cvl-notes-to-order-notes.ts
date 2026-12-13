import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import {
  appendBookingOrderNote,
  CVL_NOTE_FIELD_KEY,
  ORDER_NOTE_FIELD_KEY,
} from '../modules/ios/services/ios-customer-notes.mapper.js';

interface CvlNoteRow extends mysql.RowDataPacket {
  id: number;
  user_id: number;
  order_id: number | null;
  created_staff_id: number | null;
  note: string;
  attribute_group_key: string | null;
  is_sticky: number;
  is_disabled: number;
  date_created: Date | string;
  staff_name: string | null;
}

interface OrderNoteRow extends mysql.RowDataPacket {
  id: number;
  order_id: number;
  note: string;
  attribute_group_key: string | null;
  is_sticky: number;
  is_disabled: number;
}

function resolveLegacyDbUrl(): string {
  const candidates = [path.resolve(process.cwd(), 'apps/api/.env'), path.resolve(process.cwd(), '.env')];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8');
    const match = raw.match(/^LEGACY_DATABASE_URL=(.+)$/m);
    if (match) {
      return match[1].trim().replace(/^["']|["']$/g, '');
    }
  }
  if (process.env.LEGACY_DATABASE_URL) {
    return process.env.LEGACY_DATABASE_URL.trim();
  }
  throw new Error('LEGACY_DATABASE_URL not found in apps/api/.env, .env, or environment.');
}

async function ensureBookingAttribute(
  conn: mysql.PoolConnection | mysql.Connection,
  noteId: number,
  groupKey: string | null
): Promise<void> {
  const effectiveKey = groupKey || String(Math.floor(Date.now() / 1000));
  const [attrs] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT id, attribute_id, attribute_option_id
     FROM item_attribute_value
     WHERE type = 'user-note-attribute' AND item_id = ?`,
    [noteId]
  );
  const attr23 = attrs.find((a) => Number(a.attribute_id) === 23);
  const attr24 = attrs.find((a) => Number(a.attribute_id) === 24);
  if (!attr23) {
    await conn.query(
      `INSERT INTO item_attribute_value (
         client_id, client_business_id, type, item_id, attribute_id,
         attribute_option_id, attribute_option_value, group_key, date_created
       ) VALUES (11, 1, 'user-note-attribute', ?, 23, 116, 'Normal', ?, NOW())`,
      [noteId, effectiveKey]
    );
  }
  if (!attr24) {
    await conn.query(
      `INSERT INTO item_attribute_value (
         client_id, client_business_id, type, item_id, attribute_id,
         attribute_option_id, attribute_option_value, group_key, date_created
       ) VALUES (11, 1, 'user-note-attribute', ?, 24, 120, 'Booking', ?, NOW())`,
      [noteId, effectiveKey]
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

async function main() {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;
  const timeout = setTimeout(() => {
    console.error('Migration script timed out after 25s.');
    process.exit(1);
  }, 25000).unref();

  const dbUrl = resolveLegacyDbUrl();
  const conn = await mysql.createConnection(dbUrl);

  try {
    const [cvlRows] = await conn.query<CvlNoteRow[]>(
      `SELECT un.id, un.user_id, un.order_id, un.created_staff_id, un.note,
              un.attribute_group_key, un.is_sticky, un.is_disabled, un.date_created,
              COALESCE(up.full_name, 'Chuyên Viên') AS staff_name
       FROM user_note un
       LEFT JOIN user_profile up ON up.user_id = un.created_staff_id
       WHERE un.note_field_key = ?
       ORDER BY un.order_id ASC, un.id ASC`,
      [CVL_NOTE_FIELD_KEY]
    );

    const byOrder = new Map<number, CvlNoteRow[]>();
    const orphanRows: CvlNoteRow[] = [];
    for (const row of cvlRows) {
      const oid = Number(row.order_id || 0);
      if (oid > 0) {
        const list = byOrder.get(oid) || [];
        list.push(row);
        byOrder.set(oid, list);
      } else {
        orphanRows.push(row);
      }
    }

    const orderIds = Array.from(byOrder.keys());
    const existingOrderNotes = new Map<number, OrderNoteRow[]>();
    const unexpectedKeysOnOrder = new Map<number, string[]>();

    if (orderIds.length > 0) {
      const placeholders = orderIds.map(() => '?').join(',');
      const [otherRows] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT id, order_id, note_field_key, note, attribute_group_key, is_sticky, is_disabled
         FROM user_note
         WHERE order_id IN (${placeholders}) AND note_field_key != ?
         ORDER BY id ASC`,
        [...orderIds, CVL_NOTE_FIELD_KEY]
      );
      for (const r of otherRows) {
        const oid = Number(r.order_id);
        const key = String(r.note_field_key || '');
        if (key === ORDER_NOTE_FIELD_KEY) {
          const list = existingOrderNotes.get(oid) || [];
          list.push(r as OrderNoteRow);
          existingOrderNotes.set(oid, list);
        } else {
          const keys = unexpectedKeysOnOrder.get(oid) || [];
          keys.push(`${key}(id=${r.id})`);
          unexpectedKeysOnOrder.set(oid, keys);
        }
      }
    }

    let ordersConvertedDirectly = 0;
    let ordersMergedIntoExistingOrderNote = 0;
    let duplicateRowsDetached = 0;
    let maxMergedNoteLength = 0;

    interface PreviewItem {
      orderId: number;
      mode: 'CONVERT_DIRECT' | 'MERGE_INTO_ORDER_NOTE';
      beforeOrderNote: string | null;
      cvlNotes: string[];
      afterOrderNote: string;
      detachedIds: number[];
    }
    const previews: PreviewItem[] = [];

    if (apply) {
      await conn.beginTransaction();
    }

    try {
      for (const [orderId, group] of byOrder.entries()) {
        const existingList = existingOrderNotes.get(orderId) || [];

        if (existingList.length === 0) {
          const primary = group[0];
          const extras = group.slice(1);
          let mergedText = String(primary.note || '').trim();
          for (const extra of extras) {
            mergedText = appendBookingOrderNote(
              mergedText,
              String(extra.note || ''),
              String(extra.staff_name || 'Chuyên Viên'),
              'CVL'
            );
          }
          maxMergedNoteLength = Math.max(maxMergedNoteLength, mergedText.length);
          ordersConvertedDirectly++;
          duplicateRowsDetached += extras.length;

          if (apply) {
            await conn.query(
              `UPDATE user_note
               SET note_field_key = ?, note = ?, is_disabled = 1, is_sticky = 0, date_updated = NOW()
               WHERE id = ?`,
              [ORDER_NOTE_FIELD_KEY, mergedText, Number(primary.id)]
            );
            await ensureBookingAttribute(conn, Number(primary.id), primary.attribute_group_key);

            for (const extra of extras) {
              await conn.query(
                `UPDATE user_note
                 SET is_disabled = 1, is_sticky = 0, order_id = NULL, date_updated = NOW()
                 WHERE id = ?`,
                [Number(extra.id)]
              );
            }
          }

          if (orderId === 341218 || previews.length < 5) {
            previews.push({
              orderId,
              mode: 'CONVERT_DIRECT',
              beforeOrderNote: null,
              cvlNotes: group.map((g) => String(g.note || '').trim()),
              afterOrderNote: mergedText,
              detachedIds: extras.map((e) => Number(e.id)),
            });
          }
        } else {
          const target = existingList[0];
          let mergedText = String(target.note || '').trim();
          for (const cvl of group) {
            mergedText = appendBookingOrderNote(
              mergedText,
              String(cvl.note || ''),
              String(cvl.staff_name || 'Chuyên Viên'),
              'CVL'
            );
          }
          maxMergedNoteLength = Math.max(maxMergedNoteLength, mergedText.length);
          ordersMergedIntoExistingOrderNote++;
          duplicateRowsDetached += group.length;

          if (apply) {
            await conn.query(
              `UPDATE user_note
               SET note = ?, is_disabled = 1, is_sticky = 0, date_updated = NOW()
               WHERE id = ?`,
              [mergedText, Number(target.id)]
            );
            await ensureBookingAttribute(conn, Number(target.id), target.attribute_group_key);

            for (const cvl of group) {
              await conn.query(
                `UPDATE user_note
                 SET is_disabled = 1, is_sticky = 0, order_id = NULL, date_updated = NOW()
                 WHERE id = ?`,
                [Number(cvl.id)]
              );
            }
          }

          if (orderId === 341218 || previews.length < 5) {
            previews.push({
              orderId,
              mode: 'MERGE_INTO_ORDER_NOTE',
              beforeOrderNote: String(target.note || '').trim(),
              cvlNotes: group.map((g) => String(g.note || '').trim()),
              afterOrderNote: mergedText,
              detachedIds: group.map((g) => Number(g.id)),
            });
          }
        }
      }

      if (apply) {
        await conn.commit();
      }
    } catch (txErr) {
      if (apply) {
        await conn.rollback();
      }
      throw txErr;
    }

    console.log(
      JSON.stringify(
        {
          mode: dryRun ? 'DRY_RUN' : 'APPLIED',
          totalCvlNotes: cvlRows.length,
          distinctOrders: byOrder.size,
          orphanCvlNotesWithoutOrderId: orphanRows.length,
          ordersConvertedDirectly,
          ordersMergedIntoExistingOrderNote,
          duplicateRowsDetached,
          maxMergedNoteLength,
          unexpectedKeysOnOrder: Object.fromEntries(unexpectedKeysOnOrder),
          previews,
        },
        null,
        2
      )
    );
  } finally {
    clearTimeout(timeout);
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
