import type { FastifyInstance } from 'fastify';
import {
  getUnconfiguredCare24hFields,
  type CustomerCare24hBreakdownRow,
  type CustomerCare24hDashboardQuery,
  type CustomerCare24hDashboardResponse,
  type CustomerCare24hFollowUpItem,
  type CustomerCare24hHistoryItem,
  type CustomerCare24hHistoryTimelineResponse,
  type CustomerCare24hIssueItem,
  type CustomerCareFollowUpStatus,
  type CustomerCareFollowUpTrigger,
  type CustomerCareIssueStage,
  type CustomerCareOutcome,
  type SafeAny,
} from '@mos-lab/shared';
import { listCareAuditLogs } from './customer-care-24h-audit.service.js';
import {
  fetchActiveCareStores,
  fetchCustomerIdentityMap,
  fetchStaffNameMap,
  mapTaskToSummary,
} from './customer-care-24h-enrichment.helper.js';
import { mapIssueRow } from './customer-care-24h-issue.service.js';
import { getCustomerCare24hSettings } from './customer-care-24h-settings.service.js';

function formatYmd(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function resolveDateBounds(dateFrom?: string, dateTo?: string) {
  const now = new Date();
  const defaultFrom = new Date(now.getTime() - 29 * 86400_000);
  const fromStr = dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom) ? dateFrom : formatYmd(defaultFrom);
  const toStr = dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo) ? dateTo : formatYmd(now);
  return fromStr <= toStr ? { dateFrom: fromStr, dateTo: toStr } : { dateFrom: toStr, dateTo: fromStr };
}

interface MutableBucket {
  key: string;
  id: number | null;
  name: string;
  subLabel?: string | null;
  totalTasks: number;
  completedCount: number;
  connectedCount: number;
  noAnswerCount: number;
  positiveCount: number;
  negativeCount: number;
  issueCount: number;
  scoreSum: number;
  scoreCount: number;
}

function finalizeBuckets(buckets: Map<string, MutableBucket>): CustomerCare24hBreakdownRow[] {
  return [...buckets.values()]
    .map((b) => ({
      key: b.key,
      id: b.id,
      name: b.name,
      subLabel: b.subLabel ?? null,
      totalTasks: b.totalTasks,
      completedCount: b.completedCount,
      connectedCount: b.connectedCount,
      noAnswerCount: b.noAnswerCount,
      answerRatePct:
        b.completedCount + b.noAnswerCount > 0
          ? Number(((b.connectedCount / (b.completedCount + b.noAnswerCount)) * 100).toFixed(1))
          : 0,
      completionRatePct: b.totalTasks > 0 ? Number(((b.completedCount / b.totalTasks) * 100).toFixed(1)) : 0,
      positiveCount: b.positiveCount,
      negativeCount: b.negativeCount,
      issueCount: b.issueCount,
      issueRatePct: b.totalTasks > 0 ? Number(((b.issueCount / b.totalTasks) * 100).toFixed(1)) : 0,
      avgSatisfactionScore: b.scoreCount > 0 ? Number((b.scoreSum / b.scoreCount).toFixed(2)) : null,
    }))
    .sort((a, b) => b.totalTasks - a.totalTasks || b.completedCount - a.completedCount);
}

function accumulateTaskIntoBucket(
  map: Map<string, MutableBucket>,
  key: string,
  id: number | null,
  name: string,
  task: SafeAny,
  issueCountForTask: number,
  subLabel?: string | null
) {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = {
      key,
      id,
      name,
      subLabel,
      totalTasks: 0,
      completedCount: 0,
      connectedCount: 0,
      noAnswerCount: 0,
      positiveCount: 0,
      negativeCount: 0,
      issueCount: 0,
      scoreSum: 0,
      scoreCount: 0,
    };
    map.set(key, bucket);
  }
  bucket.totalTasks += 1;
  if (task.status === 'COMPLETED') bucket.completedCount += 1;
  if (task.status === 'NO_ANSWER') bucket.noAnswerCount += 1;
  if (task.careOutcome === 'CONNECTED_SATISFIED' || task.careOutcome === 'CONNECTED_ISSUE') {
    bucket.connectedCount += 1;
  }
  if (task.feedbackSentiment === 'POSITIVE') bucket.positiveCount += 1;
  if (task.feedbackSentiment === 'NEGATIVE') bucket.negativeCount += 1;
  bucket.issueCount += issueCountForTask;
  if (typeof task.satisfactionScore === 'number' && task.satisfactionScore > 0) {
    bucket.scoreSum += task.satisfactionScore;
    bucket.scoreCount += 1;
  }
}

