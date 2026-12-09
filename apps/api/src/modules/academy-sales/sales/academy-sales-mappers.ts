import type {
  AcademyActivityType,
  AcademyCourse,
  AcademyFollowUpTask,
  AcademyLead,
  AcademyLeadActivity,
  AcademyLeadCalendarEvent,
  AcademyLeadHandoverCoursePreview,
  AcademyLeadStatus,
  AcademyLeadTaxonomyStat,
  AcademyPlaybook,
  AcademyStudentStatus,
  SafeAny,
  UpdateAcademyLeadRequest,
} from '@mos-lab/shared';
import { normalizeAcademyAvatarUrl, parseJson } from './academy-sales-helpers.js';
import { toTaxonomyOption } from './academy-taxonomy.service.js';

export type AcademyLeadFieldAudit = {
  field: string;
  label: string;
  previous: string | number | boolean | null;
  next: string | number | boolean | null;
};

function auditComparable(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value);
}

export function buildLeadFieldAudit(
  existing: SafeAny,
  updated: SafeAny,
  input: UpdateAcademyLeadRequest
): AcademyLeadFieldAudit[] {
  const audit: AcademyLeadFieldAudit[] = [];
  const add = (field: keyof UpdateAcademyLeadRequest, label: string, previous: unknown, next: unknown) => {
    if (input[field] === undefined) return;
    const before = auditComparable(previous);
    const after = auditComparable(next);
    if (before !== after) audit.push({ field, label, previous: before, next: after });
  };

  add('name', 'Tên khách hàng', existing.name, updated.name);
  add('phone', 'Số điện thoại', existing.phone, updated.phone);
  add('email', 'Email', existing.email, updated.email);
  add('source', 'Nguồn lead', existing.source, updated.source);
  add('sourceId', 'Danh mục nguồn', existing.sourceId, updated.sourceId);
  add('sourceDetail', 'Chi tiết nguồn', existing.sourceDetail, updated.sourceDetail);
  add('categoryId', 'Thể loại lead', existing.categoryId, updated.categoryId);
  add('course', 'Khóa học', existing.course, updated.course);
  add('goal', 'Mục tiêu học', existing.goal, updated.goal);
  add('flightDate', 'Ngày bay', existing.flightDate, updated.flightDate);
  add('ownerStaffId', 'Người phụ trách', existing.ownerStaffId, updated.owner?.id ?? null);
  add('revenueVnd', 'Doanh thu đã chốt', existing.revenueVnd, updated.revenueVnd);
  add('isHot', 'Ưu tiên Hot', existing.isHot, updated.isHot);
  add('note', 'Ghi chú nội bộ', existing.note, updated.note);
  return audit;
}

export function toOwner(staff: SafeAny): AcademyLead['owner'] {
  if (!staff) return null;
  return { id: staff.id, displayName: staff.displayName, email: staff.email ?? null };
}

function parseAssessmentCoursesPreview(assessment: SafeAny): AcademyLeadHandoverCoursePreview[] {
  if (!assessment) return [];
  const selectedIds = parseJson<number[]>(assessment.selectedCourseIds, []);
  const snapshots = parseJson<Array<{ id?: number; name?: string; lessonCount?: number; lashModelCount?: number }>>(
    assessment.courseSnapshotJson,
    []
  );
  const instructorMap = parseJson<Record<string, number>>(assessment.selectedInstructorIdsByCourse, {});
  const targetIds = selectedIds.length ? selectedIds : snapshots.map((item) => Number(item.id)).filter(Boolean);
  return targetIds
    .map((courseId): AcademyLeadHandoverCoursePreview | null => {
      const snap = snapshots.find((item) => Number(item.id) === Number(courseId));
      if (!snap?.name) return null;
      return {
        courseId: Number(courseId),
        courseName: snap.name,
        instructorId: instructorMap[String(courseId)] ?? null,
        lessonCount: Math.max(0, Math.round(Number(snap.lessonCount) || 0)),
        lashModelCount: Math.max(0, Math.round(Number(snap.lashModelCount) || 0)),
      };
    })
    .filter((item): item is AcademyLeadHandoverCoursePreview => Boolean(item));
}

