import type { FastifyInstance } from 'fastify';
import {
  type AcademyLead,
  type AcademyLeadHandoverCoursePreview,
  type AcademySimulationAttemptSummary,
  type AcademyStudentDetail,
  type AcademyTalentAssessment,
  type AcademyTalentAssessmentQuote,
} from '@mos-lab/shared';
import {
  AcademySalesError,
  HOT_WINDOW_HOURS,
  WARM_WINDOW_HOURS,
  getAcademyIctDayBounds,
  leadAccessWhere,
} from '../sales/academy-sales-helpers.js';
import { LEAD_ENRICHED_INCLUDE, toLead } from '../sales/academy-sales-mappers.js';
import { STUDENT_INCLUDE, STUDENT_LOGS_INCLUDE, toStudent, toStudentLog } from '../sales/academy-students-mappers.js';
import { AcademyTalentLadderConfigurationService } from '../academy-talent-ladder-configuration.service.js';
import { ASSESSMENT_RELATION_INCLUDE } from '../talent-assessment/talent-assessment-quote-and-validators.js';
import { toAssessment } from '../talent-assessment/talent-assessment-payment-audit.service.js';
import type { AcademySimContext } from './aca-sim-context.service.js';
import { isSimDraftId, type AcademySimWorkspaceState } from './aca-sim-store.service.js';

export function buildCoursesPreviewFromAssessment(
  assessment: AcademyTalentAssessment | null
): AcademyLeadHandoverCoursePreview[] {
  if (!assessment) return [];
  const quoteCourses = assessment.quote?.courses || [];
  return quoteCourses.map((c) => ({
    courseId: c.courseId,
    courseName: c.name,
    instructorId: c.instructor?.id ?? null,
    lessonCount: c.lessonCount,
    lashModelCount: c.lashModelCount,
  }));
}

