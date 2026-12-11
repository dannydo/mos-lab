import assert from 'node:assert/strict';
import test from 'node:test';
import { AcademySalesError } from './academy-sales.service.js';
import {
  addAcademyStudentCourse,
  deleteAcademyStudentCourse,
  updateAcademyStudent,
  updateAcademyStudentCourse,
} from './sales/academy-students.service.js';

const adminActor = { id: 1, role: 'admin', displayName: 'Admin' };
const managerActor = {
  id: 2,
  role: 'manager',
  displayName: 'Quản lý Academy',
  academyAccess: true,
  academyCrudAccess: true,
};
const telesalesActor = {
  id: 14,
  role: 'telesales',
  displayName: 'Sales Academy',
  academyAccess: true,
  academyCrudAccess: true,
};

function makeAssessmentRow(overrides: Record<string, unknown> = {}) {
  const quote = {
    finalPriceVnd: 29900000,
    effectiveScholarshipPercent: 0,
    courses: [
      {
        courseId: 10,
        code: 'COMBO4',
        name: 'Combo 4 Khóa Nối Mi Bóng Tối Chuyên Nghiệp',
        nameEn: null,
        listPriceVnd: 29900000,
        promoPriceVnd: 29900000,
        kitName: null,
        kitPriceVnd: 0,
        samplePriceVnd: 0,
        lessonCount: 30,
        lashModelCount: 29,
        scholarshipPercent: 0,
        scholarshipVnd: 0,
        finalPriceVnd: 29900000,
        instructor: {
          id: 0,
          code: 'auto',
          staffId: null,
          displayName: 'Tự động',
          description: null,
          surchargePercent: 0,
        },
        instructorSurchargeVnd: 0,
      },
    ],
  };
  return {
    id: 88,
    leadId: 101,
    status: 'DEPOSIT_RECEIVED',
    paymentMode: 'DEPOSIT',
    depositVnd: 5000000,
    invoiceNumber: 'WA-20261209-000088',
    invoiceRevision: 1,
    selectedCourseIds: JSON.stringify([10]),
    quoteSnapshotJson: JSON.stringify(quote),
    invoiceSnapshotJson: JSON.stringify({
      documentNumber: 'WA-20261209-000088',
      paymentMode: 'DEPOSIT',
      depositVnd: 5000000,
      quote,
      issuedAt: '2026-12-09T05:10:00.000Z',
    }),
    payments: [{ amountVnd: 5000000 }],
    ...overrides,
  };
}

function makeStudentRow(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-09T05:10:00Z');
  const assessment = makeAssessmentRow();
  return {
    id: 501,
    leadId: 101,
    status: 'GRADUATED',
    expectedStartDate: new Date('2026-10-28T00:00:00+07:00'),
    handedOverAt: now,
    handedOverBy: { id: 1, displayName: 'Đào Trần Vũ Vy', email: null },
    confirmedAt: now,
    confirmedBy: { id: 1, displayName: 'Admin', email: null },
    handoverNote: null,
    kitPackageNote: null,
    talentScoreSummary: 'Đạt chuẩn',
    teacherFeedback: null,
    tuitionTotalVnd: 29900000,
    tuitionPaidVnd: 5000000,
    sourceAssessmentId: 88,
    createdAt: now,
    updatedAt: now,
    lead: {
      id: 101,
      name: 'Ngọc Như Ý',
      phone: '0977660046',
      avatarUrl: null,
      flightDate: null,
      source: 'Referral',
      sourceDetail: null,
      revenueVnd: 5000000,
      leadSource: null,
      leadCategory: null,
      talentAssessments: [assessment],
    },
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Combo 4 Khóa Nối Mi Bóng Tối Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Giảng viên Giang Trần' },
        status: 'GRADUATED',
        lessonsDone: 10,
        lessonsTotal: 30,
        modelsDone: 0,
        modelsTotal: 29,
        expectedStartDate: null,
        kitPackageNote: null,
        handoverNote: null,
        sourceAssessmentId: 88,
        handedOverAt: now,
        handedOverBy: { id: 1, displayName: 'Admin', email: null },
        confirmedAt: now,
        confirmedBy: { id: 1, displayName: 'Admin', email: null },
        sortOrder: 0,
      },
    ],
    logs: [],
    ...overrides,
  };
}

