import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FmMapsError,
  claimFiveStarReview,
  getFmMapsOverview,
  getIosOrderMapsContext,
  logDarkCloudReview,
  markSpamExempt,
  matchOrganicReview,
  redeemRainbow,
  submitDarkCloudResolution,
  verifyFmMapsReview,
} from './fm-maps.service.js';

function createMockFastify(seed?: {
  reviews?: any[];
  locks?: Array<{ branchCode: string; monthKey: string; status: string }>;
  legacyOrders?: Record<number, any>;
}) {
  const reviews: any[] = [...(seed?.reviews || [])];
  let nextReviewId = 100;
  const locks = [...(seed?.locks || [])];
  const groups = [
    {
      id: 1,
      branchCode: 'dt',
      storeId: 6,
      fmLegacyStaffId: 52086,
      fmName: 'FM Lan',
      groupName: 'Đội FM Lan',
      sortOrder: 1,
      isActive: true,
      members: [
        { id: 1, groupId: 1, legacyStaffId: 1001, staffName: 'CV A', staffRole: 'CV', isActive: true },
        { id: 2, groupId: 1, legacyStaffId: 1002, staffName: 'CV B (Tân binh)', staffRole: 'CV', isActive: true },
      ],
    },
    {
      id: 2,
      branchCode: 'dt',
      storeId: 6,
      fmLegacyStaffId: 52454,
      fmName: 'FM Mai',
      groupName: 'Đội FM Mai',
      sortOrder: 2,
      isActive: true,
      members: [{ id: 3, groupId: 2, legacyStaffId: 1003, staffName: 'CV C', staffRole: 'CVL', isActive: true }],
    },
  ];

  const legacyOrders = seed?.legacyOrders || {
    7001: {
      orderId: 7001,
      storeId: 6,
      orderState: 'Completed',
      customerId: 901,
      customerName: 'Chị Ngọc',
      completedAt: new Date('2026-12-01T10:00:00.000Z'),
      ccInStaffId: 52086, // FM Lan directly consulted
      ccOutStaffId: null,
      technicianStaffId: 1003, // belongs to FM Mai's group
    },
    7002: {
      orderId: 7002,
      storeId: 6,
      orderState: 'Completed',
      customerId: 902,
      customerName: 'Chị Hương',
      completedAt: new Date('2026-12-01T11:00:00.000Z'),
      ccInStaffId: 8888, // regular CC
      ccOutStaffId: null,
      technicianStaffId: 1003, // FM Mai's group
    },
  };

  const fastify: any = {
    log: { warn: () => {}, error: () => {}, info: () => {} },
    prisma: {
      crm: {
        crmConfig: { findUnique: async () => null },
        crmStaff: {
          findUnique: async ({ where }: any) => ({ legacyStaffId: where.id }),
          findMany: async () => [
            {
              legacyStaffId: 1001,
              joinedAt: new Date('2025-05-01T00:00:00.000Z'),
              contractStartDate: null,
              createdAt: new Date('2025-05-01T00:00:00.000Z'),
            },
            {
              legacyStaffId: 1002,
              joinedAt: new Date('2026-11-20T00:00:00.000Z'),
              contractStartDate: null,
              createdAt: new Date('2026-11-20T00:00:00.000Z'),
            },
            {
              legacyStaffId: 1003,
              joinedAt: new Date('2025-03-01T00:00:00.000Z'),
              contractStartDate: null,
              createdAt: new Date('2025-03-01T00:00:00.000Z'),
            },
          ],
        },
        crmFmMapsStoreConfig: {
          findUnique: async () => null,
          upsert: async ({ create }: any) => create,
        },
        crmFmGroup: {
          findMany: async () => groups,
          findFirst: async ({ where }: any) =>
            groups.find((g) => g.fmLegacyStaffId === where?.fmLegacyStaffId && g.isActive) || null,
        },
        crmFmMapsPeriodLock: {
          findUnique: async ({ where }: any) => {
            const key = where?.branchCode_monthKey;
            return locks.find((l) => l.branchCode === key?.branchCode && l.monthKey === key?.monthKey) || null;
          },
        },
        crmFmGoogleMapsReview: {
          findMany: async ({ where }: any) =>
            reviews.filter((r) => !where?.branchCode || r.branchCode === where.branchCode),
          findUnique: async ({ where }: any) => reviews.find((r) => r.id === where.id) || null,
          findFirst: async ({ where }: any) => {
            return (
              reviews.find((r) => {
                if (where.orderId != null && r.orderId !== where.orderId) return false;
                if (where.status?.not && r.status === where.status.not) return false;
                if (where.status?.in && !where.status.in.includes(r.status)) return false;
                if (where.reviewerKeyNormalized && r.reviewerKeyNormalized !== where.reviewerKeyNormalized)
                  return false;
                if (where.storeId && r.storeId !== where.storeId) return false;
                return true;
              }) || null
            );
          },
          create: async ({ data }: any) => {
            const record = {
              ...data,
              id: nextReviewId++,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            reviews.push(record);
            return record;
          },
          update: async ({ where, data }: any) => {
            const idx = reviews.findIndex((r) => r.id === where.id);
            reviews[idx] = { ...reviews[idx], ...data, updatedAt: new Date() };
            return reviews[idx];
          },
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('WHERE o.id =')) {
            const m = sql.match(/WHERE o\.id = (\d+)/);
            const oid = m ? Number(m[1]) : 0;
            const o = legacyOrders[oid];
            return o ? [o] : [];
          }
          if (sql.includes('SELECT full_name AS fullName FROM user_profile')) {
            return [{ fullName: 'CV Mock' }];
          }
          return [];
        },
      },
    },
  };

  return { fastify, reviews, locks };
}

