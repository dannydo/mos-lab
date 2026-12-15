import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import {
  createDefaultCustomerCare24hSettings,
  getUnconfiguredCare24hFields,
  isNonAdminAllowedDashboardPath,
  resolveMenuKeysForApiPath,
  type SafeAny,
  type UserRole,
} from '@mos-lab/shared';
import { buildCareTaskInsertRows, scanAndCreateDueTasks } from './customer-care-24h-automation.service.js';
import { getCustomerCare24hDashboard } from './customer-care-24h-dashboard.service.js';
import { completeFollowUpRecord, createFollowUpRecord } from './customer-care-24h-follow-up.service.js';
import { createCareIssue, transitionCareIssueStage } from './customer-care-24h-issue.service.js';
import { claimNextCustomer, releaseCareTaskLock } from './customer-care-24h-pool.service.js';
import { getCustomerCare24hSettings, updateCustomerCare24hSettings } from './customer-care-24h-settings.service.js';
import { customerCare24hRoutes } from './routes.js';

function createBaseFastifyMock(overrides: { crm?: Record<string, SafeAny>; legacy?: Record<string, SafeAny> }) {
  const audits: SafeAny[] = [];
  const defaultCrm: Record<string, SafeAny> = {
    crmConfig: {
      findUnique: async () => null,
      upsert: async ({ create }: SafeAny) => ({ id: 1, key: create.key, value: create.value, updatedAt: new Date() }),
    },
    crmStaff: {
      findMany: async () => [{ id: 1, displayName: 'Admin Danny', username: 'admin', role: 'super_admin' }],
      findUnique: async () => ({ role: 'admin', isActive: true }),
      update: async () => ({}),
    },
    crmCustomerCareAuditLog: {
      create: async ({ data }: SafeAny) => {
        const entry = { id: audits.length + 1, ...data, createdAt: new Date() };
        audits.push(entry);
        return entry;
      },
      findMany: async () => audits,
      count: async () => audits.length,
    },
  };

  const mergedCrm: Record<string, SafeAny> = { ...defaultCrm, ...(overrides.crm || {}) };
  mergedCrm.$transaction = async (cb: (tx: SafeAny) => Promise<SafeAny>) => cb(mergedCrm);

  const fastify = {
    prisma: {
      crm: mergedCrm,
      legacy: overrides.legacy || {
        $queryRawUnsafe: async () => [],
      },
    },
    log: {
      info: () => {},
      warn: () => {},
      error: () => {},
    },
    addHook: () => {},
  } as SafeAny;

  return { fastify, audits };
}

test('Customer Care 24h enforces 4-layer Zero-Trust Admin-Only default (UI-010)', async () => {
  assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/dashboard'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/workstation/next'), ['__ADMIN_ONLY_DEFAULT__']);
  assert.deepEqual(resolveMenuKeysForApiPath('/api/customer-care-24h/settings'), ['__ADMIN_ONLY_DEFAULT__']);

  assert.equal(isNonAdminAllowedDashboardPath('/dashboard/customer-care-24h', {}, 'admin'), true);
  assert.equal(isNonAdminAllowedDashboardPath('/dashboard/customer-care-24h', {}, 'super_admin'), true);
  for (const role of ['cs', 'cskh', 'manager', 'telesales', 'cc', 'cv']) {
    assert.equal(
      isNonAdminAllowedDashboardPath(
        '/dashboard/customer-care-24h',
        { 'customer-care-24h': true, 'cs-hub': true },
        role
      ),
      false
    );
  }

  const app = Fastify();
  await app.register(jwt, { secret: 'test-secret' });
  app.decorate('prisma', {
    crm: {
      crmStaff: {
        findUnique: async () => ({ role: 'cskh', isActive: true }),
        update: async () => ({}),
      },
      crmMenuAccessPolicy: { findMany: async () => [] },
      crmSecurityBlockLog: { create: async () => ({}) },
      crmTeam: { findMany: async () => [] },
    } as SafeAny,
  } as SafeAny);

  await app.register(customerCare24hRoutes, { prefix: '/api' });

  for (const role of ['cskh', 'cs', 'telesales', 'manager'] as UserRole[]) {
    const token = app.jwt.sign({
      id: 99,
      username: `${role}_user`,
      displayName: `${role} user`,
      role,
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/customer-care-24h/workstation/next',
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    assert.equal(res.statusCode, 403, `Expected 403 for non-admin role ${role}`);
  }
  await app.close();
});

