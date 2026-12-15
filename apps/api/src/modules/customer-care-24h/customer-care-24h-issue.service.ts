import type { FastifyInstance } from 'fastify';
import type {
  CreateCareIssueDto,
  CustomerCare24hIssueItem,
  CustomerCare24hIssueListResponse,
  CustomerCareDepartment,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareIssueStage,
  SafeAny,
  TransitionCareIssueDto,
} from '@mos-lab/shared';
import { listCareAuditLogs, recordCareAudit } from './customer-care-24h-audit.service.js';
import {
  fetchCustomerIdentityMap,
  fetchStaffNameMap,
  mapTaskToSummary,
  parseTagsJson,
} from './customer-care-24h-enrichment.helper.js';
import { getCustomerCare24hSettings } from './customer-care-24h-settings.service.js';

const ALL_STAGES: CustomerCareIssueStage[] = [
  'RECEIVED',
  'CLASSIFIED',
  'TRANSFERRED',
  'IN_PROGRESS',
  'RESOLVED',
  'VERIFIED_CLOSED',
];

export async function generateCareIssueCode(fastify: FastifyInstance, prismaClient?: SafeAny): Promise<string> {
  const client = prismaClient ?? fastify.prisma.crm;
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const prefix = `CC24-${dateStr}-`;
  const lastIssue = await client.crmCustomerCareIssue.findFirst({
    where: { issueCode: { startsWith: prefix } },
    orderBy: { issueCode: 'desc' },
    select: { issueCode: true },
  });
  let seq = 1;
  if (lastIssue?.issueCode) {
    const tail = Number.parseInt(String(lastIssue.issueCode).replace(prefix, ''), 10);
    if (Number.isFinite(tail) && tail >= 1) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(3, '0')}`;
}

export function mapIssueRow(
  row: SafeAny,
  customerMap: Map<number, { name: string; phone: string }>,
  staffMap: Map<number, string>,
  now = new Date()
): CustomerCare24hIssueItem {
  const cust = customerMap.get(row.customerId);
  const stage = row.stage as CustomerCareIssueStage;
  const slaDueAt = row.slaDueAt ? row.slaDueAt.toISOString() : null;
  const isClosed = stage === 'RESOLVED' || stage === 'VERIFIED_CLOSED';
  const isSlaBreached = Boolean(!isClosed && row.slaDueAt && new Date(row.slaDueAt).getTime() < now.getTime());

  return {
    id: row.id,
    issueCode: row.issueCode,
    careTaskId: row.careTaskId ?? null,
    followUpId: row.followUpId ?? null,
    linkedCsTicketId: row.linkedCsTicketId ?? null,
    orderId: row.orderId ?? null,
    customerId: row.customerId,
    customerName: cust?.name || `KH #${row.customerId}`,
    customerPhone: cust?.phone || '',
    storeId: row.storeId ?? null,
    storeName: row.storeName ?? null,
    serviceNames: row.serviceNames ?? null,
    technicianId: row.technicianId ?? null,
    technicianName: row.technicianName ?? null,
    category: row.category as CustomerCareIssueCategory,
    severity: row.severity as CustomerCareIssueSeverity,
    stage,
    assignedDepartment: (row.assignedDepartment as CustomerCareDepartment) ?? null,
    assignedStaffId: row.assignedStaffId ?? null,
    assignedStaffName: row.assignedStaffId ? staffMap.get(row.assignedStaffId) || `NV #${row.assignedStaffId}` : null,
    reportedByStaffId: row.reportedByStaffId,
    reportedByStaffName: staffMap.get(row.reportedByStaffId) || `NV #${row.reportedByStaffId}`,
    title: row.title,
    description: row.description,
    resolutionSummary: row.resolutionSummary ?? null,
    customerVerificationNote: row.customerVerificationNote ?? null,
    customerSatisfiedAfterFix: row.customerSatisfiedAfterFix ?? null,
    slaDueAt,
    isSlaBreached,
    transferredAt: row.transferredAt ? row.transferredAt.toISOString() : null,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolvedByStaffName: row.resolvedByStaffId
      ? staffMap.get(row.resolvedByStaffId) || `NV #${row.resolvedByStaffId}`
      : null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    verifiedByStaffName: row.verifiedByStaffId
      ? staffMap.get(row.verifiedByStaffId) || `NV #${row.verifiedByStaffId}`
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createCareIssue(
  fastify: FastifyInstance,
  dto: CreateCareIssueDto,
  actor: { id: number; displayName: string },
  options?: { prismaClient?: SafeAny; issueResolutionHours?: number | null; auditMetadata?: unknown }
) {
  const client = options?.prismaClient ?? fastify.prisma.crm;
  let resolutionHours = options?.issueResolutionHours;
  if (resolutionHours === undefined) {
    const { settings } = await getCustomerCare24hSettings(fastify);
    resolutionHours = settings.sla.issueResolutionHours;
  }

  const slaDueAt =
    resolutionHours !== null && Number.isFinite(resolutionHours) && resolutionHours > 0
      ? new Date(Date.now() + resolutionHours * 3600_000)
      : null;

  const issueCode = await generateCareIssueCode(fastify, client);
  const created = await client.crmCustomerCareIssue.create({
    data: {
      issueCode,
      careTaskId: dto.careTaskId ?? null,
      followUpId: dto.followUpId ?? null,
      orderId: dto.orderId ?? null,
      customerId: Number(dto.customerId),
      storeId: dto.storeId ?? null,
      storeName: dto.storeName ?? null,
      serviceNames: dto.serviceNames ?? null,
      technicianId: dto.technicianId ?? null,
      technicianName: dto.technicianName ?? null,
      category: dto.category,
      severity: dto.severity || 'MEDIUM',
      stage: 'RECEIVED',
      assignedDepartment: dto.assignedDepartment ?? null,
      assignedStaffId: dto.assignedStaffId ?? null,
      reportedByStaffId: actor.id,
      title: String(dto.title || '').trim(),
      description: String(dto.description || '').trim(),
      slaDueAt,
    },
  });

  await recordCareAudit(
    fastify,
    {
      entityType: 'ISSUE',
      entityId: created.id,
      careTaskId: created.careTaskId,
      customerId: created.customerId,
      action: 'ISSUE_CREATED',
      actorStaffId: actor.id,
      actorName: actor.displayName,
      after: {
        issueCode: created.issueCode,
        category: created.category,
        severity: created.severity,
        stage: created.stage,
        slaDueAt: created.slaDueAt ? created.slaDueAt.toISOString() : null,
      },
      metadata: options?.auditMetadata,
    },
    client
  );

  return created;
}

export async function listCareIssues(
  fastify: FastifyInstance,
  params: {
    stage?: string;
    category?: string;
    severity?: string;
    assignedDepartment?: string;
    assignedStaffId?: number;
    storeId?: number;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<CustomerCare24hIssueListResponse> {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20));
  const skip = (page - 1) * pageSize;

  const baseWhere: SafeAny = {};
  if (params.category && params.category !== 'ALL') baseWhere.category = params.category;
  if (params.severity && params.severity !== 'ALL') baseWhere.severity = params.severity;
  if (params.assignedDepartment && params.assignedDepartment !== 'ALL') {
    baseWhere.assignedDepartment = params.assignedDepartment;
  }
  if (params.assignedStaffId) baseWhere.assignedStaffId = Number(params.assignedStaffId);
  if (params.storeId) baseWhere.storeId = Number(params.storeId);
  if (params.dateFrom || params.dateTo) {
    baseWhere.createdAt = {};
    if (params.dateFrom) baseWhere.createdAt.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
    if (params.dateTo) baseWhere.createdAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim();
    baseWhere.OR = [{ issueCode: { contains: q } }, { title: { contains: q } }, { description: { contains: q } }];
  }

  const listWhere: SafeAny = { ...baseWhere };
  if (params.stage && params.stage !== 'ALL') listWhere.stage = params.stage;

  const [{ settings }, rows, total, stageGroups] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fastify.prisma.crm.crmCustomerCareIssue.findMany({
      where: listWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    fastify.prisma.crm.crmCustomerCareIssue.count({ where: listWhere }),
    fastify.prisma.crm.crmCustomerCareIssue.groupBy({
      by: ['stage'],
      where: baseWhere,
      _count: { stage: true },
    }),
  ]);

  const stageCounts: Record<CustomerCareIssueStage, number> = {
    RECEIVED: 0,
    CLASSIFIED: 0,
    TRANSFERRED: 0,
    IN_PROGRESS: 0,
    RESOLVED: 0,
    VERIFIED_CLOSED: 0,
  };
  for (const g of stageGroups) {
    if (ALL_STAGES.includes(g.stage as CustomerCareIssueStage)) {
      stageCounts[g.stage as CustomerCareIssueStage] = g._count.stage;
    }
  }

  const [customerMap, staffMap] = await Promise.all([
    fetchCustomerIdentityMap(
      fastify,
      rows.map((r) => r.customerId),
      settings.general.maskCustomerPhone
    ),
    fetchStaffNameMap(
      fastify,
      rows.flatMap((r) => [r.assignedStaffId, r.reportedByStaffId, r.resolvedByStaffId, r.verifiedByStaffId])
    ),
  ]);

  const now = new Date();
  return {
    data: rows.map((row) => mapIssueRow(row, customerMap, staffMap, now)),
    total,
    stageCounts,
  };
}

export async function getCareIssueDetail(fastify: FastifyInstance, issueId: number) {
  const issue = await fastify.prisma.crm.crmCustomerCareIssue.findUnique({
    where: { id: issueId },
    include: {
      careTask: true,
      followUp: true,
    },
  });
  if (!issue) return null;

  const [{ settings }, audits] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    listCareAuditLogs(fastify, { entityType: 'ISSUE', entityId: issueId, page: 1, pageSize: 50 }),
  ]);

  const [customerMap, staffMap] = await Promise.all([
    fetchCustomerIdentityMap(fastify, [issue.customerId], settings.general.maskCustomerPhone),
    fetchStaffNameMap(fastify, [
      issue.assignedStaffId,
      issue.reportedByStaffId,
      issue.resolvedByStaffId,
      issue.verifiedByStaffId,
      issue.careTask?.lockedByStaffId,
      issue.careTask?.handledByStaffId,
    ]),
  ]);

  return {
    issue: mapIssueRow(issue, customerMap, staffMap),
    careTask: issue.careTask
      ? {
          ...mapTaskToSummary(issue.careTask, staffMap),
          feedbackTags: parseTagsJson(issue.careTask.feedbackTagsJson),
        }
      : null,
    audits: audits.data,
  };
}