export async function getCustomerCare24hDashboard(
  fastify: FastifyInstance,
  params: CustomerCare24hDashboardQuery
): Promise<CustomerCare24hDashboardResponse> {
  const { dateFrom, dateTo } = resolveDateBounds(params.dateFrom, params.dateTo);
  const storeId = params.storeId && params.storeId !== 'ALL' ? Number(params.storeId) : null;
  const fromDt = new Date(`${dateFrom}T00:00:00.000Z`);
  const toDt = new Date(`${dateTo}T23:59:59.999Z`);

  const taskWhere: SafeAny = {
    doneAt: { gte: fromDt, lte: toDt },
  };
  if (storeId && Number.isInteger(storeId) && storeId > 0) {
    taskWhere.storeId = storeId;
  }

  const issueWhere: SafeAny = {
    createdAt: { gte: fromDt, lte: toDt },
  };
  if (storeId && Number.isInteger(storeId) && storeId > 0) {
    issueWhere.storeId = storeId;
  }

  const [{ settings }, tasks, followUps, issues, stores] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fastify.prisma.crm.crmCustomerCareTask.findMany({ where: taskWhere }),
    fastify.prisma.crm.crmCustomerCareFollowUp.findMany({
      where: { createdAt: { gte: fromDt, lte: toDt } },
      select: { id: true, status: true, careTaskId: true },
    }),
    fastify.prisma.crm.crmCustomerCareIssue.findMany({
      where: issueWhere,
      select: { id: true, careTaskId: true, stage: true, slaDueAt: true },
    }),
    fetchActiveCareStores(fastify),
  ]);

  const staffMap = await fetchStaffNameMap(
    fastify,
    tasks.flatMap((t) => [t.handledByStaffId, t.lockedByStaffId])
  );

  const issueCountByTask = new Map<number, number>();
  for (const iss of issues) {
    if (iss.careTaskId) {
      issueCountByTask.set(iss.careTaskId, (issueCountByTask.get(iss.careTaskId) || 0) + 1);
    }
  }

  const now = new Date();
  let poolReadyCount = 0;
  let lockedCount = 0;
  let completedCount = 0;
  let noAnswerCount = 0;
  let connectedCount = 0;
  let feedbackPositiveCount = 0;
  let feedbackNeutralCount = 0;
  let feedbackNegativeCount = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let slaOverdueCareCount = 0;

  const staffBuckets = new Map<string, MutableBucket>();
  const branchBuckets = new Map<string, MutableBucket>();
  const serviceBuckets = new Map<string, MutableBucket>();
  const cvBuckets = new Map<string, MutableBucket>();

  const careSlaHours = settings.sla.careSlaHours;

  for (const t of tasks) {
    if (t.status === 'POOL' && t.dueAt <= now) poolReadyCount += 1;
    if (t.status === 'LOCKED') lockedCount += 1;
    if (t.status === 'COMPLETED') completedCount += 1;
    if (t.status === 'NO_ANSWER') noAnswerCount += 1;
    if (t.careOutcome === 'CONNECTED_SATISFIED' || t.careOutcome === 'CONNECTED_ISSUE') connectedCount += 1;
    if (t.feedbackSentiment === 'POSITIVE') feedbackPositiveCount += 1;
    if (t.feedbackSentiment === 'NEUTRAL') feedbackNeutralCount += 1;
    if (t.feedbackSentiment === 'NEGATIVE') feedbackNegativeCount += 1;
    if (typeof t.satisfactionScore === 'number' && t.satisfactionScore > 0) {
      scoreSum += t.satisfactionScore;
      scoreCount += 1;
    }

    if (careSlaHours !== null && careSlaHours > 0 && ['POOL', 'LOCKED', 'NO_ANSWER'].includes(t.status)) {
      const deadline = t.dueAt.getTime() + careSlaHours * 3600_000;
      if (now.getTime() > deadline) slaOverdueCareCount += 1;
    }

    const taskIssues = issueCountByTask.get(t.id) || 0;

    if (t.handledByStaffId) {
      const sName = staffMap.get(t.handledByStaffId) || `NV #${t.handledByStaffId}`;
      accumulateTaskIntoBucket(staffBuckets, `staff-${t.handledByStaffId}`, t.handledByStaffId, sName, t, taskIssues);
    }

    const bKey = `branch-${t.storeId || 0}`;
    accumulateTaskIntoBucket(branchBuckets, bKey, t.storeId ?? null, t.storeName || 'Chưa xác định CN', t, taskIssues);

    const svcName = t.serviceNames || 'Dịch vụ khác';
    accumulateTaskIntoBucket(serviceBuckets, `svc-${svcName}`, null, svcName, t, taskIssues, t.serviceCategory);

    if (t.technicianId || t.technicianName) {
      const cvKey = `cv-${t.technicianId || t.technicianName}`;
      accumulateTaskIntoBucket(
        cvBuckets,
        cvKey,
        t.technicianId ?? null,
        t.technicianName || `CV #${t.technicianId}`,
        t,
        taskIssues
      );
    }
  }

  const totalTasks = tasks.length;
  const attempted = completedCount + noAnswerCount;
  const issueResolutionHours = settings.sla.issueResolutionHours;

  const issuesOpenCount = issues.filter((i) => !['RESOLVED', 'VERIFIED_CLOSED'].includes(i.stage)).length;
  const issuesResolvedCount = issues.filter((i) => i.stage === 'RESOLVED').length;
  const issuesVerifiedCount = issues.filter((i) => i.stage === 'VERIFIED_CLOSED').length;
  const slaOverdueIssueCount =
    issueResolutionHours !== null && issueResolutionHours > 0
      ? issues.filter(
          (i) =>
            !['RESOLVED', 'VERIFIED_CLOSED'].includes(i.stage) && i.slaDueAt && i.slaDueAt.getTime() < now.getTime()
        ).length
      : null;

  return {
    dateFrom,
    dateTo,
    summary: {
      totalTasks,
      poolReadyCount,
      lockedCount,
      completedCount,
      noAnswerCount,
      completionRatePct: totalTasks > 0 ? Number(((completedCount / totalTasks) * 100).toFixed(1)) : 0,
      connectedCount,
      answerRatePct: attempted > 0 ? Number(((connectedCount / attempted) * 100).toFixed(1)) : 0,
      followUpPendingCount: followUps.filter((f) => f.status === 'PENDING' || f.status === 'LOCKED').length,
      followUpCompletedCount: followUps.filter((f) => f.status === 'COMPLETED').length,
      feedbackPositiveCount,
      feedbackNeutralCount,
      feedbackNegativeCount,
      avgSatisfactionScore: scoreCount > 0 ? Number((scoreSum / scoreCount).toFixed(2)) : null,
      issuesTotalCount: issues.length,
      issuesOpenCount,
      issuesResolvedCount,
      issuesVerifiedCount,
      slaOverdueCareCount: careSlaHours !== null && careSlaHours > 0 ? slaOverdueCareCount : null,
      slaOverdueIssueCount,
    },
    byStaff: finalizeBuckets(staffBuckets),
    byBranch: finalizeBuckets(branchBuckets),
    byService: finalizeBuckets(serviceBuckets),
    byCv: finalizeBuckets(cvBuckets),
    unconfiguredFields: getUnconfiguredCare24hFields(settings),
    settingsSnapshot: settings,
    stores,
  };
}