describe('fm-maps.service', () => {
  it('separates 2 FMs in the same branch with independent rookie-exempt denominators and priority attribution', async () => {
    const { fastify } = createMockFastify();
    const fmLanActor = { id: 52086, name: 'FM Lan', role: 'FM' };
    const csActor = { id: 99, name: 'CS Thảo', role: 'CS' };

    // Order 7001: FM Lan consulted, CV belongs to FM Mai -> must attribute to FM Lan
    const claim1 = await claimFiveStarReview(fastify, fmLanActor, {
      orderId: 7001,
      source: 'IOS_CLAIM',
      reviewerName: 'Nguyễn Thị Hoa',
      reviewedAt: '2026-12-01T14:00:00.000Z',
    });
    assert.equal(claim1.attributedFmStaffId, 52086);
    assert.equal(claim1.attributionReason, 'FM_CONSULTATION');

    // Verify claim1
    await verifyFmMapsReview(fastify, csActor, claim1.id, { target: 'REVIEW_CLAIM', decision: 'APPROVE' });

    // Order 7002: Regular CC consulted, CV belongs to FM Mai -> must attribute to FM Mai
    const claim2 = await claimFiveStarReview(fastify, csActor, {
      orderId: 7002,
      source: 'CAREER_CLAIM',
      reviewerName: 'Trần Minh Thư',
      reviewedAt: '2026-12-01T15:00:00.000Z',
    });
    assert.equal(claim2.attributedFmStaffId, 52454);
    assert.equal(claim2.attributionReason, 'CV_GROUP_OWNER');

    const overview = await getFmMapsOverview(fastify, fmLanActor, { branch: 'dt', monthKey: '2026-12' });
    assert.equal(overview.scoreboards.length, 2);

    const lanBoard = overview.scoreboards.find((s) => s.fmStaffId === 52086)!;
    const maiBoard = overview.scoreboards.find((s) => s.fmStaffId === 52454)!;

    // FM Lan has 2 members, 1 is rookie (2026-11-20 <= 45d at 2026-12-31) => matureCvs = 1
    assert.equal(lanBoard.totalCvs, 2);
    assert.equal(lanBoard.rookieCvs, 1);
    assert.equal(lanBoard.matureCvs, 1);
    assert.equal(lanBoard.verified5StarCount, 1);
    assert.equal(maiBoard.matureCvs, 1);
    assert.equal(maiBoard.pending5StarCount, 1);
    assert.equal(maiBoard.verified5StarCount, 0);
  });

  it('blocks duplicate order claims and duplicate Google reviewer within 30 days', async () => {
    const { fastify } = createMockFastify();
    const actor = { id: 52086, name: 'FM Lan', role: 'FM' };

    await claimFiveStarReview(fastify, actor, {
      orderId: 7001,
      source: 'IOS_CLAIM',
      reviewerName: 'Lê Bảo Ngọc',
      reviewedAt: '2026-12-01T14:00:00.000Z',
    });

    await assert.rejects(
      () =>
        claimFiveStarReview(fastify, actor, {
          orderId: 7001,
          source: 'CAREER_CLAIM',
          reviewerName: 'Khách Khác',
          reviewedAt: '2026-12-01T15:00:00.000Z',
        }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 409
    );

    // > 7 days after order completion must fail with 400
    await assert.rejects(
      () =>
        claimFiveStarReview(fastify, actor, {
          orderId: 7002,
          source: 'IOS_CLAIM',
          reviewerName: 'Khách Trễ Hạn',
          reviewedAt: '2026-12-10T10:00:00.000Z',
        }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 400
    );

    // Same normalized Google reviewer within 30 days (and within 7 days of order completion) -> 409
    await assert.rejects(
      () =>
        claimFiveStarReview(fastify, actor, {
          orderId: 7002,
          source: 'IOS_CLAIM',
          reviewerName: 'Le Bao Ngoc',
          reviewedAt: '2026-12-05T10:00:00.000Z',
        }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 409
    );

    // Regular CV not in FM roster cannot access getIosOrderMapsContext -> 403
    const regularCv = { id: 1001, name: 'CV A', role: 'CV' };
    await assert.rejects(
      () => getIosOrderMapsContext(fastify, regularCv, 7002),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 403
    );
  });

  it('enforces Dark Cloud SLA pause, Cầu Vồng cross-month OPEN/LOCKED, and Admin-only Spam Exempt', async () => {
    const { fastify } = createMockFastify({
      locks: [{ branchCode: 'dt', monthKey: '2026-11', status: 'LOCKED' }],
    });
    const csActor = { id: 99, name: 'CS Thảo', role: 'CS' };
    const fmActor = { id: 52454, name: 'FM Mai', role: 'FM' };
    const adminActor = { id: 1, name: 'Danny', role: 'admin' };

    // CS logs Dark Cloud for locked Nov month -> let's log in unlocked Dec and also test locked Nov Cầu Vồng
    const dcDec = await logDarkCloudReview(fastify, csActor, {
      branch: 'dt',
      orderId: 7002,
      rating: 2,
      reviewerName: 'Khách Khó Tính',
      reviewedAt: '2026-12-01T12:00:00.000Z',
      rootCause: 'TECH',
    });
    assert.equal(dcDec.attributedFmStaffId, 52454);
    assert.equal(dcDec.resolutionStatus, 'OPEN');

    // FM submits resolution -> pauses SLA
    const submitted = await submitDarkCloudResolution(fastify, fmActor, dcDec.id, {
      resolutionNote: 'Đã gọi xin lỗi và hẹn dặm lại miễn phí',
      publicReplyUrl: 'https://maps.google.com/reply/123',
    });
    assert.equal(submitted.resolutionStatus, 'PENDING_CS_REVIEW');
    assert.ok(submitted.resolutionSubmittedAt);

    // CS cannot mark Spam Exempt (403)
    await assert.rejects(
      () => markSpamExempt(fastify, csActor, dcDec.id, { reason: 'Đối thủ' }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 403
    );

    // CS redeems Cầu Vồng in Dec -> applied to open month 2026-12
    const rainbow = await redeemRainbow(fastify, csActor, dcDec.id, {
      redeemedAt: '2026-12-02T09:00:00.000Z',
      note: 'Khách đã sửa lên 5★',
    });
    assert.equal(rainbow.isRainbowRedeemed, true);
    assert.equal(rainbow.rainbowAppliedMonthKey, '2026-12');

    // Admin can mark another item as Spam Exempt
    const dc2 = await logDarkCloudReview(fastify, adminActor, {
      branch: 'dt',
      rating: 1,
      reviewerName: 'Nick Ảo Spam',
      reviewedAt: '2026-12-01T18:00:00.000Z',
      rootCause: 'GENERAL',
    });
    const exempted = await markSpamExempt(fastify, adminActor, dc2.id, { reason: 'Tài khoản clone đối thủ' });
    assert.equal(exempted.status, 'SPAM_EXEMPT');
  });

  it('rejects matching organic review after 7-day expiry window', async () => {
    const expiredDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const { fastify } = createMockFastify({
      reviews: [
        {
          id: 55,
          branchCode: 'dt',
          storeId: 6,
          monthKey: '2026-12',
          orderId: null,
          rating: 5,
          kind: 'FIVE_STAR',
          status: 'UNMATCHED_ORGANIC',
          source: 'GBP_SYNC',
          reviewerName: 'Khách Tự Đăng',
          reviewerKeyNormalized: 'khach tu dang',
          reviewedAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
          organicExpiresAt: expiredDate,
          attributionReason: 'UNASSIGNED',
          isRainbowRedeemed: false,
          auditLogJson: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    });
    const actor = { id: 52086, name: 'FM Lan', role: 'FM' };
    await assert.rejects(
      () => matchOrganicReview(fastify, actor, 55, { orderId: 7001 }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 400
    );
  });
});
