import assert from 'node:assert/strict';
import test from 'node:test';
import {
  confirmAcademyStudentHandover,
  handoverAcademyLeadToStudent,
  updateAcademyStudentCourse,
} from './sales/academy-students.service.js';
import { AcademySalesError } from './academy-sales.service.js';

const adminActor = { id: 1, role: 'admin', displayName: 'Admin' };

function makeLeadRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    name: 'Nguyễn Bảo Ngọc',
    phone: '0908112334',
    avatarUrl: null,
    flightDate: null,
    source: 'Referral',
    sourceDetail: 'Chị Duyên GT',
    revenueVnd: 0,
    status: 'TESTED',
    note: 'Khách hẹn học tuần sau',
    ownerStaffId: 1,
    owner: { id: 1, displayName: 'Admin', email: null },
    leadSource: null,
    leadCategory: null,
    student: null,
    talentAssessments: [],
    ...overrides,
  };
}

function makeStudentRow(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-08T08:00:00Z');
  return {
    id: 501,
    leadId: 101,
    status: 'PENDING_TEACHER',
    expectedStartDate: new Date('2026-12-12T00:00:00+07:00'),
    handedOverAt: now,
    handedOverBy: { id: 1, displayName: 'Admin', email: null },
    confirmedAt: null,
    confirmedBy: null,
    handoverNote: 'Khách cần học gấp',
    kitPackageNote: 'Full kit',
    talentScoreSummary: 'Mắt 9 · Tay 8',
    teacherFeedback: null,
    tuitionTotalVnd: 18000000,
    tuitionPaidVnd: 10000000,
    sourceAssessmentId: null,
    createdAt: now,
    updatedAt: now,
    lead: makeLeadRow({ revenueVnd: 10000000, status: 'WON' }),
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Nghề Mi Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Cô Linh' },
        status: 'PENDING_TEACHER',
        lessonsDone: 0,
        lessonsTotal: 12,
        modelsDone: 0,
        modelsTotal: 6,
        sortOrder: 0,
      },
    ],
    logs: [
      {
        id: 901,
        studentId: 501,
        studentCourseId: null,
        logType: 'HANDOVER',
        content: 'Sales bàn giao hồ sơ',
        author: { id: 1, displayName: 'Admin', email: null },
        createdAt: now,
      },
    ],
    ...overrides,
  };
}

test('blocks handover with 409 when lead has zero confirmed payment or deposit', async () => {
  const lead = makeLeadRow({ revenueVnd: 0, talentAssessments: [] });
  const fastify = {
    prisma: {
      crm: {
        crmAcademyLead: {
          findFirst: async () => lead,
          findUniqueOrThrow: async () => lead,
        },
      },
    },
  };

  await assert.rejects(
    () =>
      handoverAcademyLeadToStudent(fastify as never, adminActor, 101, {
        courses: [{ courseName: 'Nghề Mi Chuyên Nghiệp', instructorId: 3 }],
      }),
    (err: unknown) => err instanceof AcademySalesError && err.statusCode === 409
  );
});