export async function listCareHistory(
  fastify: FastifyInstance,
  params: {
    status?: string;
    sentiment?: string;
    storeId?: number;
    handledByStaffId?: number;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<{ data: CustomerCare24hHistoryItem[]; total: number }> {
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize) || 20));
  const skip = (page - 1) * pageSize;

  const where: SafeAny = {};
  if (params.status && params.status !== 'ALL') where.status = params.status;
  if (params.sentiment && params.sentiment !== 'ALL') where.feedbackSentiment = params.sentiment;
  if (params.storeId) where.storeId = Number(params.storeId);
  if (params.handledByStaffId) where.handledByStaffId = Number(params.handledByStaffId);
  if (params.dateFrom || params.dateTo) {
    where.doneAt = {};
    if (params.dateFrom) where.doneAt.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
    if (params.dateTo) where.doneAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim();
    const numeric = Number(q);
    where.OR = [
      ...(Number.isInteger(numeric) && numeric > 0 ? [{ orderId: numeric }, { customerId: numeric }] : []),
      { storeName: { contains: q } },
      { serviceNames: { contains: q } },
      { technicianName: { contains: q } },
      { careNote: { contains: q } },
      { feedbackSummary: { contains: q } },
    ];
  }

  const [{ settings }, rows, total] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    fastify.prisma.crm.crmCustomerCareTask.findMany({
      where,
      include: {
        followUps: { select: { id: true } },
        issues: { select: { id: true, issueCode: true, stage: true }, orderBy: { createdAt: 'desc' } },
      },
      orderBy: [{ doneAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
    }),
    fastify.prisma.crm.crmCustomerCareTask.count({ where }),
  ]);

  const [customerMap, staffMap] = await Promise.all([
    fetchCustomerIdentityMap(
      fastify,
      rows.map((r) => r.customerId),
      settings.general.maskCustomerPhone
    ),
    fetchStaffNameMap(
      fastify,
      rows.flatMap((r) => [r.lockedByStaffId, r.handledByStaffId])
    ),
  ]);

  const data: CustomerCare24hHistoryItem[] = rows.map((row) => {
    const cust = customerMap.get(row.customerId);
    const base = mapTaskToSummary(row, staffMap);
    const latestIssue = row.issues?.[0] || null;
    return {
      ...base,
      customerName: cust?.name || `KH #${row.customerId}`,
      customerPhone: cust?.phone || '',
      followUpCount: row.followUps?.length || 0,
      issueCount: row.issues?.length || 0,
      latestIssueCode: latestIssue?.issueCode || null,
      latestIssueStage: (latestIssue?.stage as CustomerCareIssueStage) || null,
    };
  });

  return { data, total };
}

