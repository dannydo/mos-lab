import assert from 'node:assert/strict';
import test from 'node:test';
import type { CreateAllocationBatchDto } from '@mos-lab/shared';
import { AllocationService } from '../../../allocation/allocation.service.js';
import { ALLOCATION_BULK_TX_OPTIONS } from '../../../allocation/allocation-ledger.service.js';
import { registerCustomerAssignRevokeRoutes } from './assign-revoke.routes.js';

type RouteHandler = (request: Record<string, unknown>, reply: Record<string, unknown>) => Promise<unknown>;

interface AssignmentRow {
  legacyUserId: number;
  staffId: number | null;
  isRetained: boolean;
  assignedBy?: number | null;
  assignedAt?: Date;
  retainedAt?: Date | null;
}

interface BatchRow {
  id: number;
  batchCode: string;
  bookerId: number;
  campaignId: number | null;
  status: string;
  recalledAt?: Date | null;
}

interface BatchItemRow {
  id: number;
  batchId: number;
  customerId: number;
  status: string;
}

function createHarness(opts: { assignments: AssignmentRow[]; batches: BatchRow[]; batchItems: BatchItemRow[] }) {
  const assignments = new Map(opts.assignments.map((a) => [a.legacyUserId, { ...a }]));
  const batches = new Map(opts.batches.map((b) => [b.id, { ...b }]));
  const batchItems = opts.batchItems.map((bi) => ({ ...bi }));
  const ledgerEvents: Array<Record<string, unknown>> = [];
  const historyRows: Array<Record<string, unknown>> = [];
  const txCalls: Array<{ options: unknown }> = [];
  const counts = { totalQueries: 0 };

  const matchIn = (val: unknown, candidate: number) =>
    typeof val === 'number'
      ? candidate === val
      : Boolean(val && typeof val === 'object' && 'in' in val && (val as { in: number[] }).in.includes(candidate));

  const crm = {
    crmCustomerAssignment: {
      findMany: async ({ where }: { where: { legacyUserId: { in: number[] }; staffId?: { not: null } } }) => {
        counts.totalQueries += 1;
        return where.legacyUserId.in
          .map((id) => assignments.get(id))
          .filter((row): row is AssignmentRow => {
            if (!row) return false;
            if (where.staffId?.not === null && row.staffId === null) return false;
            return true;
          });
      },
      deleteMany: async ({ where }: { where: { legacyUserId: number | { in: number[] } } }) => {
        counts.totalQueries += 1;
        for (const id of Array.from(assignments.keys())) {
          if (matchIn(where.legacyUserId, id)) assignments.delete(id);
        }
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { legacyUserId: number | { in: number[] } };
        data: Record<string, unknown>;
      }) => {
        counts.totalQueries += 1;
        for (const [id, row] of assignments) {
          if (matchIn(where.legacyUserId, id)) assignments.set(id, { ...row, ...data });
        }
      },
      createMany: async ({ data }: { data: AssignmentRow[] }) => {
        counts.totalQueries += 1;
        for (const row of data) assignments.set(row.legacyUserId, { ...row });
      },
    },
    crmAllocationBatchItem: {
      findMany: async ({
        where,
        distinct,
      }: {
        where: { customerId?: { in: number[] }; batchId?: { in: number[] }; status: string | { in: string[] } };
        distinct?: string[];
      }) => {
        counts.totalQueries += 1;
        const statuses = typeof where.status === 'string' ? [where.status] : where.status.in;
        const filtered = batchItems.filter((item) => {
          if (where.customerId && !where.customerId.in.includes(item.customerId)) return false;
          if (where.batchId && !where.batchId.in.includes(item.batchId)) return false;
          return statuses.includes(item.status);
        });
        const hydrated = filtered.map((item) => ({ ...item, batch: batches.get(item.batchId)! }));
        if (distinct?.includes('batchId')) {
          const seen = new Set<number>();
          return hydrated.filter((item) => {
            if (seen.has(item.batchId)) return false;
            seen.add(item.batchId);
            return true;
          });
        }
        return hydrated;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { customerId: { in: number[] }; status: { in: string[] } };
        data: { status: string };
      }) => {
        counts.totalQueries += 1;
        for (const item of batchItems) {
          if (where.customerId.in.includes(item.customerId) && where.status.in.includes(item.status)) {
            item.status = data.status;
          }
        }
      },
    },
    crmAllocationBatch: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: { in: number[] }; status: string };
        data: { status: string; recalledAt?: Date };
      }) => {
        counts.totalQueries += 1;
        for (const id of where.id.in) {
          const batch = batches.get(id);
          if (batch && batch.status === where.status) {
            batch.status = data.status;
            batch.recalledAt = data.recalledAt;
          }
        }
      },
    },
    crmAllocationLedgerEvent: {
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        counts.totalQueries += 1;
        ledgerEvents.push(...data);
      },
    },
    crmAssignmentHistory: {
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        counts.totalQueries += 1;
        historyRows.push(...data);
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>, options?: unknown) => {
      txCalls.push({ options });
      return fn(crm);
    },
  };

  const routes = new Map<string, RouteHandler>();
  const fastify = {
    post: (path: string, _opts: unknown, handler: RouteHandler) => {
      routes.set(path, handler);
    },
    prisma: { crm },
    log: { error: () => {} },
  };
  registerCustomerAssignRevokeRoutes(fastify as never);

  const invoke = async (path: string, body: Record<string, unknown>) => {
    const handler = routes.get(path)!;
    let statusCode = 200;
    const reply = {
      status: (code: number) => {
        statusCode = code;
        return { send: (payload: unknown) => ({ statusCode, payload }) };
      },
    };
    const res = await handler({ body, user: { id: 1, role: 'admin' } }, reply);
    if (res && typeof res === 'object' && 'statusCode' in res) {
      return res as { statusCode: number; payload: Record<string, unknown> };
    }
    return { statusCode, payload: res as Record<string, unknown> };
  };

  return { invoke, assignments, batches, batchItems, ledgerEvents, historyRows, txCalls, counts };
}