test('creates student with combo courses and handover log when payment is confirmed', async () => {
  const lead = makeLeadRow({
    revenueVnd: 0,
    talentAssessments: [
      {
        id: 88,
        status: 'DEPOSIT_RECEIVED',
        eyeScore: 9,
        handScore: 8,
        strands5Min: 22,
        quoteSnapshotJson: JSON.stringify({ finalPriceVnd: 28000000 }),
        payments: [{ amountVnd: 10000000 }],
      },
    ],
  });

  let createdStudentPayload: Record<string, unknown> | null = null;
  const studentResult = makeStudentRow({
    tuitionTotalVnd: 28000000,
    tuitionPaidVnd: 10000000,
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Nghề Mi Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Cô Linh' },
        status: 'PENDING_TEACHER',
        lessonsDone: 0,
        lessonsTotal: 12,
        modelsDone: 0,
        modelsTotal: 6,
        sortOrder: 0,
      },
      {
        id: 702,
        studentId: 501,
        courseId: 11,
        courseName: 'Kỹ Thuật Bướm Wings',
        instructorId: 4,
        instructor: { id: 4, displayName: 'Cô Vy' },
        status: 'PENDING_TEACHER',
        lessonsDone: 0,
        lessonsTotal: 8,
        modelsDone: 0,
        modelsTotal: 4,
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
              id: 10,
              name: 'Nghề Mi Chuyên Nghiệp',
              lessonCount: 12,
              lashModelCount: 6,
              promoPriceVnd: 18000000,
              listPriceVnd: 18000000,
            },
            {
              id: 11,
              name: 'Kỹ Thuật Bướm Wings',
              lessonCount: 8,
              lashModelCount: 4,
              promoPriceVnd: 10000000,
              listPriceVnd: 10000000,
            },
          ],
        },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudent: {
              create: async (args: { data: Record<string, unknown> }) => {
                createdStudentPayload = args.data;
                return studentResult;
              },
            },
            crmAcademyLead: {
              update: async () => lead,
            },
            crmAcademyLeadActivity: {
              create: async () => ({ id: 1 }),
            },
          }),
      },
    },
  };

  const result = await handoverAcademyLeadToStudent(fastify as never, adminActor, 101, {
    expectedStartDate: '2026-12-12',
    handoverNote: 'Học cấp tốc',
    courses: [
      { courseId: 10, courseName: 'Nghề Mi Chuyên Nghiệp', instructorId: 3 },
      { courseId: 11, courseName: 'Kỹ Thuật Bướm Wings', instructorId: 4 },
    ],
  });

  assert.ok(createdStudentPayload);
  assert.equal(result.status, 'PENDING_TEACHER');
  assert.equal(result.courses.length, 2);
  assert.equal(result.totalLessonsTotal, 20);
  assert.equal(result.totalModelsTotal, 10);
  assert.equal(result.tuitionDebtVnd, 18000000);
});

test('2-step confirmation transitions PENDING_TEACHER to ENROLLED_WAITING', async () => {
  const pending = makeStudentRow({ status: 'PENDING_TEACHER' });
  const confirmed = makeStudentRow({
    status: 'ENROLLED_WAITING',
    confirmedAt: new Date('2026-12-08T09:00:00Z'),
    confirmedBy: { id: 1, displayName: 'Admin', email: null },
  });

  let updatedStatus: string | null = null;
  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => null },
        crmAcademyStudent: {
          findFirst: async () => pending,
        },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudent: {
              update: async (args: { data: { status: string } }) => {
                updatedStatus = args.data.status;
                return confirmed;
              },
              findUniqueOrThrow: async () => confirmed,
            },
            crmAcademyStudentCourse: {
              updateMany: async () => ({ count: 1 }),
            },
            crmAcademyStudentLog: {
              create: async () => ({ id: 902 }),
            },
          }),
      },
    },
  };

  const result = await confirmAcademyStudentHandover(fastify as never, adminActor, 501, {});
  assert.equal(updatedStatus, 'ENROLLED_WAITING');
  assert.equal(result.status, 'ENROLLED_WAITING');
});

test('incrementing lessonsDone auto-activates ENROLLED_WAITING student to ACTIVE', async () => {
  const waiting = makeStudentRow({
    status: 'ENROLLED_WAITING',
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Nghề Mi Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Cô Linh' },
        status: 'ENROLLED_WAITING',
        lessonsDone: 0,
        lessonsTotal: 12,
        modelsDone: 0,
        modelsTotal: 6,
        sortOrder: 0,
      },
    ],
  });
  const active = makeStudentRow({
    status: 'ACTIVE',
    courses: [
      {
        id: 701,
        studentId: 501,
        courseId: 10,
        courseName: 'Nghề Mi Chuyên Nghiệp',
        instructorId: 3,
        instructor: { id: 3, displayName: 'Cô Linh' },
        status: 'ACTIVE',
        lessonsDone: 1,
        lessonsTotal: 12,
        modelsDone: 0,
        modelsTotal: 6,
        sortOrder: 0,
      },
    ],
  });

  let parentStatusUpdated: string | null = null;
  const fastify = {
    prisma: {
      crm: {
        crmAcademyInstructor: { findFirst: async () => null },
        crmAcademyStudent: { findFirst: async () => waiting },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            crmAcademyStudentCourse: {
              update: async () => active.courses[0],
            },
            crmAcademyStudent: {
              update: async (args: { data: { status: string } }) => {
                parentStatusUpdated = args.data.status;
                return active;
              },
              findUniqueOrThrow: async () => active,
            },
          }),
      },
    },
  };

  const result = await updateAcademyStudentCourse(fastify as never, adminActor, 501, 701, {
    lessonsDone: 1,
  });
  assert.equal(parentStatusUpdated, 'ACTIVE');
  assert.equal(result.status, 'ACTIVE');
  assert.equal(result.totalLessonsDone, 1);
});
