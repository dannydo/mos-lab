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
        take: 3,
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
    },
  },
};

export function isValidStudentStatus(value: string): value is AcademyStudentStatus {
  return (ACADEMY_STUDENT_STATUSES as readonly string[]).includes(value);
}

export function resolveLiveTuition(row: SafeAny) {
  let tuitionTotalVnd = Math.max(0, Math.round(Number(row.tuitionTotalVnd) || 0));
  let tuitionPaidVnd = Math.max(0, Math.round(Number(row.tuitionPaidVnd) || 0));

  const assessments: SafeAny[] = Array.isArray(row.lead?.talentAssessments) ? row.lead.talentAssessments : [];
  const linked =
    (row.sourceAssessmentId && assessments.find((item) => item.id === row.sourceAssessmentId)) || assessments[0];

  if (linked) {
    const quote = parseJson<{ finalPriceVnd?: number } | null>(linked.quoteSnapshotJson, null);
    const quoteTotal = Math.max(0, Math.round(Number(quote?.finalPriceVnd) || 0));
    const ledgerPaid = Array.isArray(linked.payments)
      ? linked.payments.reduce((sum: number, p: SafeAny) => sum + Math.max(0, Math.round(Number(p.amountVnd) || 0)), 0)
      : 0;
    if (quoteTotal > 0) tuitionTotalVnd = Math.max(tuitionTotalVnd, quoteTotal);
    if (ledgerPaid > 0) tuitionPaidVnd = Math.max(tuitionPaidVnd, ledgerPaid);
  }

  const leadRev = Math.max(0, Math.round(Number(row.lead?.revenueVnd) || 0));
  if (tuitionPaidVnd === 0 && leadRev > 0) tuitionPaidVnd = leadRev;
  if (tuitionTotalVnd === 0 && tuitionPaidVnd > 0) tuitionTotalVnd = tuitionPaidVnd;

  const tuitionDebtVnd = Math.max(0, tuitionTotalVnd - tuitionPaidVnd);
  return { tuitionTotalVnd, tuitionPaidVnd, tuitionDebtVnd };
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
    logType: (row.logType || 'LESSON_NOTE') as AcademyStudentLogType,
    content: row.content,
    author: toOwner(row.author),
    createdAt: row.createdAt.toISOString(),
  };
}
