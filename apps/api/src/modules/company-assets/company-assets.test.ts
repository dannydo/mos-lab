import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { companyAssetsRoutes } from './routes.js';
import { buildAssetLoginAccounts, buildDesiredFleetStaff, deriveLoginEmail } from './desired-staff.service.js';
import { scrubJobOutput } from './fleet-ops.service.js';

function createMockCrmPrisma(initialState?: {
  assets?: SafeAny[];
  rules?: SafeAny[];
  teams?: SafeAny[];
  staff?: SafeAny[];
  jobs?: SafeAny[];
}) {
  const state = {
    assets: [...(initialState?.assets || [])],
    handovers: [] as SafeAny[],
    rules: [...(initialState?.rules || [])],
    teams: [...(initialState?.teams || [])],
    staff: [...(initialState?.staff || [])],
    jobs: [...(initialState?.jobs || [])],
    agents: [] as SafeAny[],
    nextId: 100,
  };

  const genId = () => {
    state.nextId += 1;
    return state.nextId;
  };

  const crm: SafeAny = {
    $transaction: async (fn: (tx: SafeAny) => Promise<any>) => fn(crm),
    crmStaff: {
      update: async () => ({}),
      findMany: async () => state.staff,
    },
    crmTeam: {
      findMany: async () => state.teams,
    },
    crmFleetAgent: {
      upsert: async ({ where, create, update }: SafeAny) => {
        const idx = state.agents.findIndex((a) => a.agentName === where.agentName);
        if (idx >= 0) {
          state.agents[idx] = { ...state.agents[idx], ...update, updatedAt: new Date() };
          return state.agents[idx];
        }
        const row = { id: genId(), ...create, updatedAt: new Date() };
        state.agents.push(row);
        return row;
      },
      findFirst: async () => state.agents[0] || null,
      findMany: async () => state.agents,
    },
    crmCompanyAsset: {
      count: async ({ where }: SafeAny = {}) => {
        return state.assets.filter((a) => {
          if (!where) return true;
          if (where.status && typeof where.status === 'string' && a.status !== where.status) return false;
          if (where.isFleetManaged !== undefined && Boolean(a.isFleetManaged) !== where.isFleetManaged) return false;
          if (where.fleetOnline !== undefined && Boolean(a.fleetOnline) !== where.fleetOnline) return false;
          return true;
        }).length;
      },
      findMany: async ({ where }: SafeAny = {}) => {
        return state.assets.filter((a) => {
          if (where?.assetCode?.startsWith && !String(a.assetCode).startsWith(where.assetCode.startsWith)) return false;
          if (where?.isFleetManaged !== undefined && Boolean(a.isFleetManaged) !== where.isFleetManaged) return false;
          if (where?.fleetOnline !== undefined && Boolean(a.fleetOnline) !== where.fleetOnline) return false;
          return true;
        });
      },
      findUnique: async ({ where }: SafeAny) => {
        if (where.id !== undefined) return state.assets.find((a) => a.id === where.id) || null;
        if (where.fleetHostname !== undefined)
          return state.assets.find((a) => a.fleetHostname === where.fleetHostname) || null;
        if (where.assetCode !== undefined) return state.assets.find((a) => a.assetCode === where.assetCode) || null;
        return null;
      },
      findFirst: async ({ where }: SafeAny) => {
        if (where?.serialNumber !== undefined) {
          return state.assets.find((a) => a.serialNumber === where.serialNumber) || null;
        }
        return state.assets[0] || null;
      },
      create: async ({ data }: SafeAny) => {
        const now = new Date();
        const row = { id: genId(), createdAt: now, updatedAt: now, currentCustodian: null, ...data };
        state.assets.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = state.assets.findIndex((a) => a.id === where.id);
        if (idx < 0) throw new Error('Not found');
        state.assets[idx] = { ...state.assets[idx], ...data, updatedAt: new Date() };
        return state.assets[idx];
      },
    },
    crmAssetHandover: {
      create: async ({ data }: SafeAny) => {
        const row = { id: genId(), happenedAt: new Date(), fromStaff: null, toStaff: null, actor: null, ...data };
        state.handovers.push(row);
        return row;
      },
    },
    crmFleetAccessRule: {
      findMany: async () => state.rules,
      findFirst: async () => null,
      findUnique: async ({ where }: SafeAny) => state.rules.find((r) => r.id === where.id) || null,
      create: async ({ data }: SafeAny) => {
        const row = { id: genId(), createdAt: new Date(), asset: null, staff: null, ...data };
        state.rules.push(row);
        return row;
      },
      delete: async ({ where }: SafeAny) => {
        state.rules = state.rules.filter((r) => r.id !== where.id);
      },
    },
    crmFleetJob: {
      count: async () => state.jobs.filter((j) => ['PENDING', 'RUNNING'].includes(j.status)).length,
      findMany: async () => state.jobs,
      findFirst: async ({ where }: SafeAny) => state.jobs.find((j) => j.status === where.status) || null,
      findUnique: async ({ where }: SafeAny) => state.jobs.find((j) => j.id === where.id) || null,
      create: async ({ data }: SafeAny) => {
        const row = { id: genId(), createdAt: new Date(), asset: null, requestedBy: null, ...data };
        state.jobs.push(row);
        return row;
      },
      updateMany: async ({ where, data }: SafeAny) => {
        const j = state.jobs.find((x) => x.id === where.id && x.status === where.status);
        if (!j) return { count: 0 };
        Object.assign(j, data);
        return { count: 1 };
      },
      update: async ({ where, data }: SafeAny) => {
        const j = state.jobs.find((x) => x.id === where.id);
        Object.assign(j, data);
        return j;
      },
    },
  };

  return { state, prisma: { crm } };
}

