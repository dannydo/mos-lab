import type mysql from 'mysql2/promise';

export interface MockNotesDb {
  orders: Array<{
    order_id: number;
    order_state: string;
    order_assigned_staff_id: number;
    user_id: number;
    client_store_id?: number;
  }>;
  services: Array<{
    order_id: number;
    assigned_staff_id: number;
    check_in_staff_id: number;
    check_out_staff_id: number;
  }>;
  users?: number[];
  userNotes: Array<Record<string, unknown>>;
  itemAttributes?: Array<Record<string, unknown>>;
}

export function createNotesMockPool(db: MockNotesDb): mysql.Pool {
  let nextId = 500;
  let nextAttrId = 900;
  if (!db.itemAttributes) db.itemAttributes = [];

  const runSql = async (sql: string, params: unknown[] = []) => {
    const lower = sql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (lower.startsWith('insert into user_note')) {
      if (lower.includes('client_store_id')) {
        throw new Error("Unknown column 'client_store_id' in 'field list'");
      }
      const id = ++nextId;
      const isDisabled = lower.includes('0, 1, now()') ? 1 : 0;
      db.userNotes.push({
        id,
        user_id: Number(params[0]),
        order_id: params[1] === null ? null : Number(params[1]),
        created_staff_id: params[2] === null ? null : Number(params[2]),
        note_field_key: String(params[3]),
        note: String(params[4]),
        attribute_group_key: String(params[5]),
        is_sticky: Number(params[6]),
        is_issue: 0,
        is_disabled: isDisabled,
        date_created: new Date('2026-11-19T06:30:00.000Z'),
        date_updated: new Date('2026-11-19T06:30:00.000Z'),
        staff_name: 'Thảo Ly',
        staff_avatar: null,
        branch_name: 'CN Đề Thám',
      });
      return [{ insertId: id }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('update user_note set note_field_key = ?')) {
      const targetId = Number(params[4]);
      const row = db.userNotes.find((r) => Number(r.id) === targetId);
      if (row) {
        row.note_field_key = String(params[0]);
        row.note = String(params[1]);
        row.is_sticky = Number(params[2]);
        row.is_disabled = 1;
        row.attribute_group_key = String(params[3]);
        row.date_updated = new Date('2026-11-19T07:00:00.000Z');
      }
      return [{ affectedRows: row ? 1 : 0 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('update user_note set note = ?')) {
      const targetId = Number(params[3]);
      const row = db.userNotes.find((r) => Number(r.id) === targetId);
      if (row) {
        row.note = String(params[0]);
        row.is_sticky = Number(params[1]);
        row.is_disabled = 1;
        row.attribute_group_key = String(params[2]);
        row.date_updated = new Date('2026-11-19T07:00:00.000Z');
      }
      return [{ affectedRows: row ? 1 : 0 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('update user_note set is_disabled = 1')) {
      const ids = new Set(params.map(Number));
      for (const row of db.userNotes) {
        if (ids.has(Number(row.id))) {
          row.is_disabled = 1;
        }
      }
      return [{ affectedRows: ids.size }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('select id, attribute_id, attribute_option_id from item_attribute_value')) {
      const itemId = Number(params[0]);
      const rows = (db.itemAttributes || []).filter((a) => Number(a.item_id) === itemId);
      return [rows, []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    }

    if (lower.startsWith('update item_attribute_value set attribute_option_id = 120')) {
      const attrId = Number(params[0]);
      const attr = (db.itemAttributes || []).find((a) => Number(a.id) === attrId);
      if (attr) {
        attr.attribute_option_id = 120;
        attr.attribute_option_value = 'Booking';
      }
      return [{ affectedRows: attr ? 1 : 0 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('insert into item_attribute_value')) {
      if (lower.includes("(11, 1, 'user-note-attribute', ?, 23, 116, 'normal', ?, now()),")) {
        db.itemAttributes!.push(
          {
            id: ++nextAttrId,
            item_id: Number(params[0]),
            attribute_id: 23,
            attribute_option_id: 116,
            attribute_option_value: 'Normal',
            group_key: String(params[1]),
          },
          {
            id: ++nextAttrId,
            item_id: Number(params[2]),
            attribute_id: 24,
            attribute_option_id: lower.includes("120, 'booking'") ? 120 : 119,
            attribute_option_value: lower.includes("120, 'booking'") ? 'Booking' : 'Note',
            group_key: String(params[3]),
          }
        );
      } else {
        const isBooking = lower.includes("120, 'booking'");
        db.itemAttributes!.push({
          id: ++nextAttrId,
          item_id: Number(params[0]),
          attribute_id: isBooking ? 24 : 23,
          attribute_option_id: isBooking ? 120 : 116,
          attribute_option_value: isBooking ? 'Booking' : 'Normal',
          group_key: String(params[1]),
        });
      }
      return [{ affectedRows: 1 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('select id, client_store_id from `order` where id = ?')) {
      const oid = Number(params[0]);
      const found = db.orders.find((o) => o.order_id === oid);
      return [found ? [{ id: found.order_id, client_store_id: found.client_store_id ?? 6 }] : [], []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.startsWith('select id from `user` where id = ?')) {
      const uid = Number(params[0]);
      const validUsers = db.users || [46272, 13783, 99001];
      return [validUsers.includes(uid) ? [{ id: uid }] : [], []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.includes('from `order`') && lower.includes('where o.user_id = ?')) {
      const uid = Number(params[0]);
      return [db.orders.filter((o) => o.user_id === uid), []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.includes('from order_service')) {
      const ids = new Set(params.map(Number));
      return [db.services.filter((s) => ids.has(s.order_id)), []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.includes('from report_order_service')) {
      return [[], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    }

    if (lower.includes('from user_note')) {
      if (lower.includes('un.client_store_id')) {
        throw new Error("Unknown column 'un.client_store_id' in 'on clause'");
      }
      let rows = [...db.userNotes];
      if (lower.includes('where order_id = ? and note_field_key = ?')) {
        const oid = Number(params[0]);
        const key = String(params[1]);
        rows = rows.filter((r) => Number(r.order_id) === oid && r.note_field_key === key);
        rows.sort((a, b) => Number(a.id) - Number(b.id));
        return [rows.slice(0, 1), []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      if (lower.includes('where note_field_key = ? and order_id is not null and order_id > 0 and is_disabled = 0')) {
        const key = String(params[0]);
        rows = rows.filter(
          (r) => r.note_field_key === key && Number(r.order_id || 0) > 0 && Number(r.is_disabled || 0) === 0
        );
        rows.sort((a, b) => Number(a.order_id) - Number(b.order_id) || Number(a.id) - Number(b.id));
        return [rows, []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      if (lower.includes('un.note_field_key = ? or (un.note_field_key = ? and un.is_disabled = 0)')) {
        const orderNoteKey = String(params[params.length - 2]);
        const cvlNoteKey = String(params[params.length - 1]);
        const uids = new Set(params.slice(0, -2).map(Number));
        rows = rows.filter(
          (r) =>
            uids.has(Number(r.user_id)) &&
            (r.note_field_key === orderNoteKey || (r.note_field_key === cvlNoteKey && Number(r.is_disabled || 0) === 0))
        );
      } else if (lower.includes('un.note_field_key = ?')) {
        const key = String(params[params.length - 1]);
        const uids = new Set(params.slice(0, -1).map(Number));
        rows = rows.filter(
          (r) => uids.has(Number(r.user_id)) && r.note_field_key === key && Number(r.is_disabled || 0) === 0
        );
      } else {
        const uid = Number(params[0]);
        rows = rows.filter(
          (r) => Number(r.user_id) === uid && (Number(r.is_disabled || 0) === 0 || r.note_field_key === 'order_note')
        );
      }
      rows.sort((a, b) => {
        const stickyDiff = Number(b.is_sticky || 0) - Number(a.is_sticky || 0);
        if (stickyDiff !== 0) return stickyDiff;
        const timeA = new Date((a.date_updated || a.date_created || 0) as string | Date).getTime();
        const timeB = new Date((b.date_updated || b.date_created || 0) as string | Date).getTime();
        if (timeA !== timeB) return timeB - timeA;
        return Number(b.id) - Number(a.id);
      });
      return [rows, []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    }

    return [[], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
  };

  return {
    query: runSql,
    async getConnection() {
      return {
        beginTransaction: async () => undefined,
        query: runSql,
        commit: async () => undefined,
        rollback: async () => undefined,
        release: () => undefined,
      } as unknown as mysql.PoolConnection;
    },
  } as unknown as mysql.Pool;
}
