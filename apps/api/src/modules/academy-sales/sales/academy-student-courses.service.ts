import type { FastifyInstance } from 'fastify';
import { Prisma } from '../../../generated/crm-client/index.js';
import type {
  AcademyStudentDetail,
  AcademyStudentStatus,
  CreateAcademyStudentCourseRequest,
  SafeAny,
  UpdateAcademyStudentCourseRequest,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  canManageAcademyRestricted,
  canManageAcademySales,
  type AcademyActor,
} from './academy-sales-helpers.js';
import { isValidStudentStatus, toStudent, toStudentLog } from './academy-students-mappers.js';
import { getAccessibleStudentRow, loadStudentDetailInTx } from './academy-students.service.js';

function assertCanManageStudentCourses(actor: AcademyActor, message: string) {
  if (!canManageAcademySales(actor) && !canManageAcademyRestricted(actor)) {
    throw new AcademySalesError(message, 403);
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

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    const createdCourse = await tx.crmAcademyStudentCourse.create({
      data: {
        studentId,
        courseId: matched?.id ?? null,
        courseName,
        instructorId: input.instructorId ?? null,
        status: nextStatus,
        lessonsDone,
        lessonsTotal,
        modelsDone,
        modelsTotal,
        sortOrder: nextSortOrder,
      },
    });

    if (nextStatus === 'ACTIVE' && (student.status === 'PENDING_TEACHER' || student.status === 'ENROLLED_WAITING')) {
      await tx.crmAcademyStudent.update({
        where: { id: studentId },
        data: {
          status: 'ACTIVE',
          confirmedAt: student.confirmedAt ?? new Date(),
          confirmedByStaffId: student.confirmedByStaffId ?? actor.id,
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

    return loadStudentDetailInTx(tx, studentId);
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

  const hasStructuralEdit =
    input.courseId !== undefined ||
    input.courseName !== undefined ||
    input.lessonsTotal !== undefined ||
    input.modelsTotal !== undefined ||
    input.instructorId !== undefined;
  if (hasStructuralEdit) {
    assertCanManageStudentCourses(actor, 'Bạn không có quyền chỉnh sửa cấu hình khóa học hoặc đổi Giáo viên.');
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

  const courseLinkChanged = input.courseId !== undefined && input.courseId !== (existingCourse.courseId ?? null);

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

    return loadStudentDetailInTx(tx, studentId);
  });

  return {
    ...toStudent(updated),
    logs: updated.logs.map(toStudentLog),
  };
}

export async function deleteAcademyStudentCourse(
  fastify: FastifyInstance,
  actor: AcademyActor,
  studentId: number,
  studentCourseId: number
): Promise<AcademyStudentDetail> {
  assertCanManageStudentCourses(actor, 'Bạn không có quyền xóa khóa học của học viên.');
  const student = await getAccessibleStudentRow(fastify, actor, studentId);
  const existingCourse = student.courses.find((c: SafeAny) => c.id === studentCourseId);
  if (!existingCourse) {
    throw new AcademySalesError('Không tìm thấy khóa học của học viên này.', 404);
  }
  if (student.courses.length <= 1) {
    throw new AcademySalesError('Học viên phải có ít nhất một khóa học.', 400);
  }

  const updated = await fastify.prisma.crm.$transaction(async (tx) => {
    await tx.crmAcademyStudentCourse.delete({ where: { id: studentCourseId } });
    await tx.crmAcademyStudentLog.create({
      data: {
        studentId,
        studentCourseId: null,
        logType: 'COURSE_UPDATED',
        content: `Xóa khóa "${existingCourse.courseName}" (${existingCourse.lessonsDone}/${existingCourse.lessonsTotal} buổi, ${existingCourse.modelsDone}/${existingCourse.modelsTotal} mẫu).`,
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
