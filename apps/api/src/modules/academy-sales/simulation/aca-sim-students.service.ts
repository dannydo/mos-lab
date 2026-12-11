import type { FastifyInstance } from 'fastify';
import {
  checkAcademyGraduationEligibility,
  type AcademyStudentCourseItem,
  type AcademyStudentDetail,
  type AcademyStudentStatus,
  type ConfirmAcademyStudentHandoverRequest,
  type CreateAcademyStudentCourseRequest,
  type CreateAcademyStudentLogRequest,
  type DeleteAcademyStudentCourseRequest,
  type SendAcademyStudentFeedbackRequest,
  type UpdateAcademyStudentCourseRequest,
  type UpdateAcademyStudentRequest,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  canAdjustAcademyStudentTuition,
  parseAcademyIctDate,
} from '../sales/academy-sales-helpers.js';
import { deriveStudentStatusFromCourses, isValidStudentStatus } from '../sales/academy-students-mappers.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  allocateSimId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
  type AcademySimWorkspaceState,
} from './aca-sim-store.service.js';
import {
  ensureMutableSandboxStudent,
  getSimStudent,
  handoverSimLeadToStudent,
  listSimStudents,
  recomputeStudentTotals,
  recordGraduatedAttemptIfNeeded,
} from './aca-sim-students-query.service.js';

export { getSimStudent, handoverSimLeadToStudent, listSimStudents };

function applySimTuitionAdjustment(
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState,
  student: AcademyStudentDetail,
  input: { tuitionTotalVnd?: unknown; tuitionAdjustmentReason?: unknown },
  studentCourseId: number | null,
  nowIso: string
) {
  if (input.tuitionTotalVnd === undefined || input.tuitionTotalVnd === null) {
    return { tuitionTotalVnd: student.tuitionTotalVnd, logs: [] as AcademyStudentDetail['logs'] };
  }
  if (!canAdjustAcademyStudentTuition(ctx.actor)) {
    throw new AcademySalesError('Chỉ Admin hoặc Quản lý Academy mới được điều chỉnh học phí.', 403);
  }
  const nextTotal = Number(input.tuitionTotalVnd);
  if (!Number.isInteger(nextTotal) || nextTotal < 0) {
    throw new AcademySalesError('Tổng học phí mới không hợp lệ.');
  }
  if (nextTotal === student.tuitionTotalVnd) {
    return { tuitionTotalVnd: student.tuitionTotalVnd, logs: [] as AcademyStudentDetail['logs'] };
  }
  const reason = String(input.tuitionAdjustmentReason || '').trim();
  if (!reason) {
    throw new AcademySalesError('Vui lòng nhập lý do điều chỉnh học phí.');
  }
  if (nextTotal < student.tuitionPaidVnd) {
    throw new AcademySalesError(
      `Không thể đặt học phí (${nextTotal.toLocaleString('vi-VN')} đ) thấp hơn số tiền đã thực thu (${student.tuitionPaidVnd.toLocaleString('vi-VN')} đ).`,
      409
    );
  }
  const assessment = student.sourceAssessmentId ? state.assessments?.[student.sourceAssessmentId] : null;
  if (assessment) {
    assessment.quote.finalPriceVnd = nextTotal;
    assessment.payment.remainingVnd = Math.max(0, nextTotal - assessment.payment.totalPaidVnd);
    assessment.payment.status = assessment.payment.remainingVnd === 0 ? 'PAID' : 'DEPOSIT_RECEIVED';
    assessment.status = assessment.payment.remainingVnd === 0 ? 'PAID' : 'DEPOSIT_RECEIVED';
  }
  const nextDebt = Math.max(0, nextTotal - student.tuitionPaidVnd);
  return {
    tuitionTotalVnd: nextTotal,
    logs: [
      {
        id: allocateSimId(state),
        studentId: student.id,
        studentCourseId,
        courseName: null,
        logType: 'TUITION_UPDATED' as const,
        content: `[Mô phỏng] Điều chỉnh học phí: ${student.tuitionTotalVnd.toLocaleString('vi-VN')} đ → ${nextTotal.toLocaleString('vi-VN')} đ (Đã thu ${student.tuitionPaidVnd.toLocaleString('vi-VN')} đ · Còn nợ ${nextDebt.toLocaleString('vi-VN')} đ). Lý do: ${reason}`,
        author: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
        createdAt: nowIso,
      },
    ],
  };
}