function buildMockHarness(initialStudent: Record<string, unknown>, initialAssessments: Array<Record<string, unknown>>) {
  const assessments = initialAssessments.map((a) => ({ ...a }));
  const studentState: Record<string, unknown> = {
    ...initialStudent,
    lead: {
      ...(initialStudent.lead as Record<string, unknown>),
      talentAssessments: assessments,
    },
  };
  const assessmentUpdates: Array<{ id: number; data: Record<string, unknown> }> = [];
  const studentUpdates: Array<Record<string, unknown>> = [];
  const studentLogs: Array<Record<string, unknown>> = [];
  const leadActivities: Array<Record<string, unknown>> = [];
  const leadUpdates: Array<Record<string, unknown>> = [];
  const courseUpdates: Array<Record<string, unknown>> = [];
  const courseCreates: Array<Record<string, unknown>> = [];
  const courseDeletes: number[] = [];

  const catalogCourses = [
    {
      id: 10,
      code: 'COMBO4',
      name: 'Combo 4 Khóa Nối Mi Bóng Tối Chuyên Nghiệp',
      nameEn: null,
      listPriceVnd: 29900000,
      promoPriceVnd: 29900000,
      kitName: null,
      kitPriceVnd: 0,
      samplePriceVnd: 0,
      lessonCount: 30,
      lashModelCount: 29,
    },
    {
      id: 22,
      code: 'BUOM',
      name: 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings',
      nameEn: null,
      listPriceVnd: 8000000,
      promoPriceVnd: 8000000,
      kitName: null,
      kitPriceVnd: 0,
      samplePriceVnd: 0,
      lessonCount: 10,
      lashModelCount: 0,
    },
  ];

  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => null },
        crmAcademyStudent: { findFirst: async () => studentState },
        crmAcademyCourse: {
          findUnique: async (args: { where: { id: number } }) =>
            catalogCourses.find((c) => c.id === args.where.id) || null,
        },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudent: {
              update: async (args: { data: Record<string, unknown> }) => {
                studentUpdates.push(args.data);
                Object.assign(studentState, args.data);
                return studentState;
              },
              findUniqueOrThrow: async () => studentState,
            },
            crmAcademyStudentCourse: {
              create: async (args: { data: Record<string, unknown> }) => {
                courseCreates.push(args.data);
                const created = {
                  id: 702,
                  ...args.data,
                  instructor: null,
                  handedOverBy: null,
                  confirmedBy: null,
                };
                (studentState.courses as Array<Record<string, unknown>>).push(created);
                return created;
              },
              update: async (args: { where: { id: number }; data: Record<string, unknown> }) => {
                courseUpdates.push(args.data);
                const courses = studentState.courses as Array<Record<string, unknown>>;
                const target = courses.find((c) => c.id === args.where.id)!;
                if (typeof args.data.courseName === 'string') target.courseName = args.data.courseName;
                if (args.data.lessonsTotal !== undefined) target.lessonsTotal = args.data.lessonsTotal;
                if (args.data.modelsTotal !== undefined) target.modelsTotal = args.data.modelsTotal;
                if ((args.data.course as { connect?: { id: number } } | undefined)?.connect?.id) {
                  target.courseId = (args.data.course as { connect: { id: number } }).connect.id;
                }
                return target;
              },
              delete: async (args: { where: { id: number } }) => {
                courseDeletes.push(args.where.id);
                studentState.courses = (studentState.courses as Array<Record<string, unknown>>).filter(
                  (c) => c.id !== args.where.id
                );
                return { id: args.where.id };
              },
            },
            crmAcademyCourse: {
              findMany: async (args: { where: { id: { in: number[] } } }) =>
                catalogCourses.filter((c) => args.where.id.in.includes(c.id)),
            },
            crmAcademyLead: {
              update: async (args: { data: Record<string, unknown> }) => {
                leadUpdates.push(args.data);
                return args.data;
              },
            },
            crmAcademyTalentAssessment: {
              findMany: async () => assessments,
              update: async (args: { where: { id: number }; data: Record<string, unknown> }) => {
                assessmentUpdates.push({ id: args.where.id, data: args.data });
                const target = assessments.find((a) => a.id === args.where.id)!;
                Object.assign(target, args.data);
                return target;
              },
            },
            crmAcademyStudentLog: {
              create: async (args: { data: Record<string, unknown> }) => {
                studentLogs.push(args.data);
                return { id: 900 + studentLogs.length, ...args.data };
              },
            },
            crmAcademyLeadActivity: {
              create: async (args: { data: Record<string, unknown> }) => {
                leadActivities.push(args.data);
                return { id: 800 + leadActivities.length, ...args.data };
              },
            },
          }),
      },
    },
  };

  return {
    fastify,
    assessments,
    assessmentUpdates,
    studentUpdates,
    studentLogs,
    leadActivities,
    leadUpdates,
    courseUpdates,
    courseCreates,
    courseDeletes,
  };
}

