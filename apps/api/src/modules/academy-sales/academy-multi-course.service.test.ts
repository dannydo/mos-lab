import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmAcademyStudentHandover,
  handoverAcademyLeadToStudent,
  listAcademyStudents,
  updateAcademyStudentCourse,
} from './sales/academy-students.service.js';
import { resolveLiveTuition } from './sales/academy-students-mappers.js';
import { AcademySalesError } from './academy-sales.service.js';

const adminActor = { id: 1, role: 'admin', displayName: 'Admin' };
const pureInstructorActor = {
  id: 30,
  role: 'telesales',
  displayName: 'Cô Linh',
  academyAccess: true,
  academyCrudAccess: true,
  academyFullAccess: false,
  instructorId: 3,
};

function makeStudentBase(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-08T08:00:00Z');
  return {
    id: 501,
    leadId: 101,
    status: 'GRADUATED',
    expectedStartDate: new Date('2026-11-01T00:00:00+07:00'),
    handedOverAt: now,
    handedOverBy: { id: 1, displayName: 'Admin', email: null },
    confirmedAt: now,
    confirmedBy: { id: 1, displayName: 'Admin', email: null },
    handoverNote: 'Đợt 1',
    kitPackageNote: 'Kit cơ bản',
    talentScoreSummary: 'Mắt 9 · Tay 8',
    teacherFeedback: null,
    tuitionTotalVnd: 28000000,
    tuitionPaidVnd: 28000000,
    sourceAssessmentId: 88,
    createdAt: now,
    updatedAt: now,
    lead: {
      id: 101,
      name: 'Nguyễn Bảo Ngọc',
      phone: '0908112334',
      avatarUrl: null,
      flightDate: null,
      source: 'Referral',
      sourceDetail: null,
      revenueVnd: 28000000,
      leadSource: null,
      leadCategory: null,
      talentAssessments: [],
    },
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Nghề Mi Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Cô Linh' },
        status: 'GRADUATED',
        lessonsDone: 12,
        lessonsTotal: 12,
        modelsDone: 6,
        modelsTotal: 6,
        expectedStartDate: new Date('2026-11-01T00:00:00+07:00'),
        kitPackageNote: 'Kit cơ bản',
        handoverNote: 'Đợt 1',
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

test('resolveLiveTuition sums across multiple confirmed assessments and ignores abandoned drafts', () => {
  const tuition = resolveLiveTuition({
    tuitionTotalVnd: 28000000,
    tuitionPaidVnd: 10000000,
    sourceAssessmentId: 88,
    courses: [{ sourceAssessmentId: 88 }, { sourceAssessmentId: 99 }],
    lead: {
      revenueVnd: 10000000,
      talentAssessments: [
        {
          id: 88,
          status: 'DEPOSIT_RECEIVED',
          quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 28000000 }),
          payments: [{ amountVnd: 10000000 }],
        },
        {
          id: 99,
          status: 'PAID',
          quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 15000000 }),
          payments: [{ amountVnd: 15000000 }],
        },
        {
          id: 100,
          status: 'DRAFT',
          quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 50000000 }),
          payments: [],
        },
      ],
    },
  });

  assert.equal(tuition.tuitionTotalVnd, 43000000);
  assert.equal(tuition.tuitionPaidVnd, 25000000);
  assert.equal(tuition.tuitionDebtVnd, 18000000);
});

