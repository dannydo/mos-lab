import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { AcademySalesError } from './sales/academy-sales-helpers.js';
import type { AcademySimContext } from './simulation/aca-sim-context.service.js';
import { createMemorySimStore } from './simulation/aca-sim-store.service.js';
import { createSimLead, listSimLeads } from './simulation/aca-sim-leads.service.js';
import { createSimTalentAssessment, printSimTalentInvoice } from './simulation/aca-sim-talent.service.js';
import {
  listSimTalentPaymentManagement,
  recordSimTalentPayment,
} from './simulation/aca-sim-talent-payments.service.js';
import {
  confirmSimStudentHandover,
  handoverSimLeadToStudent,
  sendSimStudentFeedback,
  updateSimStudent,
  updateSimStudentCourse,
} from './simulation/aca-sim-students.service.js';
import {
  executeAcademySimAction,
  listSimLeadAttempts,
  seedSimPresetPersona,
} from './simulation/aca-sim-actions.service.js';

function liveWriteTrap(tableName: string) {
  const fail = () => {
    assert.fail(`Live Academy DB write attempted on ${tableName} during Simulation Mode!`);
  };
  return { create: fail, update: fail, updateMany: fail, delete: fail, deleteMany: fail, upsert: fail };
}

function makeMockFastify() {
  const sampleCourses = [
    {
      id: 11,
      code: 'combo_pro',
      name: 'Khóa Combo Chuyên Nghiệp',
      nameEn: 'Professional Combo',
      tag: 'COMBO',
      description: 'Đào tạo trọn gói',
      market: 'DOMESTIC',
      coverImageUrl: null,
      listPriceVnd: 20_000_000,
      promoPriceVnd: 15_000_000,
      teacherBonusVnd: 1_200_000,
      kitName: 'Cốp Wings',
      kitUrl: null,
      kitPriceVnd: 2_000_000,
      samplePriceVnd: 1_000_000,
      lessonCount: 10,
      lashModelCount: 5,
      syllabus: '[]',
      syllabusHtml: null,
      sortOrder: 1,
      isActive: true,
      updatedAt: new Date('2026-12-01T00:00:00Z'),
    },
  ];
  const sampleInstructors = [
    {
      id: 1,
      code: 'auto',
      staffId: null,
      displayName: 'Tự động phân bổ giảng viên',
      description: 'Phân bổ ngẫu nhiên',
      avatarUrl: null,
      surchargePercent: 0,
      isActive: true,
      sortOrder: 0,
      staff: null,
    },
    {
      id: 7,
      code: 'co_linh',
      staffId: 207,
      displayName: 'Cô Linh Master',
      description: 'Giảng viên chính',
      avatarUrl: null,
      surchargePercent: 0,
      isActive: true,
      sortOrder: 1,
      staff: null,
    },
  ];
  const sampleLiveLead = {
    id: 101,
    name: 'Khách Live Của Sales',
    phone: '0901112233',
    phoneNormalized: '0901112233',
    email: null,
    source: 'Facebook',
    sourceSystem: 'PANCAKE',
    sourceId: null,
    sourceDetail: null,
    categoryId: null,
    pancakeId: null,
    facebookPsid: null,
    pageId: null,
    facebookChatLink: null,
    avatarUrl: null,
    status: 'NEW',
    course: 'Khóa Combo Chuyên Nghiệp',
    goal: null,
    flightDate: null,
    scheduledAt: null,
    revenueVnd: 0,
    isHot: false,
    hotMarkedAt: null,
    lastContactAt: null,
    ownerStaffId: 50,
    owner: { id: 50, displayName: 'Sales Thảo', email: null },
    legacyOwnerEmail: null,
    note: null,
    leadSource: null,
    leadCategory: null,
    student: null,
    talentAssessments: [],
    followUps: [],
    _count: { followUps: 0 },
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  };

  const fastify = {
    prisma: {
      crm: {
        crmAcademyCourse: {
          ...liveWriteTrap('crmAcademyCourse'),
          findMany: async () => sampleCourses,
          findUnique: async ({ where }: { where: { id: number } }) =>
            sampleCourses.find((c) => c.id === where.id) ?? null,
        },
        crmAcademyInstructor: {
          ...liveWriteTrap('crmAcademyInstructor'),
          findMany: async () => sampleInstructors,
          findFirst: async () => sampleInstructors[0],
          findUnique: async ({ where }: { where: { id: number } }) =>
            sampleInstructors.find((i) => i.id === where.id) ?? null,
        },
        crmAcademyTalentPolicyAudit: {
          ...liveWriteTrap('crmAcademyTalentPolicyAudit'),
          findFirst: async () => null,
        },
        crmAcademyLead: {
          ...liveWriteTrap('crmAcademyLead'),
          findMany: async () => [sampleLiveLead],
          findFirst: async ({ where }: { where: Record<string, unknown> }) => {
            const str = JSON.stringify(where);
            return str.includes('101') ? sampleLiveLead : null;
          },
        },
        crmAcademyLeadSource: { ...liveWriteTrap('crmAcademyLeadSource'), findUnique: async () => null },
        crmAcademyLeadCategory: { ...liveWriteTrap('crmAcademyLeadCategory'), findUnique: async () => null },
        crmAcademyFollowUpTask: {
          ...liveWriteTrap('crmAcademyFollowUpTask'),
          findMany: async () => [],
        },
        crmAcademyTalentAssessment: {
          ...liveWriteTrap('crmAcademyTalentAssessment'),
          findMany: async () => [],
          findUnique: async () => null,
        },
        crmAcademyTalentPayment: liveWriteTrap('crmAcademyTalentPayment'),
        crmAcademyStudent: {
          ...liveWriteTrap('crmAcademyStudent'),
          findMany: async () => [],
          findUnique: async () => null,
        },
        crmAcademyStudentCourse: liveWriteTrap('crmAcademyStudentCourse'),
        crmAcademyStudentLog: liveWriteTrap('crmAcademyStudentLog'),
        crmTeamMember: { findMany: async () => [] },
        crmStaff: { findMany: async () => [] },
        crmConfig: { findUnique: async () => null },
      },
    },
  };
  return fastify as unknown as FastifyInstance;
}

