import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import type { UserRole } from '@mos-lab/shared';
import {
  clearPendingSelfAssessments,
  consumePendingSelfAssessment,
  recordPendingSelfAssessment,
  redactLogForViewer,
} from './omicall-coaching.service.js';
import { buildSatisfactionWhereClauses, doesRowHaveAiMismatch } from './omicall-logs-query.service.js';
import { registerOmicallLogRoutes } from './routes/omicall-logs.routes.js';
import { registerOmicallRatingRoutes } from './routes/omicall-rating.routes.js';

test('redactLogForViewer locks AI fields for non-QA staff until self-rated, never for QA/Admin', () => {
  const sample = {
    id: 1,
    analysisStatus: 'DONE',
    happyCallStatus: 'APPROVED',
    happyCallReason: 'auto_laughter_30s',
    customerSatisfactionScore: 5,
    customerSentiment: 'HAPPY',
    satisfactionAnalysis: 'Rất tốt',
    transcript: '[00:01] KH: Tuyệt vời',
    qaTags: ['CSKH'],
    staffSelfSatisfactionScore: null as number | null,
  };

  const locked = redactLogForViewer(sample, { isQaReviewer: false });
  assert.equal(locked.aiLockedUntilSelfRated, true);
  assert.equal(locked.happyCallStatus, 'LOCKED');
  assert.equal(locked.customerSatisfactionScore, null);
  assert.equal(locked.transcript, null);
  assert.deepEqual(locked.qaTags, []);

  const qaView = redactLogForViewer(sample, { isQaReviewer: true });
  assert.equal(qaView.aiLockedUntilSelfRated, false);
  assert.equal(qaView.happyCallStatus, 'APPROVED');
  assert.equal(qaView.customerSatisfactionScore, 5);

  const unlockedStaff = redactLogForViewer({ ...sample, staffSelfSatisfactionScore: 4 }, { isQaReviewer: false });
  assert.equal(unlockedStaff.aiLockedUntilSelfRated, false);
  assert.equal(unlockedStaff.happyCallStatus, 'APPROVED');
  assert.equal(unlockedStaff.customerSatisfactionScore, 5);
});

test('buildSatisfactionWhereClauses and doesRowHaveAiMismatch handle all rating sources & levels', () => {
  const aiSatisfied = buildSatisfactionWhereClauses({ aiSatisfaction: 'SATISFIED', canViewAiScore: true });
  assert.deepEqual(aiSatisfied, [{ customerSatisfactionScore: { gte: 4 } }]);

  const blockedStaffAi = buildSatisfactionWhereClauses({ aiSatisfaction: 'UNSATISFIED', canViewAiScore: false });
  assert.deepEqual(blockedStaffAi, [
    { staffSelfSatisfactionScore: { not: null } },
    { customerSatisfactionScore: { lte: 2, gte: 1 } },
  ]);

  const adminRated = buildSatisfactionWhereClauses({ ratingSource: 'ADMIN', ratingLevel: '5' });
  assert.deepEqual(adminRated, [{ adminSatisfactionScore: 5 }]);

  const anyUnrated = buildSatisfactionWhereClauses({ ratingSource: 'ANY', ratingLevel: 'UNRATED' });
  assert.deepEqual(anyUnrated, [
    {
      AND: [{ adminSatisfactionScore: null }, { managerSatisfactionScore: null }, { staffSelfSatisfactionScore: null }],
    },
  ]);

  assert.equal(
    doesRowHaveAiMismatch(
      {
        customerSatisfactionScore: 2,
        adminSatisfactionScore: null,
        managerSatisfactionScore: 3,
        staffSelfSatisfactionScore: 5,
      },
      'STAFF'
    ),
    true
  );
  assert.equal(
    doesRowHaveAiMismatch(
      {
        customerSatisfactionScore: 4,
        adminSatisfactionScore: null,
        managerSatisfactionScore: 3,
        staffSelfSatisfactionScore: 5,
      },
      'ANY'
    ),
    false
  );
});

