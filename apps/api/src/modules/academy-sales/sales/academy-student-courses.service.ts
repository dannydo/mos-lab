import type { FastifyInstance } from 'fastify';
import { Prisma } from '../../../generated/crm-client/index.js';
import type {
  AcademyStudentDetail,
  AcademyStudentStatus,
  CreateAcademyStudentCourseRequest,
  DeleteAcademyStudentCourseRequest,
  SafeAny,
  UpdateAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  canAdjustAcademyStudentTuition,
  canManageAcademyRestricted,
  canManageAcademySales,
  canManageAllAcademyStudentCourses,
  parseAcademyIctDate,
  type AcademyActor,
} from './academy-sales-helpers.js';
import {
  reconcileBonusesAfterTuitionSync,
  syncStudentTuitionAndAssessmentsInTx,
  validateTuitionAdjustmentInput,
} from './academy-student-tuition.service.js';
import {
  deriveStudentStatusFromCourses,
  isValidStudentStatus,
  toStudent,
  toStudentLog,
} from './academy-students-mappers.js';
import {
  getAccessibleStudentRow,
  loadStudentDetailInTx,
  resolveActorInstructorId,
} from './academy-students.service.js';

function assertCanManageStudentCourses(actor: AcademyActor, message: string) {
  if (!canManageAcademySales(actor) && !canManageAcademyRestricted(actor)) {
    throw new AcademySalesError(message, 403);
  }
}

function assertCanEditSpecificCourse(
  actor: AcademyActor,
  currentInstructorId: number | null,
  course: { instructorId?: number | null },
  message: string
) {
  assertCanManageStudentCourses(actor, message);
  if (canManageAllAcademyStudentCourses(actor, currentInstructorId)) return;
  if (
    course.instructorId !== null &&
    course.instructorId !== undefined &&
    course.instructorId !== currentInstructorId
  ) {
    throw new AcademySalesError('Bạn chỉ có thể thao tác trên khóa học do mình phụ trách.', 403);
  }
}

function clampCourseProgress(value: unknown, total: number): number {
  const nonNegative = Math.max(0, Math.round(Number(value) || 0));
  return total > 0 ? Math.min(total, nonNegative) : nonNegative;
}

async function resolveCatalogCourse(fastify: FastifyInstance, courseId: unknown) {
  const parsedId = Number(courseId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new AcademySalesError('Khóa học danh mục không hợp lệ.');
  }
  const matched = await fastify.prisma.crm.crmAcademyCourse.findUnique({
    where: { id: parsedId },
    select: { id: true, name: true, lessonCount: true, lashModelCount: true },
  });
  if (!matched) {
    throw new AcademySalesError('Không tìm thấy khóa học trong danh mục.', 404);
  }
  return matched;
}

