import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CVL_NOTE_FIELD_KEY,
  listIosCustomerCvlNotesBatch,
  ORDER_NOTE_FIELD_KEY,
} from '../services/ios-customer-notes.service.js';
import { runCvlNotesBackfill } from '../services/ios-customer-notes-backfill.service.js';
import { createNotesMockPool, type MockNotesDb } from './notes-mock-pool.helper.js';

test('listIosCustomerCvlNotesBatch loads both order_note (CC + CVL) and active legacy cvl_note with authorRole', async () => {
  const db: MockNotesDb = {
    orders: [],
    services: [],
    userNotes: [
      {
        id: 201,
        user_id: 33732,
        order_id: 7601,
        created_staff_id: 13783,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: 'CC note cb 16N',
        is_sticky: 0,
        is_disabled: 1,
        date_created: new Date('2026-11-18T08:00:00.000Z'),
        staff_name: 'CC Linh',
      },
      {
        id: 202,
        user_id: 33732,
        order_id: 7602,
        created_staff_id: 46272,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: 'CVL note mi nhạy keo',
        is_sticky: 1,
        is_disabled: 1,
        date_created: new Date('2026-11-19T08:00:00.000Z'),
        staff_name: 'Thảo Ly',
      },
      {
        id: 203,
        user_id: 33732,
        order_id: null,
        created_staff_id: 46272,
        note_field_key: CVL_NOTE_FIELD_KEY,
        note: 'Legacy cvl_note vẫn active',
        is_sticky: 0,
        is_disabled: 0,
        date_created: new Date('2026-11-10T08:00:00.000Z'),
        staff_name: 'Thảo Ly',
      },
    ],
  };
  const pool = createNotesMockPool(db);
  const batch = await listIosCustomerCvlNotesBatch(pool, [33732], undefined, {
    resolveStaffRoles: async () =>
      new Map([
        [46272, 'CVL'],
        [13783, 'CC'],
      ]),
  });

  const items = batch.get(33732) || [];
  assert.equal(items.length, 3);
  assert.equal(items[0].id, 202);
  assert.equal(items[0].authorRole, 'CVL');
  assert.equal(items[0].source, 'CVL');
  assert.equal(items[1].id, 201);
  assert.equal(items[1].authorRole, 'CC');
  assert.equal(items[1].source, 'CRM');
  assert.equal(items[2].id, 203);
  assert.equal(items[2].noteFieldKey, CVL_NOTE_FIELD_KEY);
});

test('runCvlNotesBackfill dry-run makes 0 writes, apply converts standalone & merges existing idempotently', async () => {
  const db: MockNotesDb = {
    orders: [],
    services: [],
    userNotes: [
      {
        id: 301,
        user_id: 33732,
        order_id: 8001,
        created_staff_id: 46272,
        note_field_key: CVL_NOTE_FIELD_KEY,
        note: '💎225 cb 15N',
        attribute_group_key: '1700001',
        is_sticky: 1,
        is_disabled: 0,
      },
      {
        id: 302,
        user_id: 33732,
        order_id: 8002,
        created_staff_id: 13783,
        note_field_key: ORDER_NOTE_FIELD_KEY,
        note: 'CC đã note trước',
        attribute_group_key: '1700002',
        is_sticky: 0,
        is_disabled: 1,
      },
      {
        id: 303,
        user_id: 33732,
        order_id: 8002,
        created_staff_id: 46272,
        note_field_key: CVL_NOTE_FIELD_KEY,
        note: 'CVL bổ sung sau',
        attribute_group_key: '1700003',
        is_sticky: 1,
        is_disabled: 0,
      },
    ],
    itemAttributes: [
      { id: 10, item_id: 301, attribute_id: 23, attribute_option_id: 116, attribute_option_value: 'Normal' },
      { id: 11, item_id: 301, attribute_id: 24, attribute_option_id: 119, attribute_option_value: 'Note' },
    ],
  };
  const pool = createNotesMockPool(db);

  const drySummary = await runCvlNotesBackfill(pool, { apply: false });
  assert.equal(drySummary.scannedRows, 2);
  assert.equal(drySummary.convertedInPlace, 1);
  assert.equal(drySummary.mergedIntoExisting, 1);
  assert.equal(db.userNotes[0].note_field_key, CVL_NOTE_FIELD_KEY, 'Dry run must not mutate rows');
  assert.equal(db.userNotes[0].is_disabled, 0);

  const applySummary = await runCvlNotesBackfill(pool, { apply: true });
  assert.equal(applySummary.convertedInPlace, 1);
  assert.equal(applySummary.mergedIntoExisting, 1);
  assert.equal(db.userNotes[0].note_field_key, ORDER_NOTE_FIELD_KEY);
  assert.equal(db.userNotes[0].is_disabled, 1);
  assert.ok(
    db.itemAttributes?.some((a) => a.item_id === 301 && a.attribute_id === 24 && a.attribute_option_id === 120)
  );
  assert.equal(db.userNotes[1].note, 'CC đã note trước\nCVL bổ sung sau');
  assert.equal(db.userNotes[1].is_sticky, 1);
  assert.equal(db.userNotes[2].is_disabled, 1);

  // Second run must be a complete no-op
  const secondRun = await runCvlNotesBackfill(pool, { apply: true });
  assert.equal(secondRun.scannedRows, 0);
  assert.equal(secondRun.convertedInPlace, 0);
  assert.equal(secondRun.mergedIntoExisting, 0);
});
