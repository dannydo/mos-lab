import type { FastifyInstance } from 'fastify';
import {
  type AcademyFollowUpTask,
  type AcademyLead,
  type AcademyLeadActivity,
  type AcademyLeadCalendarEvent,
  type AcademyLeadDetail,
  type AcademyLeadSummary,
  type CreateAcademyActivityRequest,
  type CreateAcademyFollowUpRequest,
  type CreateAcademyLeadRequest,
  type ListAcademyFollowUpsParams,
  type ListAcademyLeadCalendarParams,
  type ListAcademyLeadsParams,
  type RecordAcademyNoShowRequest,
  type UpdateAcademyFollowUpRequest,
  type UpdateAcademyLeadRequest,
  removeVietnameseTones,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  clampPagination,
  getAcademyIctDayBounds,
  getAcademyIctMonthBounds,
  normalizeAcademyPhone,
  parseAcademyIctDate,
  resolveAcademyStatusForSchedule,
  taskAccessWhere,
} from '../sales/academy-sales-helpers.js';
import { buildLeadFieldAudit, toActivity, toFollowUp } from '../sales/academy-sales-mappers.js';
import { toTaxonomyOption } from '../sales/academy-taxonomy.service.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  getMergedAccessibleLead,
  isEnrollmentToday,
  isWithinHotWindow,
  loadAllMergedLeadsForContext,
} from './aca-sim-helpers.js';
import {
  allocateSimId,
  isSimDraftId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
  type AcademySimWorkspaceState,
} from './aca-sim-store.service.js';

function computeSimLeadSummary(
  leads: AcademyLead[],
  followUps: AcademyFollowUpTask[],
  now = new Date()
): AcademyLeadSummary {
  const today = getAcademyIctDayBounds(now);
  let newCount = 0;
  let warmCount = 0;
  let scheduledCount = 0;
  let testedCount = 0;
  let wonCount = 0;
  let wonRevenueVnd = 0;
  let lostCount = 0;
  let hotCount = 0;
  let warmHotCount = 0;
  let wonToday = 0;
  let readyForHandoverCount = 0;
  let handedOverCount = 0;
  let scheduledTodayCount = 0;

  for (const lead of leads) {
    if (lead.status === 'NEW') newCount += 1;
    else if (lead.status === 'WARM') warmCount += 1;
    else if (lead.status === 'SCHEDULED') scheduledCount += 1;
    else if (lead.status === 'TESTED') testedCount += 1;
    else if (lead.status === 'WON') {
      wonCount += 1;
      wonRevenueVnd += Math.max(0, Number(lead.confirmedPaidVnd ?? lead.revenueVnd) || 0);
    } else if (lead.status === 'LOST') lostCount += 1;

    const hotWindow = lead.isHot ? isWithinHotWindow(lead.hotMarkedAt, now) : null;
    if (hotWindow === 'HOT') hotCount += 1;
    else if (hotWindow === 'WARM') warmHotCount += 1;
    if (isEnrollmentToday(lead, now)) wonToday += 1;
    if (lead.canHandoverToInstructor) readyForHandoverCount += 1;
    if (lead.studentId) handedOverCount += 1;
    if (lead.scheduledAt) {
      const t = new Date(lead.scheduledAt).getTime();
      if (t >= today.start.getTime() && t <= today.end.getTime()) scheduledTodayCount += 1;
    }
  }

  const pendingFollowUps = followUps.filter((t) => t.status === 'PENDING');
  const overdueFollowUps = pendingFollowUps.filter((t) => t.dueAt && new Date(t.dueAt) < today.start).length;

  return {
    total: leads.length,
    newCount,
    warmCount,
    scheduledCount,
    testedCount,
    wonCount,
    wonRevenueVnd,
    lostCount,
    hotCount,
    warmHotCount,
    pendingFollowUps: pendingFollowUps.length,
    overdueFollowUps,
    wonToday,
    readyForHandoverCount,
    handedOverCount,
    scheduledTodayCount,
  };
}