function makeSalesCtx(staffId = 50): AcademySimContext {
  return {
    actor: {
      id: staffId,
      role: 'telesales',
      displayName: 'Sales Thảo',
      academyAccess: true,
      academyCrudAccess: true,
      academyFullAccess: true,
    },
    targetActor: {
      id: staffId,
      role: 'telesales',
      displayName: 'Sales Thảo',
      academyAccess: true,
      academyCrudAccess: true,
      academyFullAccess: true,
    },
    actorStaffId: staffId,
    actorStaffName: 'Sales Thảo',
    targetStaffId: staffId,
    targetStaffName: 'Sales Thảo',
    isReadOnlyMentorView: false,
    canInspectOthers: false,
    canSwitchRolePlay: true,
    lockedToInstructor: false,
    effectiveRolePlay: 'AUTO',
    effectiveInstructorId: null,
  };
}

test('Full ACA Simulation SOP flow writes 0 rows to Live DB, gates Graduation & PA #1 Fast-Forward, then unlocks PA #2+', async () => {
  const fastify = makeMockFastify();
  const store = createMemorySimStore();
  const ctx = makeSalesCtx(50);

  // 1. Create Sandbox draft Lead
  const draftLead = await createSimLead(fastify, ctx, { name: 'Học viên Nháp A', phone: '0908123456' }, store);
  assert.ok(draftLead.id >= 900_000_000);
  assert.equal(draftLead.isSimulationDraft, true);

  // 2. Fast-forward MUST fail on PA #1 before SOP completion
  await assert.rejects(
    () => executeAcademySimAction(fastify, ctx, { action: 'SIM_FAST_FORWARD', leadId: draftLead.id }, store),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 400
  );

  // 3. Score Tố Chất + Print Invoice + Record partial Deposit as non-admin telesales!
  const assessRes = await createSimTalentAssessment(
    fastify,
    ctx,
    draftLead.id,
    {
      eyeScore: 3,
      handScore: 3,
      strands5Min: 12,
      selectedCourseIds: [11],
      paymentMode: 'DEPOSIT',
      depositVnd: 2_000_000,
    },
    store
  );
  const assessmentId = assessRes.data.id;
  await printSimTalentInvoice(fastify, ctx, assessmentId, store);

  const depositRes = await recordSimTalentPayment(
    fastify,
    ctx,
    assessmentId,
    { amountVnd: 2_000_000, method: 'BANK_TRANSFER' },
    store
  );
  assert.equal(depositRes.data.payment.status, 'DEPOSIT_RECEIVED');
  assert.ok(depositRes.data.payment.remainingVnd > 0);

  // Payment Management screen sees the sandbox invoice & remaining debt
  const payList = await listSimTalentPaymentManagement(
    fastify,
    ctx,
    { page: 1, limit: 20, status: 'FOLLOW_UP' },
    store
  );
  assert.equal(payList.data.length, 1);
  assert.equal(payList.data[0].assessmentId, assessmentId);

  // 4. Handover to Instructor
  const student = await handoverSimLeadToStudent(
    fastify,
    ctx,
    draftLead.id,
    {
      courses: [
        { courseId: 11, courseName: 'Khóa Combo Chuyên Nghiệp', instructorId: 7, lessonsTotal: 10, modelsTotal: 5 },
      ],
    },
    store
  );
  assert.equal(student.status, 'PENDING_TEACHER');
  assert.ok(student.tuitionDebtVnd > 0);

  // 5. Hard Graduation Gate blocks GRADUATED while PENDING_TEACHER / incomplete / in debt
  await assert.rejects(
    () => updateSimStudent(fastify, ctx, student.id, { status: 'GRADUATED' }, store),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 409
  );

  // 6. Role-play Teacher confirms handover & sends feedback
  await confirmSimStudentHandover(fastify, ctx, student.id, { nextStatus: 'ACTIVE' }, store);
  const withFeedback = await sendSimStudentFeedback(
    fastify,
    ctx,
    student.id,
    { feedback: 'Cần xác nhận lịch thi mẫu.' },
    store
  );
  assert.equal(withFeedback.teacherFeedback, 'Cần xác nhận lịch thi mẫu.');

  // Complete all lessons & models, still blocked because debt > 0
  await updateSimStudentCourse(
    fastify,
    ctx,
    student.id,
    student.courses[0].id,
    { lessonsDone: 10, modelsDone: 5 },
    store
  );
  await assert.rejects(
    () => updateSimStudent(fastify, ctx, student.id, { status: 'GRADUATED' }, store),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 409 && err.message.includes('công nợ')
  );

  // 7. Collect remaining tuition via Payment Management -> debt becomes 0đ -> GRADUATED succeeds & snapshots PA #1!
  await recordSimTalentPayment(
    fastify,
    ctx,
    assessmentId,
    { amountVnd: depositRes.data.payment.remainingVnd, method: 'CASH' },
    store
  );
  const graduated = await updateSimStudent(fastify, ctx, student.id, { status: 'GRADUATED' }, store);
  assert.equal(graduated.status, 'GRADUATED');
  assert.equal(graduated.tuitionDebtVnd, 0);

  const attempts = await listSimLeadAttempts(fastify, ctx, draftLead.id, store);
  assert.equal(attempts.data.length, 1);
  assert.equal(attempts.data[0].sourceAction, 'GRADUATED');
  assert.equal(attempts.data[0].estimatedTeacherBonusVnd, 1_200_000);

  // 8. Revert to Talent & Fast-Forward now UNLOCKED for PA #2+!
  const revertRes = await executeAcademySimAction(
    fastify,
    ctx,
    { action: 'SIM_REVERT_TO_TALENT', leadId: draftLead.id },
    store
  );
  assert.equal(revertRes.data?.simulationFastForwardUnlocked, true);

  const ffRes = await executeAcademySimAction(
    fastify,
    ctx,
    { action: 'SIM_FAST_FORWARD', leadId: draftLead.id, fastForwardTarget: 'READY_FOR_GRADUATION' },
    store
  );
  assert.equal(ffRes.success, true);
  assert.equal(ffRes.data?.nextRoute, 'students');

  // 9. Multi-stage revert to PENDING_TEACHER and Reset entity
  const revertPendingRes = await executeAcademySimAction(
    fastify,
    ctx,
    { action: 'SIM_REVERT_TO_PENDING_TEACHER', leadId: draftLead.id, studentId: ffRes.data?.studentId },
    store
  );
  assert.equal(revertPendingRes.success, true);
  assert.equal(revertPendingRes.data?.nextRoute, 'students');

  const resetRes = await executeAcademySimAction(
    fastify,
    ctx,
    { action: 'SIM_RESET_ENTITY', leadId: draftLead.id },
    store
  );
  assert.equal(resetRes.success, true);
  assert.equal(resetRes.data?.nextRoute, 'lead-manager');
});

