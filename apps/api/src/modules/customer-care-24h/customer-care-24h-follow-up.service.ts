import type { FastifyInstance } from 'fastify';
import type {
  CompleteFollowUpDto,
  CreateFollowUpDto,
  CustomerCare24hFollowUpItem,
  CustomerCare24hFollowUpListResponse,
  CustomerCareFollowUpStatus,
  CustomerCareFollowUpTrigger,
  CustomerCareOutcome,
  SafeAny,
} from '@mos-lab/shared';
import { recordCareAudit } from './customer-care-24h-audit.service.js';
import { fetchCustomerIdentityMap, fetchStaffNameMap } from './customer-care-24h-enrichment.helper.js';
import { createCareIssue } from './customer-care-24h-issue.service.js';
import { getCustomerCare24hSettings } from './customer-care-24h-settings.service.js';

export async function createFollowUpRecord(
  fastify: FastifyInstance,
  dto: CreateFollowUpDto,
  actor: { id: number; displayName: string },
  prismaClient?: SafeAny
) {
  const client = prismaClient ?? fastify.prisma.crm;
  const task = await client.crmCustomerCareTask.findUnique({ where: { id: dto.careTaskId } });
  if (!task) throw new Error('Không tìm thấy nhiệm vụ Care gốc để tạo Follow Up');

  const lastSeq = await client.crmCustomerCareFollowUp.findFirst({
    where: { careTaskId: dto.careTaskId },
    orderBy: { sequenceNo: 'desc' },
    select: { sequenceNo: true },
  });
  const sequenceNo = (lastSeq?.sequenceNo || 0) + 1;

  const scheduledAt = new Date(dto.scheduledAt);
  if (Number.isNaN(scheduledAt.getTime())) {
    throw new Error('Thời điểm hẹn Follow Up không hợp lệ');
  }

  const created = await client.crmCustomerCareFollowUp.create({
    data: {
      careTaskId: task.id,
      customerId: task.customerId,
      orderId: task.orderId,
      sequenceNo,
      triggerReason: dto.triggerReason,
      status: 'PENDING',
      assignedStaffId: dto.assignedStaffId ?? actor.id,
      scheduledAt,
      note: dto.note?.trim() || null,
    },
  });

  await recordCareAudit(
    fastify,
    {
      entityType: 'FOLLOW_UP',
      entityId: created.id,
      careTaskId: task.id,
      customerId: task.customerId,
      action: 'FOLLOW_UP_CREATED',
      actorStaffId: actor.id,
      actorName: actor.displayName,
      after: {
        sequenceNo: created.sequenceNo,
        triggerReason: created.triggerReason,
        scheduledAt: created.scheduledAt.toISOString(),
      },
    },
    client
  );

  return created;
}

