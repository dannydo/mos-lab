import type { FastifyInstance } from 'fastify';
import { Prisma } from '../../../generated/crm-client/index.js';
import {
  type AcademyStudent,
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
  type UpdateAcademyStudentRequest,
  removeVietnameseTones,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  assertAcademyAccess,
  canManageAllAcademyStudentCourses,
  clampPagination,
  parseAcademyIctDate,
  parseJson,
  type AcademyActor,
} from './academy-sales-helpers.js';
import {
  STUDENT_INCLUDE,
  STUDENT_LOGS_INCLUDE,
  aggregateLeadAssessmentsTuition,
  deriveStudentStatusFromCourses,
  isValidStudentStatus,
  toStudent,
  toStudentLog,
} from './academy-students-mappers.js';
import { getAccessibleAcademyLead } from './academy-leads.service.js';
import {
  reconcileBonusesAfterTuitionSync,
  syncStudentTuitionAndAssessmentsInTx,
  validateTuitionAdjustmentInput,
} from './academy-student-tuition.service.js';

export async function resolveActorInstructorId(fastify: FastifyInstance, actorId: number): Promise<number | null> {
  const model = fastify.prisma?.crm?.crmAcademyInstructor;
  if (!model) return null;
  const row = await model.findFirst({
    where: { staffId: actorId, isActive: true },
    select: { id: true },
  });
  return row?.id ?? null;
}

export async function loadStudentDetailInTx(tx: Prisma.TransactionClient, studentId: number) {
  return tx.crmAcademyStudent.findUniqueOrThrow({
    where: { id: studentId },
    include: {
      ...STUDENT_INCLUDE,
      logs: STUDENT_LOGS_INCLUDE,
    },
  });
}

