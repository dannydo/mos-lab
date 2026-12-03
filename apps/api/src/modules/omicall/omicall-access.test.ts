import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAdminOrSuperAdminRole,
  isCanonicalSuperAdminIdentity,
  isCskhRole,
  isSuperAdminRole,
  isTelesalesRole,
} from '@mos-lab/shared';
import { resolveGrowthAndOmiCallAccess, resolveOmicallAutoInit } from '../auth/auth-omicall-access.service.js';

function createMockFastify(options: {
  isGrowthTeam?: boolean;
  omicallConfig?: SafeAny;
  roleAutoInit?: boolean;
  poolSlotCount?: number;
}) {
  return {
    log: { error: () => {}, warn: () => {}, info: () => {} },
    prisma: {
      crm: {
        crmStaff: {
          findUnique: async () => ({ legacyStaffId: null }),
        },
        crmTeamMember: {
          findFirst: async () => (options.isGrowthTeam ? { id: 1 } : null),
          findMany: async () => [],
        },
        crmOmicallConfig: {
          findUnique: async () => options.omicallConfig ?? null,
        },
        crmOmicallSipPool: {
          count: async () => options.poolSlotCount ?? 0,
        },
        crmRole: {
          findUnique: async () =>
            options.roleAutoInit === undefined ? null : { omicallAutoInit: options.roleAutoInit },
        },
      },
    },
  } as SafeAny;
}

test('OmiCall role and identity access permissions', () => {
  // Telesales & Booker and CSKH roles
  assert.equal(isTelesalesRole('telesales'), true);
  assert.equal(isTelesalesRole('booker'), true);
  assert.equal(isTelesalesRole('cv'), false);
  assert.equal(isTelesalesRole('cc'), false);
  assert.equal(isTelesalesRole('cs'), false);
  assert.equal(isTelesalesRole('hr'), false);
  assert.equal(isCskhRole('cs'), true);
  assert.equal(isCskhRole('cskh'), true);
  assert.equal(isCskhRole('coca'), true);
  assert.equal(isCskhRole('control'), true);
  assert.equal(isCskhRole('cv'), false);

  // Admin and Super Admin
  assert.equal(isAdminOrSuperAdminRole('admin'), true);
  assert.equal(isAdminOrSuperAdminRole('super_admin'), true);
  assert.equal(isSuperAdminRole('super_admin'), true);
  assert.equal(isSuperAdminRole('admin'), false);
  assert.equal(isAdminOrSuperAdminRole('cv'), false);
  assert.equal(isAdminOrSuperAdminRole('telesales'), false);

  // Canonical Super Admin identities
  assert.equal(isCanonicalSuperAdminIdentity({ username: 'admin' }), true);
  assert.equal(isCanonicalSuperAdminIdentity({ email: 'danny.do@wingslashes.com' }), true);
  assert.equal(isCanonicalSuperAdminIdentity({ username: 'telesales1' }), false);
});

test('resolveGrowthAndOmiCallAccess & resolveOmicallAutoInit distinguish simulation-only Growth vs enabled OmiCall staff', async () => {
  const disabledTelesales = { id: 18, username: 'tele_sim', role: 'telesales', omicallAutoInit: null };
  const simFastify = createMockFastify({
    omicallConfig: { isEnabled: false, extension: '104', sipPassword: 'enc', outboundHotlineMode: 'ROTATE' },
  });
  const simAccess = await resolveGrowthAndOmiCallAccess(simFastify, disabledTelesales);
  assert.equal(simAccess.isGrowthMember, true);
  assert.equal(simAccess.canAccessOmiCall, true);
  assert.equal(simAccess.omicallEnabled, false);
  assert.equal(await resolveOmicallAutoInit(simFastify, disabledTelesales), false);

  const enabledBooker = { id: 22, username: 'booker_real', role: 'booker', omicallAutoInit: null };
  const realFastify = createMockFastify({
    omicallConfig: { isEnabled: true, extension: '106', sipPassword: 'enc', outboundHotlineMode: 'ROTATE' },
  });
  const realAccess = await resolveGrowthAndOmiCallAccess(realFastify, enabledBooker);
  assert.equal(realAccess.isGrowthMember, true);
  assert.equal(realAccess.canAccessOmiCall, true);
  assert.equal(realAccess.omicallEnabled, true);
  assert.equal(await resolveOmicallAutoInit(realFastify, enabledBooker), true);

  const cvStaff = { id: 99, username: 'cv_user', role: 'cv', omicallAutoInit: null };
  const cvFastify = createMockFastify({ omicallConfig: null });
  const cvAccess = await resolveGrowthAndOmiCallAccess(cvFastify, cvStaff);
  assert.equal(cvAccess.isGrowthMember, false);
  assert.equal(cvAccess.canAccessOmiCall, false);
  assert.equal(cvAccess.omicallEnabled, false);
  assert.equal(await resolveOmicallAutoInit(cvFastify, cvStaff), false);

  const disabledCskh = { id: 48, username: 'coca_sim', role: 'coca', omicallAutoInit: null };
  const csSimAccess = await resolveGrowthAndOmiCallAccess(simFastify, disabledCskh);
  assert.equal(csSimAccess.isGrowthMember, true);
  assert.equal(csSimAccess.canAccessOmiCall, true);
  assert.equal(csSimAccess.omicallEnabled, false);
  assert.equal(await resolveOmicallAutoInit(simFastify, disabledCskh), false);

  const enabledCskh = { id: 49, username: 'cs_real', role: 'cs', omicallAutoInit: null };
  const csRealAccess = await resolveGrowthAndOmiCallAccess(realFastify, enabledCskh);
  assert.equal(csRealAccess.isGrowthMember, true);
  assert.equal(csRealAccess.canAccessOmiCall, true);
  assert.equal(csRealAccess.omicallEnabled, true);
  assert.equal(await resolveOmicallAutoInit(realFastify, enabledCskh), true);

  // SHARED_POOL telesales staff gets omicallEnabled=true when pool has active slots, but autoInit stays false
  const poolFastify = createMockFastify({
    omicallConfig: {
      isEnabled: true,
      extension: null,
      sipPassword: null,
      accessMode: 'SHARED_POOL',
      poolGroup: 'TELESALES_POOL',
      outboundHotlineMode: 'ROTATE',
    },
    poolSlotCount: 3,
  });
  const poolAccess = await resolveGrowthAndOmiCallAccess(poolFastify, {
    id: 76,
    username: 'baominh',
    role: 'telesales',
    omicallAutoInit: true,
  });
  assert.equal(poolAccess.omicallEnabled, true);
  assert.equal(poolAccess.omicallAccessMode, 'SHARED_POOL');
  assert.equal(poolAccess.omicallPoolGroup, 'TELESALES_POOL');
  assert.equal(
    await resolveOmicallAutoInit(poolFastify, {
      id: 76,
      username: 'baominh',
      role: 'telesales',
      omicallAutoInit: true,
    }),
    false
  );
});
