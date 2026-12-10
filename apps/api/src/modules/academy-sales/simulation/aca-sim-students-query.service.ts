import type { FastifyInstance } from 'fastify';
import {
  type AcademyLead,
  type AcademyStudent,
  type AcademyStudentCourseItem,
  type AcademyStudentDetail,
  type AcademyStudentSummary,
  type HandoverAcademyLeadRequest,
  type ListAcademyStudentsParams,
  type ListAcademyStudentsResponse,
  removeVietnameseTones,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  canManageAllAcademyStudentCourses,
  clampPagination,
  parseAcademyIctDate,
} from '../sales/academy-sales-helpers.js';
import { STUDENT_INCLUDE, deriveStudentStatusFromCourses, toStudent } from '../sales/academy-students-mappers.js';
import { resolveActorInstructorId } from '../sales/academy-students.service.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  buildSimAttemptFromState,
  findSandboxStudentForLead,
  getMergedAccessibleLead,
  loadLiveStudentDetail,
  loadMergedLeadAssessments,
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

export function recomputeStudentTotals(student: AcademyStudentDetail): AcademyStudentDetail {
  const courses = student.courses || [];
  const tuitionTotalVnd = Math.max(0, Math.round(Number(student.tuitionTotalVnd) || 0));
  const tuitionPaidVnd = Math.max(0, Math.round(Number(student.tuitionPaidVnd) || 0));
  return {
    ...student,
    tuitionTotalVnd,
    tuitionPaidVnd,
    tuitionDebtVnd: Math.max(0, tuitionTotalVnd - tuitionPaidVnd),
    totalLessonsDone: courses.reduce((s, c) => s + Math.max(0, c.lessonsDone), 0),
    totalLessonsTotal: courses.reduce((s, c) => s + Math.max(0, c.lessonsTotal), 0),
    totalModelsDone: courses.reduce((s, c) => s + Math.max(0, c.modelsDone), 0),
    totalModelsTotal: courses.reduce((s, c) => s + Math.max(0, c.modelsTotal), 0),
  };
}

export async function getCourseBonusMap(fastify: FastifyInstance): Promise<Map<number, number>> {
  const rows = await fastify.prisma.crm.crmAcademyCourse.findMany({
    select: { id: true, teacherBonusVnd: true },
  });
  return new Map(rows.map((r) => [r.id, Math.max(0, Math.round(Number(r.teacherBonusVnd) || 0))]));
}

export async function ensureMutableSandboxStudent(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState,
  studentId: number
): Promise<AcademyStudentDetail> {
  if (state.hiddenLiveStudentIds.includes(studentId)) {
    throw new AcademySalesError('Học viên này đã được hoàn tác trong Sandbox.', 404);
  }
  const existing = state.students[studentId];
  if (existing) return existing;
  if (isSimDraftId(studentId)) {
    throw new AcademySalesError('Không tìm thấy học viên mô phỏng.', 404);
  }
  const liveDetail = await loadLiveStudentDetail(fastify, studentId);
  if (!liveDetail) throw new AcademySalesError('Không tìm thấy học viên.', 404);
  const fullAccess =
    !ctx.lockedToInstructor && canManageAllAcademyStudentCourses(ctx.targetActor, ctx.effectiveInstructorId);
  if (!fullAccess && ctx.effectiveInstructorId) {
    const ownsCourse = liveDetail.courses.some(
      (c) => c.instructorId === ctx.effectiveInstructorId || c.instructorId === null
    );
    if (!ownsCourse) {
      throw new AcademySalesError('Bạn không có quyền truy cập học viên của Giáo viên khác.', 403);
    }
  }
  state.students[studentId] = liveDetail;
  return liveDetail;
}

