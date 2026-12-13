import test from 'node:test';
import assert from 'node:assert/strict';
import type mysql from 'mysql2/promise';
import {
  appendBookingOrderNote,
  createIosCustomerNote,
  listIosCustomerAllNotes,
  listIosCustomerCvlNotesBatch,
  MAX_IOS_CUSTOMER_NOTE_LENGTH,
  ORDER_NOTE_FIELD_KEY,
} from '../services/ios-customer-notes.service.js';
import { createInMemoryConfigStore } from '../services/ios-overrides.service.js';
import type { IosAuthContext } from '../services/ios-auth.service.js';

interface MockNotesDb {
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
  attributeInserts?: Array<{ itemId: number; attrId: number; optionId: number; optionValue: string }>;
}

function createNotesMockPool(db: MockNotesDb): mysql.Pool {
  let nextId = 500;
  db.attributeInserts = db.attributeInserts || [];

  const runSql = async (sql: string, params: unknown[] = []) => {
    const lower = sql.replace(/\s+/g, ' ').trim().toLowerCase();

    if (lower.startsWith('insert into user_note')) {
      if (lower.includes('client_store_id')) {
        throw new Error("Unknown column 'client_store_id' in 'field list'");
      }
      const id = ++nextId;
      const staffId = params[2] === null ? null : Number(params[2]);
      db.userNotes.push({
        id,
        user_id: Number(params[0]),
        order_id: params[1] === null ? null : Number(params[1]),
        created_staff_id: staffId,
        note_field_key: String(params[3]),
        note: String(params[4]),
        attribute_group_key: String(params[5]),
        is_sticky: 0,
        is_issue: 0,
        is_disabled: 1,
        date_created: new Date('2026-11-19T06:30:00.000Z'),
        staff_name: staffId === 48026 ? 'Yến Vy' : 'Thảo Ly',
        staff_group_id: staffId === 48026 ? 5 : 4,
        staff_avatar: null,
        branch_name: 'CN Đề Thám',
      });
      return [{ insertId: id }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('update user_note set note = ?')) {
      const noteText = String(params[0]);
      const groupKey = String(params[1]);
      const id = Number(params[2]);
      const target = db.userNotes.find((r) => Number(r.id) === id);
      if (target) {
        target.note = noteText;
        target.attribute_group_key = target.attribute_group_key || groupKey;
        target.is_disabled = 1;
        target.is_sticky = 0;
      }
      return [{ affectedRows: target ? 1 : 0 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.startsWith('insert into item_attribute_value')) {
      if (lower.includes("'normal'")) {
        db.attributeInserts!.push({
          itemId: Number(params[0]),
          attrId: 23,
          optionId: 116,
          optionValue: 'Normal',
        });
      }
      if (lower.includes("'booking'")) {
        db.attributeInserts!.push({
          itemId: Number(params[0]),
          attrId: 24,
          optionId: 120,
          optionValue: 'Booking',
        });
      }
      return [{ affectedRows: 2 }, []] as unknown as [mysql.ResultSetHeader, mysql.FieldPacket[]];
    }

    if (lower.includes('from item_attribute_value')) {
      return [[], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    }

    if (lower.startsWith('select id, client_store_id from `order` where id = ?')) {
      const oid = Number(params[0]);
      const found = db.orders.find((o) => o.order_id === oid);
      return [found ? [{ id: found.order_id, client_store_id: found.client_store_id ?? 6 }] : [], []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.startsWith('select id, client_store_id from `order` where user_id = ?')) {
      const uid = Number(params[0]);
      const found = db.orders.find((o) => o.user_id === uid);
      return [found ? [{ id: found.order_id, client_store_id: found.client_store_id ?? 6 }] : [], []] as unknown as [
        mysql.RowDataPacket[],
        mysql.FieldPacket[],
      ];
    }

    if (lower.startsWith('select id from `user` where id = ?')) {
      const uid = Number(params[0]);
      const validUsers = db.users || [46272, 13783, 99001, 48026];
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

    if (lower.includes('from user_note') && lower.includes('where un.order_id = ? and un.note_field_key = ?')) {
      const oid = Number(params[0]);
      const key = String(params[1]);
      const found = db.userNotes
        .filter((r) => Number(r.order_id) === oid && r.note_field_key === key)
        .sort((a, b) => Number(a.id) - Number(b.id));
      return [found.slice(0, 1), []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    }

    if (lower.includes('from user_note')) {
      if (lower.includes('un.client_store_id')) {
        throw new Error("Unknown column 'un.client_store_id' in 'on clause'");
      }
      let rows = [...db.userNotes];
      if (lower.includes('un.user_id in (')) {
        const orderKey = String(params[params.length - 2]);
        const cvlKey = String(params[params.length - 1]);
        const uids = new Set(params.slice(0, -2).map(Number));
        rows = rows.filter(
          (r) =>
            uids.has(Number(r.user_id)) &&
            (r.note_field_key === orderKey || (r.note_field_key === cvlKey && Number(r.is_disabled || 0) === 0))
        );
        rows.sort(
          (a, b) =>
            new Date(String(b.date_created || 0)).getTime() - new Date(String(a.date_created || 0)).getTime() ||
            Number(b.id) - Number(a.id)
        );
      } else {
        const uid = Number(params[0]);
        rows = rows.filter(
          (r) =>
            Number(r.user_id) === uid && (Number(r.is_disabled || 0) === 0 || r.note_field_key === ORDER_NOTE_FIELD_KEY)
        );
        rows.sort((a, b) => Number(b.is_sticky || 0) - Number(a.is_sticky || 0) || Number(b.id) - Number(a.id));
      }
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

const CVL_LY: IosAuthContext = {
  id: 10,
  legacyStaffId: 46272,
  clientStoreId: 6,
  displayName: 'Thảo Ly',
  role: 'cvl',
  careerTier: 'CVL',
};

const CVL_OTHER: IosAuthContext = {
  id: 11,
  legacyStaffId: 99001,
  clientStoreId: 6,
  displayName: 'Minh Thư',
  role: 'cvl',
  careerTier: 'CVL',
};

test('UI-010: CVL cannot add post-checkout note for another specialist customer', async () => {
  const db: MockNotesDb = {
    orders: [{ order_id: 7001, order_state: 'Completed', order_assigned_staff_id: 46272, user_id: 33732 }],
    services: [{ order_id: 7001, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [],
  };
  const pool = createNotesMockPool(db);

  const res = await createIosCustomerNote(
    CVL_OTHER,
    33732,
    { note: 'Không được phép ghi vào khách người khác', bookingId: 7001 },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
    }
  );

  assert.equal(res.statusCode, 403);
  assert.equal(res.payload.success, false);
  assert.equal(db.userNotes.length, 0);
});

test('CVL creates order_note (is_disabled=1, is_sticky=0, Booking attr 24:120) and loads in batch', async () => {
  const db: MockNotesDb = {
    orders: [{ order_id: 7001, order_state: 'Completed', order_assigned_staff_id: 46272, user_id: 33732 }],
    services: [{ order_id: 7001, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [
      {
        id: 12,
        user_id: 33732,
        created_staff_id: 13783,
        note_field_key: 'note',
        note: 'Ghi chú Telesales cũ',
        is_sticky: 0,
        is_issue: 0,
        is_disabled: 0,
        date_created: new Date('2026-10-20T04:00:00.000Z'),
        staff_name: 'CS Team',
        staff_group_id: 14,
        staff_avatar: null,
        branch_name: 'CN Đề Thám',
      },
    ],
  };
  const pool = createNotesMockPool(db);

  const res = await createIosCustomerNote(
    CVL_LY,
    33732,
    {
      note: 'Mắt trái hơi nhạy keo, lần sau dùng băng lụa mềm.',
      isSticky: true,
      bookingId: 7001,
    },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
      now: () => new Date('2026-11-19T06:30:00.000Z'),
    }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.appended, false);
  assert.equal(res.payload.note?.source, 'CVL');
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(res.payload.note?.isSticky, false);

  const inserted = db.userNotes.find((r) => r.note_field_key === ORDER_NOTE_FIELD_KEY);
  assert.ok(inserted);
  assert.equal(inserted.is_disabled, 1);
  assert.equal(inserted.is_sticky, 0);
  assert.ok(db.attributeInserts?.some((a) => a.attrId === 24 && a.optionId === 120 && a.optionValue === 'Booking'));

  const cvlBatch = await listIosCustomerCvlNotesBatch(pool, [33732]);
  const customerNotes = cvlBatch.get(33732) || [];
  assert.equal(customerNotes.length, 1);
  assert.equal(customerNotes[0].source, 'CVL');
  assert.equal(customerNotes[0].note, 'Mắt trái hơi nhạy keo, lần sau dùng băng lụa mềm.');

  const allNotes = await listIosCustomerAllNotes(pool, 33732);
  assert.equal(allNotes.length, 2);
  assert.equal(allNotes[0].source, 'CVL');
  assert.equal(allNotes[1].source, 'CRM');
});

test('CVL appends onto existing CC order_note without creating a second row and is idempotent', async () => {
  const db: MockNotesDb = {
    orders: [{ order_id: 7002, order_state: 'Completed', order_assigned_staff_id: 46272, user_id: 33732 }],
    services: [{ order_id: 7002, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [
      {
        id: 400,
        user_id: 33732,
        order_id: 7002,
        created_staff_id: 48026,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: '💎75\nCb 550 2r',
        is_sticky: 0,
        is_issue: 0,
        is_disabled: 1,
        date_created: new Date('2026-12-12T09:00:00.000Z'),
        staff_name: 'Yến Vy',
        staff_group_id: 5,
        existing_staff_name: 'Yến Vy',
        staff_avatar: null,
        branch_name: 'Estella Place',
      },
    ],
  };
  const pool = createNotesMockPool(db);

  const res = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'Mắt nhạy cảm ngủ say nhưng nhíu liên tục.', bookingId: 7002 },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
      now: () => new Date('2026-12-12T09:15:00.000Z'),
    }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.appended, true);
  assert.equal(db.userNotes.length, 1, 'Must update existing order_note in place instead of inserting duplicate');
  assert.equal(db.userNotes[0].note, '💎75\nCb 550 2r\n[CVL - Thảo Ly]: Mắt nhạy cảm ngủ say nhưng nhíu liên tục.');
  assert.equal(db.userNotes[0].is_disabled, 1);

  // Repeat identical note -> idempotent
  const resRepeat = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'Mắt nhạy cảm ngủ say nhưng nhíu liên tục.', bookingId: 7002 },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
    }
  );
  assert.equal(resRepeat.statusCode, 200);
  assert.equal(db.userNotes[0].note, '💎75\nCb 550 2r\n[CVL - Thảo Ly]: Mắt nhạy cảm ngủ say nhưng nhíu liên tục.');
});

test('listIosCustomerCvlNotesBatch returns both CVL and CC order_notes with distinct sources', async () => {
  const db: MockNotesDb = {
    orders: [],
    services: [],
    userNotes: [
      {
        id: 101,
        user_id: 33732,
        order_id: 8001,
        created_staff_id: 48026,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: 'CC booking note',
        is_sticky: 0,
        is_disabled: 1,
        date_created: new Date('2026-12-12T10:00:00.000Z'),
        staff_name: 'Yến Vy',
        staff_group_id: 5,
      },
      {
        id: 100,
        user_id: 33732,
        order_id: 8000,
        created_staff_id: 46272,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: 'CVL booking note',
        is_sticky: 0,
        is_disabled: 1,
        date_created: new Date('2026-12-10T10:00:00.000Z'),
        staff_name: 'Thảo Ly',
        staff_group_id: 4,
      },
    ],
  };
  const pool = createNotesMockPool(db);
  const batch = await listIosCustomerCvlNotesBatch(pool, [33732]);
  const items = batch.get(33732) || [];
  assert.equal(items.length, 2);
  assert.equal(items[0].source, 'CC');
  assert.equal(items[1].source, 'CVL');
});

test('Validation accepts 1500 chars and rejects > 1500 chars', async () => {
  const db: MockNotesDb = {
    orders: [{ order_id: 7003, order_state: 'Completed', order_assigned_staff_id: 46272, user_id: 33732 }],
    services: [{ order_id: 7003, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [],
  };
  const pool = createNotesMockPool(db);

  const okRes = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'A'.repeat(MAX_IOS_CUSTOMER_NOTE_LENGTH), bookingId: 7003 },
    { getPool: () => pool, overrideRepo: { loadBookingOverride: async () => null } }
  );
  assert.equal(okRes.statusCode, 200);

  const badRes = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'A'.repeat(MAX_IOS_CUSTOMER_NOTE_LENGTH + 1), bookingId: 7003 },
    { getPool: () => pool, overrideRepo: { loadBookingOverride: async () => null } }
  );
  assert.equal(badRes.statusCode, 400);
});

test('Simulation mode isolates order_note in crm_config store and appends in place', async () => {
  const db: MockNotesDb = { orders: [], services: [], userNotes: [] };
  const pool = createNotesMockPool(db);
  const simStore = createInMemoryConfigStore();

  const res = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'Note mô phỏng tập luyện', isSticky: false, simulationMode: true, bookingId: 990001 },
    {
      getPool: () => pool,
      simStore,
      overrideRepo: { loadBookingOverride: async () => ({ assignedStaffId: 46272 }) },
    }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(db.userNotes.length, 0, 'Must never write live user_note in simulation mode');

  const res2 = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'Bổ sung thêm', isSticky: false, simulationMode: true, bookingId: 990001 },
    {
      getPool: () => pool,
      simStore,
      overrideRepo: { loadBookingOverride: async () => ({ assignedStaffId: 46272 }) },
    }
  );
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.payload.appended, true);

  const allSim = await listIosCustomerAllNotes(pool, 33732, { sim: true, actorStaffId: 46272 }, { simStore });
  assert.equal(allSim.length, 1);
  assert.equal(allSim[0].note, 'Note mô phỏng tập luyện\n[CVL - Thảo Ly]: Bổ sung thêm');
});

test('MOS-FEAT-254: createIosCustomerNote saves note without user_note.client_store_id and links order_id + branch', async () => {
  const db: MockNotesDb = {
    orders: [
      {
        order_id: 7501,
        order_state: 'Completed',
        order_assigned_staff_id: 46272,
        user_id: 33732,
        client_store_id: 16,
      },
    ],
    services: [{ order_id: 7501, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [],
  };
  const pool = createNotesMockPool(db);

  const res = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'chị về gấp', isSticky: false, bookingId: 7501 },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
      now: () => new Date('2026-11-21T05:40:00.000Z'),
    }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.note?.note, 'chị về gấp');
  assert.equal(res.payload.note?.branchName, 'Estella Place');
  assert.equal(res.payload.note?.orderId, 7501);
  assert.equal(db.userNotes.length, 1);
  assert.equal(db.userNotes[0].order_id, 7501);
  assert.equal(db.userNotes[0].created_staff_id, 46272);
});

test('MOS-FEAT-254: Admin without legacyStaffId and synthetic bookingId falls back to null FK columns safely', async () => {
  const db: MockNotesDb = { orders: [], services: [], userNotes: [] };
  const pool = createNotesMockPool(db);
  const adminNoLegacy: IosAuthContext = {
    id: 1,
    clientStoreId: 6,
    displayName: 'Danny Do',
    role: 'super_admin',
    careerTier: 'ADMIN',
  };

  const res = await createIosCustomerNote(
    adminNoLegacy,
    33732,
    { note: 'Ghi chú Admin kiểm thử', isSticky: false, bookingId: 99999999 },
    {
      getPool: () => pool,
      overrideRepo: { loadBookingOverride: async () => null },
    }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(db.userNotes.length, 1);
  assert.equal(db.userNotes[0].order_id, null);
  assert.equal(db.userNotes[0].created_staff_id, null);
});

test('appendBookingOrderNote formats labeled append cleanly', () => {
  assert.equal(appendBookingOrderNote('', 'Note mới', 'Thảo Ly', 'CVL'), 'Note mới');
  assert.equal(appendBookingOrderNote('Note CC', 'Note mới', 'Thảo Ly', 'CVL'), 'Note CC\n[CVL - Thảo Ly]: Note mới');
});