test('Settings default all unapproved SLA/KPI/FollowUp/Alert parameters to null and log audit on update', async () => {
  const defaults = createDefaultCustomerCare24hSettings();
  assert.equal(defaults.general.triggerDelayHours, 24);
  assert.equal(defaults.dataPool.maxActiveLocksPerStaff, 1);
  assert.equal(defaults.sla.careSlaHours, null);
  assert.equal(defaults.sla.issueResolutionHours, null);
  assert.equal(defaults.sla.dailyCareTargetPerStaff, null);
  assert.equal(defaults.dataPool.followUpDefaultDelayHours, null);
  assert.equal(defaults.dataPool.lockTimeoutMinutes, null);
  assert.equal(defaults.alerts.overdueCareAlertCount, null);

  const unconfigured = getUnconfiguredCare24hFields(defaults);
  assert.ok(unconfigured.length >= 10);

  let storedJson = '';
  const { fastify, audits } = createBaseFastifyMock({
    crm: {
      crmConfig: {
        findUnique: async () =>
          storedJson ? { id: 10, key: 'CUSTOMER_CARE_24H_SETTINGS', value: storedJson, updatedAt: new Date() } : null,
        upsert: async ({ create }: SafeAny) => {
          storedJson = create.value;
          return { id: 10, key: create.key, value: storedJson, updatedAt: new Date() };
        },
      },
    },
  });

  const initial = await getCustomerCare24hSettings(fastify);
  assert.equal(initial.settings.sla.careSlaHours, null);

  const updated = await updateCustomerCare24hSettings(
    fastify,
    {
      ...initial.settings,
      sla: { ...initial.settings.sla, careSlaHours: 12, issueResolutionHours: 48 },
    },
    { id: 1, displayName: 'Danny' }
  );

  assert.equal(updated.settings.sla.careSlaHours, 12);
  assert.equal(updated.settings.sla.issueResolutionHours, 48);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].entityType, 'SETTINGS');
  assert.equal(audits[0].action, 'SETTINGS_UPDATED');
});

test('Automation Engine computes exact 24h dueAt, skips existing orders, and records AUTOMATION_SCAN_COMPLETED audit', async () => {
  const doneAt = new Date('2026-12-13T10:00:00.000Z');
  const rows = buildCareTaskInsertRows(
    [
      {
        orderId: 5001,
        customerId: 901,
        storeId: 6,
        storeName: 'Đề Thám',
        serviceNames: 'Classic Natural',
        serviceCategory: 'NEW',
        technicianId: 12,
        technicianName: 'CV Linh',
        ccStaffId: 5,
        bookerStaffId: 8,
        doneAt,
      },
      {
        orderId: 5002,
        customerId: 902,
        storeId: 6,
        storeName: 'Đề Thám',
        serviceNames: 'Dặm mi',
        serviceCategory: 'REFILL',
        technicianId: 13,
        technicianName: 'CV Hoa',
        ccStaffId: 5,
        bookerStaffId: 8,
        doneAt,
      },
    ],
    new Set([5001]),
    24
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].orderId, 5002);
  assert.equal(rows[0].dueAt.getTime() - rows[0].doneAt.getTime(), 24 * 60 * 60 * 1000);

  let capturedSqlParams: SafeAny[] = [];
  let insertedBatch: SafeAny[] = [];
  const { fastify, audits } = createBaseFastifyMock({
    crm: {
      crmCustomerCareTask: {
        findMany: async () => [{ orderId: 5001 }],
        createMany: async ({ data }: SafeAny) => {
          insertedBatch = data;
          return { count: data.length };
        },
      },
    },
    legacy: {
      $queryRawUnsafe: async (_sql: string, ...params: SafeAny[]) => {
        capturedSqlParams = params;
        return [
          {
            orderId: 5001,
            customerId: 901,
            storeId: 6,
            storeName: 'Đề Thám',
            serviceNames: 'Classic',
            serviceCategory: 'NEW',
            technicianId: 12,
            technicianName: 'CV Linh',
            ccStaffId: 5,
            bookerStaffId: 8,
            doneAt,
          },
          {
            orderId: 5002,
            customerId: 902,
            storeId: 6,
            storeName: 'Đề Thám',
            serviceNames: 'Dặm mi',
            serviceCategory: 'REFILL',
            technicianId: 13,
            technicianName: 'CV Hoa',
            ccStaffId: 5,
            bookerStaffId: 8,
            doneAt,
          },
        ];
      },
    },
  });

  const scanRes = await scanAndCreateDueTasks(fastify, { id: 1, displayName: 'Danny' });
  assert.equal(capturedSqlParams[0], 7);
  assert.equal(capturedSqlParams[1], 1440); // exact 24h in minutes
  assert.equal(scanRes.scannedCompletedOrders, 2);
  assert.equal(scanRes.createdTasks, 1);
  assert.equal(scanRes.skippedExisting, 1);
  assert.equal(insertedBatch[0].orderId, 5002);
  assert.equal(audits[0].action, 'AUTOMATION_SCAN_COMPLETED');
});