export async function recordGraduatedAttemptIfNeeded(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState,
  student: AcademyStudentDetail
) {
  if (student.status !== 'GRADUATED') return;
  const [lead, assessments, bonusMap] = await Promise.all([
    getMergedAccessibleLead(fastify, ctx, state, student.leadId).catch(() => null),
    loadMergedLeadAssessments(fastify, state, student.leadId),
    getCourseBonusMap(fastify),
  ]);
  const fallbackLead: AcademyLead = lead || {
    id: student.leadId,
    name: student.name,
    phone: student.phone,
    phoneNormalized: null,
    email: null,
    source: student.sourceName,
    sourceSystem: 'SIMULATION',
    pancakeId: null,
    facebookPsid: null,
    pageId: null,
    facebookChatLink: null,
    avatarUrl: student.avatarUrl,
    status: 'WON',
    course: student.courses.map((c) => c.courseName).join(', '),
    goal: null,
    flightDate: student.flightDate,
    scheduledAt: null,
    revenueVnd: student.tuitionPaidVnd,
    isHot: false,
    hotMarkedAt: null,
    lastContactAt: null,
    owner: null,
    legacyOwnerEmail: null,
    note: null,
    nextFollowUp: null,
    pendingFollowUpCount: 0,
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
  };
  const existing = state.attemptsByLead[student.leadId] || [];
  const attempt = buildSimAttemptFromState({
    attemptNumber: existing.length + 1,
    lead: fallbackLead,
    student,
    assessment: assessments[0] ?? null,
    actorStaffId: ctx.actorStaffId,
    actorStaffName: ctx.actorStaffName,
    rolePlay: ctx.effectiveRolePlay,
    sourceAction: 'GRADUATED',
    courseBonusById: bonusMap,
  });
  state.attemptsByLead[student.leadId] = [...existing, attempt];
}

