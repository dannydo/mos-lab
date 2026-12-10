import type { FastifyInstance } from 'fastify';
import type {
  AcademyLead,
  AcademySimulationPersonaId,
  AcademyStudentDetail,
  AcademyTalentAssessment,
  SeedAcademySimulationPresetResponse,
} from '@mos-lab/shared';
import { AcademyTalentLadderConfigurationService } from '../academy-talent-ladder-configuration.service.js';
import {
  buildAcademyTalentQuote,
  describeCourses,
  formatIctDate,
  offerExpiry,
  toSnapshotBase,
  type SnapshotBase,
} from '../talent-assessment/talent-assessment-quote-and-validators.js';
import { assertSimWritable, type AcademySimContext } from './aca-sim-context.service.js';
import {
  allocateSimId,
  loadOrCreateSimWorkspace,
  resolveSimStore,
  withSimWorkspaceLock,
  type AcaSimStoreAdapter,
} from './aca-sim-store.service.js';

export function fallbackSimCourseBase(): SnapshotBase {
  return {
    courseId: 1,
    code: 'combo_sandbox',
    name: 'Khóa Combo Chuyên Nghiệp (Mẫu)',
    nameEn: 'Professional Combo (Sample)',
    listPriceVnd: 18_000_000,
    promoPriceVnd: 15_000_000,
    kitName: 'Cốp đồ nghề chuẩn Wings',
    kitPriceVnd: 2_500_000,
    samplePriceVnd: 1_500_000,
    lessonCount: 12,
    lashModelCount: 6,
  };
}

export async function resolvePresetCourseAndInstructor(fastify: FastifyInstance, preferredInstructorId: number | null) {
  const [courses, instructors] = await Promise.all([
    fastify.prisma.crm.crmAcademyCourse.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      take: 5,
    }),
    fastify.prisma.crm.crmAcademyInstructor.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      take: 3,
    }),
  ]);
  const courseBases = courses.length ? courses.slice(0, 2).map(toSnapshotBase) : [fallbackSimCourseBase()];
  const chosenInst =
    (preferredInstructorId ? instructors.find((i) => i.id === preferredInstructorId) : null) || instructors[0] || null;
  const bonusMap = new Map<number, number>();
  for (const c of courses) {
    bonusMap.set(c.id, Math.max(0, Math.round(Number(c.teacherBonusVnd) || 0)));
  }
  return { courseBases, chosenInst, bonusMap };
}