function getAllSimFollowUpsForLeads(
  state: AcademySimWorkspaceState,
  leadIds: Set<number>,
  liveFollowUps: AcademyFollowUpTask[]
): AcademyFollowUpTask[] {
  const map = new Map<number, AcademyFollowUpTask>();
  for (const item of liveFollowUps) {
    if (leadIds.has(item.leadId)) map.set(item.id, item);
  }
  for (const item of Object.values(state.followUps)) {
    if (leadIds.has(item.leadId)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

export async function listSimLeads(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  params: ListAcademyLeadsParams,
  overrideStore?: AcaSimStoreAdapter
) {
  const page = clampPagination(params.page, 1, 100000);
  const limit = clampPagination(params.limit, 20, 100);
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const allLeads = await loadAllMergedLeadsForContext(fastify, ctx, state);
  const leadIdSet = new Set(allLeads.map((l) => l.id));

  let liveTasks: AcademyFollowUpTask[] = [];
  if (!ctx.lockedToInstructor) {
    const taskScope = await taskAccessWhere(fastify, ctx.targetActor);
    const taskRows = await fastify.prisma.crm.crmAcademyFollowUpTask.findMany({
      where: taskScope,
      include: { lead: { select: { name: true } }, assignee: { select: { id: true, displayName: true, email: true } } },
    });
    liveTasks = taskRows.map(toFollowUp);
  }
  const allTasks = getAllSimFollowUpsForLeads(state, leadIdSet, liveTasks);
  const now = new Date();
  const today = getAcademyIctDayBounds(now);
  const summary = computeSimLeadSummary(allLeads, allTasks, now);

  const searchNormalized = removeVietnameseTones(String(params.search || '').trim());
  const filtered = allLeads.filter((lead) => {
    if (params.status && params.status !== 'ALL' && lead.status !== params.status) return false;
    if (params.sourceId && params.sourceId !== 'ALL' && lead.sourceId !== Number(params.sourceId)) return false;
    if (params.categoryId && params.categoryId !== 'ALL' && lead.categoryId !== Number(params.categoryId)) return false;
    if (params.handoverState === 'HANDED_OVER' && !lead.studentId) return false;
    if (params.handoverState === 'READY' && !lead.canHandoverToInstructor) return false;
    if (params.ownerStaffId && params.ownerStaffId !== 'ALL') {
      if (params.ownerStaffId === 'UNASSIGNED' && lead.owner !== null) return false;
      if (params.ownerStaffId !== 'UNASSIGNED' && lead.owner?.id !== Number(params.ownerStaffId)) return false;
    }
    if (params.scheduledToday) {
      if (!lead.scheduledAt) return false;
      const t = new Date(lead.scheduledAt).getTime();
      if (t < today.start.getTime() || t > today.end.getTime()) return false;
    }
    if (params.hotView && params.hotView !== 'ALL') {
      const hw = lead.isHot ? isWithinHotWindow(lead.hotMarkedAt, now) : null;
      const wonTodayFlag = isEnrollmentToday(lead, now);
      if (params.hotView === 'HOT' && hw !== 'HOT') return false;
      if (params.hotView === 'WARM' && hw !== 'WARM') return false;
      if (params.hotView === 'WON_TODAY' && !wonTodayFlag) return false;
      if (params.hotView === 'PRIORITY' && !hw && !wonTodayFlag) return false;
    }
    if (searchNormalized) {
      const haystack = removeVietnameseTones(
        [lead.name, lead.phone, lead.course, lead.source, lead.sourceDetail, lead.goal, lead.note]
          .filter(Boolean)
          .join(' ')
      );
      if (!haystack.includes(searchNormalized)) return false;
    }
    return true;
  });

  const sortBy = ['createdAt', 'updatedAt', 'hotMarkedAt', 'scheduledAt'].includes(params.sortBy || '')
    ? (params.sortBy as keyof AcademyLead)
    : 'updatedAt';
  const asc = params.sortOrder === 'asc';
  filtered.sort((a, b) => {
    const va = String(a[sortBy] || '');
    const vb = String(b[sortBy] || '');
    return asc ? va.localeCompare(vb) : vb.localeCompare(va);
  });

  const start = (page - 1) * limit;
  return {
    data: filtered.slice(start, start + limit),
    total: filtered.length,
    page,
    limit,
    summary,
  };
}

export async function listSimCalendarEvents(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  params: ListAcademyLeadCalendarParams,
  overrideStore?: AcaSimStoreAdapter
) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month || '') ? params.month! : getAcademyIctMonthBounds().month;
  const bounds = getAcademyIctMonthBounds(month);
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const allLeads = await loadAllMergedLeadsForContext(fastify, ctx, state);
  const data: AcademyLeadCalendarEvent[] = allLeads
    .filter((lead) => {
      if (!lead.scheduledAt) return false;
      const d = new Date(lead.scheduledAt);
      if (d < bounds.start || d > bounds.end) return false;
      if (params.ownerStaffId && params.ownerStaffId !== 'ALL') {
        if (params.ownerStaffId === 'UNASSIGNED') return !lead.owner;
        return lead.owner?.id === Number(params.ownerStaffId);
      }
      return true;
    })
    .map((lead) => ({
      id: lead.id,
      name: lead.name,
      phone: lead.phone,
      avatarUrl: lead.avatarUrl,
      status: lead.status,
      course: lead.course,
      scheduledAt: lead.scheduledAt,
      flightDate: lead.flightDate,
      owner: lead.owner,
    }));
  return { month, data };
}

export async function getSimLeadDetail(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyLeadDetail> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const lead = await getMergedAccessibleLead(fastify, ctx, state, leadId);

  let liveActivities: AcademyLeadActivity[] = [];
  let liveFollowUps: AcademyFollowUpTask[] = [];
  if (!isSimDraftId(leadId)) {
    const [actRows, fuRows] = await Promise.all([
      fastify.prisma.crm.crmAcademyLeadActivity.findMany({
        where: { leadId },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: 100,
        include: { actor: { select: { id: true, displayName: true, email: true } } },
      }),
      fastify.prisma.crm.crmAcademyFollowUpTask.findMany({
        where: { leadId },
        orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
        include: {
          lead: { select: { name: true } },
          assignee: { select: { id: true, displayName: true, email: true } },
        },
      }),
    ]);
    liveActivities = actRows.map(toActivity);
    liveFollowUps = fuRows.map(toFollowUp);
  }

  const simActivities = state.leadActivities[leadId] || [];
  const activities = [...simActivities, ...liveActivities].sort(
    (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
  );

  const followMap = new Map<number, AcademyFollowUpTask>();
  for (const fu of liveFollowUps) followMap.set(fu.id, fu);
  for (const fu of Object.values(state.followUps)) {
    if (fu.leadId === leadId) followMap.set(fu.id, fu);
  }

  return {
    ...lead,
    activities,
    followUpTasks: Array.from(followMap.values()),
  };
}

export async function createSimLead(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  input: CreateAcademyLeadRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyLead> {
  assertSimWritable(ctx);
  const name = String(input.name || '').trim();
  if (!name) throw new AcademySalesError('Tên khách hàng Academy là bắt buộc.');
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const id = allocateSimId(state);
    const nowIso = new Date().toISOString();
    const scheduledDate = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const validScheduled =
      scheduledDate && Number.isFinite(scheduledDate.getTime()) ? scheduledDate.toISOString() : null;
    const flightDate = parseAcademyIctDate(input.flightDate)?.toISOString() ?? null;

    const [srcRow, catRow] = await Promise.all([
      input.sourceId ? fastify.prisma.crm.crmAcademyLeadSource.findUnique({ where: { id: input.sourceId } }) : null,
      input.categoryId
        ? fastify.prisma.crm.crmAcademyLeadCategory.findUnique({ where: { id: input.categoryId } })
        : null,
    ]);

    const newLead: AcademyLead = {
      id,
      name,
      phone: input.phone?.trim() || null,
      phoneNormalized: normalizeAcademyPhone(input.phone),
      email: input.email?.trim() || null,
      source: srcRow?.name || input.source?.trim() || 'Sandbox',
      sourceSystem: 'SIMULATION',
      sourceId: srcRow?.id ?? input.sourceId ?? null,
      sourceDetail: input.sourceDetail?.trim() || null,
      leadSource: srcRow ? toTaxonomyOption(srcRow) : null,
      categoryId: catRow?.id ?? input.categoryId ?? null,
      leadCategory: catRow ? toTaxonomyOption(catRow) : null,
      pancakeId: null,
      facebookPsid: null,
      pageId: null,
      facebookChatLink: null,
      avatarUrl: null,
      status: validScheduled ? 'SCHEDULED' : 'NEW',
      course: input.course?.trim() || null,
      goal: input.goal?.trim() || null,
      flightDate,
      scheduledAt: validScheduled,
      revenueVnd: 0,
      isHot: false,
      hotMarkedAt: null,
      lastContactAt: nowIso,
      owner: {
        id: ctx.actorStaffId,
        displayName: ctx.actorStaffName,
        email: ctx.actor.email ?? null,
      },
      legacyOwnerEmail: null,
      note: input.note?.trim() || null,
      nextFollowUp: null,
      pendingFollowUpCount: 0,
      confirmedPaidVnd: 0,
      latestAssessmentId: null,
      latestAssessmentTotalVnd: 0,
      latestAssessmentScoreSummary: null,
      latestAssessmentCourses: [],
      studentId: null,
      studentStatus: null,
      canHandoverToInstructor: false,
      canHandoverMoreCourses: false,
      isSimulationDraft: true,
      isSimulationModified: true,
      simulationAttemptCount: 0,
      simulationFastForwardUnlocked: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    state.customLeads[id] = newLead;
    state.leadActivities[id] = [
      {
        id: allocateSimId(state),
        leadId: id,
        type: 'NOTE',
        content: '[Mô phỏng] Tạo lead tập luyện mới trong Sandbox.',
        metadata: { simulation: true },
        actor: newLead.owner,
        occurredAt: nowIso,
        createdAt: nowIso,
      },
    ];

    await store.saveWorkspace(ctx.targetStaffId, state);
    return newLead;
  });
}

export async function updateSimLead(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: UpdateAcademyLeadRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyLead> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const existing = await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const nowIso = new Date().toISOString();
    const nextStatus =
      resolveAcademyStatusForSchedule(existing.status, input.status, input.scheduledAt) ?? existing.status;

    if (input.revenueVnd !== undefined && Math.round(Number(input.revenueVnd) || 0) !== (existing.revenueVnd || 0)) {
      throw new AcademySalesError('Doanh thu chỉ được cập nhật tự động qua sổ phiếu thu học phí.', 403);
    }

    const patch: Partial<AcademyLead> = {
      ...(input.name !== undefined ? { name: input.name.trim() || existing.name } : {}),
      ...(input.phone !== undefined
        ? { phone: input.phone?.trim() || null, phoneNormalized: normalizeAcademyPhone(input.phone) }
        : {}),
      ...(input.email !== undefined ? { email: input.email?.trim() || null } : {}),
      ...(input.source !== undefined ? { source: input.source.trim() || existing.source } : {}),
      ...(input.sourceId !== undefined ? { sourceId: input.sourceId } : {}),
      ...(input.sourceDetail !== undefined ? { sourceDetail: input.sourceDetail?.trim() || null } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.course !== undefined ? { course: input.course?.trim() || null } : {}),
      ...(input.goal !== undefined ? { goal: input.goal?.trim() || null } : {}),
      ...(input.flightDate !== undefined
        ? { flightDate: parseAcademyIctDate(input.flightDate)?.toISOString() ?? null }
        : {}),
      ...(input.scheduledAt !== undefined ? { scheduledAt: input.scheduledAt } : {}),
      ...(input.isHot !== undefined ? { isHot: Boolean(input.isHot), hotMarkedAt: input.isHot ? nowIso : null } : {}),
      ...(input.note !== undefined ? { note: input.note?.trim() || null } : {}),
      status: nextStatus,
      updatedAt: nowIso,
    };

    const updated: AcademyLead = { ...existing, ...patch };
    if (isSimDraftId(leadId)) {
      state.customLeads[leadId] = updated;
    } else {
      state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...patch };
    }

    const fieldAudit = buildLeadFieldAudit(existing, updated, input);
    if (fieldAudit.length > 0 || nextStatus !== existing.status) {
      const act: AcademyLeadActivity = {
        id: allocateSimId(state),
        leadId,
        type: nextStatus !== existing.status ? 'STATUS_CHANGE' : 'FIELD_UPDATE',
        content:
          nextStatus !== existing.status
            ? `[Mô phỏng] Chuyển trạng thái ${existing.status} → ${nextStatus}.`
            : `[Mô phỏng] Cập nhật ${fieldAudit.map((f) => f.label).join(', ')}.`,
        metadata: { simulation: true, fieldAudit },
        actor: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
        occurredAt: nowIso,
        createdAt: nowIso,
      };
      state.leadActivities[leadId] = [act, ...(state.leadActivities[leadId] || [])];
    }

    await store.saveWorkspace(ctx.targetStaffId, state);
    return getMergedAccessibleLead(fastify, ctx, state, leadId);
  });
}