export async function getCareHistoryTimeline(
  fastify: FastifyInstance,
  taskId: number
): Promise<CustomerCare24hHistoryTimelineResponse | null> {
  const row = await fastify.prisma.crm.crmCustomerCareTask.findUnique({
    where: { id: taskId },
    include: {
      followUps: { orderBy: { sequenceNo: 'asc' } },
      issues: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!row) return null;

  const [{ settings }, audits] = await Promise.all([
    getCustomerCare24hSettings(fastify),
    listCareAuditLogs(fastify, { careTaskId: taskId, page: 1, pageSize: 100 }),
  ]);

  const staffIds: Array<number | null | undefined> = [
    row.lockedByStaffId,
    row.handledByStaffId,
    ...row.followUps.flatMap((f) => [f.assignedStaffId, f.completedByStaffId]),
    ...row.issues.flatMap((i) => [i.assignedStaffId, i.reportedByStaffId, i.resolvedByStaffId, i.verifiedByStaffId]),
  ];

  const [customerMap, staffMap] = await Promise.all([
    fetchCustomerIdentityMap(fastify, [row.customerId], settings.general.maskCustomerPhone),
    fetchStaffNameMap(fastify, staffIds),
  ]);

  const cust = customerMap.get(row.customerId);
  const latestIssue = row.issues?.[0] || null;

  const task: CustomerCare24hHistoryItem = {
    ...mapTaskToSummary(row, staffMap),
    customerName: cust?.name || `KH #${row.customerId}`,
    customerPhone: cust?.phone || '',
    followUpCount: row.followUps.length,
    issueCount: row.issues.length,
    latestIssueCode: latestIssue?.issueCode || null,
    latestIssueStage: (latestIssue?.stage as CustomerCareIssueStage) || null,
  };

  const followUps: CustomerCare24hFollowUpItem[] = row.followUps.map((f) => ({
    id: f.id,
    careTaskId: f.careTaskId,
    customerId: f.customerId,
    customerName: cust?.name || `KH #${f.customerId}`,
    customerPhone: cust?.phone || '',
    orderId: f.orderId,
    storeName: row.storeName,
    serviceNames: row.serviceNames,
    technicianName: row.technicianName,
    sequenceNo: f.sequenceNo,
    triggerReason: f.triggerReason as CustomerCareFollowUpTrigger,
    status: f.status as CustomerCareFollowUpStatus,
    assignedStaffId: f.assignedStaffId ?? null,
    assignedStaffName: f.assignedStaffId ? staffMap.get(f.assignedStaffId) || `NV #${f.assignedStaffId}` : null,
    scheduledAt: f.scheduledAt.toISOString(),
    completedAt: f.completedAt ? f.completedAt.toISOString() : null,
    completedByStaffId: f.completedByStaffId ?? null,
    completedByStaffName: f.completedByStaffId
      ? staffMap.get(f.completedByStaffId) || `NV #${f.completedByStaffId}`
      : null,
    outcome: (f.outcome as CustomerCareOutcome) || null,
    note: f.note ?? null,
    careCompletedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: f.createdAt.toISOString(),
  }));

  const issues: CustomerCare24hIssueItem[] = row.issues.map((i) => mapIssueRow(i, customerMap, staffMap));

  return {
    task,
    followUps,
    issues,
    audits: audits.data,
  };
}