export async function listFollowUps(
  fastify: FastifyInstance,
  params: {
    status?: string;
    triggerReason?: string;
    assignedStaffId?: number;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<CustomerCare24hFollowUpListResponse> {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20));
  const skip = (page - 1) * pageSize;

  const baseWhere: SafeAny = {};
  if (params.triggerReason && params.triggerReason !== 'ALL') baseWhere.triggerReason = params.triggerReason;
  if (params.assignedStaffId) baseWhere.assignedStaffId = Number(params.assignedStaffId);
  if (params.dateFrom || params.dateTo) {
    baseWhere.scheduledAt = {};
    if (params.dateFrom) baseWhere.scheduledAt.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
    if (params.dateTo) baseWhere.scheduledAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim();
    const numeric = Number(q);
    baseWhere.OR = [
      ...(Number.isInteger(numeric) && numeric > 0 ? [{ orderId: numeric }, { customerId: numeric }] : []),
      { note: { contains: q } },
    ];
  }

  const listWhere: SafeAny = { ...baseWhere };
  if (params.status && params.status !== 'ALL') listWhere.status = params.status;

  const now = new Date();
  const [{ settings }, rows, total, pending, dueNow, completed, cancelled] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fastify.prisma.crm.crmCustomerCareFollowUp.findMany({
      where: listWhere,
      include: { careTask: true },
      orderBy: [{ status: 'asc' }, { scheduledAt: 'asc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    fastify.prisma.crm.crmCustomerCareFollowUp.count({ where: listWhere }),
    fastify.prisma.crm.crmCustomerCareFollowUp.count({ where: { ...baseWhere, status: 'PENDING' } }),
    fastify.prisma.crm.crmCustomerCareFollowUp.count({
      where: { ...baseWhere, status: 'PENDING', scheduledAt: { lte: now } },
    }),
    fastify.prisma.crm.crmCustomerCareFollowUp.count({ where: { ...baseWhere, status: 'COMPLETED' } }),
    fastify.prisma.crm.crmCustomerCareFollowUp.count({ where: { ...baseWhere, status: 'CANCELLED' } }),
  ]);

  const [customerMap, staffMap] = await Promise.all([
    fetchCustomerIdentityMap(
      fastify,
      rows.map((r) => r.customerId),
      settings.general.maskCustomerPhone
    ),
    fetchStaffNameMap(
      fastify,
      rows.flatMap((r) => [r.assignedStaffId, r.completedByStaffId])
    ),
  ]);

  const data: CustomerCare24hFollowUpItem[] = rows.map((row) => {
    const cust = customerMap.get(row.customerId);
    return {
      id: row.id,
      careTaskId: row.careTaskId,
      customerId: row.customerId,
      customerName: cust?.name || `KH #${row.customerId}`,
      customerPhone: cust?.phone || '',
      orderId: row.orderId,
      storeName: row.careTask?.storeName || null,
      serviceNames: row.careTask?.serviceNames || null,
      technicianName: row.careTask?.technicianName || null,
      sequenceNo: row.sequenceNo,
      triggerReason: row.triggerReason as CustomerCareFollowUpTrigger,
      status: row.status as CustomerCareFollowUpStatus,
      assignedStaffId: row.assignedStaffId ?? null,
      assignedStaffName: row.assignedStaffId ? staffMap.get(row.assignedStaffId) || `NV #${row.assignedStaffId}` : null,
      scheduledAt: row.scheduledAt.toISOString(),
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      completedByStaffId: row.completedByStaffId ?? null,
      completedByStaffName: row.completedByStaffId
        ? staffMap.get(row.completedByStaffId) || `NV #${row.completedByStaffId}`
        : null,
      outcome: (row.outcome as CustomerCareOutcome) || null,
      note: row.note ?? null,
      careCompletedAt: row.careTask?.completedAt ? row.careTask.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    data,
    total,
    summary: { pending, dueNow, completed, cancelled },
  };
}

export async function completeFollowUpRecord(
  fastify: FastifyInstance,
  followUpId: number,
  dto: CompleteFollowUpDto,
  actor: { id: number; displayName: string }
) {
  const existing = await fastify.prisma.crm.crmCustomerCareFollowUp.findUnique({
    where: { id: followUpId },
    include: { careTask: true },
  });
  if (!existing) throw new Error('Không tìm thấy nhiệm vụ Follow Up');
  if (existing.status === 'COMPLETED') {
    throw new Error('Nhiệm vụ Follow Up này đã được hoàn tất trước đó');
  }

  const { settings } = await getCustomerCare24hSettings(fastify);
  const now = new Date();

  return fastify.prisma.crm.$transaction(async (tx: SafeAny) => {
    const updated = await tx.crmCustomerCareFollowUp.update({
      where: { id: followUpId },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        completedByStaffId: actor.id,
        outcome: dto.outcome,
        note: dto.note?.trim() || existing.note,
      },
    });

    await recordCareAudit(
      fastify,
      {
        entityType: 'FOLLOW_UP',
        entityId: followUpId,
        careTaskId: existing.careTaskId,
        customerId: existing.customerId,
        action: 'FOLLOW_UP_COMPLETED',
        actorStaffId: actor.id,
        actorName: actor.displayName,
        before: { status: existing.status },
        after: { status: 'COMPLETED', outcome: dto.outcome, note: dto.note || null },
        metadata: { separateFromInitialCareCount: true },
      },
      tx
    );

    if (dto.scheduleNextFollowUp && dto.nextFollowUpScheduledAt) {
      await createFollowUpRecord(
        fastify,
        {
          careTaskId: existing.careTaskId,
          triggerReason: 'CUSTOMER_REQUEST',
          scheduledAt: dto.nextFollowUpScheduledAt,
          assignedStaffId: actor.id,
          note: dto.note || undefined,
        },
        actor,
        tx
      );
    }

    if (dto.createIssue && dto.issueTitle) {
      await createCareIssue(
        fastify,
        {
          careTaskId: existing.careTaskId,
          followUpId: existing.id,
          customerId: existing.customerId,
          orderId: existing.orderId,
          storeId: existing.careTask?.storeId ?? null,
          storeName: existing.careTask?.storeName ?? null,
          serviceNames: existing.careTask?.serviceNames ?? null,
          technicianId: existing.careTask?.technicianId ?? null,
          technicianName: existing.careTask?.technicianName ?? null,
          category: dto.issueCategory || 'OTHER',
          severity: dto.issueSeverity || 'MEDIUM',
          assignedDepartment: dto.issueDepartment ?? null,
          title: dto.issueTitle,
          description: dto.issueDescription || dto.note || dto.issueTitle,
        },
        actor,
        {
          prismaClient: tx,
          issueResolutionHours: settings.sla.issueResolutionHours,
          auditMetadata: { source: 'FOLLOW_UP_COMPLETION' },
        }
      );
    }

    return updated;
  });
}

export async function cancelFollowUpRecord(
  fastify: FastifyInstance,
  followUpId: number,
  reason: string | undefined,
  actor: { id: number; displayName: string }
) {
  const existing = await fastify.prisma.crm.crmCustomerCareFollowUp.findUnique({ where: { id: followUpId } });
  if (!existing) throw new Error('Không tìm thấy nhiệm vụ Follow Up');

  const updated = await fastify.prisma.crm.crmCustomerCareFollowUp.update({
    where: { id: followUpId },
    data: {
      status: 'CANCELLED',
      note: reason ? `${existing.note ? `${existing.note}\n` : ''}[Hủy]: ${reason}` : existing.note,
    },
  });

  await recordCareAudit(fastify, {
    entityType: 'FOLLOW_UP',
    entityId: followUpId,
    careTaskId: existing.careTaskId,
    customerId: existing.customerId,
    action: 'FOLLOW_UP_CANCELLED',
    actorStaffId: actor.id,
    actorName: actor.displayName,
    before: { status: existing.status },
    after: { status: 'CANCELLED', reason: reason || null },
  });

  return updated;
}
