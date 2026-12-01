import { Prisma } from '../../generated/crm-client/index.js';

type AllocationTransaction = Prisma.TransactionClient;

export type AllocationLedgerEventType =
  | 'OFFERED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'RETURNED_TO_POOL'
  | 'TRANSFERRED'
  | 'RECALLED'
  | 'UNDO_REVERSED'
  | 'RETENTION_CHANGED'
  | 'CAMPAIGN_RETURNED_TO_POOL'
  | 'STAFF_MERGED'
  | 'RANDOM_SELECTED'
  | 'SYSTEM_REPAIR';

export interface AllocationLedgerEventInput {
  customerId: number;
  eventType: AllocationLedgerEventType;
  previousStaffId?: number | null;
  nextStaffId?: number | null;
  actorStaffId?: number | null;
  actorKind?: 'USER' | 'SYSTEM';
  previousStaffLabel?: string | null;
  nextStaffLabel?: string | null;
  actorLabel?: string | null;
  reason?: string | null;
  sourceType?: string;
  actionContext?: string | null;
  batchId?: string | null;
  campaignId?: number | null;
  correlationId?: string | null;
  metadata?: Record<string, unknown> | null;
  occurredAt?: Date;
}

export const ALLOCATION_BULK_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 30_000,
} as const;

export const BULK_CHUNK_SIZE = 500;

export function chunkArray<T>(items: T[], size: number = BULK_CHUNK_SIZE): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export type AllocationLedgerSetOwnerInput = AllocationLedgerEventInput & {
  deleteWhenPool?: boolean;
  retained?: boolean | null;
};

export type AllocationLedgerRetentionInput = Omit<AllocationLedgerEventInput, 'eventType'> & {
  isRetained: boolean;
};

type CustomerAssignmentState = {
  exists: boolean;
  staffId: number | null;
  isRetained: boolean;
};

type FinalAssignmentMutation =
  | { kind: 'delete' }
  | {
      kind: 'upsert';
      staffId: number | null;
      assignedBy: number | null;
      assignedAt: Date;
      isRetained: boolean;
      shouldUpdateRetained: boolean;
      clearRetainedAt: boolean;
    };

export class AllocationLedgerService {
  private static toLedgerRow(input: AllocationLedgerEventInput) {
    this.assertTraceable(input);
    return {
      legacyUserId: input.customerId,
      eventType: input.eventType,
      previousStaffId: input.previousStaffId ?? null,
      nextStaffId: input.nextStaffId ?? null,
      actorStaffId: input.actorStaffId ?? null,
      actorKind: input.actorKind ?? (input.actorStaffId ? 'USER' : 'SYSTEM'),
      previousStaffLabel: input.previousStaffLabel ?? null,
      nextStaffLabel: input.nextStaffLabel ?? null,
      actorLabel: input.actorLabel ?? null,
      reason: input.reason?.trim() || null,
      sourceType: input.sourceType || 'MANUAL',
      actionContext: input.actionContext ?? null,
      batchId: input.batchId ?? null,
      campaignId: input.campaignId ?? null,
      correlationId: input.correlationId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      occurredAt: input.occurredAt ?? new Date(),
    };
  }

  /** The only writer for immutable allocation evidence. */
  static async append(tx: AllocationTransaction, input: AllocationLedgerEventInput): Promise<void> {
    await tx.crmAllocationLedgerEvent.create({
      data: this.toLedgerRow(input),
    });
  }

  /** Bulk append immutable allocation ledger events in bounded chunks. */
  static async appendMany(tx: AllocationTransaction, inputs: AllocationLedgerEventInput[]): Promise<void> {
    if (inputs.length === 0) return;
    const rows = inputs.map((input) => this.toLedgerRow(input));
    for (const chunk of chunkArray(rows, BULK_CHUNK_SIZE)) {
      await tx.crmAllocationLedgerEvent.createMany({ data: chunk });
    }
  }

  static async setOwner(tx: AllocationTransaction, input: AllocationLedgerSetOwnerInput): Promise<void> {
    const existing = await tx.crmCustomerAssignment.findUnique({ where: { legacyUserId: input.customerId } });
    const previousStaffId = input.previousStaffId ?? existing?.staffId ?? null;
    const nextStaffId = input.nextStaffId ?? null;
    if (nextStaffId === null && input.deleteWhenPool && !(existing?.isRetained || input.retained)) {
      await tx.crmCustomerAssignment.deleteMany({ where: { legacyUserId: input.customerId } });
    } else {
      await tx.crmCustomerAssignment.upsert({
        where: { legacyUserId: input.customerId },
        update: {
          staffId: nextStaffId,
          assignedBy: input.actorStaffId ?? null,
          assignedAt: input.occurredAt ?? new Date(),
          expiresAt: null,
          assignedDurationDays: null,
          ...(nextStaffId === null ? {} : { isRetained: input.retained ?? false, retainedAt: null }),
        },
        create: {
          legacyUserId: input.customerId,
          staffId: nextStaffId,
          assignedBy: input.actorStaffId ?? null,
          isRetained: input.retained ?? false,
        },
      });
    }
    await this.append(tx, { ...input, previousStaffId, nextStaffId });
  }

