process.env.NODE_ENV = 'test';

import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import { generateAssistantFallback } from './ai.service.js';
import {
  buildMarketingHubContextText,
  executeMarketingHubTool,
  runAutoDiagnosticMarketingTools,
} from './marketing-hub-agent.service.js';
import { marketingHubRoutes } from '../cc-campaigns/marketing-hub.routes.js';
import type { SafeAny } from '@mos-lab/shared';

function createMockMarketingCrm() {
  const createdTasks: SafeAny[] = [];
  const sampleCampaignRow = {
    id: 42,
    code: 'CMP-202612-IKONIC-572',
    name: 'IKONIC Welcome Offer 40% OFF',
    campaignType: 'PARTNER_OUTREACH',
    status: 'ACTIVE',
    lifecycleStage: 'PLANNING',
    healthStatus: 'AT_RISK',
    ownerStaffId: 6,
    ownerName: 'Nguyễn Quang Khải',
    partnerId: 7,
    partner: { id: 7, code: 'PRT-IKONIC', name: 'IKONIC', pipelineStage: 'ACTIVE', campaigns: [] },
    description: 'Chiến dịch hợp tác B2B với IKONIC tại Estella Place',
    businessGoal: 'Mở rộng tệp khách B2B IKONIC',
    channelsJson: JSON.stringify(['App IKONIC', 'Landing Page']),
    branchCodesJson: JSON.stringify(['EP']),
    startDate: new Date('2026-12-14'),
    endDate: new Date('2026-12-31'),
    targetRevenue: 50_000_000,
    budgetPlanned: 10_000_000,
    budgetSpent: 3_500_000,
    policyVersion: 1,
    counterConfigJson: null,
    partnerConfigJson: JSON.stringify({
      partnerName: 'IKONIC',
      offerSummary: 'Giảm 40% dịch vụ nối mi',
      emailStatus: 'DRAFT',
    }),
    giftTiers: [],
    logs: [],
    tasks: [
      {
        id: 101,
        campaignId: 42,
        title: 'Duyệt Key Visual V2',
        description: null,
        status: 'TODO',
        priority: 'HIGH',
        assigneeStaffId: 6,
        assigneeName: 'Khải',
        dueDate: new Date('2026-12-15'),
        isMilestone: true,
        isLaunchBlocker: true,
        completedAt: null,
        createdByStaffId: 6,
        createdByName: 'Khải',
        createdAt: new Date(),
        updatedAt: new Date(),
        campaign: { name: 'IKONIC Welcome Offer 40% OFF' },
      },
    ],
    assets: [],
    budgetItems: [
      {
        id: 201,
        campaignId: 42,
        category: 'DESIGN_PRODUCTION',
        title: 'Thiết kế Poster & Banner',
        plannedAmount: 5_000_000,
        actualAmount: 3_500_000,
        spentAt: null,
        note: null,
        createdByName: 'Khải',
        createdAt: new Date(),
        campaign: { name: 'IKONIC Welcome Offer 40% OFF' },
      },
    ],
    activities: [],
    template: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  const crm: SafeAny = {
    crmCcCampaign: {
      findMany: async () => [sampleCampaignRow],
      findFirst: async ({ where }: SafeAny) => {
        if (where?.id && Number(where.id) !== 42) return null;
        return sampleCampaignRow;
      },
      update: async ({ data }: SafeAny) => ({ ...sampleCampaignRow, ...data }),
    },
    crmMarketingPartner: {
      findMany: async () => [{ id: 7, pipelineStage: 'ACTIVE' }],
    },
    crmMarketingCampaignTask: {
      findMany: async () => sampleCampaignRow.tasks,
      create: async ({ data }: SafeAny) => {
        const created = {
          id: 999,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
          campaign: { name: sampleCampaignRow.name },
        };
        createdTasks.push(created);
        return created;
      },
    },
    crmMarketingCampaignAsset: {
      count: async () => 0,
    },
    crmMarketingCampaignBudgetItem: {
      findMany: async () => sampleCampaignRow.budgetItems,
    },
  };

  return { crm, createdTasks };
}

test('buildMarketingHubContextText injects active IKONIC campaign & launch readiness', async () => {
  const { crm } = createMockMarketingCrm();
  const contextText = await buildMarketingHubContextText(
    crm,
    {
      module: 'marketing-hub',
      activeTab: 'overview',
      activeCampaignId: 42,
      activeCampaignName: 'IKONIC Welcome Offer 40% OFF',
      userName: 'Nguyễn Quang Khải',
    },
    'Kiểm tra chiến dịch này'
  );

  assert.ok(contextText.includes('<LIVE_MARKETING_HUB_CONTEXT>'));
  assert.ok(contextText.includes('IKONIC Welcome Offer 40% OFF'));
  assert.ok(contextText.includes('Launch Readiness:'));
  assert.ok(contextText.includes('Duyệt Key Visual V2'));
});

test('executeMarketingHubTool supports AUDIT_CAMPAIGN, CHECK_BUDGET, and CREATE_TASK', async () => {
  const { crm, createdTasks } = createMockMarketingCrm();
  const actor = { id: 6, displayName: 'Nguyễn Quang Khải', username: 'khai' };

  const auditRes = await executeMarketingHubTool(crm, { tool: 'AUDIT_CAMPAIGN', campaignId: 42 }, actor);
  assert.equal(auditRes.success, true);
  assert.equal(auditRes.tool, 'AUDIT_CAMPAIGN');
  assert.equal(auditRes.data?.ready, false);

  const budgetRes = await executeMarketingHubTool(crm, { tool: 'CHECK_BUDGET', campaignId: 42 }, actor);
  assert.equal(budgetRes.success, true);
  assert.equal(budgetRes.data?.plannedTotal, 5_000_000);
  assert.equal(budgetRes.data?.actualTotal, 3_500_000);
  assert.equal(budgetRes.data?.remaining, 1_500_000);

  const taskRes = await executeMarketingHubTool(
    crm,
    {
      tool: 'CREATE_TASK',
      campaignId: 42,
      payload: { title: 'Bổ sung file hướng dẫn tracking IKONIC', priority: 'HIGH', isLaunchBlocker: true },
    },
    actor
  );
  assert.equal(taskRes.success, true);
  assert.equal(createdTasks.length, 1);
  assert.equal(createdTasks[0].title, 'Bổ sung file hướng dẫn tracking IKONIC');
});

test('runAutoDiagnosticMarketingTools executes audit and budget checks for /audit-campaign & /budget-check', async () => {
  const { crm } = createMockMarketingCrm();
  const tools = await runAutoDiagnosticMarketingTools({
    crm,
    context: { module: 'marketing-hub', activeCampaignId: 42, activeCampaignName: 'IKONIC Welcome Offer 40% OFF' },
    message: '/audit-campaign Kiểm tra chiến dịch và ngân sách giúp tôi',
    actor: { id: 6, displayName: 'Khải' },
  });

  assert.equal(tools.length, 2);
  assert.equal(tools[0].toolName, 'AUDIT_CAMPAIGN');
  assert.equal(tools[1].toolName, 'CHECK_BUDGET');
});

test('generateAssistantFallback handles Marketing Hub context and returns executable actions', () => {
  const res = generateAssistantFallback(
    'Kiểm tra chiến dịch này và bổ sung những nội dung còn thiếu',
    {
      module: 'marketing-hub',
      moduleLabel: 'Marketing & Sales Hub',
      activeTab: 'overview',
      activeCampaignId: 42,
      activeCampaignName: 'IKONIC Welcome Offer 40% OFF',
      userName: 'Khải',
    },
    '',
    'Launch Readiness: CHƯA ĐẠT — Thiếu: Chưa có tài liệu được duyệt.'
  );

  assert.ok(res.content.includes('IKONIC Welcome Offer 40% OFF'));
  assert.ok(res.content.includes('Chưa đạt Launch Readiness'));
  assert.ok(res.suggestedActions && res.suggestedActions.length >= 2);
  assert.equal(res.suggestedActions[0].type, 'MARKETING_AUDIT_CAMPAIGN');
});

test('POST /marketing-hub/ai-tools/execute enforces admin-only access and executes for admin', async () => {
  const { crm } = createMockMarketingCrm();
  const app = Fastify();
  await app.register(jwt, { secret: 'test-mai-hub-secret' });
  app.decorate('prisma', { crm } as SafeAny);
  await app.register(marketingHubRoutes);
  await app.ready();

  try {
    const staffToken = app.jwt.sign({ id: 6, role: 'cc', displayName: 'Khải', username: 'khai' });
    const forbiddenRes = await app.inject({
      method: 'POST',
      url: '/marketing-hub/ai-tools/execute',
      headers: { authorization: `Bearer ${staffToken}` },
      payload: { tool: 'CHECK_BUDGET', campaignId: 42 },
    });
    assert.equal(forbiddenRes.statusCode, 403);

    const adminToken = app.jwt.sign({ id: 6, role: 'admin', displayName: 'Khải', username: 'khai' });
    const okRes = await app.inject({
      method: 'POST',
      url: '/marketing-hub/ai-tools/execute',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { tool: 'CHECK_BUDGET', campaignId: 42 },
    });
    assert.equal(okRes.statusCode, 200);
    const body = JSON.parse(okRes.body);
    assert.equal(body.success, true);
    assert.equal(body.data.remaining, 1_500_000);
  } finally {
    await app.close();
  }
});