export async function addAcademyStudentCourse(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  input: CreateAcademyStudentCourseRequest
): Promise<AcademyStudentDetail> {
  assertCanManageStudentCourses(actor, 'Bạn không có quyền thêm khóa học cho học viên.');
  const student = await getAccessibleStudentRow(fastify, actor, studentId);
  const tuitionCheck = validateTuitionAdjustmentInput(actor, student, input);
  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  const fullAccess = canManageAllAcademyStudentCourses(actor, currentInstructorId);

  let targetInstructorId = input.instructorId ?? null;
  if (!fullAccess) {
    if (targetInstructorId === null && currentInstructorId) {
      targetInstructorId = currentInstructorId;
    } else if (targetInstructorId !== null && targetInstructorId !== currentInstructorId) {
      throw new AcademySalesError('Bạn chỉ có thể thêm khóa học cho chính mình phụ trách.', 403);
    }
  }

  const matched =
    input.courseId !== undefined && input.courseId !== null
      ? await resolveCatalogCourse(fastify, input.courseId)
      : null;

  const courseName = String(input.courseName !== undefined ? input.courseName : (matched?.name ?? '')).trim();
  if (!courseName) {
    throw new AcademySalesError('Vui lòng chọn khóa học hoặc nhập tên khóa học.');
  }

  const lessonsTotal = Math.max(0, Math.round(Number(input.lessonsTotal ?? matched?.lessonCount ?? 0) || 0));
  const modelsTotal = Math.max(0, Math.round(Number(input.modelsTotal ?? matched?.lashModelCount ?? 0) || 0));
  const lessonsDone = clampCourseProgress(input.lessonsDone ?? 0, lessonsTotal);
  const modelsDone = clampCourseProgress(input.modelsDone ?? 0, modelsTotal);

  let nextStatus: AcademyStudentStatus;
  if (input.status !== undefined) {
    if (!isValidStudentStatus(input.status)) throw new AcademySalesError('Trạng thái khóa học không hợp lệ.');
    nextStatus = input.status;
  } else if (lessonsDone > 0 || modelsDone > 0) {
    nextStatus = 'ACTIVE';
  } else if (student.status === 'GRADUATED') {
    nextStatus = 'ENROLLED_WAITING';
  } else {
    nextStatus = isValidStudentStatus(student.status) ? student.status : 'ENROLLED_WAITING';
  }

  const nextSortOrder =
    student.courses.reduce((max: number, item: SafeAny) => Math.max(max, Number(item.sortOrder) || 0), -1) + 1;
  const expectedStartDate = input.expectedStartDate !== undefined ? parseAcademyIctDate(input.expectedStartDate) : null;
  const kitPackageNote = input.kitPackageNote?.trim() || null;
  const handoverNote = input.handoverNote?.trim() || null;
  const now = new Date();

  let assessmentIdsBecamePaid: number[] = [];
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    const createdCourse = await tx.crmAcademyStudentCourse.create({
      data: {
        studentId,
        courseId: matched?.id ?? null,
        courseName,
        instructorId: targetInstructorId,
        status: nextStatus,
        lessonsDone,
        lessonsTotal,
        modelsDone,
        modelsTotal,
        expectedStartDate,
        kitPackageNote,
        handoverNote,
        handedOverAt: now,
        handedOverByStaffId: actor.id,
        sortOrder: nextSortOrder,
      },
    });

    const rolledStatus = deriveStudentStatusFromCourses([...student.courses, { status: nextStatus }], nextStatus);
    if (rolledStatus !== student.status) {
      await tx.crmAcademyStudent.update({
        where: { id: studentId },
        data: {
          status: rolledStatus,
          ...(rolledStatus === 'ACTIVE'
            ? {
                confirmedAt: student.confirmedAt ?? now,
                confirmedByStaffId: student.confirmedByStaffId ?? actor.id,
              }
            : {}),
        },
      });
    }

    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        studentCourseId: createdCourse.id,
        logType: 'COURSE_UPDATED',
        content: `Thêm khóa "${courseName}" (${lessonsTotal} buổi, ${modelsTotal} mẫu).`,
        authorStaffId: actor.id,
      },
    });

    const coursesAfterAdd = [
      ...student.courses,
      {
        id: createdCourse.id,
        courseId: matched?.id ?? null,
        courseName,
        lessonsTotal,
        modelsTotal,
        sourceAssessmentId: null,
        status: nextStatus,
      },
    ];
    if (tuitionCheck.shouldAdjustTuition) {
      const syncResult = await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student,
        coursesAfterMutation: coursesAfterAdd,
        nextTuitionTotalVnd: tuitionCheck.nextTotalVnd,
        reason: tuitionCheck.reason,
        syncCourseSnapshots: true,
        studentCourseIdForLog: createdCourse.id,
        logTuitionChange: true,
      });
      assessmentIdsBecamePaid = syncResult.assessmentIdsBecamePaid;
    } else if (canAdjustAcademyStudentTuition(actor)) {
      await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student,
        coursesAfterMutation: coursesAfterAdd,
        syncCourseSnapshots: true,
      });
    }

    return loadStudentDetailInTx(tx, studentId);
  });

  await reconcileBonusesAfterTuitionSync(fastify, assessmentIdsBecamePaid);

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

  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  assertCanEditSpecificCourse(
    actor,
    currentInstructorId,
    existingCourse,
    'Bạn không có quyền cập nhật khóa học của học viên này.'
  );

  const tuitionCheck = validateTuitionAdjustmentInput(actor, student, input);
  const fullAccess = canManageAllAcademyStudentCourses(actor, currentInstructorId);
  if (!fullAccess && input.instructorId !== undefined && input.instructorId !== existingCourse.instructorId) {
    throw new AcademySalesError('Chỉ Admin hoặc Sales/Quản lý Academy được chuyển Giáo viên phụ trách.', 403);
  }

  const courseLinkChanged = input.courseId !== undefined && input.courseId !== (existingCourse.courseId ?? null);
  const requestedNameTrimmed = input.courseName !== undefined ? String(input.courseName || '').trim() : undefined;
  const courseNameWillChange =
    courseLinkChanged || (requestedNameTrimmed !== undefined && requestedNameTrimmed !== existingCourse.courseName);
  if (courseNameWillChange && !canAdjustAcademyStudentTuition(actor)) {
    throw new AcademySalesError('Chỉ Admin hoặc Quản lý Academy mới được đổi sang khóa học khác.', 403);
  }

  const data: Prisma.CrmAcademyStudentCourseUpdateInput = {};
  if (input.instructorId !== undefined) {
    data.instructor = input.instructorId ? { connect: { id: input.instructorId } } : { disconnect: true };
  }

  let matchedCatalogCourse: { id: number; name: string; lessonCount: number; lashModelCount: number } | null = null;
  if (input.courseId !== undefined) {
    if (input.courseId === null) {
      data.course = { disconnect: true };
    } else {
      matchedCatalogCourse = await resolveCatalogCourse(fastify, input.courseId);
      data.course = { connect: { id: matchedCatalogCourse.id } };
    }
  }

  let nextCourseName = String(existingCourse.courseName || '');
  if (input.courseName !== undefined) {
    const trimmed = String(input.courseName || '').trim();
    if (!trimmed) throw new AcademySalesError('Tên khóa học không được để trống.');
    nextCourseName = trimmed;
  } else if (matchedCatalogCourse && courseLinkChanged) {
    nextCourseName = matchedCatalogCourse.name;
  }
  if (nextCourseName !== existingCourse.courseName) {
    data.courseName = nextCourseName;
  }

  const nextLessonsTotal =
    input.lessonsTotal !== undefined
      ? Math.max(0, Math.round(Number(input.lessonsTotal) || 0))
      : matchedCatalogCourse && courseLinkChanged
        ? Math.max(0, Number(matchedCatalogCourse.lessonCount) || 0)
        : existingCourse.lessonsTotal;

  const nextModelsTotal =
    input.modelsTotal !== undefined
      ? Math.max(0, Math.round(Number(input.modelsTotal) || 0))
      : matchedCatalogCourse && courseLinkChanged
        ? Math.max(0, Number(matchedCatalogCourse.lashModelCount) || 0)
        : existingCourse.modelsTotal;

  const rawLessonsDone =
    input.lessonsDone !== undefined ? Math.round(Number(input.lessonsDone) || 0) : existingCourse.lessonsDone;
  const nextLessonsDone = clampCourseProgress(rawLessonsDone, nextLessonsTotal);

  const rawModelsDone =
    input.modelsDone !== undefined ? Math.round(Number(input.modelsDone) || 0) : existingCourse.modelsDone;
  const nextModelsDone = clampCourseProgress(rawModelsDone, nextModelsTotal);

  data.lessonsTotal = nextLessonsTotal;
  data.modelsTotal = nextModelsTotal;
  data.lessonsDone = nextLessonsDone;
  data.modelsDone = nextModelsDone;

  if (input.expectedStartDate !== undefined) {
    data.expectedStartDate = parseAcademyIctDate(input.expectedStartDate);
  }
  if (input.kitPackageNote !== undefined) {
    data.kitPackageNote = input.kitPackageNote?.trim() || null;
  }
  if (input.handoverNote !== undefined) {
    data.handoverNote = input.handoverNote?.trim() || null;
  }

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

  const courseNameChanged = nextCourseName !== existingCourse.courseName;
  const lessonsTotalChanged = nextLessonsTotal !== existingCourse.lessonsTotal;
  const modelsTotalChanged = nextModelsTotal !== existingCourse.modelsTotal;
  const hasCourseConfigChange = courseLinkChanged || courseNameChanged || lessonsTotalChanged || modelsTotalChanged;

  const mergedCourses = student.courses.map((c: SafeAny) =>
    c.id === studentCourseId ? { ...c, status: nextCourseStatus } : c
  );
  const rolledStudentStatus = deriveStudentStatusFromCourses(mergedCourses, nextCourseStatus);
  const shouldSyncStudentStatus = rolledStudentStatus !== student.status;

  const coursesAfterUpdate = student.courses.map((c: SafeAny) =>
    c.id === studentCourseId
      ? {
          ...c,
          courseId: input.courseId !== undefined ? (matchedCatalogCourse?.id ?? null) : c.courseId,
          courseName: nextCourseName,
          lessonsTotal: nextLessonsTotal,
          modelsTotal: nextModelsTotal,
          status: nextCourseStatus,
        }
      : c
  );

  let assessmentIdsBecamePaid: number[] = [];
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudentCourse.update({ where: { id: studentCourseId }, data });

    if (shouldSyncStudentStatus) {
      await tx.crmAcademyStudent.update({
        where: { id: studentId },
        data: {
          status: rolledStudentStatus,
          ...(rolledStudentStatus === 'ACTIVE'
            ? {
                confirmedAt: student.confirmedAt ?? new Date(),
                confirmedByStaffId: student.confirmedByStaffId ?? actor.id,
              }
            : {}),
        },
      });
    }

    if (input.instructorId !== undefined && input.instructorId !== existingCourse.instructorId) {
      await tx.crmAcademyStudentLog.create({
        data: {
          studentId,
          studentCourseId,
          logType: 'INSTRUCTOR_CHANGED',
          content: `Cập nhật Giáo viên phụ trách khóa "${nextCourseName}".`,
          authorStaffId: actor.id,
        },
      });
    }

    if (hasCourseConfigChange) {
      const parts: string[] = [
        courseNameChanged
          ? `Đổi khóa "${existingCourse.courseName}" → "${nextCourseName}"`
          : `Tùy chỉnh khóa "${nextCourseName}"`,
      ];
      if (lessonsTotalChanged) {
        parts.push(`Tổng buổi: ${existingCourse.lessonsTotal} → ${nextLessonsTotal}`);
      }
      if (modelsTotalChanged) {
        parts.push(`Tổng mẫu: ${existingCourse.modelsTotal} → ${nextModelsTotal}`);
      }
      if (parts.length === 1 && courseLinkChanged) {
        parts.push(input.courseId ? 'cập nhật liên kết danh mục' : 'chuyển sang khóa tùy chỉnh');
      }
      await tx.crmAcademyStudentLog.create({
        data: {
          studentId,
          studentCourseId,
          logType: 'COURSE_UPDATED',
          content: `${parts.join(' · ')}.`,
          authorStaffId: actor.id,
        },
      });
    }

    const courseIdentityChanged = courseLinkChanged || courseNameChanged;
    if (tuitionCheck.shouldAdjustTuition || (courseIdentityChanged && canAdjustAcademyStudentTuition(actor))) {
      const syncResult = await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student,
        coursesAfterMutation: coursesAfterUpdate,
        preferredAssessmentId: existingCourse.sourceAssessmentId ?? null,
        nextTuitionTotalVnd: tuitionCheck.shouldAdjustTuition ? tuitionCheck.nextTotalVnd : undefined,
        reason: tuitionCheck.reason,
        syncCourseSnapshots: courseIdentityChanged,
        studentCourseIdForLog: studentCourseId,
        logTuitionChange: tuitionCheck.shouldAdjustTuition,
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

export async function deleteAcademyStudentCourse(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  studentCourseId: number,
  input: DeleteAcademyStudentCourseRequest = {}
): Promise<AcademyStudentDetail> {
  const student = await getAccessibleStudentRow(fastify, actor, studentId);
  const existingCourse = student.courses.find((c: SafeAny) => c.id === studentCourseId);
  if (!existingCourse) {
    throw new AcademySalesError('Không tìm thấy khóa học của học viên này.', 404);
  }

  const currentInstructorId = await resolveActorInstructorId(fastify, actor.id);
  assertCanEditSpecificCourse(
    actor,
    currentInstructorId,
    existingCourse,
    'Bạn không có quyền xóa khóa học của học viên.'
  );

  if (student.courses.length <= 1) {
    throw new AcademySalesError('Học viên phải có ít nhất một khóa học.', 400);
  }

  const tuitionCheck = validateTuitionAdjustmentInput(actor, student, input);
  const remainingCourses = student.courses.filter((c: SafeAny) => c.id !== studentCourseId);
  const rolledStatus = deriveStudentStatusFromCourses(remainingCourses, student.status as AcademyStudentStatus);

  let assessmentIdsBecamePaid: number[] = [];
  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudentCourse.delete({ where: { id: studentCourseId } });
    if (rolledStatus !== student.status) {
      await tx.crmAcademyStudent.update({
        where: { id: studentId },
        data: { status: rolledStatus },
      });
    }
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        studentCourseId: null,
        logType: 'COURSE_UPDATED',
        content: `Xóa khóa "${existingCourse.courseName}" (${existingCourse.lessonsDone}/${existingCourse.lessonsTotal} buổi, ${existingCourse.modelsDone}/${existingCourse.modelsTotal} mẫu).`,
        authorStaffId: actor.id,
      },
    });
    if (tuitionCheck.shouldAdjustTuition) {
      const syncResult = await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student,
        coursesAfterMutation: remainingCourses,
        preferredAssessmentId: existingCourse.sourceAssessmentId ?? null,
        nextTuitionTotalVnd: tuitionCheck.nextTotalVnd,
        reason: tuitionCheck.reason,
        syncCourseSnapshots: true,
        logTuitionChange: true,
      });
      assessmentIdsBecamePaid = syncResult.assessmentIdsBecamePaid;
    } else if (canAdjustAcademyStudentTuition(actor)) {
      await syncStudentTuitionAndAssessmentsInTx(tx, {
        actor,
        student,
        coursesAfterMutation: remainingCourses,
        preferredAssessmentId: existingCourse.sourceAssessmentId ?? null,
        syncCourseSnapshots: true,
      });
    }
    return loadStudentDetailInTx(tx, studentId);
  });

  await reconcileBonusesAfterTuitionSync(fastify, assessmentIdsBecamePaid);

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}