export async function seedSimPresetPersona(
  fastify: FastifyInstance,
  ctx: AcademySimContext,
  personaId: AcademySimulationPersonaId,
  overrideStore?: AcaSimStoreAdapter
): Promise<SeedAcademySimulationPresetResponse> {
  assertSimWritable(ctx);
  const store = resolveSimStore(fastify, overrideStore);

  return withSimWorkspaceLock(ctx.targetStaffId, async () => {
    const state = await loadOrCreateSimWorkspace(fastify, ctx.targetStaffId, store);
    const now = new Date();
    const nowIso = now.toISOString();
    const actorRef = { id: ctx.actorStaffId, displayName: ctx.actorStaffName, email: ctx.actor.email ?? null };
    const { courseBases, chosenInst } = await resolvePresetCourseAndInstructor(fastify, ctx.effectiveInstructorId);
    const tiers = await AcademyTalentLadderConfigurationService.getCalculationTiers(fastify);

    const leadId = allocateSimId(state);
    const primaryCourse = courseBases[0];

    if (personaId === 'OVERSEAS_URGENT') {
      const flight = new Date(now.getTime() + 10 * 86_400_000).toISOString();
      const scheduled = new Date(now.getTime() + 2 * 3_600_000).toISOString();
      const lead: AcademyLead = {
        id: leadId,
        name: 'Linh Nguyễn (Việt kiều Úc · Gấp)',
        phone: '0909888111',
        phoneNormalized: '0909888111',
        email: 'linh.overseas@example.com',
        source: 'Hồ sơ mẫu Sandbox',
        sourceSystem: 'SIMULATION',
        sourceDetail: 'Việt kiều gấp ngày bay',
        pancakeId: null,
        facebookPsid: null,
        pageId: null,
        facebookChatLink: null,
        avatarUrl: null,
        status: 'SCHEDULED',
        course: primaryCourse.name,
        goal: 'Học cấp tốc trước ngày bay về Melbourne',
        flightDate: flight,
        scheduledAt: scheduled,
        revenueVnd: 0,
        isHot: true,
        hotMarkedAt: nowIso,
        lastContactAt: nowIso,
        owner: actorRef,
        legacyOwnerEmail: null,
        note: 'Khách cần sắp xếp lịch test & học gấp trong 10 ngày trước khi bay.',
        nextFollowUp: null,
        pendingFollowUpCount: 0,
        confirmedPaidVnd: 0,
        latestAssessmentId: null,
        latestAssessmentTotalVnd: 0,
        latestAssessmentScoreSummary: null,
        latestAssessmentCourses: [],
        studentId: null,
        studentStatus: null,
        canHandoverToInstructor: false,
        canHandoverMoreCourses: false,
        isSimulationDraft: true,
        isSimulationModified: true,
        simulationAttemptCount: 0,
        simulationFastForwardUnlocked: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      state.customLeads[leadId] = lead;
      state.leadActivities[leadId] = [
        {
          id: allocateSimId(state),
          leadId,
          type: 'SCHEDULED',
          content: '[Hồ sơ mẫu] Đã đặt lịch test gấp trước ngày bay.',
          metadata: { simulation: true, personaId },
          actor: actorRef,
          occurredAt: nowIso,
          createdAt: nowIso,
        },
      ];
      await store.saveWorkspace(ctx.targetStaffId, state);
      return {
        success: true,
        personaId,
        leadId,
        studentId: null,
        recommendedRoute: 'lead-manager',
        message: 'Đã nạp hồ sơ mẫu "Việt kiều gấp ngày bay" vào Sandbox.',
      };
    }

    const scores = {
      eyeScore: 3,
      handScore: 3,
      strands5Min: 12,
      errorRoot: 1,
      errorSkin: 0,
      errorStickies: 1,
      errorDirection: 1,
    };
    const quoteCourses = courseBases.slice(0, personaId === 'COMBO_DEPOSIT_HANDOVER' ? 2 : 1);
    const courseIds = quoteCourses.map((c) => c.courseId);
    const quote = buildAcademyTalentQuote(scores, offerExpiry(now), quoteCourses, now, {
      paymentMode: 'DEPOSIT',
      depositVnd: 2_000_000,
      tiers,
    });
    const depositPaid = Math.min(2_000_000, quote.finalPriceVnd);
    const remainingVnd = Math.max(0, quote.finalPriceVnd - depositPaid);
    const assessmentId = allocateSimId(state);
    const docNum = `SIM-WA-${formatIctDate(now)}-${String(assessmentId % 1_000_000).padStart(6, '0')}`;

    const assessment: AcademyTalentAssessment = {
      id: assessmentId,
      leadId,
      status: remainingVnd === 0 ? 'PAID' : 'DEPOSIT_RECEIVED',
      scores,
      quote,
      selectedCourseIds: courseIds,
      selectedSampleCourseIds: [],
      selectedKitCourseIds: [],
      selectedInstructorIdsByCourse: chosenInst ? { [String(courseIds[0])]: chosenInst.id } : {},
      paymentMode: 'DEPOSIT',
      depositVnd: depositPaid,
      payment: {
        status: remainingVnd === 0 ? 'PAID' : 'DEPOSIT_RECEIVED',
        totalPaidVnd: depositPaid,
        remainingVnd,
        payments: [
          {
            id: allocateSimId(state),
            amountVnd: depositPaid,
            method: 'BANK_TRANSFER',
            receivedAt: nowIso,
            reference: 'SIM-COC-01',
            note: '[Hồ sơ mẫu] Thu cọc giữ ưu đãi Tố Chất',
            confirmedBy: actorRef,
            createdAt: nowIso,
          },
        ],
      },
      notes: 'Học viên có tố chất tốt, cần nhắc đóng nốt học phí trước khi tốt nghiệp.',
      evaluator: actorRef,
      createdAt: nowIso,
      updatedAt: nowIso,
      invoice: {
        documentNumber: docNum,
        printedAt: nowIso,
        printCount: 1,
        printedBy: actorRef,
        snapshot: {
          documentNumber: docNum,
          paymentMode: 'DEPOSIT',
          depositVnd: depositPaid,
          quote,
          issuedAt: nowIso,
        },
      },
    };
    state.assessments[assessmentId] = assessment;

    const studentId = allocateSimId(state);
    const isFeedbackCase = personaId === 'TEACHER_FEEDBACK_CASE';
    const leadName = isFeedbackCase ? 'Thảo Vy (Chờ bổ sung bàn giao)' : 'Minh Anh (Combo Cọc & Còn Nợ)';

    const lead: AcademyLead = {
      id: leadId,
      name: leadName,
      phone: isFeedbackCase ? '0912333444' : '0988777666',
      phoneNormalized: isFeedbackCase ? '0912333444' : '0988777666',
      email: null,
      source: 'Hồ sơ mẫu Sandbox',
      sourceSystem: 'SIMULATION',
      sourceDetail: isFeedbackCase ? 'Case GV phản hồi thiếu thông tin' : 'Case Combo đóng cọc',
      pancakeId: null,
      facebookPsid: null,
      pageId: null,
      facebookChatLink: null,
      avatarUrl: null,
      status: 'WON',
      course: describeCourses(quote),
      goal: 'Thành thạo nối mi chuyên nghiệp',
      flightDate: null,
      scheduledAt: null,
      revenueVnd: depositPaid,
      isHot: false,
      hotMarkedAt: null,
      lastContactAt: nowIso,
      owner: actorRef,
      legacyOwnerEmail: null,
      note: isFeedbackCase ? 'Chưa chốt rõ ngày nhập học với học viên.' : 'Đã đóng cọc, còn nợ học phí.',
      nextFollowUp: null,
      pendingFollowUpCount: 0,
      confirmedPaidVnd: depositPaid,
      latestAssessmentId: assessmentId,
      latestAssessmentTotalVnd: quote.finalPriceVnd,
      latestAssessmentScoreSummary: `Mắt ${scores.eyeScore} · Tay ${scores.handScore} · ${scores.strands5Min} sợi/5p`,
      latestAssessmentCourses: quote.courses.map((c) => ({
        courseId: c.courseId,
        courseName: c.name,
        instructorId: chosenInst?.id ?? null,
        lessonCount: c.lessonCount,
        lashModelCount: c.lashModelCount,
      })),
      studentId,
      studentStatus: 'PENDING_TEACHER',
      canHandoverToInstructor: false,
      canHandoverMoreCourses: true,
      isSimulationDraft: true,
      isSimulationModified: true,
      simulationAttemptCount: 0,
      simulationFastForwardUnlocked: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    state.customLeads[leadId] = lead;

    const coursesItems = quote.courses.map((c, idx) => ({
      id: allocateSimId(state),
      studentId,
      courseId: c.courseId,
      courseName: c.name,
      instructorId: chosenInst?.id ?? null,
      instructorName: chosenInst?.displayName ?? null,
      status: 'PENDING_TEACHER' as const,
      lessonsDone: 0,
      lessonsTotal: Math.max(1, c.lessonCount || 8),
      modelsDone: 0,
      modelsTotal: Math.max(1, c.lashModelCount || 4),
      expectedStartDate: nowIso,
      kitPackageNote: 'Đủ cốp tiêu chuẩn',
      handoverNote: lead.note,
      sourceAssessmentId: assessmentId,
      handedOverAt: nowIso,
      handedOverBy: actorRef,
      confirmedAt: null,
      confirmedBy: null,
      sortOrder: idx,
    }));

    const student: AcademyStudentDetail = {
      id: studentId,
      leadId,
      name: leadName,
      phone: lead.phone,
      avatarUrl: null,
      flightDate: null,
      sourceName: lead.source,
      sourceDetail: lead.sourceDetail ?? null,
      leadSource: null,
      leadCategory: null,
      status: 'PENDING_TEACHER',
      expectedStartDate: nowIso,
      handedOverAt: nowIso,
      handedOverBy: actorRef,
      confirmedAt: null,
      confirmedBy: null,
      handoverNote: lead.note,
      kitPackageNote: 'Đủ cốp tiêu chuẩn',
      talentScoreSummary: lead.latestAssessmentScoreSummary ?? null,
      teacherFeedback: isFeedbackCase ? 'Thiếu xác nhận ngày nhập học chính xác & gói mẫu thực hành.' : null,
      tuitionTotalVnd: quote.finalPriceVnd,
      tuitionPaidVnd: depositPaid,
      tuitionDebtVnd: remainingVnd,
      sourceAssessmentId: assessmentId,
      courses: coursesItems,
      totalLessonsDone: 0,
      totalLessonsTotal: coursesItems.reduce((s, c) => s + c.lessonsTotal, 0),
      totalModelsDone: 0,
      totalModelsTotal: coursesItems.reduce((s, c) => s + c.modelsTotal, 0),
      isSimulationDraft: true,
      isSimulationModified: true,
      simulationAttemptCount: 0,
      simulationFastForwardUnlocked: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      logs: [
        {
          id: allocateSimId(state),
          studentId,
          studentCourseId: null,
          courseName: null,
          logType: isFeedbackCase ? 'FEEDBACK' : 'HANDOVER',
          content: isFeedbackCase
            ? '[Hồ sơ mẫu] Giáo viên phản hồi yêu cầu Sales bổ sung ngày nhập học & gói mẫu.'
            : `[Hồ sơ mẫu] Đã bàn giao Combo (${describeCourses(quote)}), đã thu cọc ${depositPaid.toLocaleString('vi-VN')}đ.`,
          author: actorRef,
          createdAt: nowIso,
        },
      ],
    };
    state.students[studentId] = student;

    await store.saveWorkspace(ctx.targetStaffId, state);
    return {
      success: true,
      personaId,
      leadId,
      studentId,
      recommendedRoute: 'students',
      message: isFeedbackCase
        ? 'Đã nạp hồ sơ mẫu "Case GV phản hồi" vào Sandbox.'
        : 'Đã nạp hồ sơ mẫu "Combo đóng cọc còn nợ học phí" vào Sandbox.',
    };
  });
}
