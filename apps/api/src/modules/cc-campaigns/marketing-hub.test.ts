import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { DEFAULT_WINGS_CHRISTMAS_PRESET, resolveMenuKeysForApiPath, type SafeAny } from '@mos-lab/shared';
import { checkMenuApiAccess } from '../menu-access/service/menu-access-guard.service.js';
import { ccCampaignRoutes } from './routes.js';
import { marketingHubRoutes } from './marketing-hub.routes.js';

function createHubMockCrm() {
  let seq = 1;
  const nextId = () => seq++;

  const templates: SafeAny[] = [];
  const partners: SafeAny[] = [];
  const partnerLogs: SafeAny[] = [];
  const campaigns: SafeAny[] = [];
  const tiers: SafeAny[] = [];
  const logs: SafeAny[] = [];
  const tasks: SafeAny[] = [];
  const assets: SafeAny[] = [];
  const budgetItems: SafeAny[] = [];
  const activities: SafeAny[] = [];

  const hydrateCampaign = (c: SafeAny, include?: SafeAny) => {
    const campTiers = tiers.filter((t) => t.campaignId === c.id).sort((a, b) => a.thresholdAmount - b.thresholdAmount);
    const campLogs = logs.filter((l) => l.campaignId === c.id);
    const campTasks = tasks.filter((t) => t.campaignId === c.id);
    const campAssets = assets.filter((a) => a.campaignId === c.id);
    const campBudgets = budgetItems.filter((b) => b.campaignId === c.id);
    const partner = partners.find((p) => p.id === c.partnerId) || null;
    const template = templates.find((t) => t.id === c.templateId) || null;
    return {
      ...c,
      ...(include?.partner ? { partner: partner ? { ...partner } : null } : {}),
      ...(include?.template ? { template: template ? { ...template } : null } : {}),
      ...(include?.giftTiers ? { giftTiers: campTiers } : {}),
      ...(include?.logs ? { logs: campLogs } : {}),
      ...(include?.tasks ? { tasks: campTasks } : {}),
      ...(include?.assets ? { assets: campAssets } : {}),
      ...(include?.budgetItems ? { budgetItems: campBudgets } : {}),
      ...(include?.activities ? { activities: activities.filter((a) => a.campaignId === c.id) } : {}),
    };
  };

  const crm: SafeAny = {
    crmStaff: { findUnique: async () => ({ role: 'admin', isActive: true }), update: async () => ({}) },
    crmMenuAccessPolicy: { findMany: async () => [] },
    crmSecurityBlockLog: { create: async () => ({}) },
    crmCcCampaignTemplate: {
      count: async () => templates.length,
      findUnique: async ({ where }: SafeAny) =>
        templates.find((t) => (where?.code && t.code === where.code) || (where?.id && t.id === where.id)) || null,
      findFirst: async ({ where }: SafeAny) => templates.find((t) => !where?.id || t.id === where.id) || null,
      findMany: async () => [...templates],
      create: async ({ data }: SafeAny) => {
        const row = {
          id: nextId(),
          ...data,
          isActive: data.isActive ?? true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        templates.push(row);
        return row;
      },
      createMany: async ({ data }: SafeAny) => {
        for (const item of data) {
          if (!templates.some((t) => t.code === item.code)) {
            templates.push({ id: nextId(), ...item, createdAt: new Date(), updatedAt: new Date() });
          }
        }
        return { count: data.length };
      },
    },
    crmMarketingPartner: {
      findUnique: async ({ where }: SafeAny) =>
        partners.find(
          (p) => p.deletedAt === null && ((where?.code && p.code === where.code) || (where?.id && p.id === where.id))
        ) || null,
      findFirst: async ({ where }: SafeAny) =>
        partners.find(
          (p) => p.deletedAt === null && (!where?.id || p.id === where.id) && (!where?.name || p.name === where.name)
        ) || null,
      findMany: async ({ where }: SafeAny) =>
        partners
          .filter((p) => p.deletedAt === null && (!where?.pipelineStage || p.pipelineStage === where.pipelineStage))
          .map((p) => ({
            ...p,
            campaigns: campaigns
              .filter((c) => c.partnerId === p.id && c.deletedAt === null)
              .map((c) => ({ ...c, logs: logs.filter((l) => l.campaignId === c.id) })),
            partnerLogs: partnerLogs.filter((l) => l.partnerId === p.id).map((l) => ({ id: l.id })),
          })),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, deletedAt: null, createdAt: new Date(), updatedAt: new Date() };
        partners.push(row);
        return { ...row, campaigns: [] };
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = partners.findIndex((p) => p.id === where.id);
        partners[idx] = { ...partners[idx], ...data, updatedAt: new Date() };
        return { ...partners[idx], campaigns: [] };
      },
    },
    crmMarketingPartnerLog: {
      findMany: async ({ where }: SafeAny) => partnerLogs.filter((l) => l.partnerId === where.partnerId),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        partnerLogs.push(row);
        return row;
      },
    },
    crmCcCampaign: {
      findUnique: async ({ where }: SafeAny) =>
        campaigns.find((c) => c.code === where.code || c.id === where.id) || null,
      findUniqueOrThrow: async ({ where, include }: SafeAny) => {
        const found = campaigns.find((c) => c.id === where.id);
        if (!found) throw new Error('Not found');
        return hydrateCampaign(found, include);
      },
      findFirst: async ({ where, include }: SafeAny) => {
        const found = campaigns.find((c) => c.id === where.id && c.deletedAt === null);
        return found ? hydrateCampaign(found, include) : null;
      },
      findMany: async ({ where, include }: SafeAny) =>
        campaigns
          .filter((c) => c.deletedAt === null && (!where?.partnerId || c.partnerId === where.partnerId))
          .map((c) => hydrateCampaign(c, include)),
      create: async ({ data }: SafeAny) => {
        const row = {
          id: nextId(),
          policyVersion: 1,
          ...data,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        campaigns.push(row);
        return row;
      },
      update: async ({ where, data, include }: SafeAny) => {
        const idx = campaigns.findIndex((c) => c.id === where.id);
        const nextPolicy = data.policyVersion?.increment
          ? (campaigns[idx].policyVersion || 1) + data.policyVersion.increment
          : (data.policyVersion ?? campaigns[idx].policyVersion);
        campaigns[idx] = { ...campaigns[idx], ...data, policyVersion: nextPolicy, updatedAt: new Date() };
        return hydrateCampaign(campaigns[idx], include);
      },
    },
    crmCcCampaignGiftTier: {
      createMany: async ({ data }: SafeAny) => {
        for (const item of data) tiers.push({ id: nextId(), ...item, createdAt: new Date(), updatedAt: new Date() });
        return { count: data.length };
      },
      deleteMany: async ({ where }: SafeAny) => {
        for (let i = tiers.length - 1; i >= 0; i--) {
          if (tiers[i].campaignId === where.campaignId) tiers.splice(i, 1);
        }
        return { count: 0 };
      },
    },
    crmCcCampaignLog: {
      findMany: async ({ where }: SafeAny) => logs.filter((l) => l.campaignId === where.campaignId),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        logs.push(row);
        return row;
      },
    },
    crmMarketingCampaignTask: {
      findUnique: async ({ where }: SafeAny) => tasks.find((t) => t.id === where.id) || null,
      findMany: async ({ where }: SafeAny) =>
        tasks
          .filter(
            (t) =>
              (!where?.campaignId || t.campaignId === where.campaignId) && (!where?.status || t.status === where.status)
          )
          .map((t) => {
            const c = campaigns.find((x) => x.id === t.campaignId);
            return { ...t, campaign: c ? { name: c.name } : undefined };
          }),
      createMany: async ({ data }: SafeAny) => {
        for (const item of data) tasks.push({ id: nextId(), ...item, createdAt: new Date(), updatedAt: new Date() });
        return { count: data.length };
      },
      create: async ({ data, include }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        tasks.push(row);
        const c = campaigns.find((x) => x.id === row.campaignId);
        return { ...row, ...(include?.campaign ? { campaign: c ? { name: c.name } : undefined } : {}) };
      },
      update: async ({ where, data, include }: SafeAny) => {
        const idx = tasks.findIndex((t) => t.id === where.id);
        tasks[idx] = { ...tasks[idx], ...data, updatedAt: new Date() };
        const c = campaigns.find((x) => x.id === tasks[idx].campaignId);
        return { ...tasks[idx], ...(include?.campaign ? { campaign: c ? { name: c.name } : undefined } : {}) };
      },
      delete: async ({ where }: SafeAny) => {
        const idx = tasks.findIndex((t) => t.id === where.id);
        if (idx >= 0) tasks.splice(idx, 1);
      },
    },
    crmMarketingCampaignAsset: {
      count: async () => assets.length,
      findUnique: async ({ where }: SafeAny) => assets.find((a) => a.id === where.id) || null,
      findMany: async ({ where }: SafeAny) =>
        assets.filter(
          (a) =>
            (!where?.campaignId || a.campaignId === where.campaignId) &&
            (!where?.partnerId || a.partnerId === where.partnerId)
        ),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        assets.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = assets.findIndex((a) => a.id === where.id);
        assets[idx] = { ...assets[idx], ...data, updatedAt: new Date() };
        return assets[idx];
      },
      delete: async ({ where }: SafeAny) => {
        const idx = assets.findIndex((a) => a.id === where.id);
        if (idx >= 0) assets.splice(idx, 1);
      },
    },
    crmMarketingCampaignBudgetItem: {
      findUnique: async ({ where }: SafeAny) => budgetItems.find((b) => b.id === where.id) || null,
      findMany: async ({ where }: SafeAny) =>
        budgetItems.filter((b) => !where?.campaignId || b.campaignId === where.campaignId),
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date(), updatedAt: new Date() };
        budgetItems.push(row);
        return row;
      },
      delete: async ({ where }: SafeAny) => {
        const idx = budgetItems.findIndex((b) => b.id === where.id);
        if (idx >= 0) budgetItems.splice(idx, 1);
      },
    },
    crmMarketingCampaignActivity: {
      create: async ({ data }: SafeAny) => {
        const row = { id: nextId(), ...data, createdAt: new Date() };
        activities.push(row);
        return row;
      },
    },
    $transaction: async (fn: (tx: SafeAny) => Promise<SafeAny>) => fn(crm),
  };

  return crm;
}