export async function handoverSimLeadToStudent(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  leadId: number,
  input: HandoverAcademyLeadRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const lead = await getMergedAccessibleLead(fastify, ctx, state, leadId);
    const assessments = await loadMergedLeadAssessments(fastify, state, leadId);

    const paidAssessment = assessments.reduce((s, a) => s + (a.payment?.totalPaidVnd || 0), 0);
    const hasConfirmedStatus = assessments.some(
      (a) =>
        a.payment?.status === 'DEPOSIT_RECEIVED' ||
        a.payment?.status === 'PAID' ||
        a.status === 'DEPOSIT_RECEIVED' ||
        a.status === 'PAID'
    );
    if (paidAssessment <= 0 && (lead.revenueVnd || 0) <= 0 && !hasConfirmedStatus) {
      throw new AcademySalesError(
        'Cần xác nhận đã thu cọc hoặc học phí trước khi bàn giao học viên cho Giáo viên.',
        409
      );
    }

    const requested = (input.courses || []).filter((c) => String(c.courseName || '').trim());
    if (!requested.length) {
      throw new AcademySalesError('Vui lòng chọn ít nhất một khóa học để bàn giao cho Giáo viên.');
    }

    const instructorIds = Array.from(
      new Set(requested.map((c) => c.instructorId).filter((id): id is number => Boolean(id)))
    );
    const instructors = instructorIds.length
      ? await fastify.prisma.crm.crmAcademyInstructor.findMany({
          where: { id: { in: instructorIds } },
          select: { id: true, displayName: true },
        })
      : [];
    const instNameMap = new Map(instructors.map((i) => [i.id, i.displayName]));

    const latestAssessment = assessments[0] ?? null;
    const nowIso = new Date().toISOString();
    const expectedStartDate = parseAcademyIctDate(input.expectedStartDate)?.toISOString() ?? null;
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };

    const existingSimStudent = findSandboxStudentForLead(state, leadId);
    let targetStudent: AcademyStudentDetail | null = existingSimStudent;
    if (!targetStudent && lead.studentId && !state.hiddenLiveStudentIds.includes(lead.studentId)) {
      targetStudent = await loadLiveStudentDetail(fastify, lead.studentId);
    }

    const studentId = targetStudent?.id ?? allocateSimId(state);
    const newCourses: AcademyStudentCourseItem[] = requested.map((item, idx) => ({
      id: allocateSimId(state),
      studentId,
      courseId: item.courseId ?? null,
      courseName: item.courseName.trim(),
      instructorId: item.instructorId ?? null,
      instructorName: item.instructorId ? instNameMap.get(item.instructorId) || `GV #${item.instructorId}` : null,
      status: 'PENDING_TEACHER',
      lessonsDone: 0,
      lessonsTotal: Math.max(0, Math.round(Number(item.lessonsTotal) || 0)),
      modelsDone: 0,
      modelsTotal: Math.max(0, Math.round(Number(item.modelsTotal) || 0)),
      expectedStartDate: item.expectedStartDate
        ? (parseAcademyIctDate(item.expectedStartDate)?.toISOString() ?? expectedStartDate)
        : expectedStartDate,
      kitPackageNote: item.kitPackageNote?.trim() || input.kitPackageNote?.trim() || null,
      handoverNote: item.handoverNote?.trim() || input.handoverNote?.trim() || null,
      sourceAssessmentId: latestAssessment?.id ?? null,
      handedOverAt: nowIso,
      handedOverBy: actorRef,
      confirmedAt: null,
      confirmedBy: null,
      sortOrder: (targetStudent?.courses.length || 0) + idx,
    }));

    const tuitionPaidVnd = Math.max(
      targetStudent?.tuitionPaidVnd || 0,
      paidAssessment,
      lead.confirmedPaidVnd || 0,
      lead.revenueVnd || 0
    );
    const tuitionTotalVnd = Math.max(
      targetStudent?.tuitionTotalVnd || 0,
      latestAssessment?.quote?.finalPriceVnd || 0,
      tuitionPaidVnd
    );

    const combinedCourses = [...(targetStudent?.courses || []), ...newCourses];
    const nextStatus = deriveStudentStatusFromCourses(combinedCourses, 'PENDING_TEACHER');
    const courseNamesText = newCourses.map((c) => c.courseName).join(', ');
    const handoverLog = {
      id: allocateSimId(state),
      studentId,
      studentCourseId: null,
      courseName: null,
      logType: 'HANDOVER' as const,
      content: `[Mô phỏng] Sales bàn giao ${targetStudent ? 'thêm khóa' : 'hồ sơ'} (${courseNamesText}).`,
      author: actorRef,
      createdAt: nowIso,
    };

    const nextStudent: AcademyStudentDetail = recomputeStudentTotals({
      id: studentId,
      leadId,
      name: lead.name,
      phone: lead.phone,
      avatarUrl: lead.avatarUrl,
      flightDate: lead.flightDate,
      sourceName: lead.source,
      sourceDetail: lead.sourceDetail ?? null,
      leadSource: lead.leadSource ?? null,
      leadCategory: lead.leadCategory ?? null,
      status: nextStatus,
      expectedStartDate: targetStudent?.expectedStartDate ?? expectedStartDate,
      handedOverAt: targetStudent?.handedOverAt ?? nowIso,
      handedOverBy: targetStudent?.handedOverBy ?? actorRef,
      confirmedAt: targetStudent?.confirmedAt ?? null,
      confirmedBy: targetStudent?.confirmedBy ?? null,
      handoverNote: input.handoverNote?.trim() || targetStudent?.handoverNote || lead.note || null,
      kitPackageNote: input.kitPackageNote?.trim() || targetStudent?.kitPackageNote || null,
      talentScoreSummary:
        input.talentScoreSummary?.trim() ||
        targetStudent?.talentScoreSummary ||
        lead.latestAssessmentScoreSummary ||
        null,
      teacherFeedback: targetStudent?.teacherFeedback ?? null,
      tuitionTotalVnd,
      tuitionPaidVnd,
      tuitionDebtVnd: Math.max(0, tuitionTotalVnd - tuitionPaidVnd),
      sourceAssessmentId: latestAssessment?.id ?? targetStudent?.sourceAssessmentId ?? null,
      courses: combinedCourses,
      totalLessonsDone: 0,
      totalLessonsTotal: 0,
      totalModelsDone: 0,
      totalModelsTotal: 0,
      isSimulationDraft: isSimDraftId(studentId),
      isSimulationModified: true,
      simulationAttemptCount: (state.attemptsByLead[leadId] || []).length,
      simulationFastForwardUnlocked: (state.attemptsByLead[leadId] || []).length >= 1,
      createdAt: targetStudent?.createdAt ?? nowIso,
      updatedAt: nowIso,
      logs: [handoverLog, ...(targetStudent?.logs || [])],
    });

    state.students[studentId] = nextStudent;
    state.hiddenLiveStudentIds = state.hiddenLiveStudentIds.filter((id) => id !== studentId);

    const leadPatch: Partial<AcademyLead> = {
      status: 'WON',
      isHot: false,
      hotMarkedAt: null,
      studentId,
      studentStatus: nextStudent.status,
      updatedAt: nowIso,
    };
    if (isSimDraftId(leadId)) state.customLeads[leadId] = { ...lead, ...leadPatch };
    else state.leadOverrides[leadId] = { ...(state.leadOverrides[leadId] || {}), ...leadPatch };

    state.leadActivities[leadId] = [
      {
        id: allocateSimId(state),
        leadId,
        type: 'ENROLLMENT',
        content: `[Mô phỏng] Đã bàn giao học viên sang Giáo viên (${courseNamesText}).`,
        metadata: { simulation: true, studentId },
        actor: actorRef,
        occurredAt: nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[leadId] || []),
    ];

    await store.saveWorkspace(ctx.targetStaffId, state);
    return nextStudent;
  });
}

