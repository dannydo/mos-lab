import {
  ACADEMY_STUDENT_STATUSES,
  type AcademyStudent,
  type AcademyStudentLogItem,
  type AcademyStudentLogType,
  type AcademyStudentStatus,
  type SafeAny,
} from '@mos-lab/shared';
import { normalizeAcademyAvatarUrl, parseJson } from './academy-sales-helpers.js';
import { toOwner } from './academy-sales-mappers.js';
import { toTaxonomyOption } from './academy-taxonomy.service.js';

export const STUDENT_INCLUDE = {
  lead: {
    select: {
      id: true,
      name: true,
      phone: true,
      avatarUrl: true,
      flightDate: true,
      source: true,
      sourceDetail: true,
      revenueVnd: true,
      leadSource: true,
      leadCategory: true,
      talentAssessments: {
        orderBy: { createdAt: 'desc' as const },
        take: 50,
        select: {
          id: true,
          status: true,
          quoteSnapshotJson: true,
          payments: { select: { amountVnd: true } },
        },
      },
    },
  },
  handedOverBy: { select: { id: true, displayName: true, email: true } },
  confirmedBy: { select: { id: true, displayName: true, email: true } },
  courses: {
    orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
    include: {
      instructor: { select: { id: true, displayName: true } },
      handedOverBy: { select: { id: true, displayName: true, email: true } },
      confirmedBy: { select: { id: true, displayName: true, email: true } },
    },
  },
};

export const STUDENT_LOGS_INCLUDE = {
  orderBy: { createdAt: 'desc' as const },
  include: {
    author: { select: { id: true, displayName: true, email: true } },
    studentCourse: { select: { id: true, courseName: true } },
  },
};

export function isValidStudentStatus(value: string): value is AcademyStudentStatus {
  return (ACADEMY_STUDENT_STATUSES as readonly string[]).includes(value);
}

export function deriveStudentStatusFromCourses(
  courses: Array<{ status?: string | null }>,
  fallback: AcademyStudentStatus = 'ENROLLED_WAITING'
): AcademyStudentStatus {
  const validStatuses = courses
    .map((c) => String(c.status || ''))
    .filter((status): status is AcademyStudentStatus => isValidStudentStatus(status));
  if (validStatuses.length === 0) return fallback;
  if (validStatuses.includes('ACTIVE')) return 'ACTIVE';
  if (validStatuses.includes('PENDING_TEACHER')) return 'PENDING_TEACHER';
  if (validStatuses.includes('ENROLLED_WAITING')) return 'ENROLLED_WAITING';
  if (validStatuses.includes('PAUSED')) return 'PAUSED';
  if (validStatuses.every((status) => status === 'GRADUATED')) return 'GRADUATED';
  return fallback;
}

export function aggregateLeadAssessmentsTuition(
  assessments: SafeAny[],
  linkedAssessmentIds: Array<number | null | undefined>,
  leadRevenueVnd: number,
  fallbackTotalVnd = 0,
  fallbackPaidVnd = 0
) {
  const linkedSet = new Set(linkedAssessmentIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0));
  const safeAssessments = Array.isArray(assessments) ? assessments : [];

  let assessmentsTotalVnd = 0;
  let assessmentsPaidVnd = 0;

  for (const item of safeAssessments) {
    const ledgerPaid = Array.isArray(item.payments)
      ? item.payments.reduce((sum: number, p: SafeAny) => sum + Math.max(0, Math.round(Number(p.amountVnd) || 0)), 0)
      : 0;
    assessmentsPaidVnd += ledgerPaid;

    const isConfirmed =
      item.status === 'DEPOSIT_RECEIVED' || item.status === 'PAID' || ledgerPaid > 0 || linkedSet.has(Number(item.id));
    if (isConfirmed) {
      const quote = parseJson<{ finalPriceVnd?: number } | null>(item.quoteSnapshotJson, null);
      assessmentsTotalVnd += Math.max(0, Math.round(Number(quote?.finalPriceVnd) || 0));
    }
  }

  const tuitionPaidVnd = Math.max(
    assessmentsPaidVnd,
    Math.max(0, Math.round(Number(leadRevenueVnd) || 0)),
    Math.max(0, Math.round(Number(fallbackPaidVnd) || 0))
  );
  const tuitionTotalVnd = Math.max(
    assessmentsTotalVnd,
    tuitionPaidVnd,
    Math.max(0, Math.round(Number(fallbackTotalVnd) || 0))
  );
  const tuitionDebtVnd = Math.max(0, tuitionTotalVnd - tuitionPaidVnd);

  return { tuitionTotalVnd, tuitionPaidVnd, tuitionDebtVnd };
}