test('Atomic Next Customer claim retries on race collision, prevents duplicate locks, reuses active lock, and releases lock', async () => {
  const poolTasks: SafeAny[] = [
    {
      id: 101,
      orderId: 8001,
      customerId: 301,
      storeId: 6,
      storeName: 'Đề Thám',
      serviceNames: 'Classic',
      serviceCategory: 'NEW',
      technicianId: 21,
      technicianName: 'CV An',
      ccStaffId: null,
      bookerStaffId: null,
      doneAt: new Date('2026-12-13T08:00:00Z'),
      dueAt: new Date('2026-12-14T08:00:00Z'),
      status: 'POOL',
      lockedByStaffId: null,
      lockedAt: null,
      lockExpiresAt: null,
      lockVersion: 0,
      handledByStaffId: null,
      completedAt: null,
      careChannel: null,
      careOutcome: null,
      feedbackSentiment: null,
      satisfactionScore: null,
      feedbackTagsJson: null,
      feedbackSummary: null,
      careNote: null,
      attemptCount: 0,
      source: 'AUTO_24H',
      createdAt: new Date(),
    },
    {
      id: 102,
      orderId: 8002,
      customerId: 302,
      storeId: 6,
      storeName: 'Đề Thám',
      serviceNames: 'Volume',
      serviceCategory: 'NEW',
      technicianId: 22,
      technicianName: 'CV Bình',
      ccStaffId: null,
      bookerStaffId: null,
      doneAt: new Date('2026-12-13T09:00:00Z'),
      dueAt: new Date('2026-12-14T09:00:00Z'),
      status: 'POOL',
      lockedByStaffId: null,
      lockedAt: null,
      lockExpiresAt: null,
      lockVersion: 0,
      handledByStaffId: null,
      completedAt: null,
      careChannel: null,
      careOutcome: null,
      feedbackSentiment: null,
      satisfactionScore: null,
      feedbackTagsJson: null,
      feedbackSummary: null,
      careNote: null,
      attemptCount: 0,
      source: 'AUTO_24H',
      createdAt: new Date(),
    },
  ];

  let findFirstCalls = 0;
  const { fastify, audits } = createBaseFastifyMock({
    crm: {
      crmCustomerCareTask: {
        findMany: async ({ where }: SafeAny) => {
          if (where?.status === 'LOCKED' && where?.lockedByStaffId) {
            return poolTasks.filter((t) => t.status === 'LOCKED' && t.lockedByStaffId === where.lockedByStaffId);
          }
          return poolTasks;
        },
        findFirst: async ({ where }: SafeAny) => {
          if (where?.status === 'POOL') {
            findFirstCalls += 1;
            // On first pick, task 101 is candidate, then simulated concurrent worker claims 101 right before updateMany
            return poolTasks.find((t) => t.status === 'POOL' && t.lockedByStaffId === null) || null;
          }
          return null;
        },
        findUnique: async ({ where }: SafeAny) => poolTasks.find((t) => t.id === where.id) || null,
        updateMany: async ({ where, data }: SafeAny) => {
          const target = poolTasks.find((t) => t.id === where.id);
          if (!target) return { count: 0 };
          // Simulate race loss on first claim attempt of task 101
          if (where.id === 101 && findFirstCalls === 1 && where.status === 'POOL') {
            target.status = 'LOCKED';
            target.lockedByStaffId = 777;
            target.lockVersion += 1;
            return { count: 0 };
          }
          if (target.status !== where.status || target.lockVersion !== where.lockVersion) return { count: 0 };
          Object.assign(target, data, {
            lockVersion: target.lockVersion + 1,
          });
          return { count: 1 };
        },
        count: async () => poolTasks.filter((t) => t.status === 'POOL').length,
      },
      crmCustomerCareIssue: {
        findMany: async () => [],
      },
    },
  });

  // First claim loses race on 101, retries and atomically claims 102
  const firstClaim = await claimNextCustomer(fastify, { id: 42, displayName: 'CS Staff', role: 'admin' });
  assert.equal(firstClaim.task?.id, 102);
  assert.equal(firstClaim.reusedActiveLock, false);
  assert.equal(firstClaim.task?.lockedByStaffId, 42);
  assert.equal(
    audits.some((a) => a.action === 'LOCKED_NEXT_CUSTOMER' && a.entityId === 102),
    true
  );

  // Second claim by same staff reuses active lock 102 instead of double-locking
  const secondClaim = await claimNextCustomer(fastify, { id: 42, displayName: 'CS Staff', role: 'admin' });
  assert.equal(secondClaim.task?.id, 102);
  assert.equal(secondClaim.reusedActiveLock, true);

  // Release lock returns 102 to POOL
  await releaseCareTaskLock(fastify, 102, { id: 42, displayName: 'CS Staff', role: 'admin' }, 'Test release');
  assert.equal(poolTasks[1].status, 'POOL');
  assert.equal(poolTasks[1].lockedByStaffId, null);
  assert.equal(
    audits.some((a) => a.action === 'RELEASED_LOCK' && a.entityId === 102),
    true
  );
});

