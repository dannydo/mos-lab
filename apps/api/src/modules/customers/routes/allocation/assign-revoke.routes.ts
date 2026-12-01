import { FastifyInstance } from 'fastify';
import { requireAuth } from '../../../../middlewares/auth.js';
import { canManageCustomerAllocation } from '@mos-lab/shared';
import { Prisma } from '../../../../generated/crm-client/index.js';
import { AllocationService } from '../../../allocation/allocation.service.js';
import {
  ALLOCATION_BULK_TX_OPTIONS,
  AllocationLedgerService,
  BULK_CHUNK_SIZE,
  chunkArray,
} from '../../../allocation/allocation-ledger.service.js';

async function createAssignmentHistoryMany(
  tx: Prisma.TransactionClient,
  rows: Prisma.CrmAssignmentHistoryCreateManyInput[]
): Promise<void> {
  for (const chunk of chunkArray(rows, BULK_CHUNK_SIZE)) {
    await tx.crmAssignmentHistory.createMany({ data: chunk });
  }
}

async function fetchAssignmentStaffMap(
  tx: Prisma.TransactionClient,
  customerIds: number[]
): Promise<Map<number, number | null>> {
  const existingMap = new Map<number, number | null>();
  for (const chunk of chunkArray(customerIds, BULK_CHUNK_SIZE)) {
    const rows = await tx.crmCustomerAssignment.findMany({
      where: { legacyUserId: { in: chunk } },
      select: { legacyUserId: true, staffId: true },
    });
    for (const row of rows) {
      existingMap.set(row.legacyUserId, row.staffId);
    }
  }
  return existingMap;
}

async function recallActiveBatchItems(
  tx: Prisma.TransactionClient,
  toRevokeUserIds: number[],
  currentBatchItems: Array<{ customerId: number; batchId: number; batch: { status: string } }>,
  now: Date
): Promise<void> {
  for (const chunk of chunkArray(toRevokeUserIds, BULK_CHUNK_SIZE)) {
    await tx.crmAllocationBatchItem.updateMany({
      where: { customerId: { in: chunk }, status: { in: ['PENDING_ACCEPT', 'ACCEPTED'] } },
      data: { status: 'RECALLED' },
    });
  }

  const toRevokeSet = new Set(toRevokeUserIds);
  const pendingBatchIds = Array.from(
    new Set(
      currentBatchItems
        .filter((item) => toRevokeSet.has(item.customerId) && item.batch?.status === 'PENDING_ACCEPT')
        .map((item) => item.batchId)
    )
  );
  if (pendingBatchIds.length === 0) return;

  const stillPending = await tx.crmAllocationBatchItem.findMany({
    where: { batchId: { in: pendingBatchIds }, status: 'PENDING_ACCEPT' },
    select: { batchId: true },
    distinct: ['batchId'],
  });
  const stillPendingSet = new Set(stillPending.map((row) => row.batchId));
  const emptyPendingBatchIds = pendingBatchIds.filter((id) => !stillPendingSet.has(id));
  if (emptyPendingBatchIds.length > 0) {
    await tx.crmAllocationBatch.updateMany({
      where: { id: { in: emptyPendingBatchIds }, status: 'PENDING_ACCEPT' },
      data: { status: 'RECALLED', recalledAt: now },
    });
  }
}