export async function loadMergedLeadAssessments(
  fastify: FastifyInstance,
  state: AcademySimWorkspaceState,
  leadId: number
): Promise<AcademyTalentAssessment[]> {
  const hiddenIds = new Set(state.hiddenLiveAssessmentIdsByLead[leadId] || []);
  const simList = Object.values(state.assessments).filter((a) => a.leadId === leadId);
  const simIds = new Set(simList.map((a) => a.id));

  let liveList: AcademyTalentAssessment[] = [];
  if (!isSimDraftId(leadId)) {
    const [rows, tiers] = await Promise.all([
      fastify.prisma.crm.crmAcademyTalentAssessment.findMany({
        where: { leadId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: ASSESSMENT_RELATION_INCLUDE,
      }),
      AcademyTalentLadderConfigurationService.getCalculationTiers(fastify),
    ]);
    const now = new Date();
    liveList = rows
      .filter((row) => !hiddenIds.has(row.id) && !simIds.has(row.id))
      .map((row) => toAssessment(row, now, tiers));
  }

  return [...simList, ...liveList].sort((a, b) => {
    const tDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return tDiff !== 0 ? tDiff : b.id - a.id;
  });
}

export function findSandboxStudentForLead(
  state: AcademySimWorkspaceState,
  leadId: number
): AcademyStudentDetail | null {
  for (const stu of Object.values(state.students)) {
    if (stu.leadId === leadId && !state.hiddenLiveStudentIds.includes(stu.id)) {
      return stu;
    }
  }
  return null;
}

export function enrichLeadWithSandboxState(
  baseLead: AcademyLead,
  state: AcademySimWorkspaceState,
  assessments: AcademyTalentAssessment[],
  student: AcademyStudentDetail | null
): AcademyLead {
  const override = state.leadOverrides[baseLead.id];
  const merged: AcademyLead = override ? { ...baseLead, ...override } : { ...baseLead };
  const attempts = state.attemptsByLead[baseLead.id] || [];
  const latestAssessment = assessments[0] ?? null;

  const totalLedgerPaid = assessments.reduce((sum, item) => sum + (item.payment?.totalPaidVnd || 0), 0);
  const confirmedPaidVnd = Math.max(Number(merged.revenueVnd) || 0, totalLedgerPaid);
  const hasPaidStatus = assessments.some(
    (item) =>
      item.status === 'DEPOSIT_RECEIVED' ||
      item.status === 'PAID' ||
      item.payment?.status === 'DEPOSIT_RECEIVED' ||
      item.payment?.status === 'PAID'
  );
  const effectiveStudentId =
    student?.id ?? (state.hiddenLiveStudentIds.includes(merged.studentId || 0) ? null : (merged.studentId ?? null));
  const effectiveStudentStatus = student?.status ?? (effectiveStudentId ? (merged.studentStatus ?? null) : null);

  return {
    ...merged,
    confirmedPaidVnd,
    latestAssessmentId: latestAssessment?.id ?? merged.latestAssessmentId ?? null,
    latestAssessmentTotalVnd: latestAssessment?.quote?.finalPriceVnd ?? merged.latestAssessmentTotalVnd ?? 0,
    latestAssessmentScoreSummary: latestAssessment
      ? `Mắt ${latestAssessment.scores.eyeScore} · Tay ${latestAssessment.scores.handScore} · ${latestAssessment.scores.strands5Min} sợi/5p`
      : (merged.latestAssessmentScoreSummary ?? null),
    latestAssessmentCourses: latestAssessment
      ? buildCoursesPreviewFromAssessment(latestAssessment)
      : (merged.latestAssessmentCourses ?? []),
    studentId: effectiveStudentId,
    studentStatus: effectiveStudentStatus,
    canHandoverToInstructor: !effectiveStudentId && (confirmedPaidVnd > 0 || hasPaidStatus),
    canHandoverMoreCourses: Boolean(effectiveStudentId) && (confirmedPaidVnd > 0 || hasPaidStatus),
    isSimulationDraft: isSimDraftId(merged.id),
    isSimulationModified:
      Boolean(override) || isSimDraftId(merged.id) || assessments.some((a) => a.leadId === merged.id),
    simulationAttemptCount: attempts.length,
    simulationFastForwardUnlocked: attempts.length >= 1,
  };
}

export async function loadAllMergedLeadsForContext(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState
): Promise<AcademyLead[]> {
  // Pure instructors without Academy full access do not see Sales' live leads.
  let liveLeads: AcademyLead[] = [];
  if (!ctx.lockedToInstructor) {
    const where = await leadAccessWhere(fastify, ctx.targetActor);
    const rows = await fastify.prisma.crm.crmAcademyLead.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include: {
        ...LEAD_ENRICHED_INCLUDE,
        followUps: {
          where: { status: 'PENDING' },
          orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
          take: 1,
          select: {
            id: true,
            content: true,
            dueAt: true,
            assignee: { select: { id: true, displayName: true, email: true } },
          },
        },
        _count: { select: { followUps: { where: { status: 'PENDING' } } } },
      },
    });
    liveLeads = rows.map(toLead);
  }

  const allAssessmentsByLead = new Map<number, AcademyTalentAssessment[]>();
  const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);
  const now = new Date();
  const touchedLiveLeadIds = Array.from(
    new Set([
      ...Object.values(state.assessments)
        .filter((a) => !isSimDraftId(a.leadId))
        .map((a) => a.leadId),
      ...Object.keys(state.hiddenLiveAssessmentIdsByLead).map((k) => Number(k)),
    ])
  ).filter((id) => id > 0);

  if (touchedLiveLeadIds.length > 0 && !ctx.lockedToInstructor) {
    const liveAssessmentRows = await fastify.prisma.crm.crmAcademyTalentAssessment.findMany({
      where: { leadId: { in: touchedLiveLeadIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ASSESSMENT_RELATION_INCLUDE,
    });
    for (const row of liveAssessmentRows) {
      const hidden = state.hiddenLiveAssessmentIdsByLead[row.leadId] || [];
      if (hidden.includes(row.id) || state.assessments[row.id]) continue;
      const list = allAssessmentsByLead.get(row.leadId) || [];
      list.push(toAssessment(row, now, tiers));
      allAssessmentsByLead.set(row.leadId, list);
    }
  }
  for (const simA of Object.values(state.assessments)) {
    const list = allAssessmentsByLead.get(simA.leadId) || [];
    list.push(simA);
    allAssessmentsByLead.set(simA.leadId, list);
  }
  for (const [lId, list] of allAssessmentsByLead.entries()) {
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() || b.id - a.id);
    allAssessmentsByLead.set(lId, list);
  }

  const combined = [...Object.values(state.customLeads), ...liveLeads];
  return combined.map((lead) => {
    const assessments = allAssessmentsByLead.get(lead.id) || [];
    const student = findSandboxStudentForLead(state, lead.id);
    return enrichLeadWithSandboxState(lead, state, assessments, student);
  });
}

export async function getMergedAccessibleLead(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  state: AcademySimWorkspaceState,
  leadId: number
): Promise<AcademyLead> {
  const custom = state.customLeads[leadId];
  if (custom) {
    const assessments = await loadMergedLeadAssessments(fastify, state, leadId);
    const student = findSandboxStudentForLead(state, leadId);
    return enrichLeadWithSandboxState(custom, state, assessments, student);
  }
  if (isSimDraftId(leadId) || ctx.lockedToInstructor) {
    throw new AcademySalesError('Không tìm thấy lead Academy trong Sandbox của bạn.', 404);
  }
  const where = await leadAccessWhere(fastify, ctx.targetActor);
  const row = await fastify.prisma.crm.crmAcademyLead.findFirst({
    where: { AND: [{ id: leadId }, where] },
    include: {
      ...LEAD_ENRICHED_INCLUDE,
      followUps: {
        where: { status: 'PENDING' },
        orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
        take: 1,
        select: {
          id: true,
          content: true,
          dueAt: true,
          assignee: { select: { id: true, displayName: true, email: true } },
        },
      },
      _count: { select: { followUps: { where: { status: 'PENDING' } } } },
    },
  });
  if (!row) {
    throw new AcademySalesError('Không tìm thấy lead Academy hoặc bạn không có quyền truy cập.', 404);
  }
  const base = toLead(row);
  const assessments = await loadMergedLeadAssessments(fastify, state, leadId);
  const student = findSandboxStudentForLead(state, leadId);
  return enrichLeadWithSandboxState(base, state, assessments, student);
}

