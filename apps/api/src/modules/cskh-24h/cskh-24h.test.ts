import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import { resolveMenuKeysForApiPath, type SafeAny } from '@mos-lab/shared';
import {
  aggregateCskh24hVisits,
  classifyCallNoteIssues,
  classifyStaffTeamGroup,
  isMessageOnlyCallNote,
  type StaffTeamMeta,
} from './cskh-24h-classifier.js';
import { cskh24hRoutes } from './routes.js';

test('classifyStaffTeamGroup prioritizes CSKH over Telesales and separates Admin/Other', () => {
  assert.equal(
    classifyStaffTeamGroup({
      role: 'manager',
      activeTeamCodes: ['BK', 'BK_CS', 'BK_TELESALES'],
      allTeamCodes: ['BK', 'BK_CS', 'BK_TELESALES'],
    }),
    'CSKH'
  );
  assert.equal(
    classifyStaffTeamGroup({
      role: 'telesales',
      activeTeamCodes: ['BK_TELESALES'],
      allTeamCodes: ['BK_TELESALES'],
    }),
    'TELESALES'
  );
  assert.equal(
    classifyStaffTeamGroup({
      role: 'admin',
      activeTeamCodes: ['CORE_TEAM'],
      allTeamCodes: ['CORE_TEAM'],
    }),
    'OTHER'
  );
});

test('isMessageOnlyCallNote detects text-only logs without mistaking real conversations', () => {
  assert.equal(isMessageOnlyCallNote('nt pc'), true);
  assert.equal(isMessageOnlyCallNote('đã nhắn tin zalo'), true);
  assert.equal(isMessageOnlyCallNote('ib khách nhắc dặm'), true);
  assert.equal(isMessageOnlyCallNote('chị bảo mi ok, đã nt pc thêm'), false);
  assert.equal(isMessageOnlyCallNote('chưa bắt máy'), false);
});

test('classifyCallNoteIssues detects real lash issues and avoids false positives on negations/reminders', () => {
  assert.deepEqual(classifyCallNoteIssues('chị bảo bị rụng mi bên mắt phải nên chiều nay qua bảo hành').sort(), [
    'SHEDDING',
    'WARRANTY_COMPLAINT',
  ]);
  assert.deepEqual(classifyCallNoteIssues('mắt hơi cộm và ngứa khó chịu'), ['DISCOMFORT']);
  assert.deepEqual(classifyCallNoteIssues('mi bị lệch với hơi thưa không ưng'), ['FORM_QUALITY']);

  // False positive guards (especially MariaDB "hư" vs "chưa", and routine 3-day warranty reminders)
  assert.deepEqual(classifyCallNoteIssues('chị chưa bắt máy, gọi lại sau'), []);
  assert.deepEqual(classifyCallNoteIssues('mi bình thường, không rụng, không cộm'), []);
  assert.deepEqual(classifyCallNoteIssues('Chị feedback mi ok nha, có báo chị bảo hành trong vòng 3 ngày'), []);
});

