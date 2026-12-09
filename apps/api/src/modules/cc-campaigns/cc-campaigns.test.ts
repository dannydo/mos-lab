import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';
import {
  DEFAULT_PARTNER_IKONIC_PRESET,
  DEFAULT_WINGS_CHRISTMAS_PRESET,
  resolveMenuKeysForApiPath,
  type SafeAny,
} from '@mos-lab/shared';
import { checkMenuApiAccess } from '../menu-access/service/menu-access-guard.service.js';
import { ccCampaignRoutes } from './routes.js';

function createInMemoryCrmMock() {
  let campaignSeq = 1;
  let tierSeq = 1;
  let logSeq = 1;

  const campaigns: SafeAny[] = [];
  const tiers: SafeAny[] = [];
  const logs: SafeAny[] = [];

  const partners: SafeAny[] = [];
  const activities: SafeAny[] = [];
  let partnerSeq = 1;
  let activitySeq = 1;

  const crm: SafeAny = {
    crmMarketingPartner: {
      findFirst: async ({ where }: SafeAny) =>
        partners.find((p) => p.deletedAt === null && (!where?.name || p.name === where.name) && (!where?.id || p.id === where.id)) || null,
      create: async ({ data }: SafeAny) => {
        const row = { id: partnerSeq++, ...data, deletedAt: null, createdAt: new Date(), updatedAt: new Date() };
        partners.push(row);
        return row;
      },
    },
    crmMarketingCampaignActivity: {
      create: async ({ data }: SafeAny) => {
        const row = { id: activitySeq++, ...data, createdAt: new Date() };
        activities.push(row);
        return row;
      },
    },
    crmMarketingCampaignAsset: {
      create: async ({ data }: SafeAny) => ({ id: 1, ...data, createdAt: new Date(), updatedAt: new Date() }),
    },
    crmStaff: {
      findUnique: async () => ({ role: 'admin', isActive: true }),
      update: async () => ({}),
    },
    crmMenuAccessPolicy: {
      findMany: async () => [],
    },
    crmSecurityBlockLog: {
      create: async () => ({}),
    },
    crmTeam: {
      findMany: async () => [],
    },
    crmCcCampaign: {
      findUnique: async ({ where }: SafeAny) => campaigns.find((c) => c.code === where.code || c.id === where.id) || null,
      findUniqueOrThrow: async ({ where, include }: SafeAny) => {
        const found = campaigns.find((c) => c.id === where.id);
        if (!found) throw new Error('Not found');
        return {
          ...found,
          ...(include?.giftTiers ? { giftTiers: tiers.filter((t) => t.campaignId === found.id) } : {}),
          ...(include?.logs ? { logs: logs.filter((l) => l.campaignId === found.id) } : {}),
        };
      },
      findFirst: async ({ where, include }: SafeAny) => {
        const found = campaigns.find((c) => c.id === where.id && (!where.deletedAt || c.deletedAt === null) && c.deletedAt === null);
        if (!found) return null;
        return {
          ...found,
          ...(include?.giftTiers ? { giftTiers: tiers.filter((t) => t.campaignId === found.id) } : {}),
          ...(include?.logs ? { logs: logs.filter((l) => l.campaignId === found.id) } : {}),
        };
      },
      findMany: async ({ where, include }: SafeAny) => {
        return campaigns
          .filter((c) => {
            if (where?.deletedAt === null && c.deletedAt !== null) return false;
            if (where?.campaignType && c.campaignType !== where.campaignType) return false;
            if (where?.status && c.status !== where.status) return false;
            if (where?.id && c.id !== where.id) return false;
            return true;
          })
          .map((c) => {
            const campTiers = tiers
              .filter((t) => t.campaignId === c.id)
              .sort((a, b) => a.thresholdAmount - b.thresholdAmount);
            let campLogs = logs.filter((l) => l.campaignId === c.id);
            const dateFilter = include?.logs?.where?.occurredAt;
            if (dateFilter) {
              campLogs = campLogs.filter((l) => {
                if (dateFilter.gte && l.occurredAt < dateFilter.gte) return false;
                if (dateFilter.lte && l.occurredAt > dateFilter.lte) return false;
                return true;
              });
            }
            return {
              ...c,
              giftTiers: campTiers,
              logs: campLogs,
            };
          });
      },
      create: async ({ data }: SafeAny) => {
        const now = new Date();
        const row = {
          id: campaignSeq++,
          ...data,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        campaigns.push(row);
        return row;
      },
      update: async ({ where, data }: SafeAny) => {
        const idx = campaigns.findIndex((c) => c.id === where.id);
        if (idx < 0) throw new Error('Not found');
        campaigns[idx] = { ...campaigns[idx], ...data, updatedAt: new Date() };
        return campaigns[idx];
      },
    },
    crmCcCampaignGiftTier: {
      createMany: async ({ data }: SafeAny) => {
        const now = new Date();
        for (const item of data) {
          tiers.push({ id: tierSeq++, ...item, createdAt: now, updatedAt: now });
        }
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
      findMany: async ({ where }: SafeAny) => {
        return logs
          .filter((l) => {
            if (where?.campaignId && l.campaignId !== where.campaignId) return false;
            if (where?.occurredAt?.gte && l.occurredAt < where.occurredAt.gte) return false;
            if (where?.occurredAt?.lte && l.occurredAt > where.occurredAt.lte) return false;
            return true;
          })
          .sort((a, b) => b.id - a.id);
      },
      findUnique: async ({ where }: SafeAny) => logs.find((l) => l.id === where.id) || null,
      create: async ({ data }: SafeAny) => {
        const now = new Date();
        const row = { id: logSeq++, ...data, createdAt: now, updatedAt: now };
        logs.push(row);
        return row;
      },
      delete: async ({ where }: SafeAny) => {
        const idx = logs.findIndex((l) => l.id === where.id);
        if (idx >= 0) logs.splice(idx, 1);
      },
    },
    $transaction: async (fn: (tx: SafeAny) => Promise<SafeAny>) => fn(crm),
  };

  return crm;
}

async function buildTestApp() {
  const app = Fastify();
  await app.register(jwt, { secret: 'test-cc-campaign-secret' });
  const crm = createInMemoryCrmMock();
  app.decorate('prisma', { crm, legacy: {} } as SafeAny);
  await app.register(ccCampaignRoutes, { prefix: '/api' });
  await app.ready();
  return app;
}

test('UI-010 Zero-Trust guard blocks non-admin roles on /api/cc/campaigns*', async () => {
  const app = await buildTestApp();
  try {
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cc/campaigns'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cc/campaigns/report'), ['__ADMIN_ONLY_DEFAULT__']);

    for (const role of ['cc', 'telesales', 'technician', 'manager'] as const) {
      const guard = await checkMenuApiAccess(app, { id: 99, role }, '/api/cc/campaigns', 'GET');
      assert.equal(guard.allowed, false, `Expected menu guard to deny role ${role}`);
      assert.equal(guard.moduleKey, 'admin-only-default');

      const token = app.jwt.sign({ id: 99, username: role, displayName: role, role });
      const res = await app.inject({
        method: 'GET',
        url: '/api/cc/campaigns',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(res.statusCode, 403);
    }
  } finally {
    await app.close();
  }
});

test('Counter Gift Matrix applies HIGHEST_TIER_ONLY and computes Target KPI completion accurately', async () => {
  const app = await buildTestApp();
  try {
    const adminToken = app.jwt.sign({ id: 1, username: 'admin', displayName: 'Danny Admin', role: 'admin' });

    const createCounterRes = await app.inject({
      method: 'POST',
      url: '/api/cc/campaigns',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'THÁNG 12 – WINGS CHRISTMAS',
        campaignType: 'COUNTER_GIFT_MATRIX',
        status: 'ACTIVE',
        periodMonth: '2026-12',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        counterConfig: DEFAULT_WINGS_CHRISTMAS_PRESET,
      },
    });
    assert.equal(createCounterRes.statusCode, 200);
    const createdCounter = createCounterRes.json().campaign;
    assert.equal(createdCounter.counterConfig.tiers.length, 7);
    assert.equal(createdCounter.counterConfig.monthlyTotalTarget, 1_300_000_000);

    // Log 1: Existing customer pays 5,500,000đ -> must resolve ONLY to 5M tier (NOT 2M+3M+4M+5M)
    const log1Res = await app.inject({
      method: 'POST',
      url: `/api/cc/campaigns/${createdCounter.id}/logs`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        occurredAt: '2026-12-08',
        customerName: 'Chị Ngọc Anh',
        customerPhone: '0901234567',
        invoiceCode: 'INV-1208-01',
        customerGroup: 'EXISTING_PACKAGE',
        paymentAmount: 5_500_000,
        staffName: 'CC Mai',
      },
    });
    assert.equal(log1Res.statusCode, 200);
    const log1 = log1Res.json().log;
    assert.equal(log1.matchedThreshold, 5_000_000);
    assert.equal(log1.resolvedGiftCardTier, 'Thương Gia');
    assert.equal(log1.resolvedBuddyTicketCount, 1);
    assert.equal(log1.resolvedVoucherLabel, 'Yeppeum 390K');

    // Log 2: Walk-in customer pays 10,000,000đ -> resolves to 10M tier
    const log2Res = await app.inject({
      method: 'POST',
      url: `/api/cc/campaigns/${createdCounter.id}/logs`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        occurredAt: '2026-12-08',
        customerName: 'Chị Thảo Vy',
        customerGroup: 'WALK_IN_NEW_PACKAGE',
        paymentAmount: 10_000_000,
      },
    });
    assert.equal(log2Res.statusCode, 200);
    const log2 = log2Res.json().log;
    assert.equal(log2.matchedThreshold, 10_000_000);
    assert.equal(log2.resolvedGiftCardTier, 'Hạng Nhất');
    assert.equal(log2.resolvedBuddyTicketCount, 2);
    assert.equal(log2.resolvedVoucherLabel, 'Yeppeum 550K');

    // Create Partner Outreach campaign (IKONIC 40%)
    const createPartnerRes = await app.inject({
      method: 'POST',
      url: '/api/cc/campaigns',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: 'Đối tác IKONIC – Ưu đãi 40%',
        campaignType: 'PARTNER_OUTREACH',
        status: 'ACTIVE',
        periodMonth: '2026-12',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        partnerConfig: {
          ...DEFAULT_PARTNER_IKONIC_PRESET,
          posterFileName: 'ikonic-poster.png',
          posterUrl: 'https://cdn.example.com/ikonic-poster.png',
        },
      },
    });
    assert.equal(createPartnerRes.statusCode, 200);
    const partnerCampaign = createPartnerRes.json().campaign;
    assert.equal(partnerCampaign.partnerConfig.emailStatus, 'NOT_SENT');

    // Log EMAIL_SENT -> automatically transitions emailStatus from NOT_SENT to SENT
    const emailLogRes = await app.inject({
      method: 'POST',
      url: `/api/cc/campaigns/${partnerCampaign.id}/logs`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        occurredAt: '2026-12-08',
        partnerActivityType: 'EMAIL_SENT',
        reachCount: 120,
        conversionCount: 0,
        revenueAmount: 0,
        note: 'Đã gửi mail kèm poster IKONIC',
      },
    });
    assert.equal(emailLogRes.statusCode, 200);

    // Log CUSTOMER_REDEEMED
    const redeemRes = await app.inject({
      method: 'POST',
      url: `/api/cc/campaigns/${partnerCampaign.id}/logs`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        occurredAt: '2026-12-08',
        partnerActivityType: 'CUSTOMER_REDEEMED',
        reachCount: 0,
        conversionCount: 15,
        revenueAmount: 45_000_000,
      },
    });
    assert.equal(redeemRes.statusCode, 200);

    // Verify consolidated report
    const reportRes = await app.inject({
      method: 'GET',
      url: '/api/cc/campaigns/report?dateFrom=2026-12-01&dateTo=2026-12-31',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(reportRes.statusCode, 200);
    const report = reportRes.json();

    assert.equal(report.overview.totalCampaigns, 2);
    assert.equal(report.overview.totalCounterRevenue, 15_500_000);
    assert.equal(report.overview.totalPartnerRevenue, 45_000_000);
    assert.equal(report.overview.totalActualRevenue, 60_500_000);
    assert.equal(report.overview.totalGiftsIssued, 2);
    assert.equal(report.overview.totalBuddyTicketsIssued, 3);
    assert.equal(report.overview.totalVouchersIssued, 2);
    assert.equal(report.overview.totalPartnerReach, 120);
    assert.equal(report.overview.totalPartnerConversions, 15);
    assert.equal(report.overview.partnerConversionRatePct, 12.5);

    const counterSummary = report.counterMatrixSummary[0];
    assert.equal(counterSummary.completionPct, 1.2);
    assert.equal(counterSummary.existingGroupCount, 1);
    assert.equal(counterSummary.walkInGroupCount, 1);
    const tier5m = counterSummary.tierBreakdown.find((t: SafeAny) => t.thresholdAmount === 5_000_000);
    assert.equal(tier5m.totalCount, 1);
    assert.equal(tier5m.existingCount, 1);
    assert.equal(tier5m.walkInCount, 0);

    const partnerSummary = report.partnerOutreachSummary[0];
    assert.equal(partnerSummary.emailStatus, 'SENT');
    assert.equal(partnerSummary.hasPoster, true);
    assert.equal(partnerSummary.completionPct, 50);
  } finally {
    await app.close();
  }
});
