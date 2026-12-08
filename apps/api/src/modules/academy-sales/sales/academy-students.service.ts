import type { FastifyInstance } from 'fastify';
import { Prisma } from '../../../generated/crm-client/index.js';
import {
  type AcademyStudentDetail,
  type AcademyStudentStatus,
  type AcademyStudentSummary,
  type ConfirmAcademyStudentHandoverRequest,
  type CreateAcademyStudentLogRequest,
  type HandoverAcademyLeadRequest,
  type ListAcademyStudentsParams,
  type ListAcademyStudentsResponse,
  type SafeAny,
  type SendAcademyStudentFeedbackRequest,
  type UpdateAcademyStudentCourseRequest,
  type UpdateAcademyStudentRequest,
  removeVietnameseTones,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  assertAcademyAccess,
  canManageAcademyRestricted,
  canManageAcademySales,
  clampPagination,
  parseAcademyIctDate,
  parseJson,
  type AcademyActor,
} from './academy-sales-helpers.js';
import { STUDENT_INCLUDE, isValidStudentStatus, toStudent, toStudentLog } from './academy-students-mappers.js';
import { getAccessibleAcademyLead } from './academy-leads.service.js';

export async function resolveActorInstructorId(fastify: FastifyInstance, actorId: number): Promise<number | null> {
  const model = fastify.prisma?.crm?.crmAcademyInstructor;
  if (!model) return null;
  const row = await model.findFirst({
    where: { staffId: actorId, isActive: true },
    select: { id: true },
  });
  return row?.id ?? null;
}

async function getAccessibleStudentRow(fastify: FastifyInstance, actor: AcademyActor, studentId: number) {
  assertAcademyAccess(actor);
  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  const isAdmin = canManageAcademyRestricted(actor);
  const isSalesOrManager = canManageAcademySales(actor);

  const row = await fastify.prisma.crm.crmAcademyStudent.findFirst({
    where: {
      id: studentId,
      ...(!isAdmin && !isSalesOrManager && currentInstructorId
        ? { courses: { some: { instructorId: currentInstructorId } } }
        : {}),
    },
    include: {
      ...STUDENT_INCLUDE,
      logs: {
        orderBy: { createdAt: 'desc' },
        include: { author: { select: { id: true, displayName: true, email: true } } },
      },
    },
  });

  if (!row) {
    throw new AcademySalesError('Không tìm thấy học viên hoặc bạn không có quyền truy cập.', 404);
  }
  return row;
}

