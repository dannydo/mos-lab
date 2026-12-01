import assert from 'node:assert/strict';
import test from 'node:test';
import { AllocationLedgerService, type AllocationLedgerEventInput } from './allocation-ledger.service.js';

type Assignment = {
  legacyUserId: number;
  staffId: number | null;
  isRetained: boolean;
  retainedAt?: Date | null;
};
type LoosePayload = {
  where: { legacyUserId: number | { in: number[] } };
  update?: { staffId?: number | null; isRetained?: boolean; retainedAt?: Date | null };
  create?: { staffId?: number | null; isRetained?: boolean };
  data?: Record<string, unknown>;
};

function resolveWhereIds(legacyUserId: number | { in: number[] }): number[] {
  return typeof legacyUserId === 'number' ? [legacyUserId] : legacyUserId.in;
}

function createTransaction(initial: Assignment[], failLedger = false) {
  const assignments = new Map(initial.map((assignment) => [assignment.legacyUserId, { ...assignment }]));
  const events: AllocationLedgerEventInput[] = [];
  const counts = {
    queries: 0,
    ledgerCreateMany: 0,
    assignmentUpdateMany: 0,
    assignmentDeleteMany: 0,
    assignmentCreateMany: 0,
  };
  const tx = {
    crmCustomerAssignment: {
      findUnique: async ({ where }: { where: { legacyUserId: number } }) => {
        counts.queries += 1;
        return assignments.get(where.legacyUserId) || null;
      },
      findMany: async ({ where }: { where: { legacyUserId: { in: number[] } } }) => {
        counts.queries += 1;
        return where.legacyUserId.in.map((id) => assignments.get(id)).filter((row): row is Assignment => Boolean(row));
      },
      deleteMany: async ({ where }: { where: { legacyUserId: number | { in: number[] } } }) => {
        counts.queries += 1;
        counts.assignmentDeleteMany += 1;
        for (const id of resolveWhereIds(where.legacyUserId)) {
          assignments.delete(id);
        }
      },
      upsert: async ({ where, update, create }: LoosePayload) => {
        counts.queries += 1;
        const id = where.legacyUserId as number;
        const prior = assignments.get(id);
        assignments.set(id, {
          legacyUserId: id,
          staffId: prior ? (update?.staffId ?? null) : (create?.staffId ?? null),
          isRetained: prior ? (update?.isRetained ?? prior.isRetained) : (create?.isRetained ?? false),
        });
      },
      update: async ({ where, data }: LoosePayload) => {
        counts.queries += 1;
        const id = where.legacyUserId as number;
        const prior = assignments.get(id);
        if (prior) assignments.set(id, { ...prior, ...data });
      },
      updateMany: async ({ where, data }: LoosePayload) => {
        counts.queries += 1;
        counts.assignmentUpdateMany += 1;
        for (const id of resolveWhereIds(where.legacyUserId)) {
          const prior = assignments.get(id);
          if (prior) assignments.set(id, { ...prior, ...data });
        }
      },
      createMany: async ({
        data,
      }: {
        data: Array<{ legacyUserId: number; staffId: number | null; isRetained?: boolean }>;
      }) => {
        counts.queries += 1;
        counts.assignmentCreateMany += 1;
        for (const row of data) {
          assignments.set(row.legacyUserId, {
            legacyUserId: row.legacyUserId,
            staffId: row.staffId,
            isRetained: row.isRetained ?? false,
          });
        }
      },
    },
    crmAllocationLedgerEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        counts.queries += 1;
        if (failLedger) throw new Error('ledger write failed');
        events.push({
          customerId: data.legacyUserId as number,
          eventType: data.eventType as AllocationLedgerEventInput['eventType'],
          previousStaffId: data.previousStaffId as number | null,
          nextStaffId: data.nextStaffId as number | null,
          reason: data.reason as string | null,
          actionContext: data.actionContext as string | null,
        });
      },
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        counts.queries += 1;
        counts.ledgerCreateMany += 1;
        if (failLedger) throw new Error('ledger bulk write failed');
        for (const row of data) {
          events.push({
            customerId: row.legacyUserId as number,
            eventType: row.eventType as AllocationLedgerEventInput['eventType'],
            previousStaffId: row.previousStaffId as number | null,
            nextStaffId: row.nextStaffId as number | null,
            reason: row.reason as string | null,
            actionContext: row.actionContext as string | null,
          });
        }
      },
    },
  };
  return { tx, assignments, events, counts };
}

