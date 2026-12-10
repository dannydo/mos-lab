import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { AcademySalesError } from './sales/academy-sales-helpers.js';
import { updateAcademyLead } from './sales/academy-leads.service.js';
import {
  assertValidAcademyTalentCourseSelection,
  buildAcademyTalentQuote,
  normalizeSpecialDiscountInput,
  type SnapshotBase,
} from './talent-assessment/talent-assessment-quote-and-validators.js';
import type { AcademySimContext } from './simulation/aca-sim-context.service.js';
import { createSimLead, updateSimLead } from './simulation/aca-sim-leads.service.js';
import { createMemorySimStore } from './simulation/aca-sim-store.service.js';
import { createSimTalentAssessment, printSimTalentInvoice } from './simulation/aca-sim-talent.service.js';
import { getSimTalentPaymentTrace, recordSimTalentPayment } from './simulation/aca-sim-talent-payments.service.js';

const ZERO_SCORES = {
  eyeScore: 0,
  handScore: 0,
  strands5Min: 0,
  errorSkin: 0,
  errorRoot: 0,
  errorStickies: 0,
  errorDirection: 0,
};

const BASIC_COURSE: SnapshotBase = {
  courseId: 11,
  code: 'combo_pro',
  name: 'Khóa Combo Chuyên Nghiệp',
  nameEn: 'Professional Combo',
  listPriceVnd: 20_000_000,
  promoPriceVnd: 15_000_000,
  kitName: 'Cốp Wings',
  kitPriceVnd: 2_000_000,
  samplePriceVnd: 1_000_000,
  lessonCount: 10,
  lashModelCount: 5,
};

function makeSimContext(overrides: Partial<AcademySimContext> = {}): AcademySimContext {
  return {
    actor: { id: 50, role: 'admin', displayName: 'Admin Danny', academyAccess: true, academyCrudAccess: true },
    targetActor: { id: 50, role: 'admin', displayName: 'Admin Danny', academyAccess: true, academyCrudAccess: true },
    actorStaffId: 50,
    actorStaffName: 'Admin Danny',
    targetStaffId: 50,
    targetStaffName: 'Admin Danny',
    isReadOnlyMentorView: false,
    canInspectOthers: true,
    canSwitchRolePlay: true,
    lockedToInstructor: false,
    effectiveRolePlay: 'AUTO',
    effectiveInstructorId: null,
    ...overrides,
  };
}

function makeSimFastify(courses = [BASIC_COURSE]): FastifyInstance {
  const mappedCourses = courses.map((c) => ({
    id: c.courseId,
    code: c.code,
    name: c.name,
    nameEn: c.nameEn,
    tag: 'COMBO',
    description: null,
    market: 'DOMESTIC',
    coverImageUrl: null,
    listPriceVnd: c.listPriceVnd,
    promoPriceVnd: c.promoPriceVnd,
    teacherBonusVnd: 1_000_000,
    kitName: c.kitName,
    kitUrl: null,
    kitPriceVnd: c.kitPriceVnd,
    samplePriceVnd: c.samplePriceVnd,
    lessonCount: c.lessonCount,
    lashModelCount: c.lashModelCount,
    syllabus: '[]',
    syllabusHtml: null,
    sortOrder: 1,
    isActive: true,
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  }));
  const instructors = [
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
      code: 'master_linh',
      staffId: 207,
      displayName: 'Master Linh',
      description: 'Giảng viên chính',
      avatarUrl: null,
      surchargePercent: 10,
      isActive: true,
      sortOrder: 1,
      staff: null,
    },
  ];
  return {
    prisma: {
      crm: {
        crmAcademyCourse: {
          findMany: async ({ where }: { where?: { id?: { in?: number[] } } }) => {
            const ids = where?.id?.in;
            return ids ? mappedCourses.filter((c) => ids.includes(c.id)) : mappedCourses;
          },
          findUnique: async ({ where }: { where: { id: number } }) =>
            mappedCourses.find((c) => c.id === where.id) ?? null,
        },
        crmAcademyInstructor: {
          findMany: async () => instructors,
          findFirst: async () => instructors[0],
        },
        crmConfig: {
          findUnique: async () => null,
        },
      },
    },
  } as unknown as FastifyInstance;
}