test('recordPendingSelfAssessment & consumePendingSelfAssessment match within TTL and pop once', () => {
  clearPendingSelfAssessments();
  recordPendingSelfAssessment({
    staffId: 7,
    phone: '0989062401',
    callUuid: 'uuid-999',
    score: 5,
    note: 'Khách rất vui',
  });

  const wrongStaff = consumePendingSelfAssessment({ staffId: 8, customerPhone: '0989062401', callUuid: 'uuid-999' });
  assert.equal(wrongStaff, null);

  const matched = consumePendingSelfAssessment({ staffId: 7, customerPhone: '84989062401', callUuid: null });
  assert.ok(matched);
  assert.equal(matched?.score, 5);
  assert.equal(matched?.note, 'Khách rất vui');

  // Consumed once -> second pop returns null
  assert.equal(consumePendingSelfAssessment({ staffId: 7, callUuid: 'uuid-999' }), null);
});

test('self-assessment unlocks once then locks with 409; Admin vs Manager verify scores stay independent', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const dbRow: Record<string, SafeAny> = {
    id: 754,
    callUuid: 'uuid-754',
    staffId: 7,
    legacyUserId: null,
    storeId: 3,
    direction: 'outbound',
    status: 'ANSWER',
    sourceNumber: '110',
    destinationNumber: '0989062401',
    duration: 120,
    billSec: 120,
    recordingUrl: 'https://cdn.example.com/754.mp3',
    analysisStatus: 'DONE',
    happyCallStatus: 'APPROVED',
    happyCallReason: 'auto_laughter_30s',
    customerSatisfactionScore: 4,
    customerSentiment: 'SATISFIED',
    satisfactionAnalysis: 'Khách hài lòng.',
    transcript: '[00:01] KH: Ok em',
    laughTimestamps: '[]',
    qaLaughVerifications: '[]',
    qaTags: '["CSKH"]',
    qaChecklist: '{}',
    staffSelfSatisfactionScore: null,
    staffSelfNote: null,
    staffSelfRatedAt: null,
    staffAiCoachingFeedback: null,
    staffAiCoachingAt: null,
    managerSatisfactionScore: null,
    managerReviewedBy: null,
    managerReviewedAt: null,
    managerNote: null,
    adminSatisfactionScore: null,
    adminReviewedBy: null,
    adminReviewedAt: null,
    adminNote: null,
  };

  let currentUser: { id: number; username: string; displayName: string; role: UserRole; staffId: number } = {
    id: 7,
    username: 'staff7',
    displayName: 'Staff 7',
    role: 'booker' as UserRole,
    staffId: 7,
  };
  const app = Fastify();
  app.decorate('prisma', {
    crm: {
      crmOmicallConfig: { findFirst: async () => null, findMany: async () => [] },
      crmOmicallLog: {
        findUnique: async ({ where }: SafeAny) => (where.id === 754 ? { ...dbRow } : null),
        update: async ({ data }: SafeAny) => {
          Object.assign(dbRow, data);
          return { ...dbRow };
        },
      },
      crmStaff: {
        findMany: async ({ where }: SafeAny) => {
          const ids: number[] = where?.id?.in || [];
          return ids.map((id) => ({ id, displayName: `Staff #${id}`, avatarUrl: null }));
        },
      },
      crmStore: {
        findMany: async () => [{ id: 3, legacyClientStoreId: 3, name: 'Wings Q1' }],
      },
    },
    legacy: {
      client_store_language: {
        findMany: async () => [{ client_store_id: 3, client_store_name: 'Wings Q1' }],
      },
      user_profile: { findFirst: async () => null },
    },
  } as SafeAny);

  app.addHook('onRequest', async (req) => {
    const rawRole = req.headers['x-test-role'];
    const rawId = req.headers['x-test-user-id'];
    currentUser = {
      id: rawId ? Number(rawId) : 7,
      username: 'tester',
      displayName: 'Tester',
      role: (typeof rawRole === 'string' ? rawRole : 'booker') as UserRole,
      staffId: rawId ? Number(rawId) : 7,
    };
    (req as SafeAny).jwtVerify = async () => currentUser;
    req.user = currentUser;
  });

  registerOmicallLogRoutes(app);
  registerOmicallRatingRoutes(app);

  try {
    // 1. Unauthorized other booker gets 403
    const forbidden = await app.inject({
      method: 'POST',
      url: '/omicall/logs/754/self-assessment',
      headers: { authorization: 'Bearer t', 'x-test-role': 'booker', 'x-test-user-id': '99' },
      payload: { score: 4 },
    });
    assert.equal(forbidden.statusCode, 403);

    // 2. Caller submits self-assessment -> 200 unlocked + deterministic coaching generated
    const first = await app.inject({
      method: 'POST',
      url: '/omicall/logs/754/self-assessment',
      headers: { authorization: 'Bearer t', 'x-test-role': 'booker', 'x-test-user-id': '7' },
      payload: { score: 2, note: 'Khách hơi vội' },
    });
    assert.equal(first.statusCode, 200);
    const firstBody = first.json();
    assert.equal(firstBody.log.aiLockedUntilSelfRated, false);
    assert.equal(firstBody.log.staffSelfSatisfactionScore, 2);
    assert.equal(firstBody.log.customerSatisfactionScore, 4);
    assert.ok(String(firstBody.log.staffAiCoachingFeedback || '').includes('khắt khe hơn thực tế'));

    // 3. Re-submitting self-assessment returns 409 Conflict (anti-gaming lock)
    const second = await app.inject({
      method: 'POST',
      url: '/omicall/logs/754/self-assessment',
      headers: { authorization: 'Bearer t', 'x-test-role': 'booker', 'x-test-user-id': '7' },
      payload: { score: 5 },
    });
    assert.equal(second.statusCode, 409);

    // 4. Manager verify sets managerSatisfactionScore without touching adminSatisfactionScore
    const mgrRes = await app.inject({
      method: 'POST',
      url: '/omicall/logs/754/verify',
      headers: { authorization: 'Bearer t', 'x-test-role': 'manager', 'x-test-user-id': '12' },
      payload: { happyCallStatus: 'APPROVED', managerSatisfactionScore: 4, managerNote: 'Tốt' },
    });
    assert.equal(mgrRes.statusCode, 200);
    assert.equal(dbRow.managerSatisfactionScore, 4);
    assert.equal(dbRow.adminSatisfactionScore, null);

    // 5. Admin verify sets adminSatisfactionScore without overwriting managerSatisfactionScore
    const admRes = await app.inject({
      method: 'POST',
      url: '/omicall/logs/754/verify',
      headers: { authorization: 'Bearer t', 'x-test-role': 'super_admin', 'x-test-user-id': '1' },
      payload: { happyCallStatus: 'APPROVED', adminSatisfactionScore: 5, adminNote: 'Chuẩn' },
    });
    assert.equal(admRes.statusCode, 200);
    assert.equal(dbRow.adminSatisfactionScore, 5);
    assert.equal(dbRow.managerSatisfactionScore, 4);
  } finally {
    await app.close();
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

function matchesMockWhere(row: Record<string, SafeAny>, where: SafeAny): boolean {
  if (!where || typeof where !== 'object') return true;
  if (Array.isArray(where.AND)) {
    if (!where.AND.every((sub: SafeAny) => matchesMockWhere(row, sub))) return false;
  }
  if (Array.isArray(where.OR)) {
    if (!where.OR.some((sub: SafeAny) => matchesMockWhere(row, sub))) return false;
  }
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'AND' || key === 'OR' || cond === undefined) continue;
    const val = row[key];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
    } else if (typeof cond === 'object' && !Array.isArray(cond)) {
      const c = cond as Record<string, SafeAny>;
      if ('in' in c && !c.in.includes(val)) return false;
      if ('not' in c) {
        if (c.not === null ? val === null || val === undefined : val === c.not) return false;
      }
      if ('gte' in c && (val === null || val === undefined || val < c.gte)) return false;
      if ('lte' in c && (val === null || val === undefined || val > c.lte)) return false;
      if ('contains' in c && !String(val || '').includes(String(c.contains))) return false;
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

test('Telesales & CSKH peer learning: cross-listening, filtering, customer profile, and ownership guard', async () => {
  const logsData: Array<Record<string, SafeAny>> = [
    {
      id: 101,
      callUuid: 'uuid-own-unrated',
      staffId: 80, // Ngọc Hân (telesales)
      legacyUserId: 501,
      storeId: 3,
      direction: 'outbound',
      status: 'ANSWER',
      sourceNumber: '110',
      destinationNumber: '0901111111',
      duration: 60,
      billSec: 55,
      recordingUrl: 'https://cdn.example.com/101.mp3',
      analysisStatus: 'DONE',
      happyCallStatus: 'APPROVED',
      happyCallReason: 'auto',
      customerSatisfactionScore: 5,
      customerSentiment: 'HAPPY',
      satisfactionAnalysis: 'Khách vui vẻ',
      transcript: '[00:01] KH: Chào em',
      laughTimestamps: '[]',
      qaLaughVerifications: '[]',
      qaTags: '["Telesales","Khiếu nại"]',
      qaChecklist: '{}',
      staffSelfSatisfactionScore: null,
      staffSelfNote: null,
      staffSelfRatedAt: null,
      staffAiCoachingFeedback: null,
      managerSatisfactionScore: null,
      managerReviewedBy: null,
      adminSatisfactionScore: null,
      adminReviewedBy: null,
      createdAt: new Date('2026-12-05T10:00:00Z'),
    },
    {
      id: 102,
      callUuid: 'uuid-peer-telesales',
      staffId: 77, // Quốc Khánh (telesales)
      legacyUserId: 501,
      storeId: 3,
      direction: 'outbound',
      status: 'ANSWER',
      sourceNumber: '111',
      destinationNumber: '0902222222',
      duration: 80,
      billSec: 75,
      recordingUrl: 'https://cdn.example.com/102.mp3',
      analysisStatus: 'DONE',
      happyCallStatus: 'APPROVED',
      happyCallReason: 'auto',
      customerSatisfactionScore: 5,
      customerSentiment: 'HAPPY',
      satisfactionAnalysis: 'Tư vấn tốt',
      transcript: '[00:02] KH: Ok em đặt lịch nhé',
      laughTimestamps: '[]',
      qaLaughVerifications: '[]',
      qaTags: '["Telesales","Xuất sắc"]',
      qaChecklist: '{}',
      staffSelfSatisfactionScore: null,
      staffSelfNote: null,
      staffSelfRatedAt: null,
      staffAiCoachingFeedback: null,
      managerSatisfactionScore: null,
      managerReviewedBy: null,
      adminSatisfactionScore: null,
      adminReviewedBy: null,
      createdAt: new Date('2026-12-05T11:00:00Z'),
    },
    {
      id: 103,
      callUuid: 'uuid-peer-cskh',
      staffId: 47, // Phương Giao (manager role in BK_CS team)
      legacyUserId: 501,
      storeId: 3,
      direction: 'outbound',
      status: 'ANSWER',
      sourceNumber: '112',
      destinationNumber: '0903333333',
      duration: 90,
      billSec: 85,
      recordingUrl: 'https://cdn.example.com/103.mp3',
      analysisStatus: 'DONE',
      happyCallStatus: 'PENDING_APPROVAL',
      happyCallReason: 'ai',
      customerSatisfactionScore: 2,
      customerSentiment: 'FRUSTRATED',
      satisfactionAnalysis: 'Khách phản ánh nhẹ',
      transcript: '[00:03] KH: Hôm qua hơi đau',
      laughTimestamps: '[]',
      qaLaughVerifications: '[]',
      qaTags: '["CSKH","Khiếu nại"]',
      qaChecklist: '{}',
      staffSelfSatisfactionScore: null,
      staffSelfNote: null,
      staffSelfRatedAt: null,
      staffAiCoachingFeedback: null,
      managerSatisfactionScore: null,
      managerReviewedBy: null,
      adminSatisfactionScore: null,
      adminReviewedBy: null,
      createdAt: new Date('2026-12-05T12:00:00Z'),
    },
    {
      id: 104,
      callUuid: 'uuid-admin-private',
      staffId: 4, // Admin not in Telesales/CSKH team
      legacyUserId: 501,
      storeId: 3,
      direction: 'outbound',
      status: 'ANSWER',
      sourceNumber: '101',
      destinationNumber: '0904444444',
      duration: 45,
      billSec: 40,
      recordingUrl: 'https://cdn.example.com/104.mp3',
      analysisStatus: 'DONE',
      happyCallStatus: 'APPROVED',
      happyCallReason: 'auto',
      customerSatisfactionScore: 5,
      customerSentiment: 'HAPPY',
      satisfactionAnalysis: 'Admin call',
      transcript: '[00:01] Admin call',
      laughTimestamps: '[]',
      qaLaughVerifications: '[]',
      qaTags: '[]',
      qaChecklist: '{}',
      staffSelfSatisfactionScore: 5,
      staffSelfNote: null,
      staffSelfRatedAt: null,
      staffAiCoachingFeedback: null,
      managerSatisfactionScore: null,
      managerReviewedBy: null,
      adminSatisfactionScore: null,
      adminReviewedBy: null,
      createdAt: new Date('2026-12-05T13:00:00Z'),
    },
  ];

  const staffRows = [
    { id: 80, displayName: 'Ngọc Hân', role: 'telesales', isActive: true, legacyStaffId: null, avatarUrl: null },
    { id: 77, displayName: 'Quốc Khánh', role: 'telesales', isActive: true, legacyStaffId: null, avatarUrl: null },
    { id: 47, displayName: 'Phương Giao', role: 'manager', isActive: true, legacyStaffId: null, avatarUrl: null },
    { id: 4, displayName: 'Tâm Nguyễn', role: 'admin', isActive: true, legacyStaffId: null, avatarUrl: null },
    { id: 20, displayName: 'Chuyên Viên A', role: 'cv', isActive: true, legacyStaffId: null, avatarUrl: null },
  ];

  let currentUser: { id: number; username: string; displayName: string; role: UserRole; staffId: number } = {
    id: 80,
    username: 'ngochan',
    displayName: 'Ngọc Hân',
    role: 'telesales' as UserRole,
    staffId: 80,
  };

  const app = Fastify();
  app.decorate('prisma', {
    crm: {
      crmOmicallConfig: { findFirst: async () => null, findMany: async () => [] },
      crmTeam: {
        findMany: async () => [
          { id: 4, code: 'BK_TELESALES' },
          { id: 5, code: 'BK_CS' },
        ],
      },
      crmTeamMember: {
        findMany: async () => [
          { teamId: 4, crmStaffId: 80, legacyStaffId: null },
          { teamId: 4, crmStaffId: 77, legacyStaffId: null },
          { teamId: 5, crmStaffId: 47, legacyStaffId: null },
        ],
      },
      crmStaff: {
        findMany: async ({ where }: SafeAny = {}) => {
          const ids: number[] | undefined = where?.id?.in;
          return ids ? staffRows.filter((s) => ids.includes(s.id)) : staffRows;
        },
      },
      crmOmicallLog: {
        findUnique: async ({ where }: SafeAny) => {
          const found = logsData.find((l) => (where.id ? l.id === where.id : l.callUuid === where.callUuid));
          return found ? { ...found } : null;
        },
        findMany: async ({ where }: SafeAny = {}) => logsData.filter((r) => matchesMockWhere(r, where)),
        count: async ({ where }: SafeAny = {}) => logsData.filter((r) => matchesMockWhere(r, where)).length,
        update: async ({ where, data }: SafeAny) => {
          const target = logsData.find((l) => l.id === where.id)!;
          Object.assign(target, data);
          return { ...target };
        },
      },
      crmStore: {
        findMany: async () => [{ id: 3, legacyClientStoreId: 3, name: 'Estella Place' }],
      },
    },
    legacy: {
      client_store_language: {
        findMany: async () => [{ client_store_id: 3, client_store_name: 'Estella Place' }],
      },
      user_profile: {
        findFirst: async () => ({ full_name: 'Chị Vân', first_name: 'Vân', last_name: 'Chị' }),
        findMany: async () => [{ user_id: 501, full_name: 'Chị Vân', first_name: 'Vân', last_name: 'Chị' }],
      },
      user_contact: {
        findMany: async () => [{ phone_number: '0902222222' }],
      },
    },
  } as SafeAny);

  app.addHook('onRequest', async (req) => {
    const rawRole = req.headers['x-test-role'];
    const rawId = req.headers['x-test-user-id'];
    const id = rawId ? Number(rawId) : 80;
    currentUser = {
      id,
      username: `user_${id}`,
      displayName: `User ${id}`,
      role: (typeof rawRole === 'string' ? rawRole : 'telesales') as UserRole,
      staffId: id,
    };
    (req as SafeAny).jwtVerify = async () => currentUser;
    req.user = currentUser;
  });

  registerOmicallLogRoutes(app);
  registerOmicallRatingRoutes(app);

  try {
    // 1. GET /omicall/staff-options for Telesales returns only Telesales + CSKH peers (excludes Admin & CV)
    const staffOptRes = await app.inject({
      method: 'GET',
      url: '/omicall/staff-options',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(staffOptRes.statusCode, 200);
    const staffOptions = staffOptRes.json().staff;
    assert.deepEqual(staffOptions.map((s: SafeAny) => s.id).sort(), [47, 77, 80]);
    assert.equal(staffOptions.find((s: SafeAny) => s.id === 47)?.teamGroup, 'CSKH');
    assert.equal(staffOptions.find((s: SafeAny) => s.id === 80)?.isSelf, true);

    // 2. GET /omicall/logs for Telesales (id 80) includes own call + peer Telesales (77) + CSKH (47), excludes Admin (4)
    const listRes = await app.inject({
      method: 'GET',
      url: '/omicall/logs?page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(listRes.statusCode, 200);
    const listJson = listRes.json();
    assert.deepEqual(listJson.logs.map((l: SafeAny) => l.id).sort(), [101, 102, 103]);
    const ownRow = listJson.logs.find((l: SafeAny) => l.id === 101);
    const peerRow = listJson.logs.find((l: SafeAny) => l.id === 102);
    const cskhRow = listJson.logs.find((l: SafeAny) => l.id === 103);
    // Own unrated call remains AI-locked until self-assessed, while peer/CSKH calls are unlocked & read-only
    assert.equal(ownRow.aiLockedUntilSelfRated, true);
    assert.equal(ownRow.canSelfAssess, true);
    assert.equal(peerRow.aiLockedUntilSelfRated, false);
    assert.equal(peerRow.canSelfAssess, false);
    assert.equal(peerRow.customerSatisfactionScore, 5);
    assert.equal(cskhRow.aiLockedUntilSelfRated, false);
    assert.equal(cskhRow.canSelfAssess, false);
    assert.equal(cskhRow.customerSatisfactionScore, 2);

    // 3. Filtering by teamGroup=CSKH, teamGroup=TELESALES, teamGroup=MINE, aiSatisfaction=5, hasComplaint=true
    const cskhFilterRes = await app.inject({
      method: 'GET',
      url: '/omicall/logs?teamGroup=CSKH&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.deepEqual(
      cskhFilterRes.json().logs.map((l: SafeAny) => l.id),
      [103]
    );

    const mineFilterRes = await app.inject({
      method: 'GET',
      url: '/omicall/logs?teamGroup=MINE&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.deepEqual(
      mineFilterRes.json().logs.map((l: SafeAny) => l.id),
      [101]
    );

    // Filtering by AI score=5 or complaint=true must include unlocked peer calls (102/103) without leaking own unrated call (101)
    const ai5Res = await app.inject({
      method: 'GET',
      url: '/omicall/logs?aiSatisfaction=5&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.deepEqual(
      ai5Res.json().logs.map((l: SafeAny) => l.id),
      [102]
    );

    const complaintRes = await app.inject({
      method: 'GET',
      url: '/omicall/logs?hasComplaint=true&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.deepEqual(
      complaintRes.json().logs.map((l: SafeAny) => l.id),
      [103]
    );

    // 4. Play peer Telesales (102) and CSKH (103) -> 200; Play non-peer Admin (104) -> 403
    const playPeer = await app.inject({
      method: 'GET',
      url: '/omicall/logs/102/play',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(playPeer.statusCode, 200);
    assert.equal(playPeer.json().recordingUrl, 'https://cdn.example.com/102.mp3');
    assert.equal(playPeer.json().aiLockedUntilSelfRated, false);
    assert.equal(playPeer.json().canSelfAssess, false);

    const playCskh = await app.inject({
      method: 'GET',
      url: '/omicall/logs/103/play',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(playCskh.statusCode, 200);
    assert.equal(playCskh.json().recordingUrl, 'https://cdn.example.com/103.mp3');

    const playAdmin = await app.inject({
      method: 'GET',
      url: '/omicall/logs/104/play',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(playAdmin.statusCode, 403);

    // 5. Telesales CANNOT self-assess peer's call (102 -> 403), CAN self-assess own call (101 -> 200)
    const ratePeer = await app.inject({
      method: 'POST',
      url: '/omicall/logs/102/self-assessment',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
      payload: { score: 5 },
    });
    assert.equal(ratePeer.statusCode, 403);

    const rateOwn = await app.inject({
      method: 'POST',
      url: '/omicall/logs/101/self-assessment',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
      payload: { score: 4 },
    });
    assert.equal(rateOwn.statusCode, 200);

    // 6. Customer profile lookup (?legacyUserId=501) works for Telesales & CSKH, blocked for CC
    const custForTele = await app.inject({
      method: 'GET',
      url: '/omicall/logs?legacyUserId=501&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'telesales', 'x-test-user-id': '80' },
    });
    assert.equal(custForTele.statusCode, 200);

    const custForCc = await app.inject({
      method: 'GET',
      url: '/omicall/logs?legacyUserId=501&page=1&limit=20',
      headers: { authorization: 'Bearer t', 'x-test-role': 'cc', 'x-test-user-id': '99' },
    });
    assert.equal(custForCc.statusCode, 403);
  } finally {
    await app.close();
  }
});