test('handoverAcademyLeadToStudent merges Wave 2 courses into existing GRADUATED student and aggregates tuition', async () => {
  const existingStudent = makeStudentBase();
  const lead = {
    id: 101,
    name: 'Nguyễn Bảo Ngọc',
    revenueVnd: 28000000,
    status: 'WON',
    note: 'Học tiếp khóa nâng cao',
    ownerStaffId: 1,
    student: {
      ...existingStudent,
      courses: existingStudent.courses.map((c) => ({
        id: c.id,
        status: c.status,
        sortOrder: c.sortOrder,
        sourceAssessmentId: c.sourceAssessmentId,
      })),
    },
    talentAssessments: [
      {
        id: 99,
        status: 'DEPOSIT_RECEIVED',
        eyeScore: 9,
        handScore: 9,
        strands5Min: 25,
        quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 15000000 }),
        payments: [{ amountVnd: 5000000 }],
      },
      {
        id: 88,
        status: 'PAID',
        eyeScore: 9,
        handScore: 8,
        strands5Min: 22,
        quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 28000000 }),
        payments: [{ amountVnd: 28000000 }],
      },
    ],
  };

  const createdCourses: Array<Record<string, unknown>> = [];
  const studentUpdates: Array<Record<string, unknown>> = [];
  const afterWave2 = makeStudentBase({
    status: 'PENDING_TEACHER',
    tuitionTotalVnd: 43000000,
    tuitionPaidVnd: 33000000,
    courses: [
      ...existingStudent.courses,
      {
        ...existingStudent.courses[0],
        id: 702,
        courseId: 11,
        courseName: 'Kỹ Thuật Bướm Wings',
        instructorId: 4,
        instructor: { id: 4, displayName: 'Cô Vy' },
        status: 'PENDING_TEACHER',
        lessonsDone: 0,
        lessonsTotal: 8,
        modelsDone: 0,
        modelsTotal: 4,
        sourceAssessmentId: 99,
        kitPackageNote: 'Kit nâng cao',
        handoverNote: 'Học cuối tuần',
        sortOrder: 1,
      },
    ],
  });

  const fastify = {
    prisma: {
      crm: {
        crmAcademyLead: {
          findFirst: async () => lead,
          findUniqueOrThrow: async () => lead,
        },
        crmAcademyCourse: {
          findMany: async () => [
            {
              id: 11,
              name: 'Kỹ Thuật Bướm Wings',
              lessonCount: 8,
              lashModelCount: 4,
              promoPriceVnd: 15000000,
              listPriceVnd: 15000000,
            },
          ],
        },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudentCourse: {
              create: async (args: { data: Record<string, unknown> }) => {
                createdCourses.push(args.data);
                return { id: 702 };
              },
            },
            crmAcademyStudent: {
              update: async (args: { data: Record<string, unknown> }) => {
                studentUpdates.push(args.data);
                return afterWave2;
              },
              findUniqueOrThrow: async () => afterWave2,
            },
            crmAcademyStudentLog: { create: async () => ({ id: 910 }) },
            crmAcademyLead: { update: async () => lead },
            crmAcademyLeadActivity: { create: async () => ({ id: 1 }) },
          }),
      },
    },
  };

  const result = await handoverAcademyLeadToStudent(fastify as never, adminActor, 101, {
    expectedStartDate: '2026-12-20',
    kitPackageNote: 'Kit nâng cao',
    handoverNote: 'Học cuối tuần',
    sourceAssessmentId: 99,
    courses: [{ courseId: 11, courseName: 'Kỹ Thuật Bướm Wings', instructorId: 4 }],
  });

  assert.equal(createdCourses.length, 1);
  assert.equal(createdCourses[0].sortOrder, 1);
  assert.equal(createdCourses[0].sourceAssessmentId, 99);
  assert.equal(createdCourses[0].kitPackageNote, 'Kit nâng cao');
  assert.equal(studentUpdates.length, 1);
  assert.equal(studentUpdates[0].status, 'PENDING_TEACHER');
  assert.equal(studentUpdates[0].tuitionTotalVnd, 43000000);
  assert.equal(studentUpdates[0].tuitionPaidVnd, 33000000);
  assert.equal(result.courses.length, 2);
});

