import assert from 'node:assert/strict';
import test from 'node:test';
import { encrypt } from '../../utils/crypto.js';
import {
  acquirePoolLease,
  heartbeatPoolLease,
  MAX_LEASE_DURATION_MS,
  releasePoolLease,
} from './omicall-sip-pool.service.js';
import { releasePoolLeaseByWebhook, resolveStaffIdFromLeaseHistory } from './omicall-sip-pool-attribution.service.js';

function createInMemoryPoolFastify(initialSlots: Array<{ extension: string; poolGroup?: string }>) {
  let nextLogId = 1;
  const slots = initialSlots.map((item, idx) => ({
    id: idx + 1,
    extension: item.extension,
    sipPassword: encrypt(`pw_${item.extension}`),
    phoneNumber: null as string | null,
    poolGroup: item.poolGroup || 'TELESALES_POOL',
    allocationMode: 'SHARED_POOL',
    dedicatedStaffId: null as number | null,
    isActive: true,
    leasedByStaffId: null as number | null,
    leaseToken: null as string | null,
    leasedAt: null as Date | null,
    leaseExpiresAt: null as Date | null,
    lastCallUuid: null as string | null,
    lastUsedAt: null as Date | null,
  }));
  const leaseLogs: Array<Record<string, any>> = [];
  const staffRows = new Map<number, string>([
    [18, 'Ngọc Điệp'],
    [22, 'Bích Phượng'],
    [70, 'Thanh Vũ'],
    [71, 'Thuý Kiều'],
  ]);

  const matchesOrExpiry = (slot: any, clause: any) => {
    if (!clause) return true;
    if (clause.OR) {
      return clause.OR.some((sub: any) => matchesOrExpiry(slot, sub));
    }
    if ('leasedByStaffId' in clause && clause.leasedByStaffId === null) {
      return slot.leasedByStaffId === null;
    }
    if (clause.leaseExpiresAt?.lte) {
      return (
        slot.leaseExpiresAt !== null && new Date(slot.leaseExpiresAt).getTime() <= clause.leaseExpiresAt.lte.getTime()
      );
    }
    return true;
  };

  const fastify = {
    prisma: {
      crm: {
        crmStaff: {
          findMany: async ({ where }: any) => {
            const ids: number[] = where?.id?.in || [];
            return ids.map((id) => ({ id, displayName: staffRows.get(id) || `Staff #${id}` }));
          },
        },
        crmOmicallSipPool: {
          count: async ({ where }: any) =>
            slots.filter(
              (s) =>
                (!where?.poolGroup || s.poolGroup === where.poolGroup) &&
                (!where?.allocationMode || s.allocationMode === where.allocationMode) &&
                (where?.isActive === undefined || s.isActive === where.isActive)
            ).length,
          findMany: async ({ where, orderBy }: any) => {
            let list = slots.filter((s) => {
              if (where?.poolGroup && s.poolGroup !== where.poolGroup) return false;
              if (where?.allocationMode && s.allocationMode !== where.allocationMode) return false;
              if (where?.isActive !== undefined && s.isActive !== where.isActive) return false;
              if (where?.leasedByStaffId !== undefined && s.leasedByStaffId !== where.leasedByStaffId) return false;
              if (where?.leaseToken !== undefined && s.leaseToken !== where.leaseToken) return false;
              return true;
            });
            if (Array.isArray(orderBy) && orderBy[0]?.lastUsedAt === 'asc') {
              list = [...list].sort((a, b) => {
                const ta = a.lastUsedAt ? a.lastUsedAt.getTime() : 0;
                const tb = b.lastUsedAt ? b.lastUsedAt.getTime() : 0;
                if (ta !== tb) return ta - tb;
                return a.id - b.id;
              });
            }
            return list.map((s) => ({ ...s }));
          },
          findFirst: async ({ where }: any) => {
            const found = slots.find((s) => {
              if (where?.leasedByStaffId !== undefined) {
                if (typeof where.leasedByStaffId === 'object' && where.leasedByStaffId?.not === null) {
                  if (s.leasedByStaffId === null) return false;
                } else if (s.leasedByStaffId !== where.leasedByStaffId) {
                  return false;
                }
              }
              if (where?.leaseToken !== undefined && s.leaseToken !== where.leaseToken) return false;
              if (where?.lastCallUuid !== undefined && s.lastCallUuid !== where.lastCallUuid) return false;
              if (where?.extension !== undefined && s.extension !== where.extension) return false;
              if (where?.allocationMode !== undefined && s.allocationMode !== where.allocationMode) return false;
              return true;
            });
            return found ? { ...found } : null;
          },
          update: async ({ where, data }: any) => {
            const idx = slots.findIndex((s) => s.id === where.id);
            if (idx === -1) throw new Error('Not found');
            slots[idx] = { ...slots[idx], ...data };
            return { ...slots[idx] };
          },
          updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (let i = 0; i < slots.length; i++) {
              const s = slots[i];
              if (where?.id !== undefined && s.id !== where.id) continue;
              if (where?.isActive !== undefined && s.isActive !== where.isActive) continue;
              if (where?.allocationMode !== undefined && s.allocationMode !== where.allocationMode) continue;
              if (where?.leasedByStaffId !== undefined && s.leasedByStaffId !== where.leasedByStaffId) continue;
              if (where?.leaseToken !== undefined && s.leaseToken !== where.leaseToken) continue;
              if (!matchesOrExpiry(s, where)) continue;
              slots[i] = { ...s, ...data };
              count++;
            }
            return { count };
          },
        },
        crmOmicallSipLeaseLog: {
          create: async ({ data }: any) => {
            const row = { id: nextLogId++, releasedAt: null, releaseReason: null, callUuid: null, ...data };
            leaseLogs.push(row);
            return { ...row };
          },
          findFirst: async ({ where }: any) => {
            const matches = leaseLogs.filter((l) => !where?.callUuid || l.callUuid === where.callUuid);
            return matches.length > 0 ? { ...matches[matches.length - 1] } : null;
          },
          findMany: async ({ where }: any) =>
            leaseLogs
              .filter((l) => {
                if (where?.extension && l.extension !== where.extension) return false;
                if (where?.leasedAt?.gte && new Date(l.leasedAt) < where.leasedAt.gte) return false;
                if (where?.leasedAt?.lte && new Date(l.leasedAt) > where.leasedAt.lte) return false;
                return true;
              })
              .sort((a, b) => b.id - a.id),
          updateMany: async ({ where, data }: any) => {
            let count = 0;
            for (const row of leaseLogs) {
              if (where?.poolSlotId !== undefined && row.poolSlotId !== where.poolSlotId) continue;
              if (where?.staffId !== undefined && row.staffId !== where.staffId) continue;
              if (where?.leaseToken !== undefined && row.leaseToken !== where.leaseToken) continue;
              if (where?.releasedAt === null && row.releasedAt !== null) continue;
              Object.assign(row, data);
              count++;
            }
            return { count };
          },
        },
      },
    },
  } as SafeAny;

  return { fastify, slots, leaseLogs };
}