export async function addSimActivity(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: CreateAcademyActivityRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyLeadActivity> {
  assertSimWritable(ctx);
  const content = String(input.content || '').trim();
  if (!content) throw new AcademySalesError('Nội dung hoạt động là bắt buộc.');
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const nowIso = new Date().toISOString();
    const activity: AcademyLeadActivity = {
      id: allocateSimId(state),
      leadId,
      type: input.type,
      content,
      metadata: { simulation: true },
      actor: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
      occurredAt: input.occurredAt || nowIso,
      createdAt: nowIso,
    };
    state.leadActivities[leadId] = [activity, ...(state.leadActivities[leadId] || [])];
    await store.saveWorkspace(ctx.targetStaffId, state);
    return activity;
  });
}

export async function recordSimNoShow(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: RecordAcademyNoShowRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyLead> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const existing = await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const nowIso = new Date().toISOString();
    const patch: Partial<AcademyLead> = { status: 'WARM', scheduledAt: null, updatedAt: nowIso };
    if (isSimDraftId(leadId)) state.customLeads[leadId] = { ...existing, ...patch };
    else state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...patch };

    state.leadActivities[leadId] = [
      {
        id: allocateSimId(state),
        leadId,
        type: 'NO_SHOW',
        content: input.content?.trim() || '[Mô phỏng] Khách không đến lịch test.',
        metadata: { simulation: true },
        actor: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
        occurredAt: input.occurredAt || nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[leadId] || []),
    ];
    await store.saveWorkspace(ctx.targetStaffId, state);
    return getMergedAccessibleLead(fastify, ctx, state, leadId);
  });
}