export async function getAccessibleStudentRow(fastify: FastifyInstance, actor: AcademyActor, studentId: number) {
  assertAcademyAccess(actor);
  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  const fullAccess = canManageAllAcademyStudentCourses(actor, currentInstructorId);

  const row = await fastify.prisma.crm.crmAcademyStudent.findFirst({
    where: {
      id: studentId,
      ...(!fullAccess && currentInstructorId ? { courses: { some: { instructorId: currentInstructorId } } } : {}),
    },
    include: {
      ...STUDENT_INCLUDE,
      logs: STUDENT_LOGS_INCLUDE,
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
      student: {
        include: {
          courses: {
            select: { id: true, status: true, sortOrder: true, sourceAssessmentId: true },
          },
        },
      },
      talentAssessments: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { payments: { select: { amountVnd: true } } },
      },
    },
  });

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

  const existingStudent = lead.student ?? null;
  const linkedAssessmentIds = [
    primaryAssessment?.id,
    existingStudent?.sourceAssessmentId,
    ...(existingStudent?.courses?.map((c: SafeAny) => c.sourceAssessmentId) ?? []),
  ];
  const aggregatedTuition = aggregateLeadAssessmentsTuition(
    assessments,
    linkedAssessmentIds,
    leadRevenue,
    existingStudent?.tuitionTotalVnd ?? 0,
    existingStudent?.tuitionPaidVnd ?? 0
  );

  const tuitionPaidVnd = aggregatedTuition.tuitionPaidVnd;
  const tuitionTotalVnd = Math.max(
    aggregatedTuition.tuitionTotalVnd,
    Math.round(Number(assessmentQuote?.finalPriceVnd) || 0),
    catalogPriceTotal
  );

  const now = new Date();
  const expectedStartDate = parseAcademyIctDate(input.expectedStartDate);
  const handoverNote = input.handoverNote?.trim() || lead.note || null;
  const kitPackageNote = input.kitPackageNote?.trim() || null;
  const talentScoreSummary =
    input.talentScoreSummary?.trim() ||
    (primaryAssessment
      ? `Mắt ${primaryAssessment.eyeScore} · Tay ${primaryAssessment.handScore} · ${primaryAssessment.strands5Min} sợi/5p`
      : null);

  const buildCoursePayload = (item: HandoverAcademyLeadRequest['courses'][number], sortOrder: number) => {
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
      expectedStartDate:
        item.expectedStartDate !== undefined ? parseAcademyIctDate(item.expectedStartDate) : expectedStartDate,
      kitPackageNote: item.kitPackageNote !== undefined ? item.kitPackageNote?.trim() || null : kitPackageNote,
      handoverNote: item.handoverNote !== undefined ? item.handoverNote?.trim() || null : handoverNote,
      sourceAssessmentId: primaryAssessment?.id ?? null,
      handedOverAt: now,
      handedOverByStaffId: actor.id,
      sortOrder,
    };
  };

  const courseNamesList = requestedCourses.map((c) => c.courseName).join(', ');

  const resultStudent = await fastify.prisma.crm.$transaction(async (tx) => {
    let savedStudent: SafeAny;
    if (existingStudent) {
      const existingCourses = Array.isArray(existingStudent.courses) ? existingStudent.courses : [];
      const baseSortOrder =
        existingCourses.reduce((max: number, c: SafeAny) => Math.max(max, Number(c.sortOrder) || 0), -1) + 1;

      for (let idx = 0; idx < requestedCourses.length; idx += 1) {
        await tx.crmAcademyStudentCourse.create({
          data: {
            studentId: existingStudent.id,
            ...buildCoursePayload(requestedCourses[idx], baseSortOrder + idx),
          },
        });
      }

      const nextStudentStatus = deriveStudentStatusFromCourses(
        [...existingCourses, ...requestedCourses.map(() => ({ status: 'PENDING_TEACHER' }))],
        'PENDING_TEACHER'
      );

      await tx.crmAcademyStudent.update({
        where: { id: existingStudent.id },
        data: {
          status: nextStudentStatus,
          tuitionTotalVnd,
          tuitionPaidVnd,
          sourceAssessmentId: primaryAssessment?.id ?? existingStudent.sourceAssessmentId,
          expectedStartDate: existingStudent.expectedStartDate ?? expectedStartDate,
          handoverNote: existingStudent.handoverNote ?? handoverNote,
          kitPackageNote: existingStudent.kitPackageNote ?? kitPackageNote,
          talentScoreSummary: existingStudent.talentScoreSummary ?? talentScoreSummary,
        },
      });

      await tx.crmAcademyStudentLog.create({
        data: {
          studentId: existingStudent.id,
          logType: 'HANDOVER',
          content: `Sales bàn giao thêm khóa (${courseNamesList}).${handoverNote ? ` Ghi chú: ${handoverNote}` : ''}`,
          authorStaffId: actor.id,
        },
      });

      savedStudent = await loadStudentDetailInTx(tx, existingStudent.id);
    } else {
      savedStudent = await tx.crmAcademyStudent.create({
        data: {
          leadId,
          status: 'PENDING_TEACHER',
          expectedStartDate,
          handedOverAt: now,
          handedOverByStaffId: actor.id,
          handoverNote,
          kitPackageNote,
          talentScoreSummary,
          tuitionTotalVnd,
          tuitionPaidVnd,
          sourceAssessmentId: primaryAssessment?.id ?? null,
          courses: {
            create: requestedCourses.map(
              (item, idx) => buildCoursePayload(item, idx) as Prisma.CrmAcademyStudentCourseCreateWithoutStudentInput
            ),
          },
          logs: {
            create: {
              logType: 'HANDOVER',
              content: `Sales bàn giao hồ sơ (${courseNamesList}).${handoverNote ? ` Ghi chú: ${handoverNote}` : ''}`,
              authorStaffId: actor.id,
            },
          },
        },
        include: {
          ...STUDENT_INCLUDE,
          logs: STUDENT_LOGS_INCLUDE,
        },
      });
    }

    if (lead.status !== 'WON' || leadRevenue < tuitionPaidVnd) {
      await tx.crmAcademyLead.update({
        where: { id: leadId },
        data: { status: 'WON', isHot: false, hotMarkedAt: null, revenueVnd: Math.max(leadRevenue, tuitionPaidVnd) },
      });
    }

    await tx.crmAcademyLeadActivity.create({
      data: {
        leadId,
        activityType: 'ENROLLMENT',
        content: existingStudent
          ? `Đã bàn giao thêm khóa cho học viên (${courseNamesList}).`
          : `Đã bàn giao học viên sang Giáo viên (${courseNamesList}).`,
        actorStaffId: actor.id,
        occurredAt: now,
      },
    });

    return savedStudent;
  });

  return {
    ...toStudent(resultStudent),
    logs: resultStudent.logs.map(toStudentLog),
  };
}