async function buildHubApp() {
  const app = Fastify();
  await app.register(jwt, { secret: 'test-hub-secret' });
  await app.register(multipart, { limits: { fileSize: 12 * 1024 * 1024, files: 1 } });
  const crm = createHubMockCrm();
  app.decorate('prisma', { crm, legacy: {} } as SafeAny);
  await app.register(ccCampaignRoutes, { prefix: '/api' });
  await app.register(marketingHubRoutes, { prefix: '/api' });
  await app.ready();
  return app;
}

test('Marketing Hub V1.1 enforces admin-only guard on /api/marketing-hub/*', async () => {
  const app = await buildHubApp();
  try {
    assert.deepEqual(resolveMenuKeysForApiPath('/api/marketing-hub/overview'), ['__ADMIN_ONLY_DEFAULT__']);
    for (const role of ['cc', 'telesales', 'technician'] as const) {
      const guard = await checkMenuApiAccess(app, { id: 88, role }, '/api/marketing-hub/overview', 'GET');
      assert.equal(guard.allowed, false);
      const token = app.jwt.sign({ id: 88, username: role, displayName: role, role });
      const res = await app.inject({
        method: 'GET',
        url: '/api/marketing-hub/overview',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(res.statusCode, 403);
    }
  } finally {
    await app.close();
  }
});

test('Marketing Hub V1.1: Templates, Partner 1->N, Launch Readiness Gate, Clone, Assets & Budget', async () => {
  const app = await buildHubApp();
  try {
    const adminToken = app.jwt.sign({ id: 1, username: 'admin', displayName: 'Nguyễn Quang Khải', role: 'admin' });

    const tplRes = await app.inject({
      method: 'GET',
      url: '/api/marketing-hub/templates',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(tplRes.statusCode, 200);
    assert.equal(tplRes.json().templates.length, 8);

    const partnerRes = await app.inject({
      method: 'POST',
      url: '/api/marketing-hub/partners',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'IKONIC Studio',
        industry: 'Fitness',
        contactPerson: 'Ms. Linh',
        pipelineStage: 'ACTIVE',
        defaultOfferSummary: 'Ưu đãi 40% dịch vụ mi',
      },
    });
    assert.equal(partnerRes.statusCode, 200);
    const partner = partnerRes.json().partner;

    const createCampRes = await app.inject({
      method: 'POST',
      url: '/api/cc/campaigns',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'WINGS XMAS HUB V1.1',
        campaignType: 'COUNTER_GIFT_MATRIX',
        status: 'DRAFT',
        lifecycleStage: 'PLANNING',
        partnerId: partner.id,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        businessGoal: 'Đạt 1.3 tỷ mở gói Noel',
        budgetPlanned: 50_000_000,
        counterConfig: DEFAULT_WINGS_CHRISTMAS_PRESET,
      },
    });
    if (createCampRes.statusCode !== 200)
      throw new Error(`Create failed (${createCampRes.statusCode}): ${createCampRes.body}`);
    const camp = createCampRes.json().campaign;

    // Create a launch-blocker task (TODO) -> LIVE transition MUST be blocked!
    const taskRes = await app.inject({
      method: 'POST',
      url: '/api/marketing-hub/tasks',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        campaignId: camp.id,
        title: 'Duyệt poster tại quầy',
        isLaunchBlocker: true,
        status: 'TODO',
      },
    });
    assert.equal(taskRes.statusCode, 200);
    const task = taskRes.json().task;

    const blockedLiveRes = await app.inject({
      method: 'PATCH',
      url: `/api/cc/campaigns/${camp.id}/lifecycle`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { lifecycleStage: 'LIVE' },
    });
    assert.equal(blockedLiveRes.statusCode, 400);

    // Complete task -> LIVE transition now allowed!
    await app.inject({
      method: 'PATCH',
      url: `/api/marketing-hub/tasks/${task.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { status: 'DONE' },
    });
    const allowedLiveRes = await app.inject({
      method: 'PATCH',
      url: `/api/cc/campaigns/${camp.id}/lifecycle`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { lifecycleStage: 'LIVE', healthStatus: 'ON_TRACK' },
    });
    assert.equal(allowedLiveRes.statusCode, 200);
    assert.equal(allowedLiveRes.json().campaign.lifecycleStage, 'LIVE');

    // Update counter gift tiers -> policyVersion increments to 2
    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/cc/campaigns/${camp.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { counterConfig: DEFAULT_WINGS_CHRISTMAS_PRESET },
    });
    assert.equal(updateRes.statusCode, 200);
    assert.equal(updateRes.json().campaign.policyVersion, 2);

    // Add Asset & Budget
    const assetRes = await app.inject({
      method: 'POST',
      url: '/api/marketing-hub/assets',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        campaignId: camp.id,
        title: 'Standee A3',
        assetType: 'POSTER',
        assetUrl: 'https://cdn.example.com/a3.png',
      },
    });
    assert.equal(assetRes.statusCode, 200);
    const budgetRes = await app.inject({
      method: 'POST',
      url: '/api/marketing-hub/budget',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        campaignId: camp.id,
        category: 'IN_AN',
        title: 'In Gift Card',
        plannedAmount: 10_000_000,
        actualAmount: 8_500_000,
      },
    });
    assert.equal(budgetRes.statusCode, 200);

    // Clone campaign -> starts as DRAFT + IDEA
    const cloneRes = await app.inject({
      method: 'POST',
      url: `/api/cc/campaigns/${camp.id}/clone`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(cloneRes.statusCode, 200);
    const cloned = cloneRes.json().campaign;
    assert.equal(cloned.lifecycleStage, 'PLANNING');
    assert.equal(cloned.status, 'DRAFT');

    // Overview check
    const overviewRes = await app.inject({
      method: 'GET',
      url: '/api/marketing-hub/overview',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(overviewRes.statusCode, 200);
    const overview = overviewRes.json();
    assert.equal(overview.projectOwner, 'Nguyễn Quang Khải');
    assert.equal(overview.totalCampaigns, 2);
    assert.equal(overview.totalPartners, 1);
    assert.equal(overview.totalBudgetSpent, 8_500_000);
  } finally {
    await app.close();
  }
});

test('Marketing Hub Asset Library supports multipart Drag & Drop upload, metadata update, download & delete', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mos-asset-test-'));
  const prevDir = process.env.CC_CAMPAIGN_POSTER_DIR;
  process.env.CC_CAMPAIGN_POSTER_DIR = tmpDir;
  const app = await buildHubApp();
  try {
    const adminToken = app.jwt.sign({ id: 1, username: 'admin', displayName: 'Nguyễn Quang Khải', role: 'admin' });
    const boundary = '----MosTestBoundary7d9';
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

    const bodyParts = [
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\nPoster Noel Standee\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="assetType"\r\n\r\nPOSTER\r\n`),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="noel-standee.png"\r\nContent-Type: image/png\r\n\r\n`
      ),
      pngBytes,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ];
    const payload = Buffer.concat(bodyParts);

    const uploadRes = await app.inject({
      method: 'POST',
      url: '/api/marketing-hub/assets/upload',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload,
    });
    assert.equal(uploadRes.statusCode, 200);
    const uploaded = uploadRes.json().asset;
    assert.equal(uploaded.title, 'Poster Noel Standee');
    assert.equal(uploaded.fileName, 'noel-standee.png');
    assert.equal(uploaded.sizeBytes, pngBytes.length);
    assert.ok(uploaded.assetUrl.startsWith('/cc/campaigns/posters/'));

    const storedName = uploaded.assetUrl.replace('/cc/campaigns/posters/', '');
    assert.equal(fs.existsSync(path.join(tmpDir, storedName)), true);

    // Download file with ?download=1 header
    const dlRes = await app.inject({
      method: 'GET',
      url: `/api${uploaded.assetUrl}?download=1`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(dlRes.statusCode, 200);
    assert.ok(String(dlRes.headers['content-disposition']).includes('attachment'));
    assert.deepEqual(dlRes.rawPayload, pngBytes);

    // Update metadata (rename & type change)
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/marketing-hub/assets/${uploaded.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { title: 'Poster Standee Đã Duyệt', assetType: 'POLICY_DOC', approvalStatus: 'APPROVED' },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().asset.title, 'Poster Standee Đã Duyệt');
    assert.equal(patchRes.json().asset.assetType, 'POLICY_DOC');
    assert.equal(patchRes.json().asset.approvalStatus, 'APPROVED');

    // Delete asset -> removes DB record and file on disk
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/marketing-hub/assets/${uploaded.id}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(fs.existsSync(path.join(tmpDir, storedName)), false);
  } finally {
    await app.close();
    if (prevDir === undefined) delete process.env.CC_CAMPAIGN_POSTER_DIR;
    else process.env.CC_CAMPAIGN_POSTER_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