export async function listSimFollowUps(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  params: ListAcademyFollowUpsParams,
  overrideStore?: AcaSimStoreAdapter
) {
  const page = clampPagination(params.page, 1, 100000);
  const limit = clampPagination(params.limit, 20, 100);
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  let liveTasks: AcademyFollowUpTask[] = [];
  if (!ctx.lockedToInstructor) {
    const scope = await taskAccessWhere(fastify, ctx.targetActor);
    const rows = await fastify.prisma.crm.crmAcademyFollowUpTask.findMany({
      where: scope,
      include: { lead: { select: { name: true } }, assignee: { select: { id: true, displayName: true, email: true } } },
    });
    liveTasks = rows.map(toFollowUp);
  }
  const map = new Map<number, AcademyFollowUpTask>();
  for (const t of liveTasks) map.set(t.id, t);
  for (const t of Object.values(state.followUps)) map.set(t.id, t);

  const today = getAcademyIctDayBounds(new Date());
  const q = removeVietnameseTones(String(params.search || '').trim());
  const filtered = Array.from(map.values()).filter((t) => {
    if (params.status && params.status !== 'ALL' && t.status !== params.status) return false;
    if (params.bucket === 'OVERDUE' && !(t.status === 'PENDING' && t.dueAt && new Date(t.dueAt) < today.start))
      return false;
    if (
      params.bucket === 'TODAY' &&
      !(t.status === 'PENDING' && t.dueAt && new Date(t.dueAt) >= today.start && new Date(t.dueAt) <= today.end)
    )
      return false;
    if (params.bucket === 'UPCOMING' && !(t.status === 'PENDING' && t.dueAt && new Date(t.dueAt) > today.end))
      return false;
    if (params.bucket === 'UNDATED' && !(t.status === 'PENDING' && !t.dueAt)) return false;
    if (q && !removeVietnameseTones(`${t.content} ${t.leadName || ''}`).includes(q)) return false;
    return true;
  });
  const start = (page - 1) * limit;
  return { data: filtered.slice(start, start + limit), total: filtered.length, page, limit };
}