export async function listSimStudents(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  params: ListAcademyStudentsParams,
  overrideStore?: AcaSimStoreAdapter
): Promise<ListAcademyStudentsResponse> {
  const page = clampPagination(params.page, 1, 100000);
  const limit = clampPagination(params.limit, 20, 100);
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  const actorInstructorId = ctx.effectiveInstructorId ?? (await resolveActorInstructorId(fastify, ctx.targetStaffId));
  const fullAccess =
    !ctx.lockedToInstructor &&
    ctx.effectiveRolePlay !== 'INSTRUCTOR' &&
    canManageAllAcademyStudentCourses(ctx.targetActor, actorInstructorId);

  const liveRows = await fastify.prisma.crm.crmAcademyStudent.findMany({
    where:
      ctx.lockedToInstructor && actorInstructorId ? { courses: { some: { instructorId: actorInstructorId } } } : {},
    orderBy: [{ handedOverAt: 'desc' }, { id: 'desc' }],
    include: STUDENT_INCLUDE,
  });

  const mergedMap = new Map<number, AcademyStudent>();
  for (const row of liveRows) {
    if (state.hiddenLiveStudentIds.includes(row.id)) continue;
    const stu = toStudent(row);
    const attempts = state.attemptsByLead[stu.leadId] || [];
    mergedMap.set(stu.id, {
      ...stu,
      simulationAttemptCount: attempts.length,
      simulationFastForwardUnlocked: attempts.length >= 1,
    });
  }
  for (const simStu of Object.values(state.students)) {
    if (state.hiddenLiveStudentIds.includes(simStu.id)) continue;
    const attempts = state.attemptsByLead[simStu.leadId] || [];
    mergedMap.set(simStu.id, {
      ...simStu,
      isSimulationDraft: isSimDraftId(simStu.id),
      isSimulationModified: true,
      simulationAttemptCount: attempts.length,
      simulationFastForwardUnlocked: attempts.length >= 1,
    });
  }

  let scopedList = Array.from(mergedMap.values());
  const scopeInstId =
    (!fullAccess && actorInstructorId) || (params.mineOnly && actorInstructorId) ? actorInstructorId : null;
  if (scopeInstId) {
    scopedList = scopedList.filter(
      (s) =>
        s.courses.some((c) => c.instructorId === scopeInstId || (!ctx.lockedToInstructor && c.instructorId === null)) ||
        (!ctx.lockedToInstructor && Boolean(state.students[s.id]))
    );
  }

  const summary: AcademyStudentSummary = {
    total: scopedList.length,
    pendingTeacherCount: scopedList.filter(
      (s) => s.status === 'PENDING_TEACHER' || s.courses.some((c) => c.status === 'PENDING_TEACHER')
    ).length,
    enrolledWaitingCount: scopedList.filter((s) => s.status === 'ENROLLED_WAITING').length,
    activeCount: scopedList.filter((s) => s.status === 'ACTIVE').length,
    graduatedCount: scopedList.filter((s) => s.status === 'GRADUATED').length,
    pausedCount: scopedList.filter((s) => s.status === 'PAUSED').length,
    debtStudentCount: scopedList.filter((s) => s.tuitionDebtVnd > 0).length,
    totalDebtVnd: scopedList.reduce((sum, s) => sum + s.tuitionDebtVnd, 0),
  };

  const q = removeVietnameseTones(String(params.search || '').trim());
  const filtered = scopedList.filter((stu) => {
    if (params.status && params.status !== 'ALL') {
      const match =
        params.status === 'GRADUATED'
          ? stu.status === 'GRADUATED'
          : stu.status === params.status || stu.courses.some((c) => c.status === params.status);
      if (!match) return false;
    }
    if (params.instructorId && params.instructorId !== 'ALL') {
      if (!stu.courses.some((c) => c.instructorId === Number(params.instructorId))) return false;
    }
    if (params.courseId && params.courseId !== 'ALL') {
      if (!stu.courses.some((c) => c.courseId === Number(params.courseId))) return false;
    }
    if (params.categoryId && params.categoryId !== 'ALL') {
      if (stu.leadCategory?.id !== Number(params.categoryId)) return false;
    }
    if (params.tuitionStatus === 'PAID' && stu.tuitionDebtVnd > 0) return false;
    if (params.tuitionStatus === 'DEBT' && stu.tuitionDebtVnd <= 0) return false;
    if (q) {
      const hay = removeVietnameseTones(
        [stu.name, stu.phone, stu.sourceName, ...stu.courses.map((c) => `${c.courseName} ${c.instructorName || ''}`)]
          .filter(Boolean)
          .join(' ')
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const startIdx = (page - 1) * limit;
  return {
    data: filtered.slice(startIdx, startIdx + limit),
    total: filtered.length,
    page,
    limit,
    summary,
    currentInstructorId: actorInstructorId ?? null,
  };
}

export async function getSimStudent(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, overrideStore);
  if (state.hiddenLiveStudentIds.includes(studentId)) {
    throw new AcademySalesError('Không tìm thấy học viên trong Sandbox.', 404);
  }
  const sim = state.students[studentId];
  if (sim) {
    const attempts = state.attemptsByLead[sim.leadId] || [];
    return {
      ...sim,
      isSimulationDraft: isSimDraftId(sim.id),
      isSimulationModified: true,
      simulationAttemptCount: attempts.length,
      simulationFastForwardUnlocked: attempts.length >= 1,
    };
  }
  if (isSimDraftId(studentId)) throw new AcademySalesError('Không tìm thấy học viên mô phỏng.', 404);
  const live = await loadLiveStudentDetail(fastify, studentId);
  if (!live) throw new AcademySalesError('Không tìm thấy học viên.', 404);
  const attempts = state.attemptsByLead[live.leadId] || [];
  return {
    ...live,
    simulationAttemptCount: attempts.length,
    simulationFastForwardUnlocked: attempts.length >= 1,
  };
}