test('Follow-Up lifecycle never inflates initial Care completed count on Dashboard', async () => {
  const followUps: SafeAny[] = [];
  const baseTask = {
    id: 200,
    orderId: 9001,
    customerId: 401,
    storeId: 6,
    storeName: 'Đề Thám',
    serviceNames: 'Volume',
    serviceCategory: 'NEW',
    technicianId: 12,
    technicianName: 'CV Linh',
    doneAt: new Date(),
    dueAt: new Date(),
    status: 'COMPLETED',
    handledByStaffId: 5,
    lockedByStaffId: null,
    careOutcome: 'CONNECTED_SATISFIED',
    feedbackSentiment: 'POSITIVE',
    satisfactionScore: 5,
  };

  const { fastify, audits } = createBaseFastifyMock({
    crm: {
      crmCustomerCareTask: {
        findUnique: async () => baseTask,
        findMany: async () => [baseTask],
      },
      crmCustomerCareFollowUp: {
        findFirst: async () => (followUps.length ? followUps[followUps.length - 1] : null),
        create: async ({ data }: SafeAny) => {
          const fu = { id: followUps.length + 1, ...data, createdAt: new Date() };
          followUps.push(fu);
          return fu;
        },
        findUnique: async ({ where }: SafeAny) => {
          const found = followUps.find((f) => f.id === where.id);
          return found ? { ...found, careTask: baseTask } : null;
        },
        update: async ({ where, data }: SafeAny) => {
          const found = followUps.find((f) => f.id === where.id);
          Object.assign(found, data);
          return found;
        },
        findMany: async () => followUps,
      },
      crmCustomerCareIssue: {
        findMany: async () => [],
      },
    },
  });

  const fu1 = await createFollowUpRecord(
    fastify,
    {
      careTaskId: 200,
      triggerReason: 'CUSTOMER_REQUEST',
      scheduledAt: new Date().toISOString(),
      note: 'Hẹn hỏi lại sau 3 ngày',
    },
    { id: 5, displayName: 'CS Staff' }
  );
  assert.equal(fu1.sequenceNo, 1);

  await completeFollowUpRecord(
    fastify,
    fu1.id,
    { outcome: 'CONNECTED_SATISFIED', note: 'Khách hài lòng' },
    { id: 5, displayName: 'CS Staff' }
  );

  const dash = await getCustomerCare24hDashboard(fastify, {});
  assert.equal(dash.summary.completedCount, 1); // Still 1 initial Care task, NOT 2!
  assert.equal(dash.summary.followUpCompletedCount, 1);
  assert.equal(dash.summary.slaOverdueCareCount, null); // Unconfigured SLA stays null
  assert.equal(
    audits.some((a) => a.action === 'FOLLOW_UP_CREATED'),
    true
  );
  assert.equal(
    audits.some((a) => a.action === 'FOLLOW_UP_COMPLETED'),
    true
  );
});