test('Direct Enrollment quote calculates 0% Tố Chất scholarship + add-ons + instructor surcharge', () => {
  const quote = buildAcademyTalentQuote(
    ZERO_SCORES,
    new Date('2026-12-10T16:59:59Z'),
    [BASIC_COURSE],
    new Date('2026-12-10T08:00:00Z'),
    {
      enrollmentKind: 'DIRECT',
      paymentMode: 'DEPOSIT',
      depositVnd: 2_000_000,
      selectedSampleCourseIds: [11],
      selectedKitCourseIds: [11],
      instructorSelections: {
        11: {
          id: 7,
          code: 'master_linh',
          staffId: 207,
          displayName: 'Master Linh',
          description: null,
          avatarUrl: null,
          surchargePercent: 10,
          isActive: true,
          sortOrder: 1,
        },
      },
    }
  );

  assert.equal(quote.enrollmentKind, 'DIRECT');
  assert.equal(quote.effectiveScholarshipPercent, 0);
  assert.equal(quote.courseFinalPriceVnd, 15_000_000);
  assert.equal(quote.sampleFinalPriceVnd, 1_000_000);
  assert.equal(quote.kitFinalPriceVnd, 2_000_000);
  assert.equal(quote.teacherSurchargeVnd, 1_500_000);
  assert.equal(quote.finalPriceVnd, 19_500_000);
  assert.equal(quote.dueNowVnd, 2_000_000);
});

test('Khóa Bướm remains blocked on direct enrollment without Thiên Thần Bóng Tối score', () => {
  const buomCourse: SnapshotBase = {
    ...BASIC_COURSE,
    courseId: 99,
    code: 'khoa_buom',
    name: 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings',
  };
  assert.throws(
    () => assertValidAcademyTalentCourseSelection(ZERO_SCORES, [buomCourse], {}),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 400
  );
});

test('Special discount validates Admin permission, required reason, and computes PERCENT & VND reductions', () => {
  const approver = { id: 1, displayName: 'Admin Danny', email: 'danny@wings.vn' };
  assert.throws(
    () => normalizeSpecialDiscountInput({ mode: 'PERCENT', value: 10, reason: 'Sales test' }, false, approver),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );
  assert.throws(
    () => normalizeSpecialDiscountInput({ mode: 'VND', value: 500_000, reason: '   ' }, true, approver),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 400
  );

  const normalizedPct = normalizeSpecialDiscountInput(
    { mode: 'PERCENT', value: 10, reason: 'Học viên chuyển thẳng' },
    true,
    approver
  );
  const quotePct = buildAcademyTalentQuote(
    ZERO_SCORES,
    new Date('2026-12-10T16:59:59Z'),
    [BASIC_COURSE],
    new Date('2026-12-10T08:00:00Z'),
    {
      enrollmentKind: 'DIRECT',
      specialDiscountInput: normalizedPct,
      paymentMode: 'FULL',
    }
  );
  assert.equal(quotePct.specialDiscountVnd, 1_500_000);
  assert.equal(quotePct.finalPriceVnd, 13_500_000);
  assert.equal(quotePct.specialDiscount?.reason, 'Học viên chuyển thẳng');

  const normalizedVnd = normalizeSpecialDiscountInput(
    { mode: 'VND', value: 2_000_000, reason: 'Ưu đãi đồng hành' },
    true,
    approver
  );
  const quoteVnd = buildAcademyTalentQuote(
    ZERO_SCORES,
    new Date('2026-12-10T16:59:59Z'),
    [BASIC_COURSE],
    new Date('2026-12-10T08:00:00Z'),
    {
      enrollmentKind: 'DIRECT',
      specialDiscountInput: normalizedVnd,
      paymentMode: 'FULL',
    }
  );
  assert.equal(quoteVnd.specialDiscountVnd, 2_000_000);
  assert.equal(quoteVnd.finalPriceVnd, 13_000_000);
});