test('records each formerly uncovered ownership path as an immutable ledger event', async () => {
  const cases: Array<{
    eventType: AllocationLedgerEventInput['eventType'];
    actionContext: string;
    nextStaffId: number | null;
  }> = [
    { eventType: 'CAMPAIGN_RETURNED_TO_POOL', actionContext: 'CAMPAIGN_TRANSFER', nextStaffId: null },
    { eventType: 'CAMPAIGN_RETURNED_TO_POOL', actionContext: 'CAMPAIGN_REMOVE', nextStaffId: null },
    { eventType: 'CAMPAIGN_RETURNED_TO_POOL', actionContext: 'CAMPAIGN_BULK_REMOVE', nextStaffId: null },
    { eventType: 'TRANSFERRED', actionContext: 'ALLOCATION_BATCH_ACCEPTED', nextStaffId: 22 },
    { eventType: 'UNDO_REVERSED', actionContext: 'ASSIGNMENT_HISTORY_UNDO', nextStaffId: null },
    { eventType: 'STAFF_MERGED', actionContext: 'STAFF_MERGE', nextStaffId: 22 },
  ];
  for (const scenario of cases) {
    const { tx, assignments, events } = createTransaction([{ legacyUserId: 101, staffId: 11, isRetained: false }]);
    await AllocationLedgerService.setOwner(tx as never, {
      customerId: 101,
      eventType: scenario.eventType,
      previousStaffId: 11,
      nextStaffId: scenario.nextStaffId,
      actorStaffId: 1,
      reason: 'Manager-confirmed traceable change',
      actionContext: scenario.actionContext,
      deleteWhenPool: true,
    });
    assert.equal(events.length, 1, scenario.actionContext);
    assert.equal(events[0].eventType, scenario.eventType);
    assert.equal(events[0].actionContext, scenario.actionContext);
    assert.equal(assignments.get(101)?.staffId ?? null, scenario.nextStaffId);
  }
});

test('retention mutation appends its own ledger event', async () => {
  const { tx, assignments, events } = createTransaction([{ legacyUserId: 102, staffId: 11, isRetained: false }]);
  await AllocationLedgerService.changeRetention(tx as never, {
    customerId: 102,
    actorStaffId: 11,
    isRetained: true,
    reason: 'Booker đánh dấu giữ data',
    actionContext: 'CUSTOMER_RETENTION_TOGGLED',
  });
  assert.equal(assignments.get(102)?.isRetained, true);
  assert.equal(events[0].eventType, 'RETENTION_CHANGED');
});

test('a failed ledger write fails the combined ownership operation for transaction rollback', async () => {
  const { tx, assignments } = createTransaction([{ legacyUserId: 103, staffId: 11, isRetained: false }], true);
  const snapshot = new Map(Array.from(assignments, ([id, assignment]) => [id, { ...assignment }]));
  await assert.rejects(async () => {
    try {
      await AllocationLedgerService.setOwner(tx as never, {
        customerId: 103,
        eventType: 'TRANSFERRED',
        previousStaffId: 11,
        nextStaffId: 22,
        actorStaffId: 1,
        reason: 'Move requires immutable evidence',
      });
    } catch (error) {
      assignments.clear();
      for (const [id, assignment] of snapshot) assignments.set(id, assignment);
      throw error;
    }
  });
  assert.equal(assignments.get(103)?.staffId, 11);
});

test('owner-changing events reject missing reasons', async () => {
  const { tx } = createTransaction([{ legacyUserId: 104, staffId: 11, isRetained: false }]);
  await assert.rejects(
    AllocationLedgerService.setOwner(tx as never, {
      customerId: 104,
      eventType: 'RETURNED_TO_POOL',
      previousStaffId: 11,
      nextStaffId: null,
      actorStaffId: 1,
      deleteWhenPool: true,
    }),
    /requires a reason/
  );
});