function buildTestApp(role: string, mockCrm: ReturnType<typeof createMockCrmPrisma>) {
  const app = Fastify();
  app.decorate('prisma', mockCrm.prisma as SafeAny);
  app.decorateRequest('jwtVerify', async function () {
    this.user = { id: 1, username: 'tester', displayName: 'Tester', role: role as SafeAny };
  });
  return app;
}

test('Company Assets enforces 2-tier authorization (Admin vs HR vs Telesales/CV)', async () => {
  const mock = createMockCrmPrisma({
    assets: [
      {
        id: 1,
        assetCode: 'WL-PC-0889',
        name: 'office-zorin-0889',
        category: 'PC_WORKSTATION',
        status: 'AVAILABLE',
        isFleetManaged: true,
        fleetHostname: 'office-zorin-0889',
        fleetOnline: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  });

  // 1. Telesales & CV denied everywhere
  for (const deniedRole of ['telesales', 'cv']) {
    const app = buildTestApp(deniedRole, mock);
    await app.register(companyAssetsRoutes);
    const res = await app.inject({ method: 'GET', url: '/company-assets' });
    assert.equal(res.statusCode, 403, `Expected 403 for ${deniedRole}`);
    await app.close();
  }

  // 2. HR can list, create assets, handover, and queue SYNC_STAFF, but gets 403 on LOCK_SCREEN / WEEKLY_UPDATE
  const hrApp = buildTestApp('hr', mock);
  await hrApp.register(companyAssetsRoutes);
  try {
    const listRes = await hrApp.inject({ method: 'GET', url: '/company-assets' });
    assert.equal(listRes.statusCode, 200);

    const createRes = await hrApp.inject({
      method: 'POST',
      url: '/company-assets',
      payload: { name: 'iPhone 15 CSKH', category: 'PHONE' },
    });
    assert.equal(createRes.statusCode, 201);
    assert.equal(createRes.json().asset.assetCode, 'WL-PH-001');

    const syncRes = await hrApp.inject({
      method: 'POST',
      url: '/company-assets/jobs',
      payload: { assetId: 1, jobType: 'SYNC_STAFF' },
    });
    assert.equal(syncRes.statusCode, 201);

    for (const restrictedJob of ['LOCK_SCREEN', 'RESET_PASSWORD', 'WEEKLY_UPDATE', 'PROVISION', 'AUDIT']) {
      const denyRes = await hrApp.inject({
        method: 'POST',
        url: '/company-assets/jobs',
        payload: { assetId: 1, jobType: restrictedJob },
      });
      assert.equal(denyRes.statusCode, 403, `Expected HR to get 403 for ${restrictedJob}`);
    }
  } finally {
    await hrApp.close();
  }

  // 3. Admin can queue LOCK_SCREEN
  const adminApp = buildTestApp('admin', mock);
  await adminApp.register(companyAssetsRoutes);
  try {
    const lockRes = await adminApp.inject({
      method: 'POST',
      url: '/company-assets/jobs',
      payload: { assetId: 1, jobType: 'LOCK_SCREEN' },
    });
    assert.equal(lockRes.statusCode, 201);
    assert.equal(lockRes.json().job.targetHostname, 'office-zorin-0889');
  } finally {
    await adminApp.close();
  }
});

test('Handover transaction updates status & custodian cleanly', async () => {
  const mock = createMockCrmPrisma({
    assets: [
      {
        id: 10,
        assetCode: 'WL-LT-001',
        name: 'MacBook Air M3',
        category: 'LAPTOP',
        status: 'AVAILABLE',
        currentCustodianStaffId: null,
        currentDepartment: null,
        isFleetManaged: false,
        fleetOnline: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  });
  const app = buildTestApp('hr', mock);
  await app.register(companyAssetsRoutes);
  try {
    const assignRes = await app.inject({
      method: 'POST',
      url: '/company-assets/10/handovers',
      payload: { action: 'ASSIGN', toStaffId: 22, toDepartment: 'BK_TELESALES', conditionNote: 'Mới 99%' },
    });
    assert.equal(assignRes.statusCode, 201);
    assert.equal(assignRes.json().asset.status, 'IN_USE');
    assert.equal(assignRes.json().asset.currentCustodianStaffId, 22);

    const returnRes = await app.inject({
      method: 'POST',
      url: '/company-assets/10/handovers',
      payload: { action: 'RETURN', conditionNote: 'Hoạt động bình thường' },
    });
    assert.equal(returnRes.statusCode, 201);
    assert.equal(returnRes.json().asset.status, 'AVAILABLE');
    assert.equal(returnRes.json().asset.currentCustodianStaffId, null);
    assert.equal(mock.state.handovers.length, 2);
  } finally {
    await app.close();
  }
});

test('Bridge token auth, heartbeat auto-registration, and secret scrubbing work properly', async () => {
  const prevToken = process.env.FLEET_BRIDGE_TOKEN;
  process.env.FLEET_BRIDGE_TOKEN = 'test-bridge-secret-token-123';
  const mock = createMockCrmPrisma();
  const app = buildTestApp('telesales', mock); // JWT user irrelevant for bridge token routes
  await app.register(companyAssetsRoutes);
  try {
    const noAuth = await app.inject({ method: 'GET', url: '/company-assets/bridge/desired-staff' });
    assert.equal(noAuth.statusCode, 401);

    const badAuth = await app.inject({
      method: 'GET',
      url: '/company-assets/bridge/desired-staff',
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal(badAuth.statusCode, 401);

    const hbRes = await app.inject({
      method: 'POST',
      url: '/company-assets/bridge/heartbeat',
      headers: { authorization: 'Bearer test-bridge-secret-token-123' },
      payload: {
        agentName: 'zorin-ag',
        agentTailscaleIp: '100.82.131.51',
        peers: [
          {
            hostname: 'office-zorin-2a91',
            tailscaleIp: '100.120.10.5',
            osInfo: 'Zorin OS 18.2',
            brand: 'Intel',
            model: 'AIO-H110D39M · Intel Core i5-7400 · 16 GB RAM',
            serialNumber: 'MB-202410102024',
            specsSummary: 'CPU: Intel Core i5-7400 (4 nhân) · RAM: 16 GB',
            provisionedAt: '2026-12-15T16:29:30Z',
            online: true,
          },
        ],
      },
    });
    assert.equal(hbRes.statusCode, 200);
    assert.equal(hbRes.json().upserted, 1);
    assert.equal(mock.state.assets.length, 1);
    assert.equal(mock.state.assets[0].assetCode, 'WL-PC-2A91');
    assert.equal(mock.state.assets[0].fleetOnline, true);
    assert.equal(mock.state.assets[0].brand, 'Intel');
    assert.equal(mock.state.assets[0].model, 'AIO-H110D39M · Intel Core i5-7400 · 16 GB RAM');
    assert.equal(mock.state.assets[0].serialNumber, 'MB-202410102024');
    assert.equal(mock.state.assets[0].osInfo, 'Zorin OS 18.2');
    assert.equal(mock.state.assets[0].notes, 'CPU: Intel Core i5-7400 (4 nhân) · RAM: 16 GB');

    // Subsequent generic heartbeat never downgrades OS or overwrites existing hardware fields;
    // duplicate factory serial from a second PC degrades safely to serialNumber=null.
    const hbRes2 = await app.inject({
      method: 'POST',
      url: '/company-assets/bridge/heartbeat',
      headers: { authorization: 'Bearer test-bridge-secret-token-123' },
      payload: {
        agentName: 'zorin-ag',
        peers: [
          {
            hostname: 'office-zorin-2a91',
            tailscaleIp: '100.120.10.5',
            osInfo: 'linux',
            brand: 'OtherBrand',
            model: 'OtherModel',
            specsSummary: 'OtherNotes',
            online: true,
          },
          {
            hostname: 'office-zorin-99bb',
            tailscaleIp: '100.120.10.6',
            osInfo: 'Zorin OS 18.2',
            brand: 'Intel',
            model: 'AIO-H110D39M · Intel Core i5-7400 · 16 GB RAM',
            serialNumber: 'MB-202410102024',
            online: true,
          },
        ],
      },
    });
    assert.equal(hbRes2.statusCode, 200);
    assert.equal(mock.state.assets[0].osInfo, 'Zorin OS 18.2');
    assert.equal(mock.state.assets[0].brand, 'Intel');
    assert.equal(mock.state.assets[0].model, 'AIO-H110D39M · Intel Core i5-7400 · 16 GB RAM');
    assert.equal(mock.state.assets[0].notes, 'CPU: Intel Core i5-7400 (4 nhân) · RAM: 16 GB');
    assert.equal(mock.state.assets[1].assetCode, 'WL-PC-99BB');
    assert.equal(mock.state.assets[1].serialNumber, null);

    // Offline transition on next heartbeat without that peer
    const hbOffline = await app.inject({
      method: 'POST',
      url: '/company-assets/bridge/heartbeat',
      headers: { authorization: 'Bearer test-bridge-secret-token-123' },
      payload: { agentName: 'zorin-ag', peers: [] },
    });
    assert.equal(hbOffline.json().markedOffline, 2);
    assert.equal(mock.state.assets[0].fleetOnline, false);

    assert.equal(
      scrubJobOutput('Authorization: Bearer supersecret password=0901234567 tskey-auth-abc-123'),
      'Authorization: Bearer [REDACTED] password=[REDACTED] tskey-[REDACTED]'
    );
  } finally {
    process.env.FLEET_BRIDGE_TOKEN = prevToken;
    await app.close();
  }
});

test('buildDesiredFleetStaff handles team rules, missing phones, and auto-locks resigned staff', async () => {
  const mock = createMockCrmPrisma({
    staff: [
      {
        id: 22,
        username: 'phuongpb04@gmail.com',
        email: 'phuongpb04@gmail.com',
        displayName: 'Bích Phượng',
        phone: '+84 901 234 567',
        isActive: true,
        employmentStatus: 'ACTIVE',
        legacyStaffId: 501,
      },
      {
        id: 12,
        username: 'damti@gmail.com',
        email: 'damti@gmail.com',
        displayName: 'Đẫm Ti',
        phone: null,
        isActive: true,
        employmentStatus: 'ACTIVE',
        legacyStaffId: null,
      },
      {
        id: 99,
        username: 'nghiviec@gmail.com',
        email: 'nghiviec@gmail.com',
        displayName: 'Nhân Viên Cũ',
        phone: '0987654321',
        isActive: false,
        employmentStatus: 'RESIGNED',
        legacyStaffId: null,
      },
    ],
    teams: [
      {
        id: 4,
        code: 'BK_TELESALES',
        members: [{ crmStaffId: 22, legacyStaffId: 501 }],
      },
    ],
    rules: [
      {
        id: 1,
        assetId: null,
        asset: null,
        targetType: 'TEAM',
        teamCode: 'BK_TELESALES',
        staffId: null,
        isEnabled: true,
      },
      {
        id: 2,
        assetId: 1,
        asset: { fleetHostname: 'office-zorin-0889' },
        targetType: 'STAFF',
        staffId: 12,
        teamCode: null,
        isEnabled: true,
      },
    ],
  });

  const desired = await buildDesiredFleetStaff({ prisma: mock.prisma } as SafeAny);
  const byEmail = new Map(desired.staff.map((s) => [s.email || s.username, s]));

  assert.equal(byEmail.get('nhanvien')?.state, 'present');
  assert.equal(byEmail.get('nhanvien')?.initialPassword, null);

  assert.equal(byEmail.get('phuongpb04@gmail.com')?.state, 'present');
  assert.equal(byEmail.get('phuongpb04@gmail.com')?.initialPassword, '0901234567');
  assert.deepEqual(byEmail.get('phuongpb04@gmail.com')?.hosts, ['all']);

  assert.equal(byEmail.get('damti@gmail.com')?.state, 'locked');
  assert.equal(byEmail.get('damti@gmail.com')?.reason, 'MISSING_PHONE');
  assert.deepEqual(byEmail.get('damti@gmail.com')?.hosts, ['office-zorin-0889']);

  assert.equal(byEmail.get('nghiviec@gmail.com')?.state, 'locked');
  assert.equal(byEmail.get('nghiviec@gmail.com')?.reason, 'OFFBOARDED');
  assert.deepEqual(byEmail.get('nghiviec@gmail.com')?.hosts, ['all']);

  assert.equal(
    deriveLoginEmail({ username: 'phuongpb04@gmail.com', email: 'bichphuong@masteros.app', legacyStaffId: 501 }),
    'phuongpb04@gmail.com'
  );

  const machineAccounts = await buildAssetLoginAccounts({ prisma: mock.prisma } as SafeAny, {
    fleetHostname: 'office-zorin-0889',
    custodianStaffId: 22,
  });
  assert.equal(machineAccounts[0]?.isCustodian, true);
  assert.equal(machineAccounts[0]?.loginEmail, 'phuongpb04@gmail.com');
  assert.equal(
    machineAccounts.some((a) => a.reason === 'OFFBOARDED'),
    false
  );
});
