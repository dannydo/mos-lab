import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIosCustomerNote,
  CVL_NOTE_FIELD_KEY,
  listIosCustomerAllNotes,
  listIosCustomerCvlNotesBatch,
  ORDER_NOTE_FIELD_KEY,
} from '../services/ios-customer-notes.service.js';
import { createInMemoryConfigStore } from '../services/ios-overrides.service.js';
import type { IosAuthContext } from '../services/ios-auth.service.js';
import { createNotesMockPool, type MockNotesDb } from './notes-mock-pool.helper.js';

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

test('CVL can append sticky note on settled/completed booking from previous days and it loads in batch', async () => {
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
  assert.equal(res.payload.note?.source, 'CVL');
  assert.equal(res.payload.note?.authorRole, 'CVL');
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(res.payload.note?.isSticky, true);
  assert.equal(db.userNotes[1].is_disabled, 1);

  const mockStaffRoles = async (ids: number[]) =>
    new Map(ids.map((id) => [id, id === 46272 ? ('CVL' as const) : ('CC' as const)]));

  const cvlBatch = await listIosCustomerCvlNotesBatch(pool, [33732], undefined, {
    resolveStaffRoles: mockStaffRoles,
  });
  const customerCvlNotes = cvlBatch.get(33732) || [];
  assert.equal(customerCvlNotes.length, 1);
  assert.equal(customerCvlNotes[0].note, 'Mắt trái hơi nhạy keo, lần sau dùng băng lụa mềm.');
  assert.equal(customerCvlNotes[0].authorRole, 'CVL');

  const allNotes = await listIosCustomerAllNotes(pool, 33732, undefined, { resolveStaffRoles: mockStaffRoles });
  assert.equal(allNotes.length, 2);
  assert.equal(allNotes[0].source, 'CVL');
  assert.equal(allNotes[1].source, 'CRM');
});

test('Simulation mode isolates created CVL notes in crm_config store without writing to user_note', async () => {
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
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(db.userNotes.length, 0, 'Must never write live user_note in simulation mode');

  const resAppend = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'Bổ sung note sim', isSticky: true, simulationMode: true, bookingId: 990001 },
    {
      getPool: () => pool,
      simStore,
      overrideRepo: { loadBookingOverride: async () => ({ assignedStaffId: 46272 }) },
    }
  );
  assert.equal(resAppend.statusCode, 200);
  assert.equal(resAppend.payload.note?.note, 'Note mô phỏng tập luyện\nBổ sung note sim');
  assert.equal(resAppend.payload.note?.isSticky, true);

  const allSim = await listIosCustomerAllNotes(pool, 33732, { sim: true, actorStaffId: 46272 }, { simStore });
  assert.equal(allSim.length, 1);
  assert.equal(allSim[0].note, 'Note mô phỏng tập luyện\nBổ sung note sim');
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
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(res.payload.note?.authorRole, 'CVL');
  assert.equal(res.payload.note?.branchName, 'Estella Place');
  assert.equal(res.payload.note?.orderId, 7501);
  assert.equal(db.userNotes.length, 1);
  assert.equal(db.userNotes[0].order_id, 7501);
  assert.equal(db.userNotes[0].created_staff_id, 46272);
  assert.equal(db.userNotes[0].is_disabled, 1);
  assert.ok(db.itemAttributes?.some((a) => a.attribute_id === 24 && a.attribute_option_id === 120));
});

test('MOS-FEAT-254: Admin without legacyStaffId and synthetic bookingId falls back to null FK columns and cvl_note safely', async () => {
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
  assert.equal(res.payload.note?.noteFieldKey, CVL_NOTE_FIELD_KEY);
  assert.equal(db.userNotes.length, 1);
  assert.equal(db.userNotes[0].order_id, null);
  assert.equal(db.userNotes[0].created_staff_id, null);
  assert.equal(db.userNotes[0].is_disabled, 0);
});

test('Appends CVL note with newline into existing order_note row for the same bookingId and deduplicates', async () => {
  const db: MockNotesDb = {
    orders: [{ order_id: 7601, order_state: 'Completed', order_assigned_staff_id: 46272, user_id: 33732 }],
    services: [{ order_id: 7601, assigned_staff_id: 46272, check_in_staff_id: 46272, check_out_staff_id: 46272 }],
    userNotes: [
      {
        id: 88,
        user_id: 33732,
        order_id: 7601,
        created_staff_id: 13783,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: '💎220 cb 16N',
        attribute_group_key: '1700000',
        is_sticky: 0,
        is_issue: 0,
        is_disabled: 1,
        date_created: new Date('2026-11-18T08:00:00.000Z'),
        staff_name: 'CC Linh',
      },
    ],
    itemAttributes: [
      { id: 1, item_id: 88, attribute_id: 23, attribute_option_id: 116, attribute_option_value: 'Normal' },
    ],
  };
  const pool = createNotesMockPool(db);

  const res = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'chị còn 1 duo 19/4/27', isSticky: true, bookingId: 7601 },
    { getPool: () => pool, overrideRepo: { loadBookingOverride: async () => null } }
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.note?.id, 88);
  assert.equal(res.payload.note?.noteFieldKey, ORDER_NOTE_FIELD_KEY);
  assert.equal(res.payload.note?.note, '💎220 cb 16N\nchị còn 1 duo 19/4/27');
  assert.equal(res.payload.note?.isSticky, true);
  assert.equal(db.userNotes.length, 1, 'Must update existing order_note row instead of inserting a 2nd row');
  assert.equal(db.userNotes[0].is_disabled, 1);
  assert.ok(db.itemAttributes?.some((a) => a.item_id === 88 && a.attribute_id === 24 && a.attribute_option_id === 120));

  // Idempotent repeat does not duplicate text
  const resRepeat = await createIosCustomerNote(
    CVL_LY,
    33732,
    { note: 'chị còn 1 duo 19/4/27', isSticky: false, bookingId: 7601 },
    { getPool: () => pool, overrideRepo: { loadBookingOverride: async () => null } }
  );
  assert.equal(resRepeat.statusCode, 200);
  assert.equal(resRepeat.payload.note?.note, '💎220 cb 16N\nchị còn 1 duo 19/4/27');
  assert.equal(resRepeat.payload.note?.isSticky, true, 'Existing sticky flag must remain preserved');
});