export async function createSimFollowUp(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  input: CreateAcademyFollowUpRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyFollowUpTask> {
  assertSimWritable(ctx);
  const content = String(input.content || '').trim();
  if (!content) throw new AcademySalesError('Nội dung follow-up là bắt buộc.');
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const lead = await getMergedAccessibleLead(fastify, ctx, state, input.leadId);
    const nowIso = new Date().toISOString();
    const task: AcademyFollowUpTask = {
      id: allocateSimId(state),
      leadId: input.leadId,
      leadName: lead.name,
      content,
      dueAt: input.dueAt ?? null,
      status: 'PENDING',
      pancakeLink: input.pancakeLink?.trim() || null,
      assignee: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    state.followUps[task.id] = task;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return task;
  });
}

export async function updateSimFollowUp(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  taskId: number,
  input: UpdateAcademyFollowUpRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyFollowUpTask> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    let existing = state.followUps[taskId];
    if (!existing && !isSimDraftId(taskId)) {
      const row = await fastify.prisma.crm.crmAcademyFollowUpTask.findUnique({
        where: { id: taskId },
        include: {
          lead: { select: { name: true } },
          assignee: { select: { id: true, displayName: true, email: true } },
        },
      });
      if (row) existing = toFollowUp(row);
    }
    if (!existing) throw new AcademySalesError('Không tìm thấy follow-up task.', 404);
    const nowIso = new Date().toISOString();
    const nextStatus = input.status ?? existing.status;
    const updated: AcademyFollowUpTask = {
      ...existing,
      ...(input.content !== undefined ? { content: input.content.trim() || existing.content } : {}),
      ...(input.dueAt !== undefined ? { dueAt: input.dueAt } : {}),
      ...(input.pancakeLink !== undefined ? { pancakeLink: input.pancakeLink?.trim() || null } : {}),
      status: nextStatus,
      completedAt: nextStatus === 'DONE' ? existing.completedAt || nowIso : null,
      updatedAt: nowIso,
    };
    state.followUps[taskId] = updated;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}