  /** Bulk ownership update + immutable ledger writes in O(chunks) queries. */
  static async setOwnerMany(tx: AllocationTransaction, inputs: AllocationLedgerSetOwnerInput[]): Promise<void> {
    if (inputs.length === 0) return;

    const uniqueCustomerIds = Array.from(new Set(inputs.map((input) => input.customerId)));
    const initialMap = new Map<number, { staffId: number | null; isRetained: boolean }>();
    const stateMap = new Map<number, CustomerAssignmentState>();

    for (const chunk of chunkArray(uniqueCustomerIds, BULK_CHUNK_SIZE)) {
      const existingRows = await tx.crmCustomerAssignment.findMany({
        where: { legacyUserId: { in: chunk } },
        select: { legacyUserId: true, staffId: true, isRetained: true },
      });
      for (const row of existingRows) {
        initialMap.set(row.legacyUserId, { staffId: row.staffId, isRetained: row.isRetained });
        stateMap.set(row.legacyUserId, { exists: true, staffId: row.staffId, isRetained: row.isRetained });
      }
    }

    const ledgerEvents: AllocationLedgerEventInput[] = [];
    const finalMutationByCustomer = new Map<number, FinalAssignmentMutation>();

    for (const input of inputs) {
      const current = stateMap.get(input.customerId);
      const previousStaffId = input.previousStaffId ?? current?.staffId ?? null;
      const nextStaffId = input.nextStaffId ?? null;
      const occurredAt = input.occurredAt ?? new Date();

      const event: AllocationLedgerEventInput = {
        ...input,
        previousStaffId,
        nextStaffId,
        occurredAt,
      };
      this.assertTraceable(event);
      ledgerEvents.push(event);

      if (nextStaffId === null && input.deleteWhenPool && !(current?.isRetained || input.retained)) {
        stateMap.set(input.customerId, { exists: false, staffId: null, isRetained: false });
        finalMutationByCustomer.set(input.customerId, { kind: 'delete' });
      } else {
        const nextIsRetained = current?.exists && nextStaffId === null ? current.isRetained : (input.retained ?? false);
        const initial = initialMap.get(input.customerId);
        const shouldUpdateRetained =
          nextStaffId !== null || (initial !== undefined && nextIsRetained !== initial.isRetained);
        const clearRetainedAt =
          nextStaffId !== null || (initial !== undefined && nextIsRetained !== initial.isRetained);

        stateMap.set(input.customerId, {
          exists: true,
          staffId: nextStaffId,
          isRetained: nextIsRetained,
        });
        finalMutationByCustomer.set(input.customerId, {
          kind: 'upsert',
          staffId: nextStaffId,
          assignedBy: input.actorStaffId ?? null,
          assignedAt: occurredAt,
          isRetained: nextIsRetained,
          shouldUpdateRetained,
          clearRetainedAt,
        });
      }
    }

    const deleteIds: number[] = [];
    const updateGroups = new Map<
      string,
      {
        ids: number[];
        staffId: number | null;
        assignedBy: number | null;
        assignedAt: Date;
        isRetained: boolean;
        shouldUpdateRetained: boolean;
        clearRetainedAt: boolean;
      }
    >();
    const createRows: Array<{
      legacyUserId: number;
      staffId: number | null;
      assignedBy: number | null;
      assignedAt: Date;
      isRetained: boolean;
    }> = [];

    for (const [customerId, mutation] of finalMutationByCustomer) {
      const existedInitially = initialMap.has(customerId);
      if (mutation.kind === 'delete') {
        if (existedInitially) deleteIds.push(customerId);
        continue;
      }
      if (existedInitially) {
        const sig = `${mutation.staffId}|${mutation.assignedBy}|${mutation.assignedAt.getTime()}|${mutation.shouldUpdateRetained}|${mutation.isRetained}|${mutation.clearRetainedAt}`;
        let group = updateGroups.get(sig);
        if (!group) {
          group = {
            ids: [],
            staffId: mutation.staffId,
            assignedBy: mutation.assignedBy,
            assignedAt: mutation.assignedAt,
            isRetained: mutation.isRetained,
            shouldUpdateRetained: mutation.shouldUpdateRetained,
            clearRetainedAt: mutation.clearRetainedAt,
          };
          updateGroups.set(sig, group);
        }
        group.ids.push(customerId);
      } else {
        createRows.push({
          legacyUserId: customerId,
          staffId: mutation.staffId,
          assignedBy: mutation.assignedBy,
          assignedAt: mutation.assignedAt,
          isRetained: mutation.isRetained,
        });
      }
    }

    for (const chunk of chunkArray(deleteIds, BULK_CHUNK_SIZE)) {
      await tx.crmCustomerAssignment.deleteMany({ where: { legacyUserId: { in: chunk } } });
    }

    for (const group of updateGroups.values()) {
      for (const chunk of chunkArray(group.ids, BULK_CHUNK_SIZE)) {
        await tx.crmCustomerAssignment.updateMany({
          where: { legacyUserId: { in: chunk } },
          data: {
            staffId: group.staffId,
            assignedBy: group.assignedBy,
            assignedAt: group.assignedAt,
            expiresAt: null,
            assignedDurationDays: null,
            ...(group.shouldUpdateRetained ? { isRetained: group.isRetained } : {}),
            ...(group.clearRetainedAt ? { retainedAt: null } : {}),
          },
        });
      }
    }

    for (const chunk of chunkArray(createRows, BULK_CHUNK_SIZE)) {
      await tx.crmCustomerAssignment.createMany({ data: chunk });
    }

    await this.appendMany(tx, ledgerEvents);
  }