test('Admin adjusts tuition down to paid amount and syncs assessment invoice revision & PAID status', async () => {
  const initial = makeStudentRow();
  const harness = buildMockHarness(initial, initial.lead.talentAssessments as Array<Record<string, unknown>>);

  const result = await updateAcademyStudent(harness.fastify as never, adminActor, 501, {
    tuitionTotalVnd: 5000000,
    tuitionAdjustmentReason: 'Học viên chuyển sang Khóa Bướm đã đóng đủ 5tr',
  });

  assert.equal(result.tuitionTotalVnd, 5000000);
  assert.equal(result.tuitionPaidVnd, 5000000);
  assert.equal(result.tuitionDebtVnd, 0);

  assert.equal(harness.assessmentUpdates.length, 1);
  const updatedAss = harness.assessmentUpdates[0].data;
  assert.equal(updatedAss.status, 'PAID');
  assert.equal(updatedAss.invoiceNumber, 'WA-20261209-000088-R2');
  assert.equal(updatedAss.invoiceRevision, 2);

  const quote = JSON.parse(String(updatedAss.quoteSnapshotJson));
  assert.equal(quote.finalPriceVnd, 5000000);
  const invoiceSnap = JSON.parse(String(updatedAss.invoiceSnapshotJson));
  assert.equal(invoiceSnap.documentNumber, 'WA-20261209-000088-R2');
  assert.equal(invoiceSnap.quote.finalPriceVnd, 5000000);

  assert.equal(harness.studentLogs.length, 1);
  assert.equal(harness.studentLogs[0].logType, 'TUITION_UPDATED');
  assert.equal(harness.leadActivities.length, 1);
  assert.equal(harness.leadActivities[0].activityType, 'TALENT_ASSESSMENT');
  const meta = JSON.parse(String(harness.leadActivities[0].metadata));
  assert.equal(meta.assessmentId, 88);
  assert.equal(meta.action, 'tuition_adjusted');
});

