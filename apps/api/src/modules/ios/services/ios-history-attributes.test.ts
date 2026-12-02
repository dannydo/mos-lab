import assert from 'node:assert/strict';
import test from 'node:test';
import type mysql from 'mysql2/promise';
import type { LashHistoryItem } from '@mos-lab/shared';
import {
  attachLashHistoryAttributesAndStaff,
  LashHistoryAttrMeta,
  LastVisitSpecSummaryTarget,
} from './ios-history-attributes.helper.js';

function createMockHistoryPool(params: {
  attrRows?: Array<Record<string, unknown>>;
  bonusRows?: Array<Record<string, unknown>>;
  noteRows?: Array<Record<string, unknown>>;
  staffRows?: Array<Record<string, unknown>>;
}): mysql.Pool {
  return {
    async query(sql: string) {
      const lower = sql.toLowerCase();
      if (lower.includes('from item_attribute_value')) {
        return [params.attrRows || [], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      if (lower.includes('from staff_bonus')) {
        return [params.bonusRows || [], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      if (lower.includes('from user_note')) {
        return [params.noteRows || [], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      if (lower.includes('from user_profile')) {
        return [params.staffRows || [], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
      }
      return [[], []] as unknown as [mysql.RowDataPacket[], mysql.FieldPacket[]];
    },
  } as unknown as mysql.Pool;
}

test('attachLashHistoryAttributesAndStaff hydrates Classic 660 Refill (1D 110 sợi) from item_attribute_value without falling back to 70 sợi (MOS-BUG-281)', async () => {
  const historyByUser = new Map<number, LashHistoryItem[]>([
    [
      42648,
      [
        {
          orderId: 339076,
          date: '07/11/2026',
          serviceName: 'Classic 660 Refill',
          staffName: 'Tuyết Trinh',
        },
      ],
    ],
  ]);

  const historyMeta: LashHistoryAttrMeta[] = [
    {
      userId: 42648,
      itemIndex: 0,
      orderId: 339076,
      upperOsId: 368090,
      upperServiceId: 93, // Classic 660 Refill
      upperServiceKey: 'new-classic-660-refill',
      upperServiceName: 'Classic 660 Refill',
      upperAttrGroupKey: 'b0fe3bf2460d80ae8cd51643',
      bookerStaffId: 43554,
      assignedStaffId: 34806,
      checkInStaffId: 48026,
      checkOutStaffId: 48026,
    },
  ];

  const lastVisitSpecsMap = new Map<number, LastVisitSpecSummaryTarget>([
    [
      42648,
      {
        serviceKey: 'new-classic-660-refill',
        material: 'Classic 1D',
        volume: '1D',
        count: '110 sợi',
      },
    ],
  ]);

  const pool = createMockHistoryPool({
    attrRows: [
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 13, val: '1D' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 11, val: '10' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 11, val: '8' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 11, val: '9' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 14, val: 'Đen' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 9, val: 'C' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 12, val: '110' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 15, val: '0.10' },
      { groupKey: 'b0fe3bf2460d80ae8cd51643', itemGroupId: '50', attribute_id: 10, val: 'Doll' },
    ],
    noteRows: [{ order_id: 339076, note: '-Kh nay chị làm lại 8-9-10 chị thíc hơn' }],
    staffRows: [
      { user_id: 43554, full_name: 'Tâm Nguyễn', avatar: null },
      { user_id: 34806, full_name: 'Tuyết Trinh', avatar: null },
      { user_id: 48026, full_name: 'Diễm Hương', avatar: null },
    ],
  });

  await attachLashHistoryAttributesAndStaff({
    pool,
    historyByUser,
    historyMeta,
    overrides: {},
    lastVisitSpecsMap,
    latestUpperOsIds: [368090],
    osToUserMap: new Map([[368090, { userId: 42648, serviceKey: 'new-classic-660-refill' }]]),
  });

  const item = historyByUser.get(42648)?.[0];
  assert.ok(item);
  assert.equal(item.attributes?.fanCount, '110 sợi');
  assert.equal(item.attributes?.volume, '1D');
  assert.equal(item.attributes?.style, 'Doll');
  assert.equal(item.attributes?.curl, 'C');
  assert.equal(item.attributes?.length, '8-9-10 mm');
  assert.equal(item.attributes?.thickness, '0.10 mm');
  assert.equal(item.attributes?.notes, '-Kh nay chị làm lại 8-9-10 chị thíc hơn');
  assert.equal(item.staffMembers?.bookedBy?.name, 'Tâm Nguyễn');
  assert.equal(item.staffMembers?.lashedBy?.name, 'Tuyết Trinh');
  assert.equal(item.staffMembers?.checkOutBy?.name, 'Diễm Hương');
  assert.equal(lastVisitSpecsMap.get(42648)?.style, 'Doll');
  assert.equal(lastVisitSpecsMap.get(42648)?.count, '110 sợi');
});

test('attachLashHistoryAttributesAndStaff falls back to Classic 660 SKU count (110 sợi) when legacy attrs & bonus are absent', async () => {
  const historyByUser = new Map<number, LashHistoryItem[]>([
    [
      42648,
      [
        {
          orderId: 339076,
          date: '07/11/2026',
          serviceName: 'Classic 660 Refill',
          staffName: 'Tuyết Trinh',
        },
      ],
    ],
  ]);

  await attachLashHistoryAttributesAndStaff({
    pool: createMockHistoryPool({}),
    historyByUser,
    historyMeta: [
      {
        userId: 42648,
        itemIndex: 0,
        orderId: 339076,
        upperOsId: 368090,
        upperServiceId: 93,
        upperServiceKey: 'new-classic-660-refill',
        upperServiceName: 'Classic 660 Refill',
      },
    ],
    overrides: {},
    lastVisitSpecsMap: new Map(),
    latestUpperOsIds: [],
    osToUserMap: new Map(),
  });

  const item = historyByUser.get(42648)?.[0];
  assert.equal(item?.attributes?.fanCount, '110 sợi');
});