export function resolveLiveTuition(row: SafeAny) {
  const assessments: SafeAny[] = Array.isArray(row.lead?.talentAssessments) ? row.lead.talentAssessments : [];
  const linkedIds: Array<number | null | undefined> = [
    row.sourceAssessmentId,
    ...(Array.isArray(row.courses) ? row.courses.map((c: SafeAny) => c.sourceAssessmentId) : []),
  ];
  const fallbackPaidVnd = Math.max(0, Math.round(Number(row.tuitionPaidVnd) || 0));
  const leadRev = Math.max(0, Math.round(Number(row.lead?.revenueVnd) || 0));
  return aggregateLeadAssessmentsTuition(
    assessments,
    linkedIds,
    fallbackPaidVnd === 0 ? leadRev : 0,
    Math.round(Number(row.tuitionTotalVnd) || 0),
    fallbackPaidVnd
  );
}

export function toStudent(row: SafeAny): AcademyStudent {
  const courses = (Array.isArray(row.courses) ? row.courses : []).map((course: SafeAny) => ({
    id: course.id,
    studentId: course.studentId,
    courseId: course.courseId ?? null,
    courseName: course.courseName,
    instructorId: course.instructorId ?? null,
    instructorName: course.instructor?.displayName ?? null,
    status: (isValidStudentStatus(course.status) ? course.status : 'PENDING_TEACHER') as AcademyStudentStatus,
    lessonsDone: Math.max(0, Number(course.lessonsDone) || 0),
    lessonsTotal: Math.max(0, Number(course.lessonsTotal) || 0),
    modelsDone: Math.max(0, Number(course.modelsDone) || 0),
    modelsTotal: Math.max(0, Number(course.modelsTotal) || 0),
    expectedStartDate: course.expectedStartDate ? course.expectedStartDate.toISOString() : null,
    kitPackageNote: course.kitPackageNote ?? null,
    handoverNote: course.handoverNote ?? null,
    sourceAssessmentId: course.sourceAssessmentId ?? null,
    handedOverAt: course.handedOverAt ? course.handedOverAt.toISOString() : null,
    handedOverBy: course.handedOverBy ? toOwner(course.handedOverBy) : null,
    confirmedAt: course.confirmedAt ? course.confirmedAt.toISOString() : null,
    confirmedBy: course.confirmedBy ? toOwner(course.confirmedBy) : null,
    sortOrder: Math.max(0, Number(course.sortOrder) || 0),
  }));

  const tuition = resolveLiveTuition(row);

  return {
    id: row.id,
    leadId: row.leadId,
    name: row.lead?.name || `Học viên #${row.id}`,
    phone: row.lead?.phone ?? null,
    avatarUrl: normalizeAcademyAvatarUrl(row.lead?.avatarUrl),
    flightDate: row.lead?.flightDate ? row.lead.flightDate.toISOString() : null,
    sourceName: row.lead?.leadSource?.name || row.lead?.source || 'Manual',
    sourceDetail: row.lead?.sourceDetail ?? null,
    leadSource: row.lead?.leadSource ? toTaxonomyOption(row.lead.leadSource) : null,
    leadCategory: row.lead?.leadCategory ? toTaxonomyOption(row.lead.leadCategory) : null,
    status: (isValidStudentStatus(row.status) ? row.status : 'PENDING_TEACHER') as AcademyStudentStatus,
    expectedStartDate: row.expectedStartDate ? row.expectedStartDate.toISOString() : null,
    handedOverAt: row.handedOverAt.toISOString(),
    handedOverBy: toOwner(row.handedOverBy),
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    confirmedBy: toOwner(row.confirmedBy),
    handoverNote: row.handoverNote ?? null,
    kitPackageNote: row.kitPackageNote ?? null,
    talentScoreSummary: row.talentScoreSummary ?? null,
    teacherFeedback: row.teacherFeedback ?? null,
    tuitionTotalVnd: tuition.tuitionTotalVnd,
    tuitionPaidVnd: tuition.tuitionPaidVnd,
    tuitionDebtVnd: tuition.tuitionDebtVnd,
    sourceAssessmentId: row.sourceAssessmentId ?? null,
    courses,
    totalLessonsDone: courses.reduce((sum: number, c: SafeAny) => sum + c.lessonsDone, 0),
    totalLessonsTotal: courses.reduce((sum: number, c: SafeAny) => sum + c.lessonsTotal, 0),
    totalModelsDone: courses.reduce((sum: number, c: SafeAny) => sum + c.modelsDone, 0),
    totalModelsTotal: courses.reduce((sum: number, c: SafeAny) => sum + c.modelsTotal, 0),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toStudentLog(row: SafeAny): AcademyStudentLogItem {
  return {
    id: row.id,
    studentId: row.studentId,
    studentCourseId: row.studentCourseId ?? null,
    courseName: row.studentCourse?.courseName ?? null,
    logType: (row.logType || 'LESSON_NOTE') as AcademyStudentLogType,
    content: row.content,
    author: toOwner(row.author),
    createdAt: row.createdAt.toISOString(),
  };
}