export async function confirmSimStudentHandover(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  input: ConfirmAcademyStudentHandoverRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    const nextStatus: AcademyStudentStatus = input.nextStatus === 'ACTIVE' ? 'ACTIVE' : 'ENROLLED_WAITING';
    const nowIso = new Date().toISOString();
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };

    const targetCourseIds = input.studentCourseId
      ? new Set([input.studentCourseId])
      : new Set(student.courses.filter((c) => c.status === 'PENDING_TEACHER').map((c) => c.id));

    const courses = student.courses.map((c) =>
      targetCourseIds.has(c.id)
        ? { ...c, status: nextStatus, confirmedAt: c.confirmedAt || nowIso, confirmedBy: c.confirmedBy || actorRef }
        : c
    );
    const rolled = deriveStudentStatusFromCourses(courses, nextStatus);
    const updated = recomputeStudentTotals({
      ...student,
      status: rolled,
      confirmedAt: student.confirmedAt || nowIso,
      confirmedBy: student.confirmedBy || actorRef,
      courses,
      updatedAt: nowIso,
      logs: [
        {
          id: allocateSimId(state),
          studentId,
          studentCourseId: input.studentCourseId ?? null,
          courseName: null,
          logType: 'CONFIRMED',
          content: input.note?.trim() || '[Mô phỏng] Giáo viên đã xác nhận nhận lớp.',
          author: actorRef,
          createdAt: nowIso,
        },
        ...student.logs,
      ],
    });
    state.students[studentId] = updated;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function sendSimStudentFeedback(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  input: SendAcademyStudentFeedbackRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const feedback = String(input.feedback || '').trim();
  if (!feedback) throw new AcademySalesError('Vui lòng nhập nội dung phản hồi cho Sales.');
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    const nowIso = new Date().toISOString();
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };

    const updated: AcademyStudentDetail = {
      ...student,
      teacherFeedback: feedback,
      updatedAt: nowIso,
      logs: [
        {
          id: allocateSimId(state),
          studentId,
          studentCourseId: null,
          courseName: null,
          logType: 'FEEDBACK',
          content: `[Mô phỏng] Phản hồi bàn giao gửi Sales: ${feedback}`,
          author: actorRef,
          createdAt: nowIso,
        },
        ...student.logs,
      ],
    };
    state.students[studentId] = updated;
    state.leadActivities[student.leadId] = [
      {
        id: allocateSimId(state),
        leadId: student.leadId,
        type: 'NOTE',
        content: `[Mô phỏng · Giáo viên phản hồi bàn giao] ${feedback}`,
        metadata: { simulation: true, studentId },
        actor: actorRef,
        occurredAt: nowIso,
        createdAt: nowIso,
      },
      ...(state.leadActivities[student.leadId] || []),
    ];
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function updateSimStudent(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  input: UpdateAcademyStudentRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    if (input.status !== undefined && !isValidStudentStatus(input.status)) {
      throw new AcademySalesError('Trạng thái học viên không hợp lệ.');
    }
    if (input.status === 'GRADUATED') {
      const elig = checkAcademyGraduationEligibility({
        tuitionDebtVnd: student.tuitionDebtVnd,
        courses: student.courses,
      });
      if (!elig.eligible) {
        throw new AcademySalesError(`Chưa đủ điều kiện Tốt nghiệp (Chế độ Mô phỏng): ${elig.reasons.join(' ')}`, 409);
      }
    }

    const nowIso = new Date().toISOString();
    const tuitionPatch = applySimTuitionAdjustment(ctx, state, student, input, null, nowIso);
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };
    const nextCourses =
      input.status === 'GRADUATED'
        ? student.courses.map((c) => ({ ...c, status: 'GRADUATED' as const }))
        : student.courses;
    const statusLogs =
      input.status && input.status !== student.status
        ? [
            {
              id: allocateSimId(state),
              studentId,
              studentCourseId: null,
              courseName: null,
              logType: 'STATUS_CHANGE' as const,
              content: `[Mô phỏng] Đổi trạng thái học viên: ${student.status} → ${input.status}.`,
              author: actorRef,
              createdAt: nowIso,
            },
          ]
        : [];
    const logs = [...tuitionPatch.logs, ...statusLogs, ...student.logs];

    const updated = recomputeStudentTotals({
      ...student,
      tuitionTotalVnd: tuitionPatch.tuitionTotalVnd,
      status: input.status ?? student.status,
      expectedStartDate:
        input.expectedStartDate !== undefined
          ? (parseAcademyIctDate(input.expectedStartDate)?.toISOString() ?? null)
          : student.expectedStartDate,
      handoverNote: input.handoverNote !== undefined ? input.handoverNote?.trim() || null : student.handoverNote,
      kitPackageNote:
        input.kitPackageNote !== undefined ? input.kitPackageNote?.trim() || null : student.kitPackageNote,
      courses: nextCourses,
      logs,
      updatedAt: nowIso,
    });
    state.students[studentId] = updated;
    if (updated.status === 'GRADUATED' && student.status !== 'GRADUATED') {
      await recordGraduatedAttemptIfNeeded(fastify, ctx, state, updated);
    }
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function addSimStudentCourse(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  input: CreateAcademyStudentCourseRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    const catalog = input.courseId
      ? await fastify.prisma.crm.crmAcademyCourse.findUnique({ where: { id: input.courseId } })
      : null;
    const inst = input.instructorId
      ? await fastify.prisma.crm.crmAcademyInstructor.findUnique({ where: { id: input.instructorId } })
      : null;
    const courseName = String(input.courseName ?? catalog?.name ?? '').trim();
    if (!courseName) throw new AcademySalesError('Vui lòng chọn hoặc nhập tên khóa học.');

    const lessonsTotal = Math.max(0, Math.round(Number(input.lessonsTotal ?? catalog?.lessonCount ?? 0)));
    const modelsTotal = Math.max(0, Math.round(Number(input.modelsTotal ?? catalog?.lashModelCount ?? 0)));
    const lessonsDone = Math.min(
      lessonsTotal || Number.MAX_SAFE_INTEGER,
      Math.max(0, Math.round(Number(input.lessonsDone) || 0))
    );
    const modelsDone = Math.min(
      modelsTotal || Number.MAX_SAFE_INTEGER,
      Math.max(0, Math.round(Number(input.modelsDone) || 0))
    );
    const nextStatus: AcademyStudentStatus =
      input.status ?? (lessonsDone > 0 || modelsDone > 0 ? 'ACTIVE' : 'ENROLLED_WAITING');
    const nowIso = new Date().toISOString();
    const tuitionPatch = applySimTuitionAdjustment(ctx, state, student, input, null, nowIso);
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };

    const newCourse: AcademyStudentCourseItem = {
      id: allocateSimId(state),
      studentId,
      courseId: catalog?.id ?? null,
      courseName,
      instructorId: inst?.id ?? input.instructorId ?? null,
      instructorName: inst?.displayName ?? null,
      status: nextStatus,
      lessonsDone,
      lessonsTotal,
      modelsDone,
      modelsTotal,
      expectedStartDate: input.expectedStartDate ?? null,
      kitPackageNote: input.kitPackageNote?.trim() || null,
      handoverNote: input.handoverNote?.trim() || null,
      sourceAssessmentId: null,
      handedOverAt: nowIso,
      handedOverBy: actorRef,
      confirmedAt: nowIso,
      confirmedBy: actorRef,
      sortOrder: student.courses.length,
    };
    const nextCourses = [...student.courses, newCourse];
    const updated = recomputeStudentTotals({
      ...student,
      tuitionTotalVnd: tuitionPatch.tuitionTotalVnd,
      status: deriveStudentStatusFromCourses(nextCourses, nextStatus),
      courses: nextCourses,
      updatedAt: nowIso,
      logs: [
        ...tuitionPatch.logs,
        {
          id: allocateSimId(state),
          studentId,
          studentCourseId: newCourse.id,
          courseName,
          logType: 'COURSE_UPDATED',
          content: `[Mô phỏng] Thêm khóa "${courseName}" (${lessonsTotal} buổi, ${modelsTotal} mẫu).`,
          author: actorRef,
          createdAt: nowIso,
        },
        ...student.logs,
      ],
    });
    state.students[studentId] = updated;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function updateSimStudentCourse(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  courseRowId: number,
  input: UpdateAcademyStudentCourseRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    const target = student.courses.find((c) => c.id === courseRowId);
    if (!target) throw new AcademySalesError('Không tìm thấy khóa học của học viên.', 404);

    const courseSwitch =
      (input.courseId !== undefined && input.courseId !== target.courseId) ||
      (input.courseName !== undefined && input.courseName.trim() !== target.courseName);
    if (courseSwitch && !canAdjustAcademyStudentTuition(ctx.actor)) {
      throw new AcademySalesError('Chỉ Admin hoặc Quản lý Academy mới được đổi sang khóa học khác.', 403);
    }

    const nowIso = new Date().toISOString();
    const tuitionPatch = applySimTuitionAdjustment(ctx, state, student, input, courseRowId, nowIso);

    const nextLessonsTotal =
      input.lessonsTotal !== undefined ? Math.max(0, Math.round(input.lessonsTotal)) : target.lessonsTotal;
    const nextModelsTotal =
      input.modelsTotal !== undefined ? Math.max(0, Math.round(input.modelsTotal)) : target.modelsTotal;
    const rawLDone = input.lessonsDone !== undefined ? Math.max(0, Math.round(input.lessonsDone)) : target.lessonsDone;
    const rawMDone = input.modelsDone !== undefined ? Math.max(0, Math.round(input.modelsDone)) : target.modelsDone;
    const nextLessonsDone = nextLessonsTotal > 0 ? Math.min(nextLessonsTotal, rawLDone) : rawLDone;
    const nextModelsDone = nextModelsTotal > 0 ? Math.min(nextModelsTotal, rawMDone) : rawMDone;

    const nextCourseStatus: AcademyStudentStatus =
      input.status ??
      ((nextLessonsDone > 0 || nextModelsDone > 0) &&
      (target.status === 'PENDING_TEACHER' || target.status === 'ENROLLED_WAITING')
        ? 'ACTIVE'
        : target.status);

    const candidateCourse: AcademyStudentCourseItem = {
      ...target,
      ...(input.courseId !== undefined ? { courseId: input.courseId } : {}),
      ...(input.courseName !== undefined ? { courseName: input.courseName.trim() || target.courseName } : {}),
      ...(input.instructorId !== undefined ? { instructorId: input.instructorId } : {}),
      status: nextCourseStatus,
      lessonsDone: nextLessonsDone,
      lessonsTotal: nextLessonsTotal,
      modelsDone: nextModelsDone,
      modelsTotal: nextModelsTotal,
      ...(input.expectedStartDate !== undefined ? { expectedStartDate: input.expectedStartDate } : {}),
      ...(input.kitPackageNote !== undefined ? { kitPackageNote: input.kitPackageNote?.trim() || null } : {}),
      ...(input.handoverNote !== undefined ? { handoverNote: input.handoverNote?.trim() || null } : {}),
    };

    if (candidateCourse.status === 'GRADUATED') {
      const elig = checkAcademyGraduationEligibility({
        tuitionDebtVnd: Math.max(0, tuitionPatch.tuitionTotalVnd - student.tuitionPaidVnd),
        courses: [candidateCourse],
      });
      if (!elig.eligible) {
        throw new AcademySalesError(`Chưa đủ điều kiện Tốt nghiệp (Chế độ Mô phỏng): ${elig.reasons.join(' ')}`, 409);
      }
    }

    if (input.instructorId) {
      const inst = await fastify.prisma.crm.crmAcademyInstructor.findUnique({
        where: { id: input.instructorId },
        select: { displayName: true },
      });
      candidateCourse.instructorName = inst?.displayName ?? null;
    } else if (input.instructorId === null) {
      candidateCourse.instructorName = null;
    }

    const nextCourses = student.courses.map((c) => (c.id === courseRowId ? candidateCourse : c));
    const rolled = deriveStudentStatusFromCourses(nextCourses, nextCourseStatus);
    const updated = recomputeStudentTotals({
      ...student,
      tuitionTotalVnd: tuitionPatch.tuitionTotalVnd,
      status: rolled,
      courses: nextCourses,
      logs: [...tuitionPatch.logs, ...student.logs],
      updatedAt: nowIso,
    });
    state.students[studentId] = updated;
    if (updated.status === 'GRADUATED' && student.status !== 'GRADUATED') {
      await recordGraduatedAttemptIfNeeded(fastify, ctx, state, updated);
    }
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function deleteSimStudentCourse(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  courseRowId: number,
  input: DeleteAcademyStudentCourseRequest = {},
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    if (student.courses.length <= 1) {
      throw new AcademySalesError('Học viên phải có ít nhất một khóa học.', 400);
    }
    const nowIso = new Date().toISOString();
    const tuitionPatch = applySimTuitionAdjustment(ctx, state, student, input, null, nowIso);
    const nextCourses = student.courses.filter((c) => c.id !== courseRowId);
    const updated = recomputeStudentTotals({
      ...student,
      tuitionTotalVnd: tuitionPatch.tuitionTotalVnd,
      status: deriveStudentStatusFromCourses(nextCourses, student.status),
      courses: nextCourses,
      logs: [...tuitionPatch.logs, ...student.logs],
      updatedAt: nowIso,
    });
    state.students[studentId] = updated;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}

export async function addSimStudentLog(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  studentId: number,
  input: CreateAcademyStudentLogRequest,
  overrideStore?: AcaSimStoreAdapter
): Promise<AcademyStudentDetail> {
  assertSimWritable(ctx);
  const content = String(input.content || '').trim();
  if (!content) throw new AcademySalesError('Nội dung nhật ký học viên là bắt buộc.');
  const store = resolveSimStore(fastify, overrideStore);
  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const student = await ensureMutableSandboxStudent(fastify, ctx, state, studentId);
    const nowIso = new Date().toISOString();
    const course = input.studentCourseId ? student.courses.find((c) => c.id === input.studentCourseId) : null;
    const updated: AcademyStudentDetail = {
      ...student,
      updatedAt: nowIso,
      logs: [
        {
          id: allocateSimId(state),
          studentId,
          studentCourseId: course?.id ?? null,
          courseName: course?.courseName ?? null,
          logType: input.logType || 'LESSON_NOTE',
          content,
          author: { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null },
          createdAt: nowIso,
        },
        ...student.logs,
      ],
    };
    state.students[studentId] = updated;
    await store.saveWorkspace(ctx.targetStaffId, state);
    return updated;
  });
}