test('setOwnerMany handles 600 mixed customers in O(chunks) queries', async () => {
  const initial: Assignment[] = [];
  // 1..200: non-retained assigned -> will be deleted when revoked to pool
  // 201..400: retained assigned -> will remain with staffId: null and isRetained: true
  // 401..600: unassigned/new -> will be created and assigned to staff 22
  for (let cid = 1; cid <= 200; cid++) {
    initial.push({ legacyUserId: cid, staffId: 11, isRetained: false });
  }
  for (let cid = 201; cid <= 400; cid++) {
    initial.push({ legacyUserId: cid, staffId: 11, isRetained: true });
  }

  const { tx, assignments, events, counts } = createTransaction(initial);
  const inputs = [
    ...Array.from({ length: 400 }, (_, i) => ({
      customerId: i + 1,
      eventType: 'RETURNED_TO_POOL' as const,
      nextStaffId: null,
      actorStaffId: 1,
      reason: 'Thu hồi hàng loạt',
      deleteWhenPool: true,
    })),
    ...Array.from({ length: 200 }, (_, i) => ({
      customerId: 401 + i,
      eventType: 'ACCEPTED' as const,
      nextStaffId: 22,
      actorStaffId: 1,
      reason: 'Phân bổ mới',
    })),
  ];

  await AllocationLedgerService.setOwnerMany(tx as never, inputs);

  assert.equal(events.length, 600);
  assert.ok(counts.queries <= 15, `expected <= 15 queries, got ${counts.queries}`);
  assert.equal(assignments.get(1), undefined);
  assert.equal(assignments.get(200), undefined);
  assert.deepEqual(assignments.get(201), {
    legacyUserId: 201,
    staffId: null,
    isRetained: true,
    expiresAt: null,
    assignedDurationDays: null,
    assignedBy: 1,
    assignedAt: assignments.get(201)?.['assignedAt' as keyof Assignment],
  });
  assert.equal(assignments.get(401)?.staffId, 22);
  assert.equal(assignments.get(600)?.staffId, 22);
});

test('setOwnerMany validates reasons before performing any DB write', async () => {
  const { tx, assignments, events, counts } = createTransaction([{ legacyUserId: 10, staffId: 11, isRetained: false }]);
  await assert.rejects(
    AllocationLedgerService.setOwnerMany(tx as never, [
      {
        customerId: 10,
        eventType: 'RETURNED_TO_POOL',
        nextStaffId: null,
        actorStaffId: 1,
        deleteWhenPool: true,
      },
    ]),
    /requires a reason/
  );
  assert.equal(events.length, 0);
  assert.equal(assignments.get(10)?.staffId, 11);
  assert.equal(counts.assignmentDeleteMany, 0);
  assert.equal(counts.assignmentUpdateMany, 0);
  assert.equal(counts.assignmentCreateMany, 0);
  assert.equal(counts.ledgerCreateMany, 0);
});

test('appendMany chunks 600 events into 2 createMany calls', async () => {
  const { tx, events, counts } = createTransaction([]);
  const inputs: AllocationLedgerEventInput[] = Array.from({ length: 600 }, (_, i) => ({
    customerId: i + 1,
    eventType: 'RANDOM_SELECTED',
    actorStaffId: 1,
    reason: 'Bulk selection',
  }));

  await AllocationLedgerService.appendMany(tx as never, inputs);

  assert.equal(events.length, 600);
  assert.equal(counts.ledgerCreateMany, 2);
});

test('changeRetentionMany updates retained rows and appends ledger events in bulk', async () => {
  const now = new Date('2026-12-01T00:00:00.000Z');
  const initial: Assignment[] = [
    { legacyUserId: 1, staffId: 11, isRetained: false },
    { legacyUserId: 2, staffId: 11, isRetained: false },
    { legacyUserId: 3, staffId: null, isRetained: false },
  ];
  const { tx, assignments, events, counts } = createTransaction(initial);

  await AllocationLedgerService.changeRetentionMany(tx as never, [
    { customerId: 1, actorStaffId: 11, isRetained: true, reason: 'Giữ data', occurredAt: now },
    { customerId: 2, actorStaffId: 11, isRetained: true, reason: 'Giữ data', occurredAt: now },
    { customerId: 3, actorStaffId: 11, isRetained: true, reason: 'Giữ data', occurredAt: now },
  ]);

  assert.equal(assignments.get(1)?.isRetained, true);
  assert.equal(assignments.get(2)?.isRetained, true);
  assert.equal(assignments.get(3)?.isRetained, false);
  assert.equal(events.length, 2);
  assert.equal(counts.assignmentUpdateMany, 1);
  assert.equal(counts.ledgerCreateMany, 1);
});
