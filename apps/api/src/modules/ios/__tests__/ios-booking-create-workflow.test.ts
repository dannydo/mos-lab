import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createIosDualModeBooking } from '../services/ios-booking-create.service.js';
import {
  listIosAssignableSpecialists,
  normalizeIosBookingChannel,
} from '../services/ios-booking-create-staff.helper.js';
import type { CrmConfigStoreAdapter } from '../services/ios-overrides.service.js';
import type { IosAuthContext } from '../services/ios-auth.service.js';

function makeMemoryStore(): CrmConfigStoreAdapter {
  const map = new Map<string, string>();
  return {
    getOne: async (key: string) => map.get(key) ?? null,
    getMany: async (keys: string[]) => {
      const out = new Map<string, string>();
      for (const k of keys) {
        const v = map.get(k);
        if (v !== undefined) out.set(k, v);
      }
      return out;
    },
    getByPrefix: async (prefix: string) => {
      const out = new Map<string, string>();
      for (const [k, v] of map.entries()) {
        if (k.startsWith(prefix)) out.set(k, v);
      }
      return out;
    },
    upsert: async (key: string, val: string) => {
      map.set(key, val);
    },
    remove: async (key: string) => {
      map.delete(key);
    },
    removeByPrefix: async (prefix: string) => {
      for (const k of Array.from(map.keys())) {
        if (k.startsWith(prefix)) map.delete(k);
      }
    },
  };
}

const cvlActor: IosAuthContext = {
  id: 35,
  username: 'hanembe',
  displayName: 'Hân Em Bé',
  role: 'cv_plus',
  careerTier: 'CVL',
  legacyStaffId: 52648,
  clientStoreId: 6,
  teamCodes: ['CVL'],
  isTrainingMentee: false,
};

const ccActor: IosAuthContext = {
  id: 22,
  username: 'diemhuong',
  displayName: 'Diễm Hương',
  role: 'cc',
  careerTier: 'CC',
  legacyStaffId: 37790,
  clientStoreId: 6,
  teamCodes: ['CC'],
  isTrainingMentee: false,
};

test('UI-010: CVL role forces assignedStaffId to actorStaffId even when assignedStaffId=0 is passed', async () => {
  const store = makeMemoryStore();
  const res = await createIosDualModeBooking(
    null,
    cvlActor,
    {
      simulationMode: true,
      customerMode: 'NEW',
      customerName: 'Chị Test CVL',
      assignedStaffId: 0,
      date: '2026-12-08',
      timeSlot: '10:30',
    },
    store
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.booking?.assignedStaffId, cvlActor.legacyStaffId);
  assert.equal(res.payload.booking?.isUnassignedQueue, false);
});

test('CC / CVLL / ADMIN defaults to Đầu tua (assignedStaffId=0) when omitted, or assigns selected specialist', async () => {
  const store = makeMemoryStore();
  const headQueueRes = await createIosDualModeBooking(
    null,
    ccActor,
    {
      simulationMode: true,
      customerMode: 'NEW',
      customerName: 'Chị Đầu Tua',
      date: '2026-12-08',
      timeSlot: '11:00',
    },
    store
  );
  assert.equal(headQueueRes.statusCode, 200);
  assert.equal(headQueueRes.payload.booking?.assignedStaffId, 0);
  assert.equal(headQueueRes.payload.booking?.assignedStaffName, 'Chờ phân công (Đầu tua)');
  assert.equal(headQueueRes.payload.booking?.isUnassignedQueue, true);

  const explicitRes = await createIosDualModeBooking(
    null,
    ccActor,
    {
      simulationMode: true,
      customerMode: 'NEW',
      customerName: 'Chị Book Đích Danh',
      assignedStaffId: 46272,
      date: '2026-12-08',
      timeSlot: '14:00',
    },
    store
  );
  assert.equal(explicitRes.statusCode, 200);
  assert.equal(explicitRes.payload.booking?.assignedStaffId, 46272);
  assert.equal(explicitRes.payload.booking?.assignedStaffName, 'Thảo Ly');
  assert.equal(explicitRes.payload.booking?.isUnassignedQueue, false);
  assert.equal(explicitRes.payload.booking?.isBookedInAdvance, true);
});

test('LASH_SERVICE default excludes Removal and picks non-Removal fallback when serviceId is omitted', async () => {
  const store = makeMemoryStore();
  const res = await createIosDualModeBooking(
    null,
    ccActor,
    {
      simulationMode: true,
      customerMode: 'NEW',
      customerName: 'Chị Walk-in',
      date: '2026-12-08',
      timeSlot: '10:00',
    },
    store
  );
  assert.equal(res.statusCode, 200);
  assert.notEqual(res.payload.booking?.serviceType, 'Removal');
  assert.notEqual(res.payload.booking?.serviceName, 'Tháo Mi (Removal)');
});

test('normalizeIosBookingChannel validates allowed channels and falls back safely', () => {
  assert.equal(normalizeIosBookingChannel('WalkIn', 'CC'), 'WalkIn');
  assert.equal(normalizeIosBookingChannel('Zalo', 'WalkIn'), 'Zalo');
  assert.equal(normalizeIosBookingChannel('Hotline', 'CC'), 'Hotline');
  assert.equal(normalizeIosBookingChannel('INVALID_CHANNEL', 'CC'), 'CC');
});

test('listIosAssignableSpecialists returns store-sorted specialist list in isolated env', async () => {
  const list = await listIosAssignableSpecialists(null, 6);
  assert.ok(list.length > 0);
  assert.equal(list[0].storeId, 6);
});

test('Lookup SQL contract includes both Customer and Client providers for newly created customers', () => {
  const lookupSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/modules/ios/services/ios-booking-create-lookup.helper.ts'),
    'utf8'
  );
  const routesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/modules/ios/routes.ts'), 'utf8');
  assert.ok(lookupSrc.includes("provider IN ('Customer', 'Client')"));
  assert.ok(routesSrc.includes("provider IN ('Customer', 'Client')"));
});