export async function loadLiveStudentDetail(
  fastify: FastifyInstance,
  studentId: number
): Promise<AcademyStudentDetail | null> {
  const row = await fastify.prisma.crm.crmAcademyStudent.findUnique({
    where: { id: studentId },
    include: { ...STUDENT_INCLUDE, logs: STUDENT_LOGS_INCLUDE },
  });
  if (!row) return null;
  return { ...toStudent(row), logs: row.logs.map(toStudentLog) };
}

export function isWithinHotWindow(hotMarkedAt: string | null | undefined, now = new Date()): 'HOT' | 'WARM' | null {
  if (!hotMarkedAt) return null;
  const t = new Date(hotMarkedAt).getTime();
  if (!Number.isFinite(t)) return null;
  const ageHours = (now.getTime() - t) / (1000 * 60 * 60);
  if (ageHours <= HOT_WINDOW_HOURS) return 'HOT';
  if (ageHours <= WARM_WINDOW_HOURS) return 'WARM';
  return null;
}

export function isEnrollmentToday(lead: AcademyLead, now = new Date()): boolean {
  if (lead.status !== 'WON') return false;
  const bounds = getAcademyIctDayBounds(now);
  const updated = new Date(lead.updatedAt).getTime();
  return Number.isFinite(updated) && updated >= bounds.start.getTime() && updated <= bounds.end.getTime();
}

export function buildSimAttemptFromState(params: {
  attemptNumber: number;
  lead: AcademyLead;
  student: AcademyStudentDetail | null;
  assessment: AcademyTalentAssessment | null;
  actorStaffId: number;
  actorStaffName: string;
  rolePlay: AcademySimContext['effectiveRolePlay'];
  sourceAction: AcademySimulationAttemptSummary['sourceAction'];
  courseBonusById: Map<number, number>;
  notes?: string | null;
}): AcademySimulationAttemptSummary {
  const { lead, student, assessment, courseBonusById } = params;
  const quote: AcademyTalentAssessmentQuote | null = assessment?.quote ?? null;
  const tuitionTotalVnd = student
    ? student.tuitionTotalVnd
    : (quote?.finalPriceVnd ?? lead.latestAssessmentTotalVnd ?? 0);
  const tuitionPaidVnd = student
    ? student.tuitionPaidVnd
    : (assessment?.payment?.totalPaidVnd ?? lead.confirmedPaidVnd ?? lead.revenueVnd ?? 0);
  const tuitionDebtVnd = Math.max(0, tuitionTotalVnd - tuitionPaidVnd);

  const courseNames = student?.courses.length
    ? student.courses.map((c) => c.courseName)
    : quote?.courses.length
      ? quote.courses.map((c) => c.name)
      : lead.course
        ? [lead.course]
        : [];

  let estimatedTeacherBonusVnd = 0;
  if (tuitionTotalVnd > 0 && tuitionDebtVnd === 0) {
    const courseIds = student?.courses.length
      ? student.courses.map((c) => c.courseId).filter((id): id is number => Boolean(id))
      : assessment?.selectedCourseIds || [];
    for (const cid of courseIds) {
      estimatedTeacherBonusVnd += courseBonusById.get(cid) || 0;
    }
  }

  return {
    attemptId: `aca_pa_${params.attemptNumber}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    attemptNumber: params.attemptNumber,
    leadId: lead.id,
    studentId: student?.id ?? lead.studentId ?? null,
    leadName: lead.name,
    actorStaffId: params.actorStaffId,
    actorStaffName: params.actorStaffName,
    rolePlayAtSnapshot: params.rolePlay,
    sourceAction: params.sourceAction,
    leadStatus: lead.status,
    studentStatus: student?.status ?? lead.studentStatus ?? null,
    talentTierTitle: quote?.result?.tier?.title ?? null,
    scholarshipPercent: quote?.effectiveScholarshipPercent ?? 0,
    strands5Min: assessment?.scores?.strands5Min ?? 0,
    courseNames,
    paymentMode: assessment?.paymentMode ?? 'THINKING',
    tuitionTotalVnd,
    tuitionPaidVnd,
    tuitionDebtVnd,
    estimatedTeacherBonusVnd,
    lessonsDone: student?.totalLessonsDone ?? 0,
    lessonsTotal: student?.totalLessonsTotal ?? 0,
    modelsDone: student?.totalModelsDone ?? 0,
    modelsTotal: student?.totalModelsTotal ?? 0,
    notes: params.notes ?? null,
    createdAt: new Date().toISOString(),
  };
}