test('confirmAcademyStudentHandover with studentCourseId confirms only that course and preserves sibling pending course', async () => {
  const twoPending = makeStudentBase({
    status: 'PENDING_TEACHER',
    courses: [
      { ...makeStudentBase().courses[0], id: 701, instructorId: 3, status: 'PENDING_TEACHER' },
      {
        ...makeStudentBase().courses[0],
        id: 702,
        courseId: 11,
        courseName: 'Kỹ Thuật Bướm Wings',
        instructorId: 4,
        status: 'PENDING_TEACHER',
        sortOrder: 1,
      },
    ],
  });
  const afterPartial = makeStudentBase({
    status: 'PENDING_TEACHER',
    courses: [{ ...twoPending.courses[0], status: 'ENROLLED_WAITING' }, twoPending.courses[1]],
  });

  const courseUpdateArgs: Array<Record<string, unknown>> = [];
  const studentUpdateArgs: Array<Record<string, unknown>> = [];
  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => ({ id: 3 }) },
        crmAcademyStudent: { findFirst: async () => twoPending },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudentCourse: {
              updateMany: async (args: Record<string, unknown>) => {
                courseUpdateArgs.push(args);
                return { count: 1 };
              },
            },
            crmAcademyStudent: {
              update: async (args: Record<string, unknown>) => {
                studentUpdateArgs.push(args);
                return afterPartial;
              },
              findUniqueOrThrow: async () => afterPartial,
            },
            crmAcademyStudentLog: { create: async () => ({ id: 911 }) },
          }),
      },
    },
  };

  const result = await confirmAcademyStudentHandover(fastify as never, pureInstructorActor, 501, {
    studentCourseId: 701,
  });
  assert.deepEqual((courseUpdateArgs[0] as { where: { id: { in: number[] } } }).where.id.in, [701]);
  assert.equal((studentUpdateArgs[0] as { data: { status: string } }).data.status, 'PENDING_TEACHER');
  assert.equal(result.courses[0].status, 'ENROLLED_WAITING');
  assert.equal(result.courses[1].status, 'PENDING_TEACHER');
});

test('pure instructor can edit own or unassigned course but gets 403 on another instructor course', async () => {
  const mixedCourses = makeStudentBase({
    status: 'ACTIVE',
    courses: [
      { ...makeStudentBase().courses[0], id: 701, instructorId: 3, status: 'ACTIVE', lessonsDone: 2 },
      { ...makeStudentBase().courses[0], id: 702, instructorId: 4, status: 'ACTIVE', lessonsDone: 1, sortOrder: 1 },
      { ...makeStudentBase().courses[0], id: 703, instructorId: null, status: 'ACTIVE', lessonsDone: 0, sortOrder: 2 },
    ],
  });

  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => ({ id: 3 }) },
        crmAcademyStudent: { findFirst: async () => mixedCourses },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudentCourse: { update: async () => mixedCourses.courses[2] },
            crmAcademyStudent: {
              update: async () => mixedCourses,
              findUniqueOrThrow: async () => mixedCourses,
            },
          }),
      },
    },
  };

  await assert.rejects(
    () => updateAcademyStudentCourse(fastify as never, pureInstructorActor, 501, 702, { lessonsDone: 2 }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 403
  );

  const ok = await updateAcademyStudentCourse(fastify as never, pureInstructorActor, 501, 703, { lessonsDone: 1 });
  assert.equal(ok.id, 501);
});

test('listAcademyStudents counts and filters multi-course students across every active/pending course status', async () => {
  const activeWithPendingWave2 = makeStudentBase({
    status: 'ACTIVE',
    courses: [
      { ...makeStudentBase().courses[0], id: 701, status: 'ACTIVE', instructorId: 3 },
      {
        ...makeStudentBase().courses[0],
        id: 702,
        courseId: 11,
        courseName: 'Khóa 2',
        status: 'PENDING_TEACHER',
        instructorId: 4,
        sortOrder: 1,
      },
    ],
  });

  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => null },
        crmAcademyStudent: { findMany: async () => [activeWithPendingWave2] },
      },
    },
  };

  const pendingTab = await listAcademyStudents(fastify as never, adminActor, { status: 'PENDING_TEACHER' });
  assert.equal(pendingTab.summary?.pendingTeacherCount, 1);
  assert.equal(pendingTab.summary?.activeCount, 1);
  assert.equal(pendingTab.summary?.graduatedCount, 0);
  assert.equal(pendingTab.data.length, 1);

  const graduatedTab = await listAcademyStudents(fastify as never, adminActor, { status: 'GRADUATED' });
  assert.equal(graduatedTab.data.length, 0);
});