const STAGE_TO_AUDIT_ACTION: Record<CustomerCareIssueStage, string> = {
  RECEIVED: 'ISSUE_REOPENED',
  CLASSIFIED: 'ISSUE_CLASSIFIED',
  TRANSFERRED: 'ISSUE_TRANSFERRED',
  IN_PROGRESS: 'ISSUE_IN_PROGRESS',
  RESOLVED: 'ISSUE_RESOLVED',
  VERIFIED_CLOSED: 'ISSUE_VERIFIED',
};

export async function transitionCareIssueStage(
  fastify: FastifyInstance,
  issueId: number,
  dto: TransitionCareIssueDto,
  actor: { id: number; displayName: string }
): Promise<CustomerCare24hIssueItem> {
  const existing = await fastify.prisma.crm.crmCustomerCareIssue.findUnique({ where: { id: issueId } });
  if (!existing) throw new Error('Không tìm thấy vấn đề khách hàng');

  const now = new Date();
  const nextData: SafeAny = {
    stage: dto.stage,
  };
  if (dto.category) nextData.category = dto.category;
  if (dto.severity) nextData.severity = dto.severity;
  if (dto.assignedDepartment !== undefined) nextData.assignedDepartment = dto.assignedDepartment;
  if (dto.assignedStaffId !== undefined) nextData.assignedStaffId = dto.assignedStaffId;
  if (dto.resolutionSummary !== undefined) nextData.resolutionSummary = dto.resolutionSummary;
  if (dto.customerVerificationNote !== undefined) nextData.customerVerificationNote = dto.customerVerificationNote;
  if (dto.customerSatisfiedAfterFix !== undefined) nextData.customerSatisfiedAfterFix = dto.customerSatisfiedAfterFix;

  if (dto.stage === 'TRANSFERRED' && !existing.transferredAt) {
    nextData.transferredAt = now;
  }
  if (dto.stage === 'RESOLVED') {
    nextData.resolvedAt = now;
    nextData.resolvedByStaffId = actor.id;
  }
  if (dto.stage === 'VERIFIED_CLOSED') {
    if (!existing.resolvedAt) {
      nextData.resolvedAt = now;
      nextData.resolvedByStaffId = existing.resolvedByStaffId || actor.id;
    }
    nextData.verifiedAt = now;
    nextData.verifiedByStaffId = actor.id;
  }

  const updated = await fastify.prisma.crm.crmCustomerCareIssue.update({
    where: { id: issueId },
    data: nextData,
  });

  await recordCareAudit(fastify, {
    entityType: 'ISSUE',
    entityId: issueId,
    careTaskId: updated.careTaskId,
    customerId: updated.customerId,
    action: STAGE_TO_AUDIT_ACTION[dto.stage] || 'ISSUE_STAGE_UPDATED',
    actorStaffId: actor.id,
    actorName: actor.displayName,
    before: {
      stage: existing.stage,
      category: existing.category,
      severity: existing.severity,
      assignedDepartment: existing.assignedDepartment,
      assignedStaffId: existing.assignedStaffId,
    },
    after: {
      stage: updated.stage,
      category: updated.category,
      severity: updated.severity,
      assignedDepartment: updated.assignedDepartment,
      assignedStaffId: updated.assignedStaffId,
      resolutionSummary: updated.resolutionSummary,
      customerSatisfiedAfterFix: updated.customerSatisfiedAfterFix,
    },
    metadata: dto.note ? { note: dto.note } : undefined,
  });

  const [{ settings }, customerMap, staffMap] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fetchCustomerIdentityMap(fastify, [updated.customerId], false),
    fetchStaffNameMap(fastify, [
      updated.assignedStaffId,
      updated.reportedByStaffId,
      updated.resolvedByStaffId,
      updated.verifiedByStaffId,
    ]),
  ]);

  const mapped = mapIssueRow(updated, customerMap, staffMap);
  if (settings.general.maskCustomerPhone) {
    const maskedMap = await fetchCustomerIdentityMap(fastify, [updated.customerId], true);
    return mapIssueRow(updated, maskedMap, staffMap);
  }
  return mapped;
}