test('aggregateCskh24hVisits computes D+1 vs D+2..3, OmiCall vs CRM, same-day rebooking, and deduplicated 3-layer issues', () => {
  const staffMap = new Map<number, StaffTeamMeta>([
    [
      70,
      {
        staffId: 70,
        staffName: 'Thanh Vũ',
        role: 'telesales',
        isActive: true,
        activeTeamCodes: ['BK_TELESALES'],
        allTeamCodes: ['BK_TELESALES'],
      },
    ],
    [
      47,
      {
        staffId: 47,
        staffName: 'Phương Giao',
        role: 'manager',
        isActive: true,
        activeTeamCodes: ['BK_CS', 'BK_CONTROL'],
        allTeamCodes: ['BK_CS', 'BK_CONTROL'],
      },
    ],
  ]);

  const result = aggregateCskh24hVisits({
    visits: [
      {
        orderId: 101,
        customerId: 1001,
        customerName: 'Khách A',
        customerPhone: '0901',
        visitDate: '2026-11-10',
        storeId: 6,
        storeName: 'Đề Thám',
        serviceCategory: 'NEW',
        serviceNames: 'Classic 550',
        technicianName: 'CV Mai',
      },
      {
        orderId: 102,
        customerId: 1002,
        customerName: 'Khách B',
        customerPhone: '0902',
        visitDate: '2026-11-10',
        storeId: 6,
        storeName: 'Đề Thám',
        serviceCategory: 'REFILL',
        serviceNames: 'Classic 550 Refill',
        technicianName: 'CV Lan',
      },
      {
        orderId: 103,
        customerId: 1003,
        customerName: 'Khách C',
        customerPhone: '0903',
        visitDate: '2026-11-10',
        storeId: 6,
        storeName: 'Đề Thám',
        serviceCategory: 'NEW',
        serviceNames: 'Mink 770',
        technicianName: 'CV Mai',
      },
      {
        orderId: 104,
        customerId: 1004,
        customerName: 'Khách D',
        customerPhone: '0904',
        visitDate: '2026-11-10',
        storeId: 6,
        storeName: 'Đề Thám',
        serviceCategory: 'NEW',
        serviceNames: 'Classic 440',
        technicianName: 'CV Mai',
      },
    ],
    contacts: [
      // Order 101: Telesales OmiCall D+1 answered + shedding issue
      {
        customerId: 1001,
        eventDate: '2026-11-11',
        channel: 'OMICALL',
        answered: true,
        staffId: 70,
        note: null,
        csatScore: null,
      },
      {
        customerId: 1001,
        eventDate: '2026-11-11',
        channel: 'CRM_LOG',
        answered: true,
        staffId: 70,
        note: 'rụng nhiều bên phải',
        csatScore: null,
      },
      // Order 102: CSKH CRM log D+3 answered, rebooked same day as call
      {
        customerId: 1002,
        eventDate: '2026-11-13',
        channel: 'CRM_LOG',
        answered: true,
        staffId: 47,
        note: 'mi bình thường, đặt lịch dặm luôn',
        csatScore: null,
      },
      // Order 103: Message-only note on D+1 (should NOT count as voice call)
      {
        customerId: 1003,
        eventDate: '2026-11-11',
        channel: 'MESSAGE_ONLY',
        answered: false,
        staffId: 70,
        note: 'nt pc',
        csatScore: null,
      },
    ],
    followupOrders: [
      // Order 102 rebooked on D+3 (same day as CSKH call!)
      { orderId: 202, customerId: 1002, createdDate: '2026-11-13', bookingDate: '2026-11-28' },
      // Order 104 rebooked at shop on D+0 (not called)
      { orderId: 204, customerId: 1004, createdDate: '2026-11-10', bookingDate: '2026-11-29' },
    ],
    // Order 101 also has a 6-day warranty ticket -> should deduplicate to 1 visit with issue
    issueTickets: [{ orderId: 101, kind: 'WARRANTY_6D' }],
    legacyIssueNotes: [],
    surveyRatings: [],
    staffMap,
    teamFilter: 'ALL',
  });

  assert.equal(result.summary.totalVisits, 4);
  assert.equal(result.summary.newLashVisits, 3);
  assert.equal(result.summary.refillLashVisits, 1);
  assert.equal(result.summary.calledD1, 1);
  assert.equal(result.summary.calledD2ToD3, 1);
  assert.equal(result.summary.calledWithin72h, 2);
  assert.equal(result.summary.messageOnlyWithin72h, 1);
  assert.equal(result.summary.notCalledCount, 1);
  assert.equal(result.summary.omicallVerifiedVisits, 1);
  assert.equal(result.summary.crmLogVisits, 1);
  assert.equal(result.summary.answeredWithin72h, 2);
  assert.equal(result.summary.rebookedSameDayAsCall, 1);
  assert.equal(result.summary.rebookedAtShopD0, 1);
  assert.equal(result.summary.issuesTotal, 1);
  assert.equal(result.summary.issuesFromCalls, 1);
  assert.equal(result.summary.issuesFromWarrantyTicket6d, 1);
  assert.equal(result.summary.teams.TELESALES.calledD1, 1);
  assert.equal(result.summary.teams.CSKH.calledD2ToD3, 1);
  assert.equal(result.summary.teams.CSKH.rebookedSameDayAsCall, 1);
});

test('CSKH 24h API routes enforce Zero-Trust Admin-Only RBAC', async () => {
  assert.deepEqual(resolveMenuKeysForApiPath('/api/cskh-24h/report'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.deepEqual(resolveMenuKeysForApiPath('/api/cskh-24h/visits'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.deepEqual(resolveMenuKeysForApiPath('/api/cskh-24h/export'), ['__ADMIN_ONLY_DEFAULT__']);

  const app = Fastify();
  await app.register(jwt, { secret: 'test-secret' });
  app.decorate('prisma', {
    crm: {
      crmStaff: {
        findUnique: async () => ({ role: 'cs', isActive: true }),
        update: async () => ({}),
      },
      crmMenuAccessPolicy: { findMany: async () => [] },
      crmSecurityBlockLog: { create: async () => ({}) },
      crmTeam: { findMany: async () => [] },
    } as SafeAny,
  } as SafeAny);

  await app.register(cskh24hRoutes, { prefix: '/api' });

  const nonAdminToken = app.jwt.sign({
    id: 50,
    username: 'telesales_user',
    displayName: 'Telesales User',
    role: 'telesales',
  });

  const denied = await app.inject({
    method: 'GET',
    url: '/api/cskh-24h/report',
    headers: { authorization: `Bearer ${nonAdminToken}` },
  });
  assert.equal(denied.statusCode, 403);
  await app.close();
});
