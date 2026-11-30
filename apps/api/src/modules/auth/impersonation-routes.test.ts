import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { authRoutes } from './routes.js';

interface MockStaffRecord {
  id: number;
  username: string;
  displayName: string;
  role: string;
  email: string | null;
  staffCode: string | null;
  avatarUrl: string | null;
  legacyStaffId: number | null;
  isActive: boolean;
  omicallAutoInit?: boolean | null;
  createdAt: Date;
  lastLoginAt?: Date | null;
  lastActiveAt?: Date | null;
}

const now = new Date('2026-11-30T00:00:00Z');

const MOCK_STAFF: MockStaffRecord[] = [
  {
    id: 1,
    username: 'danny.do@wingslashes.com',
    displayName: 'Danny Do',
    role: 'super_admin',
    email: 'danny.do@wingslashes.com',
    staffCode: 'SA-01',
    avatarUrl: null,
    legacyStaffId: null,
    isActive: true,
    omicallAutoInit: false,
    createdAt: now,
  },
  {
    id: 2,
    username: 'other.super',
    displayName: 'Other Super',
    role: 'super_admin',
    email: 'other.super@wingslashes.com',
    staffCode: 'SA-02',
    avatarUrl: null,
    legacyStaffId: null,
    isActive: true,
    omicallAutoInit: false,
    createdAt: now,
  },
  {
    id: 3,
    username: 'han.admin',
    displayName: 'Hân Admin',
    role: 'admin',
    email: 'han@wingslashes.com',
    staffCode: 'AD-01',
    avatarUrl: null,
    legacyStaffId: 103,
    isActive: true,
    omicallAutoInit: false,
    createdAt: now,
  },
  {
    id: 4,
    username: 'ngoc.anh',
    displayName: 'Ngọc Anh',
    role: 'cv_plus',
    email: 'ngocanh@wingslashes.com',
    staffCode: 'CV-04',
    avatarUrl: '/avatars/4.jpg',
    legacyStaffId: 104,
    isActive: true,
    omicallAutoInit: true,
    createdAt: now,
  },
  {
    id: 5,
    username: 'linh.sales',
    displayName: 'Linh Telesales',
    role: 'telesales',
    email: 'linh@wingslashes.com',
    staffCode: 'TS-05',
    avatarUrl: null,
    legacyStaffId: 105,
    isActive: true,
    omicallAutoInit: true,
    createdAt: now,
  },
  {
    id: 6,
    username: 'locked.staff',
    displayName: 'Locked Staff',
    role: 'cc',
    email: 'locked@wingslashes.com',
    staffCode: 'CC-06',
    avatarUrl: null,
    legacyStaffId: 106,
    isActive: false,
    omicallAutoInit: false,
    createdAt: now,
  },
];

function createAuthTestApp(jwtUser: Record<string, unknown>) {
  const app = Fastify();
  app.decorate('jwt', {
    sign: (payload: unknown) => `signed-jwt:${JSON.stringify(payload)}`,
  } as never);

  app.decorate('prisma', {
    crm: {
      crmStaff: {
        update: async () => ({}),
        findUnique: async ({ where }: { where: { id: number } }) => MOCK_STAFF.find((s) => s.id === where.id) ?? null,
        findMany: async ({ where }: { where?: { isActive?: boolean } }) =>
          MOCK_STAFF.filter((s) => (where?.isActive === undefined ? true : s.isActive === where.isActive)),
      },
      crmStore: {
        findMany: async () => [
          { legacyClientStoreId: 6, code: 'DT', name: 'Đề Thám' },
          { legacyClientStoreId: 16, code: 'PXL', name: 'Phan Xích Long' },
        ],
      },
      crmRole: {
        findUnique: async () => ({ key: 'telesales', omicallAutoInit: true }),
      },
      crmTeamMember: {
        findMany: async () => [],
      },
      crmImpersonationAudit: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 901, ...data }),
      },
    },
    legacy: {
      user_profile: {
        findFirst: async () => null,
        findMany: async () => [
          { user_id: 104, client_store_id: 6 },
          { user_id: 105, client_store_id: 16 },
        ],
      },
    },
  } as never);

  app.decorateRequest('jwtVerify', async function () {
    this.user = jwtUser as never;
  });

  return app;
}

test('GET /auth/impersonate/targets returns active admin and non-admin staff with store metadata for super_admin', async () => {
  const app = createAuthTestApp({
    id: 1,
    username: 'danny.do@wingslashes.com',
    displayName: 'Danny Do',
    role: 'super_admin',
  });
  await app.register(authRoutes);
  try {
    const res = await app.inject({ method: 'GET', url: '/auth/impersonate/targets' });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { targets: Array<{ id: number; storeCode?: string | null; storeName?: string | null }> };
    assert.deepEqual(
      body.targets.map((t) => t.id),
      [3, 4, 5]
    );
    const cvTarget = body.targets.find((t) => t.id === 4);
    assert.equal(cvTarget?.storeCode, 'DT');
    assert.equal(cvTarget?.storeName, 'Đề Thám');
  } finally {
    await app.close();
  }
});

test('GET /auth/impersonate/targets restricts ordinary admin to active non-admin staff only', async () => {
  const app = createAuthTestApp({
    id: 3,
    username: 'han.admin',
    displayName: 'Hân Admin',
    role: 'admin',
  });
  await app.register(authRoutes);
  try {
    const res = await app.inject({ method: 'GET', url: '/auth/impersonate/targets' });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { targets: Array<{ id: number }> };
    assert.deepEqual(
      body.targets.map((t) => t.id),
      [4, 5]
    );
  } finally {
    await app.close();
  }
});

test('GET /auth/impersonate/targets rejects non-admin and already-impersonating sessions with 403', async () => {
  const nonAdminApp = createAuthTestApp({
    id: 4,
    username: 'ngoc.anh',
    displayName: 'Ngọc Anh',
    role: 'cv_plus',
  });
  await nonAdminApp.register(authRoutes);
  try {
    const res = await nonAdminApp.inject({ method: 'GET', url: '/auth/impersonate/targets' });
    assert.equal(res.statusCode, 403);
  } finally {
    await nonAdminApp.close();
  }

  const impersonatedApp = createAuthTestApp({
    id: 4,
    username: 'ngoc.anh',
    displayName: 'Ngọc Anh',
    role: 'cv_plus',
    impersonatorId: 1,
  });
  await impersonatedApp.register(authRoutes);
  try {
    const res = await impersonatedApp.inject({ method: 'GET', url: '/auth/impersonate/targets' });
    assert.equal(res.statusCode, 403);
  } finally {
    await impersonatedApp.close();
  }
});

test('POST /auth/impersonate forces resolvedOmicallAutoInit to false even when target has OmiCall enabled', async () => {
  const app = createAuthTestApp({
    id: 1,
    username: 'danny.do@wingslashes.com',
    displayName: 'Danny Do',
    role: 'super_admin',
  });
  await app.register(authRoutes);
  try {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/impersonate',
      payload: { userId: 5 },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json() as {
      resolvedOmicallAutoInit: boolean;
      user: { id: number; role: string };
      impersonation: { auditId: number };
    };
    assert.equal(body.user.id, 5);
    assert.equal(body.resolvedOmicallAutoInit, false);
    assert.equal(body.impersonation.auditId, 901);
  } finally {
    await app.close();
  }
});