test('Seeds all 3 classic personas, enforces Read-Only Supervisor grading & Pure Instructor isolation', async () => {
  const fastify = makeMockFastify();
  const store = createMemorySimStore();
  const salesCtx = makeSalesCtx(50);

  const p1 = await seedSimPresetPersona(fastify, salesCtx, 'OVERSEAS_URGENT', store);
  const p2 = await seedSimPresetPersona(fastify, salesCtx, 'COMBO_DEPOSIT_HANDOVER', store);
  const p3 = await seedSimPresetPersona(fastify, salesCtx, 'TEACHER_FEEDBACK_CASE', store);

  assert.equal(p1.recommendedRoute, 'lead-manager');
  assert.equal(p2.recommendedRoute, 'students');
  assert.equal(p3.recommendedRoute, 'students');

  // Save PA #1 on p2 so Supervisor can grade it
  await executeAcademySimAction(fastify, salesCtx, { action: 'SIM_SAVE_ATTEMPT', leadId: p2.leadId }, store);
  const attemptsBefore = await listSimLeadAttempts(fastify, salesCtx, p2.leadId, store);
  assert.equal(attemptsBefore.data.length, 1);

  // Supervisor inspecting Sales 50 (Read-Only Mentor View)
  const supervisorCtx: AcademySimContext = {
    actor: {
      id: 1,
      role: 'admin',
      displayName: 'Quản lý Hùng',
      academyAccess: true,
      academyCrudAccess: true,
      academyFullAccess: true,
    },
    targetActor: salesCtx.targetActor,
    actorStaffId: 1,
    actorStaffName: 'Quản lý Hùng',
    targetStaffId: 50,
    targetStaffName: 'Sales Thảo',
    isReadOnlyMentorView: true,
    canInspectOthers: true,
    canSwitchRolePlay: true,
    lockedToInstructor: false,
    effectiveRolePlay: 'AUTO',
    effectiveInstructorId: null,
  };

  // Data mutations blocked with 403
  await assert.rejects(
    () => createSimLead(fastify, supervisorCtx, { name: 'Không được sửa' }, store),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  // Mentor review grading allowed
  const reviewRes = await executeAcademySimAction(
    fastify,
    supervisorCtx,
    {
      action: 'SIM_REVIEW_ATTEMPT',
      leadId: p2.leadId,
      attemptId: attemptsBefore.data[0].attemptId,
      mentorReviewNote: 'Tư vấn gói Combo tốt, nhớ chốt lịch học sớm.',
    },
    store
  );
  assert.equal(reviewRes.data?.attempts?.[0].mentorReviewNote, 'Tư vấn gói Combo tốt, nhớ chốt lịch học sớm.');

  // Pure Instructor isolation: cannot see Sales' real leads (id 101)
  const instructorCtx: AcademySimContext = {
    actor: {
      id: 207,
      role: 'cv',
      displayName: 'Cô Linh',
      academyAccess: true,
      academyCrudAccess: true,
      academyFullAccess: false,
      instructorId: 7,
    },
    targetActor: {
      id: 207,
      role: 'cv',
      displayName: 'Cô Linh',
      academyAccess: true,
      academyCrudAccess: true,
      academyFullAccess: false,
      instructorId: 7,
    },
    actorStaffId: 207,
    actorStaffName: 'Cô Linh',
    targetStaffId: 207,
    targetStaffName: 'Cô Linh',
    isReadOnlyMentorView: false,
    canInspectOthers: false,
    canSwitchRolePlay: false,
    lockedToInstructor: true,
    effectiveRolePlay: 'INSTRUCTOR',
    effectiveInstructorId: 7,
  };
  const instructorLeads = await listSimLeads(fastify, instructorCtx, { page: 1, limit: 20 }, store);
  assert.equal(
    instructorLeads.data.some((l) => l.id === 101),
    false
  );
});