export async function handoverAcademyLeadToStudent(
  fastify: FastifyInstance,
  actor: AcademyActor,
  leadId: number,
  input: HandoverAcademyLeadRequest
): Promise<AcademyStudentDetail> {
  await getAccessibleAcademyLead(fastify, actor, leadId);
  const lead = await fastify.prisma.crm.crmAcademyLead.findUniqueOrThrow({
    where: { id: leadId },
    include: {
      student: { select: { id: true } },
      talentAssessments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { payments: { select: { amountVnd: true } } },
      },
    },
  });

  if (lead.student) {
    throw new AcademySalesError('Lead này đã được bàn giao cho Giáo viên trước đó.', 409);
  }

  const assessments = Array.isArray(lead.talentAssessments) ? lead.talentAssessments : [];
  const totalLedgerPaid = assessments.reduce(
    (sum, item) =>
      sum +
      (Array.isArray(item.payments)
        ? item.payments.reduce((pSum, p) => pSum + Math.max(0, Math.round(Number(p.amountVnd) || 0)), 0)
        : 0),
    0
  );
  const hasConfirmedPaymentStatus = assessments.some(
    (item) => item.status === 'DEPOSIT_RECEIVED' || item.status === 'PAID'
  );
  const leadRevenue = Math.max(0, Math.round(Number(lead.revenueVnd) || 0));

  if (totalLedgerPaid <= 0 && leadRevenue <= 0 && !hasConfirmedPaymentStatus) {
    throw new AcademySalesError('Cần xác nhận đã thu cọc hoặc học phí trước khi bàn giao học viên cho Giáo viên.', 409);
  }

  const requestedCourses = Array.isArray(input.courses)
    ? input.courses.filter((c) => String(c.courseName || '').trim())
    : [];
  if (requestedCourses.length === 0) {
    throw new AcademySalesError('Vui lòng chọn ít nhất một khóa học để bàn giao cho Giáo viên.');
  }

  const courseIds = requestedCourses.map((c) => Number(c.courseId)).filter((id) => Number.isInteger(id) && id > 0);
  const catalogCourses = courseIds.length
    ? await fastify.prisma.crm.crmAcademyCourse.findMany({
        where: { id: { in: courseIds } },
        select: {
          id: true,
          name: true,
          lessonCount: true,
          lashModelCount: true,
          promoPriceVnd: true,
          listPriceVnd: true,
        },
      })
    : [];
  const courseMap = new Map(catalogCourses.map((c) => [c.id, c]));

  const primaryAssessment =
    (input.sourceAssessmentId && assessments.find((item) => item.id === input.sourceAssessmentId)) || assessments[0];
  const assessmentQuote = parseJson<{ finalPriceVnd?: number } | null>(primaryAssessment?.quoteSnapshotJson, null);
  const catalogPriceTotal = requestedCourses.reduce((sum, item) => {
    const matched = item.courseId ? courseMap.get(item.courseId) : null;
    return sum + Math.max(0, Number(matched?.promoPriceVnd || matched?.listPriceVnd || 0));
  }, 0);

  const tuitionPaidVnd = Math.max(totalLedgerPaid, leadRevenue);
  const tuitionTotalVnd = Math.max(
    tuitionPaidVnd,
    Math.round(Number(assessmentQuote?.finalPriceVnd) || 0),
    catalogPriceTotal
  );

  const expectedStartDate = parseAcademyIctDate(input.expectedStartDate);
  const handoverNote = input.handoverNote?.trim() || lead.note || null;
  const kitPackageNote = input.kitPackageNote?.trim() || null;
  const talentScoreSummary =
    input.talentScoreSummary?.trim() ||
    (primaryAssessment
      ? `Mắt ${primaryAssessment.eyeScore} · Tay ${primaryAssessment.handScore} · ${primaryAssessment.strands5Min} sợi/5p`
      : null);

  const created = await fastify.prisma.crm.$transaction(async (tx) => {
    const student = await tx.crmAcademyStudent.create({
      data: {
        leadId,
        status: 'PENDING_TEACHER',
        expectedStartDate,
        handedOverAt: new Date(),
        handedOverByStaffId: actor.id,
        handoverNote,
        kitPackageNote,
        talentScoreSummary,
        tuitionTotalVnd,
        tuitionPaidVnd,
        sourceAssessmentId: primaryAssessment?.id ?? null,
        courses: {
          create: requestedCourses.map((item, idx) => {
            const matched = item.courseId ? courseMap.get(item.courseId) : null;
            return {
              courseId: item.courseId ?? null,
              courseName: String(item.courseName || matched?.name || 'Khóa học Academy').trim(),
              instructorId: item.instructorId ?? null,
              status: 'PENDING_TEACHER',
              lessonsDone: 0,
              lessonsTotal: Math.max(0, Math.round(Number(item.lessonsTotal ?? matched?.lessonCount ?? 0))),
              modelsDone: 0,
              modelsTotal: Math.max(0, Math.round(Number(item.modelsTotal ?? matched?.lashModelCount ?? 0))),
              sortOrder: idx,
            } as Prisma.CrmAcademyStudentCourseCreateWithoutStudentInput;
          }),
        },
        logs: {
          create: {
            logType: 'HANDOVER',
            content: `Sales bàn giao hồ sơ (${requestedCourses.map((c) => c.courseName).join(', ')}).${handoverNote ? ` Ghi chú: ${handoverNote}` : ''}`,
            authorStaffId: actor.id,
          },
        },
      },
      include: {
        ...STUDENT_INCLUDE,
        logs: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });

    if (lead.status !== 'WON') {
      await tx.crmAcademyLead.update({
        where: { id: leadId },
        data: { status: 'WON', isHot: false, hotMarkedAt: null, revenueVnd: Math.max(leadRevenue, tuitionPaidVnd) },
      });
    }

    await tx.crmAcademyLeadActivity.create({
      data: {
        leadId,
        activityType: 'ENROLLMENT',
        content: `Đã bàn giao học viên sang Giáo viên (${requestedCourses.map((c) => c.courseName).join(', ')}).`,
        actorStaffId: actor.id,
        occurredAt: new Date(),
      },
    });

    return student;
  });

  return {
    ...toStudent(created),
    logs: created.logs.map(toStudentLog),
  };
}