test('Customer Issue 5-stage lifecycle leaves slaDueAt null when SLA unconfigured and records full audit trail', async () => {
  const issues: SafeAny[] = [];
  const { fastify, audits } = createBaseFastifyMock({
    crm: {
      crmCustomerCareIssue: {
        findFirst: async () => (issues.length ? issues[issues.length - 1] : null),
        create: async ({ data }: SafeAny) => {
          const created = {
            id: issues.length + 1,
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          issues.push(created);
          return created;
        },
        findUnique: async ({ where }: SafeAny) => issues.find((i) => i.id === where.id) || null,
        update: async ({ where, data }: SafeAny) => {
          const found = issues.find((i) => i.id === where.id);
          Object.assign(found, data, { updatedAt: new Date() });
          return found;
        },
      },
    },
  });

  const created = await createCareIssue(
    fastify,
    {
      careTaskId: 10,
      customerId: 500,
      orderId: 7777,
      category: 'LASH_QUALITY',
      severity: 'HIGH',
      title: 'Khách phản ánh rụng mi góc ngoài',
      description: 'Cần kiểm tra và mời khách dặm bảo hành',
    },
    { id: 1, displayName: 'Danny' }
  );

  assert.equal(created.stage, 'RECEIVED');
  assert.equal(created.slaDueAt, null);

  await transitionCareIssueStage(
    fastify,
    created.id,
    { stage: 'CLASSIFIED', category: 'WARRANTY', severity: 'URGENT' },
    { id: 1, displayName: 'Danny' }
  );
  await transitionCareIssueStage(
    fastify,
    created.id,
    { stage: 'TRANSFERRED', assignedDepartment: 'BRANCH_MANAGER', assignedStaffId: 1 },
    { id: 1, displayName: 'Danny' }
  );
  await transitionCareIssueStage(
    fastify,
    created.id,
    { stage: 'RESOLVED', resolutionSummary: 'Đã hẹn khách qua chi nhánh dặm bảo hành miễn phí' },
    { id: 1, displayName: 'Danny' }
  );
  const verified = await transitionCareIssueStage(
    fastify,
    created.id,
    {
      stage: 'VERIFIED_CLOSED',
      customerSatisfiedAfterFix: true,
      customerVerificationNote: 'Khách xác nhận rất hài lòng sau khi dặm lại',
    },
    { id: 1, displayName: 'Danny' }
  );

  assert.equal(verified.stage, 'VERIFIED_CLOSED');
  assert.equal(verified.customerSatisfiedAfterFix, true);
  assert.deepEqual(
    audits.map((a) => a.action),
    ['ISSUE_CREATED', 'ISSUE_CLASSIFIED', 'ISSUE_TRANSFERRED', 'ISSUE_RESOLVED', 'ISSUE_VERIFIED']
  );
});