test('3-SIP TELESALES_POOL rotates LRU, exhausts on 4th caller, and attributes CDR via lease logs', async () => {
  const { fastify, leaseLogs } = createInMemoryPoolFastify([
    { extension: '101' },
    { extension: '102' },
    { extension: '103' },
  ]);

  const t0 = new Date('2026-12-03T04:00:00Z');
  const l1 = await acquirePoolLease(fastify, {
    staffId: 18,
    poolGroup: 'TELESALES_POOL',
    customerPhone: '0901111111',
    outboundHotlineMode: 'ROTATE',
    now: t0,
  });
  const l2 = await acquirePoolLease(fastify, {
    staffId: 22,
    poolGroup: 'TELESALES_POOL',
    customerPhone: '0902222222',
    outboundHotlineMode: 'ROTATE',
    now: new Date(t0.getTime() + 1000),
  });
  const l3 = await acquirePoolLease(fastify, {
    staffId: 70,
    poolGroup: 'TELESALES_POOL',
    customerPhone: '0903333333',
    outboundHotlineMode: 'ROTATE',
    now: new Date(t0.getTime() + 2000),
  });

  assert.equal(l1.kind, 'ok');
  assert.equal(l2.kind, 'ok');
  assert.equal(l3.kind, 'ok');
  if (l1.kind === 'ok' && l2.kind === 'ok' && l3.kind === 'ok') {
    assert.deepEqual([l1.lease.sipUser, l2.lease.sipUser, l3.lease.sipUser], ['101', '102', '103']);
    assert.equal(l1.lease.sipPassword, 'pw_101');

    // Idempotent re-acquire returns same slot for staffId 18
    const reacquired = await acquirePoolLease(fastify, {
      staffId: 18,
      poolGroup: 'TELESALES_POOL',
      outboundHotlineMode: 'ROTATE',
      now: new Date(t0.getTime() + 3000),
    });
    assert.equal(reacquired.kind, 'ok');
    if (reacquired.kind === 'ok') {
      assert.equal(reacquired.lease.sipUser, '101');
    }

    // 4th concurrent telesales hits strict POOL_EXHAUSTED
    const l4 = await acquirePoolLease(fastify, {
      staffId: 71,
      poolGroup: 'TELESALES_POOL',
      customerPhone: '0904444444',
      outboundHotlineMode: 'ROTATE',
      now: new Date(t0.getTime() + 4000),
    });
    assert.equal(l4.kind, 'exhausted');
    if (l4.kind === 'exhausted') {
      assert.equal(l4.status.busySlots, 3);
      assert.equal(l4.status.availableSlots, 0);
      assert.equal(l4.status.activeCallers.length, 3);
    }

    // Bind callUuid via heartbeat & enforce 30-min max cap
    const hb = await heartbeatPoolLease(fastify, {
      staffId: 22,
      leaseToken: l2.lease.leaseToken,
      callUuid: 'uuid-staff-22',
      now: new Date(t0.getTime() + 20_000),
    });
    assert.equal(hb.ok, true);
    const overMax = await heartbeatPoolLease(fastify, {
      staffId: 22,
      leaseToken: l2.lease.leaseToken,
      now: new Date(t0.getTime() + MAX_LEASE_DURATION_MS + 5000),
    });
    assert.equal(overMax.ok, false);

    // Release staff 18 explicitly -> staff 71 immediately rotates onto 101
    await releasePoolLease(fastify, {
      staffId: 18,
      leaseToken: l1.lease.leaseToken,
      reason: 'hangup',
      now: new Date(t0.getTime() + 25_000),
    });
    const l4After = await acquirePoolLease(fastify, {
      staffId: 71,
      poolGroup: 'TELESALES_POOL',
      customerPhone: '0904444444',
      outboundHotlineMode: 'ROTATE',
      now: new Date(t0.getTime() + 26_000),
    });
    assert.equal(l4After.kind, 'ok');
    if (l4After.kind === 'ok') {
      assert.equal(l4After.lease.sipUser, '101');
    }

    // Webhook hangup auto-releases staff 22's slot 102
    const webhookReleased = await releasePoolLeaseByWebhook(fastify, {
      extension: '102',
      callUuid: 'uuid-staff-22',
      now: new Date(t0.getTime() + 30_000),
    });
    assert.equal(webhookReleased, true);

    // Historical CDR attribution resolves exact staff by callUuid or time+phone window
    const byUuid = await resolveStaffIdFromLeaseHistory(fastify, {
      extension: '102',
      callUuid: 'uuid-staff-22',
      customerPhone: '0902222222',
      timeStartCall: new Date(t0.getTime() + 1500),
    });
    assert.equal(byUuid, 22);

    const byWindow = await resolveStaffIdFromLeaseHistory(fastify, {
      extension: '101',
      callUuid: null,
      customerPhone: '0901111111',
      timeStartCall: new Date(t0.getTime() + 5000),
    });
    assert.equal(byWindow, 18);
    assert.equal(leaseLogs.length, 4);
  }
});

test('Expired stale lease is automatically taken over by the next caller', async () => {
  const { fastify, leaseLogs } = createInMemoryPoolFastify([{ extension: '108', poolGroup: 'CSKH' }]);
  const t0 = new Date('2026-12-03T04:00:00Z');

  const first = await acquirePoolLease(fastify, {
    staffId: 13,
    poolGroup: 'CSKH',
    outboundHotlineMode: 'ROTATE',
    now: t0,
  });
  assert.equal(first.kind, 'ok');

  // After 95s without heartbeat, staff 47 takes over cleanly
  const second = await acquirePoolLease(fastify, {
    staffId: 47,
    poolGroup: 'CSKH',
    outboundHotlineMode: 'ROTATE',
    now: new Date(t0.getTime() + 95_000),
  });
  assert.equal(second.kind, 'ok');
  assert.equal(leaseLogs[0].releaseReason, 'expired_takeover');
});