export async function listAcademyStudents(
  fastify: FastifyInstance,
  actor: AcademyActor,
  params: ListAcademyStudentsParams
): Promise<ListAcademyStudentsResponse> {
  assertAcademyAccess(actor);
  const page = clampPagination(params.page, 1, 100000);
  const limit = clampPagination(params.limit, 20, 100);
  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  const isAdmin = canManageAcademyRestricted(actor);
  const isManagerOrSales = canManageAcademySales(actor);

  const baseClauses: Prisma.CrmAcademyStudentWhereInput[] = [];
  if ((!isAdmin && !isManagerOrSales && currentInstructorId) || (params.mineOnly && currentInstructorId)) {
    baseClauses.push({ courses: { some: { instructorId: currentInstructorId } } });
  }

  const baseWhere: Prisma.CrmAcademyStudentWhereInput = baseClauses.length ? { AND: baseClauses } : {};

  const allScopedRows = await fastify.prisma.crm.crmAcademyStudent.findMany({
    where: baseWhere,
    orderBy: [{ handedOverAt: 'desc' }, { id: 'desc' }],
    include: STUDENT_INCLUDE,
  });

  const mappedAll = allScopedRows.map(toStudent);

  const summary: AcademyStudentSummary = {
    total: mappedAll.length,
    pendingTeacherCount: mappedAll.filter((s) => s.status === 'PENDING_TEACHER').length,
    enrolledWaitingCount: mappedAll.filter((s) => s.status === 'ENROLLED_WAITING').length,
    activeCount: mappedAll.filter((s) => s.status === 'ACTIVE').length,
    graduatedCount: mappedAll.filter((s) => s.status === 'GRADUATED').length,
    pausedCount: mappedAll.filter((s) => s.status === 'PAUSED').length,
    debtStudentCount: mappedAll.filter((s) => s.tuitionDebtVnd > 0).length,
    totalDebtVnd: mappedAll.reduce((sum, s) => sum + s.tuitionDebtVnd, 0),
  };

  const searchNormalized = removeVietnameseTones(String(params.search || ''));
  const filtered = mappedAll.filter((student) => {
    if (params.status && params.status !== 'ALL' && student.status !== params.status) return false;
    if (params.instructorId && params.instructorId !== 'ALL') {
      const targetId = Number(params.instructorId);
      if (!student.courses.some((c) => c.instructorId === targetId)) return false;
    }
    if (params.courseId && params.courseId !== 'ALL') {
      const targetCourseId = Number(params.courseId);
      if (!student.courses.some((c) => c.courseId === targetCourseId)) return false;
    }
    if (params.categoryId && params.categoryId !== 'ALL') {
      const targetCategoryId = Number(params.categoryId);
      if (student.leadCategory?.id !== targetCategoryId) return false;
    }
    if (params.tuitionStatus === 'PAID' && student.tuitionDebtVnd > 0) return false;
    if (params.tuitionStatus === 'DEBT' && student.tuitionDebtVnd <= 0) return false;
    if (searchNormalized) {
      const haystack = removeVietnameseTones(
        [
          student.name,
          student.phone,
          student.sourceName,
          student.leadCategory?.name,
          ...student.courses.map((c) => `${c.courseName} ${c.instructorName || ''}`),
        ]
          .filter(Boolean)
          .join(' ')
      );
      if (!haystack.includes(searchNormalized)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    data: paged,
    total,
    page,
    limit,
    summary,
    currentInstructorId,
  };
}

export async function getAcademyStudent(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number
): Promise<AcademyStudentDetail> {
  const row = await getAccessibleStudentRow(fastify, actor, studentId);
  return {
    ...toStudent(row),
    logs: row.logs.map(toStudentLog),
  };
}

export async function confirmAcademyStudentHandover(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: ConfirmAcademyStudentHandoverRequest
): Promise<AcademyStudentDetail> {
  await getAccessibleStudentRow(fastify, actor, studentId);
  const nextStatus: AcademyStudentStatus = input.nextStatus === 'ACTIVE' ? 'ACTIVE' : 'ENROLLED_WAITING';
  const note = input.note?.trim();

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudent.update({
      where: { id: studentId },
      data: {
        status: nextStatus,
        confirmedAt: new Date(),
        confirmedByStaffId: actor.id,
      },
    });
    await tx.crmAcademyStudentCourse.updateMany({
      where: { studentId, status: 'PENDING_TEACHER' },
      data: { status: nextStatus },
    });
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        logType: 'CONFIRMED',
        content: note || 'Giáo viên đã kiểm tra phiếu bàn giao và xác nhận nhận lớp.',
        authorStaffId: actor.id,
      },
    });
    return tx.crmAcademyStudent.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        ...STUDENT_INCLUDE,
        logs: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });
  });

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export async function sendAcademyStudentFeedback(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: SendAcademyStudentFeedbackRequest
): Promise<AcademyStudentDetail> {
  const row = await getAccessibleStudentRow(fastify, actor, studentId);
  const feedback = String(input.feedback || '').trim();
  if (!feedback) throw new AcademySalesError('Vui lòng nhập nội dung phản hồi cho Sales.');

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudent.update({
      where: { id: studentId },
      data: { teacherFeedback: feedback },
    });
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        logType: 'FEEDBACK',
        content: `Phản hồi bàn giao gửi Sales: ${feedback}`,
        authorStaffId: actor.id,
      },
    });
    await tx.crmAcademyLeadActivity.create({
      data: {
        leadId: row.leadId,
        activityType: 'NOTE',
        content: `[Giáo viên phản hồi bàn giao] ${feedback}`,
        actorStaffId: actor.id,
        occurredAt: new Date(),
      },
    });
    return tx.crmAcademyStudent.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        ...STUDENT_INCLUDE,
        logs: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });
  });

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export async function updateAcademyStudent(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: UpdateAcademyStudentRequest
): Promise<AcademyStudentDetail> {
  const existing = await getAccessibleStudentRow(fastify, actor, studentId);
  const data: Prisma.CrmAcademyStudentUpdateInput = {};
  if (input.status !== undefined) {
    if (!isValidStudentStatus(input.status)) throw new AcademySalesError('Trạng thái học viên không hợp lệ.');
    data.status = input.status;
  }
  if (input.expectedStartDate !== undefined) {
    data.expectedStartDate = parseAcademyIctDate(input.expectedStartDate);
  }
  if (input.handoverNote !== undefined) data.handoverNote = input.handoverNote?.trim() || null;
  if (input.kitPackageNote !== undefined) data.kitPackageNote = input.kitPackageNote?.trim() || null;

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudent.update({ where: { id: studentId }, data });
    if (input.status && input.status !== existing.status) {
      await tx.crmAcademyStudentLog.create({
        data: {
          studentId,
          logType: 'STATUS_CHANGE',
          content: `Đổi trạng thái học viên: ${existing.status} → ${input.status}.`,
          authorStaffId: actor.id,
        },
      });
    }
    return tx.crmAcademyStudent.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        ...STUDENT_INCLUDE,
        logs: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });
  });

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export async function updateAcademyStudentCourse(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  studentCourseId: number,
  input: UpdateAcademyStudentCourseRequest
): Promise<AcademyStudentDetail> {
  const student = await getAccessibleStudentRow(fastify, actor, studentId);
  const existingCourse = student.courses.find((c: SafeAny) => c.id === studentCourseId);
  if (!existingCourse) {
    throw new AcademySalesError('Không tìm thấy khóa học của học viên này.', 404);
  }

  const data: Prisma.CrmAcademyStudentCourseUpdateInput = {};
  if (input.instructorId !== undefined) {
    if (!canManageAcademySales(actor) && !canManageAcademyRestricted(actor)) {
      throw new AcademySalesError('Bạn không có quyền đổi Giáo viên đứng lớp.', 403);
    }
    data.instructor = input.instructorId ? { connect: { id: input.instructorId } } : { disconnect: true };
  }
  const nextLessonsTotal =
    input.lessonsTotal !== undefined
      ? Math.max(0, Math.round(Number(input.lessonsTotal) || 0))
      : existingCourse.lessonsTotal;
  const nextModelsTotal =
    input.modelsTotal !== undefined
      ? Math.max(0, Math.round(Number(input.modelsTotal) || 0))
      : existingCourse.modelsTotal;
  const nextLessonsDone =
    input.lessonsDone !== undefined
      ? Math.max(
          0,
          nextLessonsTotal > 0
            ? Math.min(nextLessonsTotal, Math.round(Number(input.lessonsDone) || 0))
            : Math.round(Number(input.lessonsDone) || 0)
        )
      : existingCourse.lessonsDone;
  const nextModelsDone =
    input.modelsDone !== undefined
      ? Math.max(
          0,
          nextModelsTotal > 0
            ? Math.min(nextModelsTotal, Math.round(Number(input.modelsDone) || 0))
            : Math.round(Number(input.modelsDone) || 0)
        )
      : existingCourse.modelsDone;

  data.lessonsTotal = nextLessonsTotal;
  data.modelsTotal = nextModelsTotal;
  data.lessonsDone = nextLessonsDone;
  data.modelsDone = nextModelsDone;

  let nextCourseStatus = existingCourse.status as AcademyStudentStatus;
  if (input.status !== undefined) {
    if (!isValidStudentStatus(input.status)) throw new AcademySalesError('Trạng thái khóa học không hợp lệ.');
    nextCourseStatus = input.status;
  } else if (
    (nextLessonsDone > 0 || nextModelsDone > 0) &&
    (existingCourse.status === 'PENDING_TEACHER' || existingCourse.status === 'ENROLLED_WAITING')
  ) {
    nextCourseStatus = 'ACTIVE';
  }
  data.status = nextCourseStatus;

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudentCourse.update({ where: { id: studentCourseId }, data });

    if (
      nextCourseStatus === 'ACTIVE' &&
      (student.status === 'PENDING_TEACHER' || student.status === 'ENROLLED_WAITING')
    ) {
      await tx.crmAcademyStudent.update({
        where: { id: studentId },
        data: {
          status: 'ACTIVE',
          confirmedAt: student.confirmedAt ?? new Date(),
          confirmedByStaffId: student.confirmedByStaffId ?? actor.id,
        },
      });
    } else if (input.status === 'GRADUATED') {
      const siblingCourses = await tx.crmAcademyStudentCourse.findMany({
        where: { studentId },
        select: { status: true },
      });
      if (siblingCourses.length > 0 && siblingCourses.every((c) => c.status === 'GRADUATED')) {
        await tx.crmAcademyStudent.update({ where: { id: studentId }, data: { status: 'GRADUATED' } });
      }
    }

    if (input.instructorId !== undefined && input.instructorId !== existingCourse.instructorId) {
      await tx.crmAcademyStudentLog.create({
        data: {
          studentId,
          studentCourseId,
          logType: 'INSTRUCTOR_CHANGED',
          content: `Cập nhật Giáo viên phụ trách khóa "${existingCourse.courseName}".`,
          authorStaffId: actor.id,
        },
      });
    }

    return tx.crmAcademyStudent.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        ...STUDENT_INCLUDE,
        logs: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });
  });

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export async function addAcademyStudentLog(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: CreateAcademyStudentLogRequest
): Promise<AcademyStudentDetail> {
  await getAccessibleStudentRow(fastify, actor, studentId);
  const content = String(input.content || '').trim();
  if (!content) throw new AcademySalesError('Nội dung nhật ký học viên là bắt buộc.');

  await fastify.prisma.crm.crmAcademyStudentLog.create({
    data: {
      studentId,
      studentCourseId: input.studentCourseId ?? null,
      logType: input.logType || 'LESSON_NOTE',
      content,
      authorStaffId: actor.id,
    },
  });

  return getAcademyStudent(fastify, actor, studentId);
}