test('Manual revenueVnd updates are rejected with 403 in Live and Simulation Lead updates', async () => {
  const leadRow = {
    id: 201,
    name: 'Lead Test',
    status: 'WARM',
    revenueVnd: 0,
    ownerStaffId: 50,
    isHot: false,
    scheduledAt: null,
    source: 'Facebook',
    sourceDetail: null,
    course: null,
    goal: null,
    note: null,
  };
  const liveFastify = {
    prisma: {
      crm: {
        crmAcademyLead: {
          findFirst: async () => leadRow,
          findUnique: async () => leadRow,
        },
      },
    },
  } as unknown as FastifyInstance;

  await assert.rejects(
    () =>
      updateAcademyLead(liveFastify, { id: 1, role: 'admin', academyAccess: true, academyCrudAccess: true }, 201, {
        revenueVnd: 5_000_000,
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  const store = createMemorySimStore();
  const simCtx = makeSimContext();
  const simFastify = makeSimFastify();
  const created = await createSimLead(simFastify, simCtx, { name: 'Lead Sandbox', phone: '0908887776' }, store);

  await assert.rejects(
    () => updateSimLead(simFastify, simCtx, created.id, { revenueVnd: 3_000_000 }, store),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );
});

test('ACA Simulation runs Direct Enrollment end-to-end and enforces SALES role-play guard', async () => {
  const store = createMemorySimStore();
  const simFastify = makeSimFastify();
  const adminCtx = makeSimContext({ effectiveRolePlay: 'AUTO' });
  const salesCtx = makeSimContext({ effectiveRolePlay: 'SALES' });

  const lead = await createSimLead(simFastify, adminCtx, { name: 'Học viên Đóng Thẳng', phone: '0912345678' }, store);

  // Role-play SALES cannot apply specialDiscount
  await assert.rejects(
    () =>
      createSimTalentAssessment(
        simFastify,
        salesCtx,
        lead.id,
        {
          enrollmentKind: 'DIRECT',
          selectedCourseIds: [11],
          paymentMode: 'DEPOSIT',
          depositVnd: 2_000_000,
          specialDiscount: { mode: 'VND', value: 1_000_000, reason: 'Sales thử nhập' },
        },
        store
      ),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  // Admin creates DIRECT enrollment with special discount
  const created = await createSimTalentAssessment(
    simFastify,
    adminCtx,
    lead.id,
    {
      enrollmentKind: 'DIRECT',
      selectedCourseIds: [11],
      paymentMode: 'DEPOSIT',
      depositVnd: 2_000_000,
      specialDiscount: { mode: 'VND', value: 1_000_000, reason: 'Ưu đãi học viên chuyển thẳng' },
    },
    store
  );
  assert.equal(created.data.quote.enrollmentKind, 'DIRECT');
  assert.equal(created.data.quote.finalPriceVnd, 14_000_000);
  // Creating DIRECT assessment does not force lead status to TESTED
  const wsAfterCreate = await store.getWorkspace(adminCtx.targetStaffId);
  assert.equal(wsAfterCreate?.customLeads[lead.id]?.status, 'NEW');

  const printed = await printSimTalentInvoice(simFastify, adminCtx, created.data.id, store);
  assert.equal(printed.data.status, 'PRINTED');

  // Role-play SALES cannot confirm payment
  await assert.rejects(
    () =>
      recordSimTalentPayment(
        simFastify,
        salesCtx,
        printed.data.id,
        { amountVnd: 2_000_000, method: 'BANK_TRANSFER' },
        store
      ),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  // Admin confirms payment -> WON + revenueVnd synced + PaymentTrace flag SPECIAL_DISCOUNT
  const paid = await recordSimTalentPayment(
    simFastify,
    adminCtx,
    printed.data.id,
    { amountVnd: 2_000_000, method: 'CASH', reference: 'PT-001' },
    store
  );
  assert.equal(paid.data.payment.status, 'DEPOSIT_RECEIVED');
  const wsAfterPay = await store.getWorkspace(adminCtx.targetStaffId);
  assert.equal(wsAfterPay?.customLeads[lead.id]?.status, 'WON');
  assert.equal(wsAfterPay?.customLeads[lead.id]?.revenueVnd, 2_000_000);

  const trace = await getSimTalentPaymentTrace(simFastify, adminCtx, paid.data.id, store);
  assert.ok(trace.data.reviewFlags.some((flag) => flag.code === 'SPECIAL_DISCOUNT'));
});
