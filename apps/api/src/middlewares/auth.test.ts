import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { isAdminOrSuperAdminRole, isCanonicalSuperAdminIdentity, isSuperAdminRole } from '@mos-lab/shared';
import { invalidateStaffAuthRoleCache, requireAuth, requireSuperAdmin } from './auth.js';

test('Super Admin inherits ordinary Admin authorization while remaining explicit', () => {
  assert.equal(isAdminOrSuperAdminRole('super_admin'), true);
  assert.equal(isAdminOrSuperAdminRole('admin'), true);
  assert.equal(isSuperAdminRole('admin'), false);
  assert.equal(isSuperAdminRole('super_admin'), true);
});

test('only Danny Do canonical account identities bootstrap as Super Admin', () => {
  assert.equal(isCanonicalSuperAdminIdentity({ username: 'admin' }), true);
  assert.equal(isCanonicalSuperAdminIdentity({ email: 'danny.do@wingslashes.com' }), true);
  assert.equal(isCanonicalSuperAdminIdentity({ username: 'another-admin' }), false);
  assert.equal(isCanonicalSuperAdminIdentity(null), false);
  assert.equal(isCanonicalSuperAdminIdentity(undefined), false);
  assert.equal(isCanonicalSuperAdminIdentity({}), false);
});

test('ordinary Admin is rejected by a Super Admin-only guard', async () => {
  let statusCode = 0;
  let payload: unknown;
  const reply = {
    status: (code: number) => {
      statusCode = code;
      return {
        send: (body: unknown) => {
          payload = body;
        },
      };
    },
  };

  await requireSuperAdmin(
    { user: { id: 2, username: 'ops-admin', displayName: 'Ops Admin', role: 'admin' } } as unknown as FastifyRequest,
    reply as unknown as FastifyReply
  );

  assert.equal(statusCode, 403);
  assert.deepEqual(payload, {
    error: 'Forbidden',
    message: 'Chỉ Super Admin (Danny) mới có quyền thực hiện thao tác này.',
  });
});

test('requireAuth syncs downgraded DB role immediately for stale JWT and blocks inactive users', async () => {
  const dbRole = 'cv';
  let dbActive = true;
  const mockCrm = {
    crmStaff: {
      findUnique: async () => ({ role: dbRole, isActive: dbActive }),
      update: async () => ({}),
    },
    crmMenuAccessPolicy: { findMany: async () => [] },
    crmMenuAccessAudit: { create: async () => ({}) },
    crmTeam: { findMany: async () => [] },
    crmTeamMember: { findMany: async () => [] },
  };
  const makeRequest = (url: string) =>
    ({
      url,
      raw: { url },
      method: 'GET',
      ip: '127.0.0.1',
      user: { id: 37, username: 'cnhk.024@gmail.com', displayName: 'Khanh Cao', role: 'cv_plus' },
      jwtVerify: async () => {},
      log: { error: () => {}, warn: () => {} },
      server: { jwt: {}, prisma: { crm: mockCrm } },
    }) as unknown as FastifyRequest;

  const makeReply = () => {
    const state = { statusCode: 200, body: null as unknown };
    const reply = {
      status: (code: number) => {
        state.statusCode = code;
        return {
          send: (body: unknown) => {
            state.body = body;
            return body;
          },
        };
      },
    } as unknown as FastifyReply;
    return { reply, state };
  };

  // 1. Stale JWT says cv_plus, DB says cv -> downgraded in-flight and blocked from /api/staff (403)
  const req1 = makeRequest('/api/staff');
  const res1 = makeReply();
  await requireAuth(req1, res1.reply);
  assert.equal(req1.user.role, 'cv');
  assert.equal(res1.state.statusCode, 403);

  // 2. Allowed CV route (/api/kpi/cv-xoay) succeeds with downgraded role 'cv'
  const req2 = makeRequest('/api/kpi/cv-xoay');
  const res2 = makeReply();
  await requireAuth(req2, res2.reply);
  assert.equal(req2.user.role, 'cv');
  assert.equal(res2.state.statusCode, 200);

  // 3. Invalidating cache picks up deactivated account immediately -> 401
  dbActive = false;
  invalidateStaffAuthRoleCache(37, mockCrm);
  const req3 = makeRequest('/api/kpi/cv-xoay');
  const res3 = makeReply();
  await requireAuth(req3, res3.reply);
  assert.equal(res3.state.statusCode, 401);
});