test('POST /customers/revoke revokes 600 customers back to pool in O(chunks) queries and recalls batch items', async () => {
  const customerIds = Array.from({ length: 600 }, (_, i) => i + 1);
  const assignments: AssignmentRow[] = customerIds.map((id) => ({
    legacyUserId: id,
    staffId: 10,
    isRetained: id > 500, // 501..600 are retained
  }));
  const batches: BatchRow[] = [
    { id: 1, batchCode: 'alloc_pending', bookerId: 10, campaignId: null, status: 'PENDING_ACCEPT' },
    { id: 2, batchCode: 'alloc_accepted', bookerId: 10, campaignId: null, status: 'ACCEPTED' },
  ];
  const batchItems: BatchItemRow[] = [
    ...Array.from({ length: 300 }, (_, i) => ({
      id: i + 1,
      batchId: 1,
      customerId: i + 1,
      status: 'PENDING_ACCEPT',
    })),
    ...Array.from({ length: 300 }, (_, i) => ({
      id: 301 + i,
      batchId: 2,
      customerId: 301 + i,
      status: 'ACCEPTED',
    })),
  ];

  const h = createHarness({ assignments, batches, batchItems });
  const res = await h.invoke('/customers/revoke', {
    customerIds,
    reason: 'Yêu cầu thu hồi từ Quản lý',
    targetStaffId: null,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.success, true);
  assert.equal(res.payload.revokedCount, 600);
  assert.equal(res.payload.skippedUnassignedCount, 0);

  assert.equal(h.txCalls.length, 1);
  assert.deepEqual(h.txCalls[0].options, ALLOCATION_BULK_TX_OPTIONS);

  // Non-retained deleted, retained preserved with staffId: null
  assert.equal(h.assignments.get(1), undefined);
  assert.equal(h.assignments.get(500), undefined);
  assert.equal(h.assignments.get(501)?.staffId, null);
  assert.equal(h.assignments.get(501)?.isRetained, true);
  assert.equal(h.assignments.get(600)?.staffId, null);

  // Ghost batch items recalled; empty PENDING_ACCEPT batch recalled; ACCEPTED batch stays ACCEPTED
  assert.ok(h.batchItems.every((item) => item.status === 'RECALLED'));
  assert.equal(h.batches.get(1)?.status, 'RECALLED');
  assert.equal(h.batches.get(2)?.status, 'ACCEPTED');

  assert.equal(h.ledgerEvents.length, 600);
  assert.ok(h.ledgerEvents.every((e) => e.eventType === 'RETURNED_TO_POOL' && e.nextStaffId === null));
  assert.equal(h.historyRows.length, 600);
  assert.ok(h.historyRows.every((r) => r.actionType === 'REVOKE'));
  assert.ok(h.counts.totalQueries <= 20, `expected <= 20 queries, got ${h.counts.totalQueries}`);
});

test('POST /customers/revoke with targetStaffId transfers 600 customers using bulk recall + createBatch', async () => {
  const customerIds = Array.from({ length: 600 }, (_, i) => i + 1);
  const assignments: AssignmentRow[] = customerIds.map((id) => ({
    legacyUserId: id,
    staffId: 10,
    isRetained: false,
  }));
  const batches: BatchRow[] = [{ id: 1, batchCode: 'alloc_src', bookerId: 10, campaignId: 9, status: 'ACCEPTED' }];
  const batchItems: BatchItemRow[] = customerIds.map((id) => ({
    id,
    batchId: 1,
    customerId: id,
    status: 'ACCEPTED',
  }));

  const h = createHarness({ assignments, batches, batchItems });
  const originalCreateBatch = AllocationService.createBatch;
  let capturedCreateArgs: CreateAllocationBatchDto | null = null;
  AllocationService.createBatch = (async (_f: unknown, _adminId: number, dto: CreateAllocationBatchDto) => {
    capturedCreateArgs = dto;
    return {} as never;
  }) as typeof AllocationService.createBatch;

  try {
    const res = await h.invoke('/customers/revoke', {
      customerIds,
      targetStaffId: 25,
      reason: 'Chuyển nhóm chăm sóc',
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.revokedCount, 600);
    assert.equal(h.txCalls.length, 1);
    assert.deepEqual(h.txCalls[0].options, ALLOCATION_BULK_TX_OPTIONS);
    assert.ok(h.batchItems.every((item) => item.status === 'RECALLED'));
    assert.equal(h.ledgerEvents.length, 600);
    assert.ok(h.ledgerEvents.every((e) => e.eventType === 'RECALLED'));
    assert.equal((capturedCreateArgs as { bookerId?: number } | null)?.bookerId, 25);
    assert.equal((capturedCreateArgs as { customerIds?: number[] } | null)?.customerIds?.length, 600);
    assert.ok(h.counts.totalQueries <= 20, `expected <= 20 queries, got ${h.counts.totalQueries}`);
  } finally {
    AllocationService.createBatch = originalCreateBatch;
  }
});

test('POST /customers/assign and POST /customers/unassign bulkify 600 customers', async () => {
  const customerIds = Array.from({ length: 600 }, (_, i) => i + 1);
  const h = createHarness({
    assignments: [{ legacyUserId: 1, staffId: 5, isRetained: false }],
    batches: [],
    batchItems: [],
  });

  const assignRes = await h.invoke('/customers/assign', { customerIds, staffId: 12 });
  assert.equal(assignRes.statusCode, 200);
  assert.equal(assignRes.payload.count, 600);
  assert.equal(h.assignments.get(1)?.staffId, 12);
  assert.equal(h.assignments.get(600)?.staffId, 12);
  assert.equal(h.ledgerEvents[0]?.eventType, 'TRANSFERRED');
  assert.equal(h.ledgerEvents[1]?.eventType, 'ACCEPTED');
  assert.equal(h.historyRows.length, 600);
  assert.deepEqual(h.txCalls[0].options, ALLOCATION_BULK_TX_OPTIONS);

  const unassignRes = await h.invoke('/customers/unassign', { customerIds });
  assert.equal(unassignRes.statusCode, 200);
  assert.equal(unassignRes.payload.count, 600);
  assert.equal(h.assignments.size, 0);
  assert.equal(h.ledgerEvents.length, 1200);
  assert.equal(h.historyRows.length, 1200);
  assert.deepEqual(h.txCalls[1].options, ALLOCATION_BULK_TX_OPTIONS);
  assert.ok(h.counts.totalQueries <= 25, `expected <= 25 queries, got ${h.counts.totalQueries}`);
});
