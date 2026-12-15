import type { FastifyInstance } from 'fastify';
import type { CustomerCare24hAuditLogItem, CustomerCareAuditEntityType, SafeAny } from '@mos-lab/shared';

export interface RecordCareAuditInput {
  entityType: CustomerCareAuditEntityType;
  entityId: number;
  careTaskId?: number | null;
  customerId?: number | null;
  action: string;
  actorStaffId?: number | null;
  actorName?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

export interface ListCareAuditParams {
  entityType?: CustomerCareAuditEntityType;
  entityId?: number;
  careTaskId?: number;
  customerId?: number;
  action?: string;
  actorStaffId?: number;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

function serializeAuditJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return JSON.stringify({ serializationError: true });
  }
}

function parseAuditJson(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export async function recordCareAudit(
  fastify: FastifyInstance,
  input: RecordCareAuditInput,
  prismaClient?: SafeAny
): Promise<void> {
  const client = prismaClient ?? fastify.prisma.crm;
  await client.crmCustomerCareAuditLog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      careTaskId: input.careTaskId ?? null,
      customerId: input.customerId ?? null,
      action: input.action,
      actorStaffId: input.actorStaffId ?? null,
      actorName: input.actorName ?? null,
      beforeJson: serializeAuditJson(input.before),
      afterJson: serializeAuditJson(input.after),
      metadataJson: serializeAuditJson(input.metadata),
    },
  });
}

export async function listCareAuditLogs(
  fastify: FastifyInstance,
  params: ListCareAuditParams
): Promise<{ data: CustomerCare24hAuditLogItem[]; total: number }> {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 25));
  const skip = (page - 1) * pageSize;

  const where: SafeAny = {};
  if (params.entityType) where.entityType = params.entityType;
  if (params.entityId) where.entityId = Number(params.entityId);
  if (params.careTaskId) where.careTaskId = Number(params.careTaskId);
  if (params.customerId) where.customerId = Number(params.customerId);
  if (params.action) where.action = params.action;
  if (params.actorStaffId) where.actorStaffId = Number(params.actorStaffId);
  if (params.dateFrom || params.dateTo) {
    where.createdAt = {};
    if (params.dateFrom) where.createdAt.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
    if (params.dateTo) where.createdAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
  }

  const [rows, total] = await Promise.all([
    fastify.prisma.crm.crmCustomerCareAuditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    fastify.prisma.crm.crmCustomerCareAuditLog.count({ where }),
  ]);

  return {
    data: rows.map((row) => ({
      id: row.id,
      entityType: row.entityType as CustomerCareAuditEntityType,
      entityId: row.entityId,
      careTaskId: row.careTaskId,
      customerId: row.customerId,
      action: row.action,
      actorStaffId: row.actorStaffId,
      actorName: row.actorName,
      beforeJson: parseAuditJson(row.beforeJson),
      afterJson: parseAuditJson(row.afterJson),
      metadataJson: parseAuditJson(row.metadataJson),
      createdAt: row.createdAt.toISOString(),
    })),
    total,
  };
}