function matchesStudentStatus(
  student: AcademyStudent,
  targetStatus: AcademyStudentStatus,
  scopeInstructorId: number | null
) {
  const relevantCourses = scopeInstructorId
    ? student.courses.filter((c) => c.instructorId === scopeInstructorId)
    : student.courses;
  if (relevantCourses.length === 0) return student.status === targetStatus;
  if (targetStatus === 'GRADUATED') return relevantCourses.every((c) => c.status === 'GRADUATED');
  return relevantCourses.some((c) => c.status === targetStatus);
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
  const fullAccess = canManageAllAcademyStudentCourses(actor, currentInstructorId);
  const scopeInstructorId =
    (!fullAccess && currentInstructorId) || (params.mineOnly && currentInstructorId) ? currentInstructorId : null;

  const baseClauses: Prisma.CrmAcademyStudentWhereInput[] = [];
  if (scopeInstructorId) {
    baseClauses.push({ courses: { some: { instructorId: scopeInstructorId } } });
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
    pendingTeacherCount: mappedAll.filter((s) => matchesStudentStatus(s, 'PENDING_TEACHER', scopeInstructorId)).length,
    enrolledWaitingCount: mappedAll.filter((s) => matchesStudentStatus(s, 'ENROLLED_WAITING', scopeInstructorId))
      .length,
    activeCount: mappedAll.filter((s) => matchesStudentStatus(s, 'ACTIVE', scopeInstructorId)).length,
    graduatedCount: mappedAll.filter((s) => matchesStudentStatus(s, 'GRADUATED', scopeInstructorId)).length,
    pausedCount: mappedAll.filter((s) => matchesStudentStatus(s, 'PAUSED', scopeInstructorId)).length,
    debtStudentCount: mappedAll.filter((s) => s.tuitionDebtVnd > 0).length,
    totalDebtVnd: mappedAll.reduce((sum, s) => sum + s.tuitionDebtVnd, 0),
  };

  const searchNormalized = removeVietnameseTones(String(params.search || ''));
  const filtered = mappedAll.filter((student) => {
    if (params.status && params.status !== 'ALL' && !matchesStudentStatus(student, params.status, scopeInstructorId)) {
      return false;
    }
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
  const row = await getAccessibleStudentRow(fastify, actor, studentId);
  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  const fullAccess = canManageAllAcademyStudentCourses(actor, currentInstructorId);
  const nextStatus: AcademyStudentStatus = input.nextStatus === 'ACTIVE' ? 'ACTIVE' : 'ENROLLED_WAITING';
  const note = input.note?.trim();
  const now = new Date();
  const courses: SafeAny[] = Array.isArray(row.courses) ? row.courses : [];

  let targetCourses: SafeAny[];
  if (input.studentCourseId) {
    const found = courses.find((c) => c.id === input.studentCourseId);
    if (!found) {
      throw new AcademySalesError('Không tìm thấy khóa học của học viên này.', 404);
    }
    if (!fullAccess && found.instructorId !== null && found.instructorId !== currentInstructorId) {
      throw new AcademySalesError('Bạn chỉ có thể nhận lớp cho khóa học do mình phụ trách.', 403);
    }
    targetCourses = [found];
  } else {
    const pendingCourses = courses.filter((c) => c.status === 'PENDING_TEACHER');
    targetCourses = fullAccess
      ? pendingCourses
      : pendingCourses.filter((c) => c.instructorId === null || c.instructorId === currentInstructorId);
    if (pendingCourses.length > 0 && targetCourses.length === 0 && !fullAccess) {
      throw new AcademySalesError('Bạn không có khóa học đang chờ nhận trên học viên này.', 403);
    }
  }

  const targetIds = new Set(targetCourses.map((c) => c.id));
  const updatedCourses = courses.map((c) => (targetIds.has(c.id) ? { ...c, status: nextStatus } : c));
  const nextStudentStatus = deriveStudentStatusFromCourses(updatedCourses, nextStatus);

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    if (targetCourses.length > 0) {
      await tx.crmAcademyStudentCourse.updateMany({
        where: { id: { in: targetCourses.map((c) => c.id) } },
        data: { status: nextStatus, confirmedAt: now, confirmedByStaffId: actor.id },
      });
    }
    await tx.crmAcademyStudent.update({
      where: { id: studentId },
      data: {
        status: nextStudentStatus,
        confirmedAt: row.confirmedAt ?? now,
        confirmedByStaffId: row.confirmedByStaffId ?? actor.id,
      },
    });
    const courseLabel = targetCourses.map((c) => `"${c.courseName}"`).join(', ');
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        studentCourseId: targetCourses.length === 1 ? targetCourses[0].id : null,
        logType: 'CONFIRMED',
        content:
          note ||
          (courseLabel
            ? `Giáo viên đã xác nhận nhận lớp (${courseLabel}).`
            : 'Giáo viên đã kiểm tra phiếu bàn giao và xác nhận nhận lớp.'),
        authorStaffId: actor.id,
      },
    });
    return loadStudentDetailInTx(tx, studentId);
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
    return loadStudentDetailInTx(tx, studentId);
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
  const tuitionCheck = validateTuitionAdjustmentInput(actor, existing, input);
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

  let assessmentIdsBecamePaid: number[] = [];
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    if (Object.keys(data).length > 0) {
      await tx.crmAcademyStudent.update({ where: { id: studentId }, data });
    }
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
    if (tuitionCheck.shouldAdjustTuition) {
      const syncResult = await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student: existing,
        coursesAfterMutation: Array.isArray(existing.courses) ? existing.courses : [],
        nextTuitionTotalVnd: tuitionCheck.nextTotalVnd,
        reason: tuitionCheck.reason,
        logTuitionChange: true,
      });
      assessmentIdsBecamePaid = syncResult.assessmentIdsBecamePaid;
    }
    return loadStudentDetailInTx(tx, studentId);
  });

  await reconcileBonusesAfterTuitionSync(fastify, assessmentIdsBecamePaid);

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export {
  addAcademyStudentCourse,
  deleteAcademyStudentCourse,
  updateAcademyStudentCourse,
} from './academy-student-courses.service.js';

export async function addAcademyStudentLog(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: CreateAcademyStudentLogRequest
): Promise<AcademyStudentDetail> {
  const row = await getAccessibleStudentRow(fastify, actor, studentId);
  const content = String(input.content || '').trim();
  if (!content) throw new AcademySalesError('Nội dung nhật ký học viên là bắt buộc.');
  const studentCourseId =
    input.studentCourseId && row.courses.some((c: SafeAny) => c.id === input.studentCourseId)
      ? input.studentCourseId
      : null;

  await fastify.prisma.crm.crmAcademyStudentLog.create({
    data: {
      studentId,
      studentCourseId,
      logType: input.logType || 'LESSON_NOTE',
      content,
      authorStaffId: actor.id,
    },
  });

  return getAcademyStudent(fastify, actor, studentId);
}