test('Manager switches course and updates tuition, syncing course snapshots, lead.course, and assessment', async () => {
  const initial = makeStudentRow();
  const harness = buildMockHarness(initial, initial.lead.talentAssessments as Array<Record<string, unknown>>);

  const result = await updateAcademyStudentCourse(harness.fastify as never, managerActor, 501, 701, {
    courseId: 22,
    tuitionTotalVnd: 8000000,
    tuitionAdjustmentReason: 'Đổi sang Khóa Bướm 8tr',
  });

  assert.equal(result.tuitionTotalVnd, 8000000);
  assert.equal(result.tuitionDebtVnd, 3000000);
  assert.equal(result.courses[0].courseName, 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings');
  assert.equal(harness.leadUpdates[0].course, 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings');

  const updatedAss = harness.assessmentUpdates[0].data;
  assert.equal(updatedAss.status, 'DEPOSIT_RECEIVED');
  assert.deepEqual(JSON.parse(String(updatedAss.selectedCourseIds)), [22]);
  const invoiceSnap = JSON.parse(String(updatedAss.invoiceSnapshotJson));
  assert.equal(invoiceSnap.quote.courses[0].name, 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings');
  assert.equal(invoiceSnap.quote.finalPriceVnd, 8000000);
});

test('Admin can upgrade an already PAID student, reopening invoice to DEPOSIT_RECEIVED', async () => {
  const paidAssessment = makeAssessmentRow({
    status: 'PAID',
    quoteSnapshotJson: JSON.stringify({
      finalPriceVnd: 5000000,
      effectiveScholarshipPercent: 0,
      courses: [{ courseId: 22, name: 'Khóa Bướm' }],
    }),
    invoiceSnapshotJson: JSON.stringify({
      documentNumber: 'WA-20261209-000088',
      paymentMode: 'FULL',
      depositVnd: 5000000,
      quote: { finalPriceVnd: 5000000, courses: [{ courseId: 22, name: 'Khóa Bướm' }] },
      issuedAt: '2026-12-09T05:10:00.000Z',
    }),
    payments: [{ amountVnd: 5000000 }],
  });
  const initial = makeStudentRow({
    tuitionTotalVnd: 5000000,
    tuitionPaidVnd: 5000000,
    lead: {
      id: 101,
      name: 'Ngọc Như Ý',
      revenueVnd: 5000000,
      talentAssessments: [paidAssessment],
    },
  });
  const harness = buildMockHarness(initial, [paidAssessment]);

  const result = await updateAcademyStudent(harness.fastify as never, adminActor, 501, {
    tuitionTotalVnd: 15000000,
    tuitionAdjustmentReason: 'Học viên nâng cấp thêm khóa nâng cao',
  });

  assert.equal(result.tuitionTotalVnd, 15000000);
  assert.equal(result.tuitionDebtVnd, 10000000);
  assert.equal(harness.assessmentUpdates[0].data.status, 'DEPOSIT_RECEIVED');
  assert.equal(harness.assessmentUpdates[0].data.invoiceRevision, 2);
});

test('Enforces financial floor (< paid -> 409), mandatory reason (400), and role guard (telesales -> 403)', async () => {
  const initial = makeStudentRow();
  const harness = buildMockHarness(initial, initial.lead.talentAssessments as Array<Record<string, unknown>>);

  await assert.rejects(
    () =>
      updateAcademyStudent(harness.fastify as never, adminActor, 501, {
        tuitionTotalVnd: 4000000,
        tuitionAdjustmentReason: 'Thử giảm thấp hơn đã thu',
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 409
  );

  await assert.rejects(
    () =>
      updateAcademyStudent(harness.fastify as never, adminActor, 501, {
        tuitionTotalVnd: 8000000,
        tuitionAdjustmentReason: '   ',
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 400
  );

  await assert.rejects(
    () =>
      updateAcademyStudent(harness.fastify as never, telesalesActor, 501, {
        tuitionTotalVnd: 8000000,
        tuitionAdjustmentReason: 'Sales tự chỉnh',
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  await assert.rejects(
    () =>
      updateAcademyStudentCourse(harness.fastify as never, telesalesActor, 501, 701, {
        courseId: 22,
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );
});

test('Multi-assessment reduction distributes across assessments without violating any paid floor', async () => {
  const ass1 = makeAssessmentRow({
    id: 88,
    status: 'DEPOSIT_RECEIVED',
    quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 20000000, courses: [] }),
    invoiceSnapshotJson: null,
    invoiceNumber: 'WA-001',
    payments: [{ amountVnd: 10000000 }],
  });
  const ass2 = makeAssessmentRow({
    id: 99,
    status: 'DEPOSIT_RECEIVED',
    quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 15000000, courses: [] }),
    invoiceSnapshotJson: null,
    invoiceNumber: 'WA-002',
    payments: [{ amountVnd: 10000000 }],
  });
  const initial = makeStudentRow({
    tuitionTotalVnd: 35000000,
    tuitionPaidVnd: 20000000,
    sourceAssessmentId: 88,
    lead: {
      id: 101,
      name: 'Thanhthanh Dip',
      revenueVnd: 20000000,
      talentAssessments: [ass2, ass1],
    },
  });
  const harness = buildMockHarness(initial, [ass2, ass1]);

  const result = await updateAcademyStudent(harness.fastify as never, adminActor, 501, {
    tuitionTotalVnd: 22000000,
    tuitionAdjustmentReason: 'Điều chỉnh gói 2 đợt còn 22tr',
  });

  assert.equal(result.tuitionTotalVnd, 22000000);
  assert.equal(result.tuitionDebtVnd, 2000000);
  const upd88 = harness.assessmentUpdates.find((u) => u.id === 88)!;
  const upd99 = harness.assessmentUpdates.find((u) => u.id === 99)!;
  assert.equal(JSON.parse(String(upd88.data.quoteSnapshotJson)).finalPriceVnd, 10000000);
  assert.equal(upd88.data.status, 'PAID');
  assert.equal(JSON.parse(String(upd99.data.quoteSnapshotJson)).finalPriceVnd, 12000000);
  assert.equal(upd99.data.status, 'DEPOSIT_RECEIVED');
});

test('addAcademyStudentCourse and deleteAcademyStudentCourse adjust tuition and sync assessment', async () => {
  const initial = makeStudentRow();
  const harness = buildMockHarness(initial, initial.lead.talentAssessments as Array<Record<string, unknown>>);

  const afterAdd = await addAcademyStudentCourse(harness.fastify as never, adminActor, 501, {
    courseId: 22,
    tuitionTotalVnd: 37900000,
    tuitionAdjustmentReason: 'Thêm Khóa Bướm (+8tr)',
  });

  assert.equal(afterAdd.courses.length, 2);
  assert.equal(afterAdd.tuitionTotalVnd, 37900000);
  assert.equal(afterAdd.tuitionDebtVnd, 32900000);

  const afterDelete = await deleteAcademyStudentCourse(harness.fastify as never, adminActor, 501, 702, {
    tuitionTotalVnd: 29900000,
    tuitionAdjustmentReason: 'Hủy Khóa Bướm (-8tr)',
  });

  assert.equal(afterDelete.courses.length, 1);
  assert.equal(afterDelete.tuitionTotalVnd, 29900000);
  assert.equal(afterDelete.tuitionDebtVnd, 24900000);
});