  static async changeRetention(tx: AllocationTransaction, input: AllocationLedgerRetentionInput): Promise<void> {
    const existing = await tx.crmCustomerAssignment.findUnique({ where: { legacyUserId: input.customerId } });
    if (!existing || existing.staffId === null) return;
    await tx.crmCustomerAssignment.update({
      where: { legacyUserId: input.customerId },
      data: { isRetained: input.isRetained, retainedAt: input.isRetained ? (input.occurredAt ?? new Date()) : null },
    });
    await this.append(tx, {
      ...input,
      eventType: 'RETENTION_CHANGED',
      previousStaffId: existing.staffId,
      nextStaffId: existing.staffId,
      metadata: { ...(input.metadata || {}), isRetained: input.isRetained },
    });
  }

  /** Bulk retention updates + immutable ledger events in O(chunks) queries. */
  static async changeRetentionMany(tx: AllocationTransaction, inputs: AllocationLedgerRetentionInput[]): Promise<void> {
    if (inputs.length === 0) return;

    const uniqueCustomerIds = Array.from(new Set(inputs.map((input) => input.customerId)));
    const existingMap = new Map<number, { staffId: number | null }>();
    for (const chunk of chunkArray(uniqueCustomerIds, BULK_CHUNK_SIZE)) {
      const rows = await tx.crmCustomerAssignment.findMany({
        where: { legacyUserId: { in: chunk } },
        select: { legacyUserId: true, staffId: true },
      });
      for (const row of rows) {
        existingMap.set(row.legacyUserId, { staffId: row.staffId });
      }
    }

    const events: AllocationLedgerEventInput[] = [];
    const updateGroups = new Map<string, { ids: number[]; isRetained: boolean; retainedAt: Date | null }>();

    for (const input of inputs) {
      const existing = existingMap.get(input.customerId);
      if (!existing || existing.staffId === null) continue;
      const occurredAt = input.occurredAt ?? new Date();
      const event: AllocationLedgerEventInput = {
        ...input,
        eventType: 'RETENTION_CHANGED',
        previousStaffId: existing.staffId,
        nextStaffId: existing.staffId,
        occurredAt,
        metadata: { ...(input.metadata || {}), isRetained: input.isRetained },
      };
      this.assertTraceable(event);
      events.push(event);

      const retainedAt = input.isRetained ? occurredAt : null;
      const sig = `${input.isRetained}|${retainedAt ? retainedAt.getTime() : 'null'}`;
      let group = updateGroups.get(sig);
      if (!group) {
        group = { ids: [], isRetained: input.isRetained, retainedAt };
        updateGroups.set(sig, group);
      }
      group.ids.push(input.customerId);
    }

    for (const group of updateGroups.values()) {
      for (const chunk of chunkArray(group.ids, BULK_CHUNK_SIZE)) {
        await tx.crmCustomerAssignment.updateMany({
          where: { legacyUserId: { in: chunk } },
          data: { isRetained: group.isRetained, retainedAt: group.retainedAt },
        });
      }
    }

    await this.appendMany(tx, events);
  }

  private static assertTraceable(input: AllocationLedgerEventInput): void {
    if (!Number.isSafeInteger(input.customerId) || input.customerId <= 0)
      throw new Error('Allocation ledger requires a valid customer ID');
    const changesOwner = (input.previousStaffId ?? null) !== (input.nextStaffId ?? null);
    const needsReason =
      changesOwner ||
      [
        'RETURNED_TO_POOL',
        'TRANSFERRED',
        'RECALLED',
        'UNDO_REVERSED',
        'CAMPAIGN_RETURNED_TO_POOL',
        'STAFF_MERGED',
      ].includes(input.eventType);
    if (needsReason && !input.reason?.trim())
      throw new Error(`Allocation ledger event ${input.eventType} requires a reason`);
  }
}