export function registerCustomerAssignRevokeRoutes(fastify: FastifyInstance) {
  // POST /api/customers/assign
  // Assign multiple customers to a staff member with durable ownership and source tracking
  fastify.post('/customers/assign', { preHandler: [requireAuth] }, async (request, reply) => {
    const {
      customerIds,
      staffId,
      sourceType = 'MANUAL',
      sourceFilterSummary,
      sourceFilterJson,
      parentBatchId,
    } = request.body as {
      customerIds: number[];
      staffId: number;
      sourceType?: string;
      sourceFilterSummary?: string;
      sourceFilterJson?: string;
      parentBatchId?: string;
    };
    const adminUser = request.user as { id: number; role: string };

    if (!canManageCustomerAllocation(adminUser.role)) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Chỉ quản lý mới có quyền phân bổ khách hàng.' });
    }

    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0 || !staffId) {
      return reply.status(400).send({ error: 'Bad Request', message: 'customerIds and staffId are required' });
    }

    try {
      const now = new Date();
      const uniqueCustomerIds = Array.from(new Set(customerIds));

      // 3. Generate a unique batch ID
      const batchId = `alloc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const summaryText = parentBatchId
        ? `${sourceFilterSummary || 'Phân bổ Booker'} (Nguồn: ${parentBatchId})`
        : sourceFilterSummary || null;
      const reason = parentBatchId
        ? `Nguồn ngẫu nhiên: ${parentBatchId}`
        : sourceFilterSummary || 'Quản lý phân bổ trực tiếp';

      // 4. Ownership and immutable evidence share one bulk transaction.
      await fastify.prisma.crm.$transaction(async (tx) => {
        const existingMap = await fetchAssignmentStaffMap(tx, uniqueCustomerIds);
        await AllocationLedgerService.setOwnerMany(
          tx,
          uniqueCustomerIds.map((cid) => {
            const prevStaffId = existingMap.get(cid) ?? null;
            const eventType = prevStaffId && prevStaffId !== staffId ? 'TRANSFERRED' : 'ACCEPTED';
            return {
              customerId: cid,
              nextStaffId: staffId,
              actorStaffId: adminUser.id,
              eventType,
              previousStaffId: prevStaffId,
              reason,
              sourceType: sourceType || 'MANUAL',
              actionContext: 'CUSTOMER_DIRECT_ASSIGN',
              batchId,
              correlationId: parentBatchId || null,
              occurredAt: now,
            };
          })
        );
        await createAssignmentHistoryMany(
          tx,
          uniqueCustomerIds.map((cid) => ({
            batchId,
            legacyUserId: cid,
            prevStaffId: existingMap.get(cid) ?? null,
            newStaffId: staffId,
            assignedBy: adminUser.id,
            assignedAt: now,
            expiresAt: null,
            sourceType: sourceType || 'MANUAL',
            sourceFilterSummary: summaryText,
            sourceFilterJson: sourceFilterJson || null,
            actionType: 'ASSIGN',
            reason,
          }))
        );
      }, ALLOCATION_BULK_TX_OPTIONS);

      return { success: true, count: uniqueCustomerIds.length, batchId };
    } catch (error: unknown) {
      fastify.log.error({ err: error }, 'Assign customers error');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Failed to assign customers' });
    }
  });

  // POST /api/customers/revoke/preview
  // Preview breakdown of customers before revoking
  fastify.post('/customers/revoke/preview', { preHandler: [requireAuth] }, async (request, reply) => {
    const { customerIds } = request.body as { customerIds: number[] };
    const adminUser = request.user as { id: number; role: string };

    if (!canManageCustomerAllocation(adminUser.role)) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Chỉ quản lý mới có quyền xem thông tin thu hồi.' });
    }

    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'customerIds is required' });
    }

    try {
      const activeAssignments = await fastify.prisma.crm.crmCustomerAssignment.findMany({
        where: {
          legacyUserId: { in: customerIds },
          staffId: { not: null },
        },
        include: {
          staff: { select: { id: true, displayName: true } },
        },
      });

      const activeBatchItems = await fastify.prisma.crm.crmAllocationBatchItem.findMany({
        where: {
          customerId: { in: customerIds },
          status: { in: ['PENDING_ACCEPT', 'ACCEPTED'] },
        },
        include: {
          batch: {
            include: {
              booker: { select: { id: true, displayName: true } },
            },
          },
        },
        orderBy: { id: 'desc' },
      });

      const assignedMap = new Map<number, { staffId: number; staffName: string }>();

      for (const a of activeAssignments) {
        if (a.staffId) {
          assignedMap.set(a.legacyUserId, {
            staffId: a.staffId,
            staffName: a.staff?.displayName || `Booker #${a.staffId}`,
          });
        }
      }

      for (const bi of activeBatchItems) {
        if (bi.batch?.bookerId) {
          assignedMap.set(bi.customerId, {
            staffId: bi.batch.bookerId,
            staffName: bi.batch.booker?.displayName || `Booker #${bi.batch.bookerId}`,
          });
        }
      }

      const assignedCount = assignedMap.size;
      const unassignedCount = customerIds.length - assignedCount;

      const staffCountMap = new Map<number, { staffName: string; count: number }>();
      for (const info of assignedMap.values()) {
        const existing = staffCountMap.get(info.staffId);
        if (existing) {
          existing.count += 1;
        } else {
          staffCountMap.set(info.staffId, { staffName: info.staffName, count: 1 });
        }
      }

      const staffBreakdown = Array.from(staffCountMap.entries()).map(([staffId, info]) => ({
        staffId,
        staffName: info.staffName,
        count: info.count,
      }));

      return {
        totalCount: customerIds.length,
        unassignedCount,
        assignedCount,
        staffBreakdown,
      };
    } catch (error: unknown) {
      fastify.log.error({ err: error }, 'Revoke preview error');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Failed to generate revoke preview' });
    }
  });

  // POST /api/customers/revoke
  // Revoke assignments before expiration (to pool or re-assign to targetStaffId) with MANDATORY reason
  fastify.post('/customers/revoke', { preHandler: [requireAuth] }, async (request, reply) => {
    const {
      customerIds,
      targetStaffId,
      reason,
      batchId: requestedBatchId,
      parentBatchId,
    } = request.body as {
      customerIds: number[];
      targetStaffId?: number | null;
      reason: string;
      batchId?: string;
      parentBatchId?: string;
    };
    const adminUser = request.user as { id: number; role: string };

    if (!canManageCustomerAllocation(adminUser.role)) {
      return reply.status(403).send({ error: 'Forbidden', message: 'Chỉ quản lý mới có quyền thu hồi phân bổ.' });
    }

    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'customerIds is required' });
    }

    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return reply.status(400).send({ error: 'Bad Request', message: 'Vui lòng cung cấp lý do thu hồi data.' });
    }

    const cleanReason = reason.trim();

    try {
      // 1. Fetch active assignments from crmCustomerAssignment
      const currentAssignments = await fastify.prisma.crm.crmCustomerAssignment.findMany({
        where: {
          legacyUserId: { in: customerIds },
          staffId: { not: null },
        },
      });

      // 2. Fetch active items from crmAllocationBatchItem
      const currentBatchItems = await fastify.prisma.crm.crmAllocationBatchItem.findMany({
        where: {
          customerId: { in: customerIds },
          status: { in: ['PENDING_ACCEPT', 'ACCEPTED'] },
        },
        include: {
          batch: true,
        },
        orderBy: { id: 'desc' },
      });

      const assignmentMap = new Map<number, number>();
      for (const a of currentAssignments) {
        if (a.staffId) {
          assignmentMap.set(a.legacyUserId, a.staffId);
        }
      }
      for (const bi of currentBatchItems) {
        if (bi.batch?.bookerId) {
          assignmentMap.set(bi.customerId, bi.batch.bookerId);
        }
      }

      const toRevokeUserIds = Array.from(assignmentMap.keys());
      const skippedUnassignedCount = customerIds.length - toRevokeUserIds.length;

      if (toRevokeUserIds.length === 0) {
        return {
          success: true,
          count: customerIds.length,
          revokedCount: 0,
          skippedUnassignedCount,
          batchId: null,
          message: 'Tất cả khách hàng đã chọn đều chưa được phân bổ.',
        };
      }

      const batchId = requestedBatchId || `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const now = new Date();

      if (targetStaffId) {
        // A transfer remains pending until the new Booker accepts.
        const toRevokeSet = new Set(toRevokeUserIds);
        const matchingBatchItems = currentBatchItems.filter((item) => toRevokeSet.has(item.customerId));
        await fastify.prisma.crm.$transaction(async (tx) => {
          await recallActiveBatchItems(tx, toRevokeUserIds, currentBatchItems, now);
          await AllocationLedgerService.appendMany(
            tx,
            matchingBatchItems.map((item) => ({
              customerId: item.customerId,
              eventType: 'RECALLED',
              previousStaffId: item.batch.bookerId,
              nextStaffId: item.batch.bookerId,
              actorStaffId: adminUser.id,
              reason: cleanReason,
              sourceType: 'MANUAL',
              actionContext: 'CUSTOMER_TRANSFER_RECALL_SOURCE_BATCH',
              batchId: item.batch.batchCode,
              campaignId: item.batch.campaignId,
              correlationId: batchId,
              occurredAt: now,
            }))
          );
        }, ALLOCATION_BULK_TX_OPTIONS);
        await AllocationService.createBatch(fastify, adminUser.id, {
          bookerId: targetStaffId,
          customerIds: toRevokeUserIds,
          sourceType: 'MANUAL',
          sourceFilterSummary: `Chuyển giao cho Booker #${targetStaffId}: ${cleanReason}`,
          sourceFilterJson: JSON.stringify({ transferReason: cleanReason, parentBatchId }),
          parentBatchId: batchId,
        });
      } else {
        // Revoke back to pool
        const revokeReason = parentBatchId ? `${cleanReason} (Nguồn: ${parentBatchId})` : cleanReason;
        await fastify.prisma.crm.$transaction(async (tx) => {
          await recallActiveBatchItems(tx, toRevokeUserIds, currentBatchItems, now);
          await AllocationLedgerService.setOwnerMany(
            tx,
            toRevokeUserIds.map((cid) => ({
              customerId: cid,
              eventType: 'RETURNED_TO_POOL',
              previousStaffId: assignmentMap.get(cid) ?? null,
              nextStaffId: null,
              actorStaffId: adminUser.id,
              reason: revokeReason,
              sourceType: 'MANUAL',
              actionContext: 'CUSTOMER_REVOKE_TO_POOL',
              batchId,
              correlationId: parentBatchId || null,
              deleteWhenPool: true,
              occurredAt: now,
            }))
          );
          await createAssignmentHistoryMany(
            tx,
            toRevokeUserIds.map((cid) => ({
              batchId,
              legacyUserId: cid,
              prevStaffId: assignmentMap.get(cid) ?? null,
              newStaffId: null,
              assignedBy: adminUser.id,
              assignedAt: now,
              actionType: 'REVOKE',
              reason: revokeReason,
            }))
          );
          // Historic compatibility rows are intentionally never altered.
        }, ALLOCATION_BULK_TX_OPTIONS);
      }

      return {
        success: true,
        count: customerIds.length,
        revokedCount: toRevokeUserIds.length,
        skippedUnassignedCount,
        batchId,
      };
    } catch (error: unknown) {
      fastify.log.error({ err: error }, 'Revoke customers error');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Failed to revoke customers' });
    }
  });

  // POST /api/customers/unassign
  fastify.post('/customers/unassign', { preHandler: [requireAuth] }, async (request, reply) => {
    const { customerIds, reason = 'Hủy phân bổ thủ công' } = request.body as { customerIds: number[]; reason?: string };
    const adminUser = request.user as { id: number; role: string };

    if (!canManageCustomerAllocation(adminUser.role)) {
      return reply
        .status(403)
        .send({ error: 'Forbidden', message: 'Chỉ quản lý mới có quyền hủy phân bổ khách hàng.' });
    }

    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) {
      return reply.status(400).send({ error: 'Bad Request', message: 'customerIds is required' });
    }

    try {
      const batchId = `alloc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const now = new Date();
      const uniqueCustomerIds = Array.from(new Set(customerIds));

      await fastify.prisma.crm.$transaction(async (tx) => {
        const existingMap = await fetchAssignmentStaffMap(tx, uniqueCustomerIds);
        await AllocationLedgerService.setOwnerMany(
          tx,
          uniqueCustomerIds.map((cid) => ({
            customerId: cid,
            eventType: 'RETURNED_TO_POOL',
            previousStaffId: existingMap.get(cid) ?? null,
            nextStaffId: null,
            actorStaffId: adminUser.id,
            reason,
            sourceType: 'MANUAL',
            actionContext: 'CUSTOMER_UNASSIGN',
            batchId,
            deleteWhenPool: true,
            occurredAt: now,
          }))
        );
        await createAssignmentHistoryMany(
          tx,
          uniqueCustomerIds.map((cid) => ({
            batchId,
            legacyUserId: cid,
            prevStaffId: existingMap.get(cid) ?? null,
            newStaffId: null,
            assignedBy: adminUser.id,
            assignedAt: now,
            actionType: 'REVOKE',
            reason,
          }))
        );
      }, ALLOCATION_BULK_TX_OPTIONS);

      return { success: true, count: uniqueCustomerIds.length, batchId };
    } catch (error: unknown) {
      fastify.log.error({ err: error }, 'Unassign customers error');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Failed to unassign customers' });
    }
  });
}