export function toLead(row: SafeAny): AcademyLead {
  const nextFollowUp = Array.isArray(row.followUps) ? row.followUps[0] : null;
  const assessments: SafeAny[] = Array.isArray(row.talentAssessments) ? row.talentAssessments : [];
  const totalLedgerPaid = assessments.reduce(
    (sum, item) =>
      sum +
      (Array.isArray(item.payments)
        ? item.payments.reduce(
            (pSum: number, p: SafeAny) => pSum + Math.max(0, Math.round(Number(p.amountVnd) || 0)),
            0
          )
        : 0),
    0
  );
  const revenueVnd = Math.round(Number(row.revenueVnd) || 0);
  const confirmedPaidVnd = Math.max(revenueVnd, totalLedgerPaid);
  const latestAssessment = assessments[0] ?? null;
  const latestQuote = parseJson<{ finalPriceVnd?: number } | null>(latestAssessment?.quoteSnapshotJson, null);
  const hasPaidStatus = assessments.some((item) => item.status === 'DEPOSIT_RECEIVED' || item.status === 'PAID');
  const studentId = row.student?.id ?? null;
  const studentStatus = (row.student?.status ?? null) as AcademyStudentStatus | null;

  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? null,
    phoneNormalized: row.phoneNormalized ?? null,
    email: row.email ?? null,
    source: row.leadSource?.name || row.source,
    sourceSystem: row.sourceSystem,
    sourceId: row.sourceId ?? null,
    sourceDetail: row.sourceDetail ?? null,
    leadSource: row.leadSource ? toTaxonomyOption(row.leadSource) : null,
    categoryId: row.categoryId ?? null,
    leadCategory: row.leadCategory ? toTaxonomyOption(row.leadCategory) : null,
    pancakeId: row.pancakeId ?? null,
    facebookPsid: row.facebookPsid ?? null,
    pageId: row.pageId ?? null,
    facebookChatLink: row.facebookChatLink ?? null,
    avatarUrl: normalizeAcademyAvatarUrl(row.avatarUrl),
    status: row.status as AcademyLeadStatus,
    course: row.course ?? null,
    goal: row.goal ?? null,
    flightDate: row.flightDate?.toISOString() ?? null,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    revenueVnd,
    isHot: Boolean(row.isHot),
    hotMarkedAt: row.hotMarkedAt?.toISOString() ?? null,
    lastContactAt: row.lastContactAt?.toISOString() ?? null,
    owner: toOwner(row.owner),
    legacyOwnerEmail: row.legacyOwnerEmail ?? null,
    note: row.note ?? null,
    nextFollowUp: nextFollowUp
      ? {
          id: nextFollowUp.id,
          content: nextFollowUp.content,
          dueAt: nextFollowUp.dueAt?.toISOString() ?? null,
          assignee: toOwner(nextFollowUp.assignee),
        }
      : null,
    pendingFollowUpCount: Math.max(0, Number(row._count?.followUps) || 0),
    confirmedPaidVnd,
    latestAssessmentId: latestAssessment?.id ?? null,
    latestAssessmentTotalVnd: Math.max(0, Math.round(Number(latestQuote?.finalPriceVnd) || 0)),
    latestAssessmentScoreSummary: latestAssessment
      ? `Mắt ${latestAssessment.eyeScore} · Tay ${latestAssessment.handScore} · ${latestAssessment.strands5Min} sợi/5p`
      : null,
    latestAssessmentCourses: parseAssessmentCoursesPreview(latestAssessment),
    studentId,
    studentStatus,
    canHandoverToInstructor: !studentId && (confirmedPaidVnd > 0 || hasPaidStatus),
    canHandoverMoreCourses: Boolean(studentId) && (confirmedPaidVnd > 0 || hasPaidStatus),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toActivity(row: SafeAny): AcademyLeadActivity {
  return {
    id: row.id,
    leadId: row.leadId,
    type: row.activityType as AcademyActivityType,
    content: row.content ?? null,
    metadata: parseJson<Record<string, unknown> | null>(row.metadata, null),
    actor: toOwner(row.actor),
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toFollowUp(row: SafeAny): AcademyFollowUpTask {
  return {
    id: row.id,
    leadId: row.leadId,
    leadName: row.lead?.name,
    content: row.content,
    dueAt: row.dueAt?.toISOString() ?? null,
    status: row.status === 'DONE' ? 'DONE' : 'PENDING',
    pancakeLink: row.pancakeLink ?? null,
    assignee: toOwner(row.assignee),
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCalendarEvent(row: SafeAny): AcademyLeadCalendarEvent {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? null,
    avatarUrl: normalizeAcademyAvatarUrl(row.avatarUrl),
    status: row.status as AcademyLeadStatus,
    course: row.course ?? null,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    flightDate: row.flightDate?.toISOString() ?? null,
    owner: toOwner(row.owner),
  };
}

export function toPlaybook(row: SafeAny): AcademyPlaybook {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    description: row.description ?? null,
    content: row.content,
    sortOrder: row.sortOrder,
    isActive: Boolean(row.isActive),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const LEAD_ENRICHED_INCLUDE = {
  owner: { select: { id: true, displayName: true, email: true } },
  leadSource: true,
  leadCategory: true,
  student: { select: { id: true, status: true } },
  talentAssessments: {
    orderBy: { createdAt: 'desc' as const },
    take: 3,
    select: {
      id: true,
      status: true,
      eyeScore: true,
      handScore: true,
      strands5Min: true,
      selectedCourseIds: true,
      courseSnapshotJson: true,
      selectedInstructorIdsByCourse: true,
      quoteSnapshotJson: true,
      payments: { select: { amountVnd: true } },
    },
  },
};

export function computeLeadTaxonomyBreakdown(
  rows: Array<{
    status: string;
    revenueVnd: number;
    source: string;
    leadSource: { id: number; name: string; tone: string } | null;
    leadCategory: { id: number; name: string; tone: string } | null;
    student: { id: number } | null;
  }>
) {
  const sourceStatMap = new Map<string, AcademyLeadTaxonomyStat>();
  const categoryStatMap = new Map<string, AcademyLeadTaxonomyStat>();
  for (const row of rows) {
    const isConverted = Boolean(row.student) || row.status === 'WON' || row.revenueVnd > 0;
    const srcKey = row.leadSource ? `id:${row.leadSource.id}` : `txt:${row.source || 'Khác'}`;
    const srcPrev = sourceStatMap.get(srcKey) || {
      id: row.leadSource?.id ?? null,
      name: row.leadSource?.name || row.source || 'Khác',
      tone: row.leadSource?.tone || 'default',
      total: 0,
      converted: 0,
      conversionRate: 0,
    };
    srcPrev.total += 1;
    if (isConverted) srcPrev.converted += 1;
    srcPrev.conversionRate = Math.round((srcPrev.converted / srcPrev.total) * 100);
    sourceStatMap.set(srcKey, srcPrev);

    const catKey = row.leadCategory ? `id:${row.leadCategory.id}` : 'none';
    const catPrev = categoryStatMap.get(catKey) || {
      id: row.leadCategory?.id ?? null,
      name: row.leadCategory?.name || 'Chưa phân thể loại',
      tone: row.leadCategory?.tone || 'default',
      total: 0,
      converted: 0,
      conversionRate: 0,
    };
    catPrev.total += 1;
    if (isConverted) catPrev.converted += 1;
    catPrev.conversionRate = Math.round((catPrev.converted / catPrev.total) * 100);
    categoryStatMap.set(catKey, catPrev);
  }
  return {
    sourceBreakdown: Array.from(sourceStatMap.values()).sort((a, b) => b.total - a.total),
    categoryBreakdown: Array.from(categoryStatMap.values()).sort((a, b) => b.total - a.total),
  };
}

export function toCourse(row: SafeAny): AcademyCourse {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameEn: row.nameEn ?? null,
    tag: row.tag ?? null,
    description: row.description ?? null,
    market: row.market === 'OVERSEAS' ? 'OVERSEAS' : 'DOMESTIC',
    coverImageUrl: row.coverImageUrl ?? null,
    listPriceVnd: Math.round(Number(row.listPriceVnd) || 0),
    promoPriceVnd: Math.round(Number(row.promoPriceVnd) || 0),
    teacherBonusVnd: Math.max(0, Math.round(Number(row.teacherBonusVnd) || 0)),
    kitName: row.kitName ?? null,
    kitUrl: row.kitUrl ?? null,
    kitPriceVnd: Math.max(0, Math.round(Number(row.kitPriceVnd) || 0)),
    samplePriceVnd: Math.max(0, Math.round(Number(row.samplePriceVnd) || 0)),
    lessonCount: Math.max(0, Math.round(Number(row.lessonCount) || 0)),
    lashModelCount: Math.max(0, Math.round(Number(row.lashModelCount) || 0)),
    syllabusHtml: row.syllabusHtml ?? null,
    syllabus: parseJson<Array<{ num: number; title: string; description: string }>>(row.syllabus, []),
    sortOrder: row.sortOrder,
    isActive: Boolean(row.isActive),
    updatedAt: row.updatedAt.toISOString(),
  };
}
