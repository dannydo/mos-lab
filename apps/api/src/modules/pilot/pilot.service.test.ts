import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { SafeAny } from '@mos-lab/shared';
import { PilotService } from './pilot.service.js';
import axios from 'axios';

// Exercise the local rules even on machines configured for Gemini.
function useOfflinePilot(t: TestContext) {
  t.mock.method(axios, 'post', async () => {
    throw new Error('Offline pilot fixture');
  });
}

test('PilotService: calculateFinancials with defaults', () => {
  const result = PilotService.calculateFinancials({});
  assert.equal(result.revenue, 990000);
  assert.equal(result.materialCost, 0);
  assert.equal(result.technicianCost, 0);
  assert.equal(result.commissionAmount, 0);
  assert.equal(result.promoAmount, 0);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.totalDirectCost, 0);
  assert.equal(result.contributionMargin, 990000);
});

test('PilotService: calculateFinancials with custom direct costs', () => {
  const result = PilotService.calculateFinancials({
    revenue: 990000,
    materialCost: 50000, // Vật tư
    technicianCost: 150000, // Kỹ thuật trực tiếp
    commissionAmount: 100000, // Commission
    promoAmount: 90000, // Voucher/Khuyến mãi
    refundAmount: 0,
  });

  assert.equal(result.revenue, 990000);
  assert.equal(result.totalDirectCost, 390000);
  assert.equal(result.contributionMargin, 600000);
});

test('PilotService: listSessions computes metrics and aggregations accurately', async () => {
  const mockRecords = [
    {
      id: 1,
      pilotCode: 'DARK_LASHES',
      branchCode: 'detham',
      customerName: 'Nguyễn Thị A',
      customerPhone: '0901234567',
      sessionDate: new Date('2026-09-01'),
      technicianName: 'Cô Đẫm',
      revenue: 990000,
      materialCost: 50000,
      technicianCost: 150000,
      commissionAmount: 100000,
      promoAmount: 0,
      refundAmount: 0,
      totalDirectCost: 300000,
      contributionMargin: 690000,
      followUp24hStatus: 'DONE',
      followUp72hStatus: 'PENDING',
      csatScore: 5,
      issues: null,
      notes: 'Khách rất thích',
      source: 'Facebook',
      createdByStaffId: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 2,
      pilotCode: 'DARK_LASHES',
      branchCode: 'detham',
      customerName: 'Trần Thị B',
      customerPhone: '0907654321',
      sessionDate: new Date('2026-09-02'),
      technicianName: 'Cô Đẫm',
      revenue: 990000,
      materialCost: 50000,
      technicianCost: 150000,
      commissionAmount: 100000,
      promoAmount: 50000,
      refundAmount: 0,
      totalDirectCost: 350000,
      contributionMargin: 640000,
      followUp24hStatus: 'PENDING',
      followUp72hStatus: 'PENDING',
      csatScore: 4,
      issues: 'Mắt hơi cay nhẹ 10p đầu',
      notes: null,
      source: 'Walk-in',
      createdByStaffId: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findMany: async () => mockRecords,
        },
      },
    },
  };

  const response = await PilotService.listSessions(fakeFastify, { pilotCode: 'DARK_LASHES' });

  assert.equal(response.sessions.length, 2);
  assert.equal(response.metrics.targetSessions, 30);
  assert.equal(response.metrics.completedSessions, 2);
  assert.equal(response.metrics.progressPercent, 7); // round((2 / 30) * 100) = 7
  assert.equal(response.metrics.totalRevenue, 1980000);
  assert.equal(response.metrics.totalDirectCost, 650000);
  assert.equal(response.metrics.totalContribution, 1330000);
  assert.equal(response.metrics.avgContributionPerSession, 665000); // 1330000 / 2
  assert.equal(response.metrics.avgContributionMarginPct, 67.2); // (1330000 / 1980000) * 100 = 67.17% -> 67.2%
  assert.equal(response.metrics.avgCsat, 4.5); // (5 + 4) / 2
  assert.equal(response.metrics.ratedSessionsCount, 2);
  assert.equal(response.metrics.pendingFollowUp24hCount, 1);
  assert.equal(response.metrics.pendingFollowUp72hCount, 2);
  assert.equal(response.metrics.totalPendingFollowUpCount, 2);
});

test('PilotService: createSession validates inputs and creates record', async () => {
  let createdData: SafeAny = null;

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          create: async ({ data }: SafeAny) => {
            createdData = data;
            return {
              id: 10,
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
          },
        },
      },
    },
  };

  // Missing customer name throws error
  await assert.rejects(
    async () => {
      await PilotService.createSession(fakeFastify, {
        customerName: '',
        customerPhone: '0901112222',
        sessionDate: '2026-09-03',
      });
    },
    {
      name: 'PilotServiceError',
      message: 'Tên khách hàng không được để trống.',
    }
  );

  // Missing phone throws error
  await assert.rejects(
    async () => {
      await PilotService.createSession(fakeFastify, {
        customerName: 'Lê Thu C',
        customerPhone: '',
        sessionDate: '2026-09-03',
      });
    },
    {
      name: 'PilotServiceError',
      message: 'Số điện thoại khách hàng không được để trống.',
    }
  );

  // Valid creation
  const session = await PilotService.createSession(
    fakeFastify,
    {
      customerName: 'Lê Thu C',
      customerPhone: '0901112222',
      sessionDate: '2026-09-03',
      technicianName: 'Cô Đẫm',
      materialCost: 60000,
      technicianCost: 150000,
    },
    99
  );

  assert.equal(session.customerName, 'Lê Thu C');
  assert.equal(session.revenue, 990000);
  assert.equal(session.totalDirectCost, 210000);
  assert.equal(session.contributionMargin, 780000);
  assert.equal(session.followUp24hStatus, 'PENDING');
  assert.equal(session.followUp72hStatus, 'PENDING');
  assert.equal(createdData.createdByStaffId, 99);
});

test('PilotService: updateSession updates fields and recalculates contribution', async () => {
  let updatedData: SafeAny = null;

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findUnique: async () => ({
            id: 10,
            pilotCode: 'DARK_LASHES',
            branchCode: 'detham',
            customerName: 'Lê Thu C',
            customerPhone: '0901112222',
            sessionDate: new Date('2026-09-03'),
            technicianName: 'Cô Đẫm',
            revenue: 990000,
            materialCost: 60000,
            technicianCost: 150000,
            commissionAmount: 0,
            promoAmount: 0,
            refundAmount: 0,
            totalDirectCost: 210000,
            contributionMargin: 780000,
            followUp24hStatus: 'PENDING',
            followUp72hStatus: 'PENDING',
            csatScore: null,
            issues: null,
            notes: null,
            source: null,
            createdByStaffId: 99,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
          update: async ({ data }: SafeAny) => {
            updatedData = data;
            return {
              id: 10,
              customerName: 'Lê Thu C',
              customerPhone: '0901112222',
              sessionDate: new Date('2026-09-03'),
              technicianName: 'Cô Đẫm',
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
          },
        },
      },
    },
  };

  const updated = await PilotService.updateSession(fakeFastify, 10, {
    materialCost: 80000,
    commissionAmount: 50000,
    followUp24hStatus: 'DONE',
    csatScore: 5,
  });

  assert.ok(updatedData);
  assert.equal(updated.materialCost, 80000);
  assert.equal(updated.commissionAmount, 50000);
  assert.equal(updated.totalDirectCost, 280000); // 80k + 150k + 50k
  assert.equal(updated.contributionMargin, 710000); // 990k - 280k
  assert.equal(updated.followUp24hStatus, 'DONE');
  assert.equal(updated.csatScore, 5);
});

test('PilotService: listMaterials seeds defaults when empty', async () => {
  let seededData: SafeAny[] = [];
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotMaterial: {
          count: async () => 0,
          createMany: async ({ data }: SafeAny) => {
            seededData = data;
          },
          findMany: async () =>
            seededData.map((d, index) => ({
              id: index + 1,
              ...d,
              createdAt: new Date(),
              updatedAt: new Date(),
            })),
        },
      },
    },
  };

  const materials = await PilotService.listMaterials(fakeFastify, 'DARK_LASHES');
  assert.equal(materials.length, 13);
  assert.equal(materials[0].name, 'Thuốc uốn số 1 (Perming Cream)');
  assert.equal(materials[0].costPerUnit, 30000);
  assert.ok(materials.some((m) => m.name === 'Cây chải mi kim loại'));
  assert.ok(materials.some((m) => m.name === 'Keratin dưỡng mi'));
  assert.ok(materials.some((m) => m.name === 'Thuốc nhuộm mi (Lash Tint)'));
});

test('PilotService: seedDefaultMaterials inserts missing defaults without duplicating existing', async () => {
  let createdData: SafeAny[] = [];
  const existingRecords = [
    {
      id: 1,
      pilotCode: 'DARK_LASHES',
      name: 'Thuốc uốn số 1 (Perming Cream)',
      purchasePrice: 450000,
      volume: 15,
      unit: 'ml',
      costPerUnit: 30000,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotMaterial: {
          findMany: async () => [
            ...existingRecords,
            ...createdData.map((d, i) => ({
              id: i + 2,
              ...d,
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            })),
          ],
          createMany: async ({ data }: SafeAny) => {
            createdData = data;
          },
        },
      },
    },
  };

  const materials = await PilotService.seedDefaultMaterials(fakeFastify, 'DARK_LASHES');
  assert.equal(createdData.length, 12);
  assert.equal(materials.length, 13);
});

test('PilotService: createMaterial calculates costPerUnit accurately', async () => {
  let createdData: SafeAny = null;
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotMaterial: {
          create: async ({ data }: SafeAny) => {
            createdData = data;
            return {
              id: 99,
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
          },
        },
      },
    },
  };

  const mat = await PilotService.createMaterial(fakeFastify, {
    name: 'Dưỡng chất Collagen',
    purchasePrice: 500000,
    volume: 25,
    unit: 'ml',
  });

  assert.equal(mat.name, 'Dưỡng chất Collagen');
  assert.equal(mat.costPerUnit, 20000); // 500k / 25ml = 20k/ml
  assert.equal(createdData.costPerUnit, 20000);
});

test('PilotService: createSession with materials calculates total materialCost and session materials', async () => {
  const materialsCatalog = [
    { id: 1, name: 'Thuốc uốn số 1', costPerUnit: 30000, unit: 'ml' },
    { id: 2, name: 'Serum bóng mi', costPerUnit: 19000, unit: 'ml' },
    { id: 3, name: 'Miếng silicon', costPerUnit: 16000, unit: 'cặp' },
  ];

  let _createdSessionData: SafeAny = null;
  let createdSessionMaterials: SafeAny[] = [];

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotMaterial: {
          findUnique: async ({ where }: SafeAny) => {
            return materialsCatalog.find((m) => m.id === where.id) || null;
          },
        },
        crmPilotSession: {
          create: async ({ data }: SafeAny) => {
            _createdSessionData = data;
            return {
              id: 101,
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
          },
        },
        crmPilotSessionMaterial: {
          createMany: async ({ data }: SafeAny) => {
            createdSessionMaterials = data;
          },
        },
      },
    },
  };

  const session = await PilotService.createSession(fakeFastify, {
    customerName: 'Hoàng Oanh',
    customerPhone: '0988776655',
    sessionDate: '2026-09-04',
    technicianCost: 150000,
    materials: [
      { materialId: 1, usageAmount: 1 }, // 30k * 1 = 30k
      { materialId: 2, usageAmount: 1 }, // 19k * 1 = 19k
      { materialId: 3, usageAmount: 1 }, // 16k * 1 = 16k
    ],
  });

  // Total material cost: 30k + 19k + 16k = 65,000đ
  assert.equal(session.materialCost, 65000);
  assert.equal(session.totalDirectCost, 215000); // 65k material + 150k technician
  assert.equal(session.contributionMargin, 775000); // 990k - 215k
  assert.equal(createdSessionMaterials.length, 3);
  assert.equal(createdSessionMaterials[0].calculatedCost, 30000);
  assert.equal(createdSessionMaterials[1].calculatedCost, 19000);
  assert.equal(createdSessionMaterials[2].calculatedCost, 16000);
});

test('PilotService: listSessions computes totalConsumablesCost and avgConsumablesCostPerSession', async () => {
  const mockRecords = [
    {
      id: 1,
      pilotCode: 'DARK_LASHES',
      branchCode: 'detham',
      customerName: 'A',
      customerPhone: '0901',
      sessionDate: new Date('2026-09-01'),
      revenue: 990000,
      materialCost: 65000,
      technicianCost: 150000,
      commissionAmount: 0,
      promoAmount: 0,
      refundAmount: 0,
      totalDirectCost: 215000,
      contributionMargin: 775000,
      followUp24hStatus: 'DONE',
      followUp72hStatus: 'DONE',
      csatScore: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
      materials: [
        {
          id: 1,
          sessionId: 1,
          materialId: 1,
          materialName: 'Thuốc uốn',
          unit: 'ml',
          usageAmount: 1,
          costPerUnit: 30000,
          calculatedCost: 30000,
        },
      ],
    },
    {
      id: 2,
      pilotCode: 'DARK_LASHES',
      branchCode: 'detham',
      customerName: 'B',
      customerPhone: '0902',
      sessionDate: new Date('2026-09-02'),
      revenue: 990000,
      materialCost: 85000,
      technicianCost: 150000,
      commissionAmount: 0,
      promoAmount: 0,
      refundAmount: 0,
      totalDirectCost: 235000,
      contributionMargin: 755000,
      followUp24hStatus: 'DONE',
      followUp72hStatus: 'DONE',
      csatScore: 5,
      createdAt: new Date(),
      updatedAt: new Date(),
      materials: [],
    },
  ];

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findMany: async () => mockRecords,
        },
      },
    },
  };

  const response = await PilotService.listSessions(fakeFastify, { pilotCode: 'DARK_LASHES' });
  assert.equal(response.sessions.length, 2);
  assert.equal(response.metrics.totalConsumablesCost, 150000); // 65k + 85k = 150,000
  assert.equal(response.metrics.avgConsumablesCostPerSession, 75000); // 150,000 / 2 = 75,000
  assert.equal(response.sessions[0].materials?.length, 1);
  assert.equal(response.sessions[0].materials?.[0].calculatedCost, 30000);
});

test('PilotService: 7-step operational flow transitions and validations', async () => {
  let sessionState: SafeAny = {
    id: 101,
    pilotCode: 'DARK_LASHES',
    branchCode: 'detham',
    customerName: 'Hoàng Yến',
    customerPhone: '0988776655',
    sessionDate: new Date('2026-09-24'),
    bookingTime: '10:00',
    bookingNote: 'Khách muốn mi cong tự nhiên',
    technicianName: 'Cô Đẫm',
    status: 'BOOKED',
    checkInAt: null,
    beforePhotoUrl: null,
    serviceDoneAt: null,
    afterPhotoUrl: null,
    feedbackRating: null,
    feedbackNote: null,
    checkOutAt: null,
    totalDurationMinutes: null,
    revenue: 990000,
    materialCost: 0,
    technicianCost: 0,
    commissionAmount: 0,
    promoAmount: 0,
    refundAmount: 0,
    totalDirectCost: 0,
    contributionMargin: 990000,
    followUp24hStatus: 'PENDING',
    followUp72hStatus: 'PENDING',
    csatScore: null,
    issues: null,
    notes: null,
    source: null,
    createdByStaffId: null,
    createdAt: new Date('2026-09-24T10:00:00.000Z'),
    updatedAt: new Date('2026-09-24T10:00:00.000Z'),
  };

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findUnique: async () => sessionState,
          update: async ({ data }: SafeAny) => {
            sessionState = { ...sessionState, ...data };
            return sessionState;
          },
        },
      },
    },
  };

  // Step 2: Check-in
  const checkInRes = await PilotService.checkIn(fakeFastify, 101, '2026-09-24T10:05:00.000Z');
  assert.equal(checkInRes.status, 'CHECKED_IN');
  assert.ok(checkInRes.checkInAt);

  // Step 3 validation: cannot complete service if beforePhoto is missing
  await assert.rejects(
    async () => {
      await PilotService.markServiceDone(fakeFastify, 101);
    },
    {
      name: 'PilotServiceError',
      message: 'Bắt buộc phải chụp/upload ảnh Trước khi làm (Before Photo) trước khi hoàn tất dịch vụ.',
    }
  );

  // Step 3: Before Photo
  const beforePhotoRes = await PilotService.saveBeforePhoto(fakeFastify, 101, 'https://example.com/photos/before.jpg');
  assert.equal(beforePhotoRes.status, 'BEFORE_PHOTO');
  assert.equal(beforePhotoRes.beforePhotoUrl, 'https://example.com/photos/before.jpg');

  // Step 4: Service Done
  const serviceDoneRes = await PilotService.markServiceDone(fakeFastify, 101, '2026-09-24T10:50:00.000Z');
  assert.equal(serviceDoneRes.status, 'SERVICE_DONE');
  assert.ok(serviceDoneRes.serviceDoneAt);

  // Step 5: After Photo
  const afterPhotoRes = await PilotService.saveAfterPhoto(fakeFastify, 101, 'https://example.com/photos/after.jpg');
  assert.equal(afterPhotoRes.status, 'AFTER_PHOTO');
  assert.equal(afterPhotoRes.afterPhotoUrl, 'https://example.com/photos/after.jpg');

  // Check-out must fail if feedback is missing
  await assert.rejects(
    async () => {
      await PilotService.checkOut(fakeFastify, 101, '2026-09-24T11:05:00.000Z');
    },
    {
      name: 'PilotServiceError',
      message: 'Chưa có đánh giá Feedback tại chỗ của khách. Bắt buộc hoàn tất trước khi Check-out.',
    }
  );

  // Feedback validation: rating out of bounds
  await assert.rejects(
    async () => {
      await PilotService.saveFeedback(fakeFastify, 101, 6);
    },
    {
      name: 'PilotServiceError',
      message: 'Đánh giá của khách hàng phải là số từ 1 đến 5 sao.',
    }
  );

  // Step 6: Submit valid feedback
  const feedbackRes = await PilotService.saveFeedback(fakeFastify, 101, 5, 'Dịch vụ rất êm ái, mi đẹp tự nhiên');
  assert.equal(feedbackRes.status, 'FEEDBACK_DONE');
  assert.equal(feedbackRes.feedbackRating, 5);
  assert.equal(feedbackRes.csatScore, 5);
  assert.equal(feedbackRes.feedbackNote, 'Dịch vụ rất êm ái, mi đẹp tự nhiên');

  // Step 7: Check-out and Duration Calculation
  // Check-in was 10:05:00, Check-out is 11:05:00 -> 60 minutes
  const checkOutRes = await PilotService.checkOut(fakeFastify, 101, '2026-09-24T11:05:00.000Z');
  assert.equal(checkOutRes.status, 'CHECKED_OUT');
  assert.ok(checkOutRes.checkOutAt);
  assert.equal(checkOutRes.totalDurationMinutes, 60);
});

test('PilotService: uploadPhoto handles data URIs, raw base64 and external URLs', async () => {
  const fakeFastify: SafeAny = {};

  // Reject empty photo
  await assert.rejects(
    async () => {
      await PilotService.uploadPhoto(fakeFastify, { photoData: '' });
    },
    {
      name: 'PilotServiceError',
      message: 'Dữ liệu ảnh không được để trống.',
    }
  );

  // External URL returned as-is
  const httpRes = await PilotService.uploadPhoto(fakeFastify, {
    photoData: 'https://example.com/avatar.jpg',
  });
  assert.equal(httpRes.photoUrl, 'https://example.com/avatar.jpg');

  // 1x1 transparent png in base64
  const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  // Upload data URI
  const dataUriRes = await PilotService.uploadPhoto(fakeFastify, {
    photoData: `data:image/png;base64,${pngBase64}`,
  });
  assert.match(dataUriRes.photoUrl, /^\/api\/pilot\/media\/[a-f0-9-]+\.png$/);

  // Upload raw base64
  const rawBase64Res = await PilotService.uploadPhoto(fakeFastify, {
    photoData: pngBase64,
    mimeType: 'image/png',
  });
  assert.match(rawBase64Res.photoUrl, /^\/api\/pilot\/media\/[a-f0-9-]+\.png$/);
});

test('PilotService: listSopSteps seeds defaults and formats correctly', async () => {
  let createdData: SafeAny[] = [];
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSopStep: {
          count: async () => 0,
          findMany: async () => {
            if (createdData.length === 0) return [];
            return createdData.map((d, idx) => ({ id: idx + 1, ...d, createdAt: new Date(), updatedAt: new Date() }));
          },
          createMany: async ({ data }: { data: SafeAny[] }) => {
            createdData = [...data];
          },
        },
      },
    },
  };

  const steps = await PilotService.listSopSteps(fakeFastify, 'DARK_LASHES');
  assert.equal(steps.length, 7);
  assert.equal(steps[0].name, 'Kiểm tra & làm sạch mi');
  assert.equal(steps[1].name, 'Làm mềm');
  assert.equal(steps[6].name, 'Vệ sinh & hoàn thiện');
  assert.equal(steps[0].stepOrder, 1);
  assert.equal(steps[0].isActive, true);
});

test('PilotService: createSopStep, updateSopStep, deleteSopStep, and reorderSopSteps', async () => {
  const store: SafeAny[] = [
    { id: 1, pilotCode: 'DARK_LASHES', name: 'Bước 1', stepOrder: 1, targetMinutes: 5, isActive: true },
    { id: 2, pilotCode: 'DARK_LASHES', name: 'Bước 2', stepOrder: 2, targetMinutes: 10, isActive: true },
  ];

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSopStep: {
          findFirst: async () => ({ stepOrder: 2 }),
          findUnique: async ({ where }: { where: { id: number } }) => store.find((s) => s.id === where.id),
          create: async ({ data }: { data: SafeAny }) => {
            const newItem = { id: 3, ...data, createdAt: new Date(), updatedAt: new Date() };
            store.push(newItem);
            return newItem;
          },
          update: async ({ where, data }: { where: { id: number }; data: SafeAny }) => {
            const item = store.find((s) => s.id === where.id);
            if (item) Object.assign(item, data, { updatedAt: new Date() });
            return item;
          },
          findMany: async () => store.filter((s) => s.isActive),
          count: async () => store.length,
        },
      },
      $transaction: async (cb: SafeAny) => cb(fakeFastify.prisma),
    },
  };

  // Create new step
  const created = await PilotService.createSopStep(fakeFastify, {
    name: 'Bước mới thêm',
    description: 'Chi tiết kỹ thuật',
    targetMinutes: 15,
  });
  assert.equal(created.id, 3);
  assert.equal(created.name, 'Bước mới thêm');
  assert.equal(created.stepOrder, 3);

  // Update step
  const updated = await PilotService.updateSopStep(fakeFastify, 3, {
    name: 'Bước đã đổi tên',
    targetMinutes: 20,
  });
  assert.equal(updated.name, 'Bước đã đổi tên');
  assert.equal(updated.targetMinutes, 20);

  // Reorder steps (swap 1 and 2)
  const reordered = await PilotService.reorderSopSteps(fakeFastify, {
    pilotCode: 'DARK_LASHES',
    stepIds: [2, 1, 3],
  });
  const item2 = reordered.find((s) => s.id === 2);
  const item1 = reordered.find((s) => s.id === 1);
  assert.equal(item2?.stepOrder, 1);
  assert.equal(item1?.stepOrder, 2);

  // Delete step (soft-delete)
  const delRes = await PilotService.deleteSopStep(fakeFastify, 3);
  assert.equal(delRes.success, true);
  const item3 = store.find((s) => s.id === 3);
  assert.equal(item3.isActive, false);
});

test('PilotService: ensureSessionSteps initializes steps and takes snapshot of step name', async () => {
  const sessionStepsStore: SafeAny[] = [];
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findUnique: async () => ({
            id: 10,
            pilotCode: 'DARK_LASHES',
            steps: sessionStepsStore,
          }),
        },
        crmPilotSopStep: {
          count: async () => 2,
          findMany: async () => [
            { id: 101, pilotCode: 'DARK_LASHES', name: 'SOP 1', stepOrder: 1, isActive: true },
            { id: 102, pilotCode: 'DARK_LASHES', name: 'SOP 2', stepOrder: 2, isActive: true },
          ],
        },
        crmPilotSessionStep: {
          createMany: async ({ data }: { data: SafeAny[] }) => {
            data.forEach((d, idx) => {
              sessionStepsStore.push({
                id: 1000 + idx,
                ...d,
                startedAt: null,
                finishedAt: null,
                durationSeconds: null,
                note: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              });
            });
          },
          findMany: async () => sessionStepsStore,
        },
      },
    },
  };

  const steps = await PilotService.ensureSessionSteps(fakeFastify, 10);
  assert.equal(steps.length, 2);
  assert.equal(steps[0].stepName, 'SOP 1');
  assert.equal(steps[0].status, 'PENDING');
  assert.equal(steps[1].stepName, 'SOP 2');
  assert.equal(steps[1].stepTemplateId, 102);
});

test('PilotService: startSessionStep, finishSessionStep calculate durationSeconds and total technical time accurately', async () => {
  const startTime = new Date('2026-09-25T10:00:00.000Z');
  const finishTime = new Date('2026-09-25T10:12:34.000Z'); // 12 minutes 34 seconds = 754s

  const stepRecord: SafeAny = {
    id: 501,
    sessionId: 20,
    stepTemplateId: 1,
    stepName: 'Làm mềm',
    stepOrder: 2,
    status: 'PENDING',
    startedAt: null,
    finishedAt: null,
    durationSeconds: null,
    note: null,
  };

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSessionStep: {
          findFirst: async () => stepRecord,
          update: async ({ data }: { data: SafeAny }) => {
            Object.assign(stepRecord, data);
            return stepRecord;
          },
        },
      },
    },
  };

  // Start step
  const started = await PilotService.startSessionStep(fakeFastify, 20, 501, startTime.toISOString());
  assert.equal(started.status, 'RUNNING');
  assert.equal(started.startedAt, startTime.toISOString());
  assert.equal(started.finishedAt, null);

  // Finish step
  const finished = await PilotService.finishSessionStep(
    fakeFastify,
    20,
    501,
    finishTime.toISOString(),
    'Mi sợi dày, giữ thuốc 12p30s'
  );
  assert.equal(finished.status, 'COMPLETED');
  assert.equal(finished.finishedAt, finishTime.toISOString());
  assert.equal(finished.durationSeconds, 754);
  assert.equal(finished.note, 'Mi sợi dày, giữ thuốc 12p30s');

  // Verify formatSession aggregates totalTechnicalDurationSeconds
  const sessionRecord = {
    id: 20,
    pilotCode: 'DARK_LASHES',
    branchCode: 'detham',
    customerName: 'Khách VIP',
    customerPhone: '0912345678',
    sessionDate: new Date('2026-09-25'),
    status: 'SERVICE_DONE',
    revenue: 990000,
    materialCost: 0,
    technicianCost: 0,
    commissionAmount: 0,
    promoAmount: 0,
    refundAmount: 0,
    totalDirectCost: 0,
    contributionMargin: 990000,
    followUp24hStatus: 'PENDING',
    followUp72hStatus: 'PENDING',
    createdAt: new Date(),
    updatedAt: new Date(),
    steps: [
      finished,
      {
        id: 502,
        sessionId: 20,
        stepName: 'Cân bằng pH',
        stepOrder: 3,
        status: 'COMPLETED',
        startedAt: new Date('2026-09-25T10:13:00.000Z'),
        finishedAt: new Date('2026-09-25T10:18:00.000Z'),
        durationSeconds: 300,
      },
    ],
  };

  const formattedSession = PilotService.formatSession(sessionRecord);
  assert.equal(formattedSession.steps?.length, 2);
  // Total technical time = 754 + 300 = 1054 seconds
  assert.equal(formattedSession.totalTechnicalDurationSeconds, 1054);
});

test('PilotService: updateSessionStepNote and resetSessionStep', async () => {
  const stepRecord: SafeAny = {
    id: 601,
    sessionId: 30,
    stepName: 'Dưỡng Keratin',
    stepOrder: 6,
    status: 'COMPLETED',
    startedAt: new Date(),
    finishedAt: new Date(),
    durationSeconds: 300,
    note: 'Ghi chú ban đầu',
  };

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSessionStep: {
          findFirst: async () => stepRecord,
          update: async ({ data }: { data: SafeAny }) => {
            Object.assign(stepRecord, data);
            return stepRecord;
          },
        },
      },
    },
  };

  // Update note
  const updatedNote = await PilotService.updateSessionStepNote(fakeFastify, 30, 601, 'Ghi chú cập nhật mới');
  assert.equal(updatedNote.note, 'Ghi chú cập nhật mới');

  // Reset step
  const reset = await PilotService.resetSessionStep(fakeFastify, 30, 601);
  assert.equal(reset.status, 'PENDING');
  assert.equal(reset.startedAt, null);
  assert.equal(reset.finishedAt, null);
  assert.equal(reset.durationSeconds, null);
});

test('PilotService: listAssessmentCriteria seeds defaults and supports CRUD + reorder', async () => {
  const criteriaStore: SafeAny[] = [];
  let nextId = 1;

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotAssessmentCriterion: {
          count: async () => criteriaStore.length,
          findMany: async ({ where }: SafeAny) => {
            return criteriaStore
              .filter(
                (c) =>
                  c.pilotCode === where.pilotCode && (where.isActive === undefined || c.isActive === where.isActive)
              )
              .sort((a, b) => a.stepOrder - b.stepOrder);
          },
          findFirst: async ({ where }: SafeAny) => {
            const list = criteriaStore
              .filter((c) => c.pilotCode === where.pilotCode)
              .sort((a, b) => b.stepOrder - a.stepOrder);
            return list[0] || null;
          },
          findUnique: async ({ where }: SafeAny) => criteriaStore.find((c) => c.id === where.id) || null,
          createMany: async ({ data }: SafeAny) => {
            for (const item of data) {
              criteriaStore.push({ id: nextId++, ...item });
            }
          },
          create: async ({ data }: SafeAny) => {
            const created = { id: nextId++, ...data };
            criteriaStore.push(created);
            return created;
          },
          update: async ({ where, data }: SafeAny) => {
            const item = criteriaStore.find((c) => c.id === where.id);
            if (item) Object.assign(item, data);
            return item;
          },
        },
        $transaction: async (cb: SafeAny) => cb(fakeFastify.prisma.crm),
      },
    },
  };

  // 1. Initial list seeds 5 default criteria
  const list = await PilotService.listAssessmentCriteria(fakeFastify, 'DARK_LASHES');
  assert.equal(list.length, 5);
  assert.equal(list[0].name, 'Độ dài mi');
  assert.equal(list[1].name, 'Độ dày sợi mi');
  assert.equal(list[2].name, 'Mật độ mi');
  assert.equal(list[3].name, 'Tình trạng sợi mi');
  assert.equal(list[4].name, 'Khả năng tạo form');

  // 2. Create new criterion
  const created = await PilotService.createAssessmentCriterion(fakeFastify, {
    pilotCode: 'DARK_LASHES',
    name: 'Độ kích ứng mắt',
    description: 'Kiểm tra mắt nhạy cảm',
  });
  assert.equal(created.name, 'Độ kích ứng mắt');
  assert.equal(created.stepOrder, 6);

  // 3. Update criterion
  const updated = await PilotService.updateAssessmentCriterion(fakeFastify, created.id, {
    name: 'Độ nhạy cảm của mắt',
  });
  assert.equal(updated.name, 'Độ nhạy cảm của mắt');

  // 4. Reorder criteria
  const reordered = await PilotService.reorderAssessmentCriteria(fakeFastify, {
    pilotCode: 'DARK_LASHES',
    criteriaIds: [created.id, 1, 2, 3, 4, 5],
  });
  assert.equal(reordered[0].id, created.id);
  assert.equal(reordered[0].stepOrder, 1);

  // 5. Delete criterion (soft delete)
  const delRes = await PilotService.deleteAssessmentCriterion(fakeFastify, created.id);
  assert.equal(delRes.success, true);
  const remaining = await PilotService.listAssessmentCriteria(fakeFastify, 'DARK_LASHES');
  assert.equal(remaining.length, 5);
});

test('PilotService: saveAssessment PASS transitions to ASSESSED; FAIL transitions to INELIGIBLE', async () => {
  const sessionRecord: SafeAny = {
    id: 101,
    pilotCode: 'DARK_LASHES',
    customerName: 'Chị Mai',
    customerPhone: '0901234567',
    sessionDate: new Date('2026-09-26'),
    revenue: 990000,
    materialCost: 50000,
    technicianCost: 150000,
    commissionAmount: 50000,
    promoAmount: 0,
    refundAmount: 0,
    totalDirectCost: 250000,
    contributionMargin: 740000,
    status: 'CHECKED_IN',
    checkInAt: new Date('2026-09-26T10:00:00Z'),
    assessmentStatus: null,
    assessmentReason: null,
    assessmentNotes: null,
    assessmentCriteriaJson: null,
    assessedAt: null,
  };

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSession: {
          findUnique: async () => sessionRecord,
          update: async ({ data }: SafeAny) => {
            Object.assign(sessionRecord, data);
            return sessionRecord;
          },
        },
      },
    },
  };

  // 1. FAIL requires reason
  await assert.rejects(
    async () => {
      await PilotService.saveAssessment(fakeFastify, 101, {
        result: 'FAIL',
        reason: '',
      });
    },
    { message: 'Bắt buộc phải nhập Lý do không đủ điều kiện khi đánh giá FAIL.' }
  );

  // 2. PASS advances to ASSESSED
  const passResult = await PilotService.saveAssessment(fakeFastify, 101, {
    result: 'PASS',
    criteriaSnapshot: [
      { criterionId: 1, name: 'Độ dài mi', passed: true },
      { criterionId: 2, name: 'Độ dày sợi mi', passed: true },
    ],
  });
  assert.equal(passResult.status, 'ASSESSED');
  assert.equal(passResult.assessmentStatus, 'PASS');
  assert.equal(passResult.assessmentCriteria?.length, 2);

  // 3. FAIL sets INELIGIBLE with reason and notes
  const failResult = await PilotService.saveAssessment(fakeFastify, 101, {
    result: 'FAIL',
    reason: 'Mi quá mỏng yếu do mới tháo mi nối hôm qua',
    notes: 'Khuyên khách dưỡng mi Keratin 2 tuần rồi quay lại',
    criteriaSnapshot: [
      { criterionId: 1, name: 'Độ dài mi', passed: true },
      { criterionId: 4, name: 'Tình trạng sợi mi', passed: false, note: 'Sợi mi yếu' },
    ],
  });
  assert.equal(failResult.status, 'INELIGIBLE');
  assert.equal(failResult.assessmentStatus, 'FAIL');
  assert.equal(failResult.assessmentReason, 'Mi quá mỏng yếu do mới tháo mi nối hôm qua');
  assert.equal(failResult.assessmentNotes, 'Khuyên khách dưỡng mi Keratin 2 tuần rồi quay lại');

  // 4. checkOut on INELIGIBLE does not require After Photo or Feedback
  const checkedOutFail = await PilotService.checkOut(fakeFastify, 101, '2026-09-26T10:30:00Z');
  assert.equal(checkedOutFail.status, 'INELIGIBLE');
  assert.equal(checkedOutFail.totalDurationMinutes, 30);
  assert.ok(checkedOutFail.checkOutAt);
});

test('PilotAiService: heuristic analysis returns accurate recommendation for healthy lashes', async (t) => {
  useOfflinePilot(t);
  const { PilotAiService } = await import('./pilot-ai.service.js');
  const fakeFastify: SafeAny = {
    log: { warn: () => {}, info: () => {}, error: () => {} },
  };

  const result = await PilotAiService.analyzeLash(fakeFastify, {
    criteriaSnapshot: [
      { criterionId: 1, name: 'Độ dài mi', passed: true, note: '8mm' },
      { criterionId: 2, name: 'Độ dày sợi mi', passed: true, note: 'Trung bình 0.08mm' },
      { criterionId: 3, name: 'Mật độ mi', passed: true, note: 'Dày đều' },
      { criterionId: 4, name: 'Tình trạng sợi mi', passed: true, note: 'Khỏe mạnh' },
      { criterionId: 5, name: 'Khả năng tạo form', passed: true, note: 'Ăn thuốc tốt' },
    ],
    technicianNotes: 'Mi tự nhiên chưa từng uốn hay nối',
  });

  assert.equal(result.modelUsed, 'heuristic-rules-engine');
  assert.equal(result.suitability, 'PASS');
  assert.ok((result.suitabilityScore ?? 0) >= 80);
  assert.ok(result.lashProfile.summary.length > 0);
  assert.ok((result.recommendation.solution1DurationMinutes ?? 0) >= 10);
  assert.ok((result.recommendation.solution2DurationMinutes ?? 0) >= 8);
  assert.ok(['S', 'M', 'L'].includes(result.recommendation.recommendedRodSize ?? ''));
  assert.equal(result.method, 'MACRO_15X');
});

test('PilotAiService: heuristic analysis flags NOT_SUITABLE for severely damaged lashes', async (t) => {
  useOfflinePilot(t);
  const { PilotAiService } = await import('./pilot-ai.service.js');
  const fakeFastify: SafeAny = {
    log: { warn: () => {}, info: () => {}, error: () => {} },
  };

  const result = await PilotAiService.analyzeLash(fakeFastify, {
    criteriaSnapshot: [
      { criterionId: 1, name: 'Độ dài mi', passed: true },
      { criterionId: 2, name: 'Độ dày sợi mi', passed: false, note: 'Quá mỏng' },
      { criterionId: 3, name: 'Mật độ mi', passed: true },
      { criterionId: 4, name: 'Tình trạng sợi mi', passed: false, note: 'Mi cháy sun ngọn, rụng đứt đoạn' },
      { criterionId: 5, name: 'Khả năng tạo form', passed: false },
    ],
    technicianNotes: 'Khách mới uốn lỗi bên ngoài tuần trước, mi bị sun ngọn nặng',
  });

  assert.equal(result.modelUsed, 'heuristic-rules-engine');
  assert.equal(result.suitability, 'NOT_SUITABLE');
  assert.ok((result.suitabilityScore ?? 100) < 60);
  assert.ok(result.riskAttention.length > 0);
  assert.ok(result.recommendation.alternativeCare != null);
});

test('PilotService: aiAnalyzeSession persists AI assessment JSON to session', async (t) => {
  useOfflinePilot(t);
  let savedData: SafeAny = null;
  const mockDbSession = {
    id: 202,
    pilotCode: 'DARK_LASHES',
    branchCode: 'detham',
    customerName: 'Lê Thị C',
    status: 'IN_ASSESSMENT',
    assessmentStatus: null,
    criteriaJson: null,
    aiAssessmentJson: null,
    photoBeforeUrl: null,
    checkInAt: new Date('2026-09-29T10:00:00Z'),
  };

  const fakeFastify: SafeAny = {
    log: { warn: () => {}, info: () => {}, error: () => {} },
    prisma: {
      crm: {
        crmPilotSession: {
          findUnique: async () => mockDbSession,
          update: async ({ data }: SafeAny) => {
            savedData = data;
            return {
              ...mockDbSession,
              ...data,
            };
          },
        },
      },
    },
  };

  const response = await PilotService.aiAnalyzeSession(fakeFastify, 202, {
    criteriaSnapshot: [
      { criterionId: 1, name: 'Độ dài mi', passed: true },
      { criterionId: 2, name: 'Độ dày sợi mi', passed: true },
      { criterionId: 3, name: 'Mật độ mi', passed: true },
      { criterionId: 4, name: 'Tình trạng sợi mi', passed: true },
      { criterionId: 5, name: 'Khả năng tạo form', passed: true },
    ],
    technicianNotes: 'Mi khỏe, ngọn đều',
  });

  assert.ok(response.aiAssessment);
  assert.equal(response.aiAssessment.suitability, 'PASS');
  assert.ok(savedData.aiAssessmentJson);
  const parsed = JSON.parse(savedData.aiAssessmentJson);
  assert.equal(parsed.suitability, 'PASS');
});

test('PilotService: getSopEmpiricalStats aggregates empirical metrics accurately (MOS-FEAT-163)', async () => {
  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmPilotSopStep: {
          count: async () => 7,
          findMany: async () => [
            {
              id: 1,
              pilotCode: 'DARK_LASHES',
              name: 'Kiểm tra & làm sạch mi',
              stepOrder: 1,
              targetMinutes: 5,
              isActive: true,
            },
            { id: 2, pilotCode: 'DARK_LASHES', name: 'Làm mềm', stepOrder: 2, targetMinutes: 15, isActive: true },
          ],
        },
        crmPilotSession: {
          count: async () => 18,
        },
        crmPilotSessionStep: {
          findMany: async () => [
            {
              id: 101,
              sessionId: 18,
              stepOrder: 1,
              stepName: 'Kiểm tra & làm sạch mi',
              status: 'COMPLETED',
              durationSeconds: 406,
              note: null,
              session: {
                id: 18,
                customerName: 'Nguyệt',
                technicianName: 'Cô Đẫm',
                sessionDate: new Date('2026-10-27'),
                status: 'CHECKED_OUT',
              },
            },
            {
              id: 102,
              sessionId: 17,
              stepOrder: 1,
              stepName: 'Kiểm tra & làm sạch mi',
              status: 'COMPLETED',
              durationSeconds: 300,
              note: null,
              session: {
                id: 17,
                customerName: 'Rosa',
                technicianName: 'Cô Đẫm',
                sessionDate: new Date('2026-10-21'),
                status: 'FEEDBACK_DONE',
              },
            },
          ],
        },
      },
    },
  };

  const res = await PilotService.getSopEmpiricalStats(fakeFastify, 'DARK_LASHES');
  assert.equal(res.pilotCode, 'DARK_LASHES');
  assert.equal(res.totalSessionsCount, 18);
  assert.equal(res.stats.length, 2);

  const step1 = res.stats[0];
  assert.equal(step1.stepName, 'Kiểm tra & làm sạch mi');
  assert.equal(step1.totalRecorded, 2);
  assert.equal(step1.completedCount, 2);
  assert.equal(step1.avgDurationSeconds, 353);
  assert.equal(step1.minDurationSeconds, 300);
  assert.equal(step1.maxDurationSeconds, 406);
  assert.equal(step1.sampleSessions.length, 2);
  assert.equal(step1.sampleSessions[0].customerName, 'Nguyệt');
});

test('PilotService: Hạng mục 3 Material SOP - default initialization, calculations and expert review', async () => {
  let storedConfigValue: string | null = null;

  const fakeMaterials = [
    {
      id: 10,
      pilotCode: 'DARK_LASHES',
      name: 'Thuốc uốn số 1 (Perming Cream)',
      purchasePrice: 450000,
      volume: 15,
      unit: 'ml',
      costPerUnit: 30000,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 20,
      pilotCode: 'DARK_LASHES',
      name: 'Thuốc số 2 (Setting Cream)',
      purchasePrice: 450000,
      volume: 15,
      unit: 'ml',
      costPerUnit: 30000,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 30,
      pilotCode: 'DARK_LASHES',
      name: 'Keratin dưỡng mi',
      purchasePrice: 380000,
      volume: 20,
      unit: 'ml',
      costPerUnit: 19000,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) => {
            if (where.key === PilotService.MATERIAL_SOP_CONFIG_KEY && storedConfigValue) {
              return { key: where.key, value: storedConfigValue, updatedAt: new Date() };
            }
            return null;
          },
          upsert: async ({ create, update }: { create: { value: string }; update: { value: string } }) => {
            storedConfigValue = update?.value || create?.value;
            return { key: PilotService.MATERIAL_SOP_CONFIG_KEY, value: storedConfigValue };
          },
        },
        crmPilotMaterial: {
          findMany: async () => fakeMaterials,
          count: async () => fakeMaterials.length,
        },
      },
    },
  };

  // 1. Initial get creates default document
  const initialDoc = await PilotService.getMaterialSop(fakeFastify, 'DARK_LASHES');
  assert.equal(initialDoc.pilotCode, 'DARK_LASHES');
  assert.equal(initialDoc.overallStatus, 'DRAFT');
  assert.equal(initialDoc.isPublished, false);
  assert.equal(initialDoc.expertReviewer, 'Cô Giang Đàm');
  assert.equal(initialDoc.projectOwner, 'Danny Do');

  // Verify Part 1 (Solution Norms)
  assert.ok(initialDoc.solutionNorms.length >= 4);
  const norm1 = initialDoc.solutionNorms.find((s) => s.id === 'norm-solution-1');
  assert.ok(norm1);
  assert.equal(norm1.standardDosagePerSession, 0.8);
  assert.equal(norm1.costPerUnit, 30000);
  assert.equal(norm1.costPerSession, 24000);
  assert.equal(norm1.status, 'PENDING_REVIEW');

  // Verify Part 2 (Glue & Rod Standards)
  assert.ok(initialDoc.glueRodStandards.length >= 3);
  const rodC = initialDoc.glueRodStandards.find((g) => g.id === 'std-rod-form-c');
  assert.ok(rodC);
  assert.equal(rodC.category, 'SILICON_ROD');
  assert.equal(rodC.status, 'PENDING_REVIEW');

  // Verify Part 3 (Sanitization & Hygiene Procedures)
  assert.ok(initialDoc.sanitizationProcedures.length >= 4);
  const reusableRod = initialDoc.sanitizationProcedures.find((p) => p.id === 'sanit-silicon-rod');
  assert.ok(reusableRod);
  assert.equal(reusableRod.classification, 'REUSABLE');
  const disposableEyePad = initialDoc.sanitizationProcedures.find((p) => p.id === 'sanit-eyepad');
  assert.ok(disposableEyePad);
  assert.equal(disposableEyePad.classification, 'DISPOSABLE');

  // Verify Summary totals
  assert.ok(initialDoc.summary.totalNormCostPerSession > 0);
  assert.equal(initialDoc.summary.verifiedCount, 0);
  assert.equal(initialDoc.summary.pendingReviewCount, initialDoc.summary.totalItemsCount);

  // 2. Save modifications
  const updatedDoc = await PilotService.saveMaterialSop(fakeFastify, {
    solutionNorms: initialDoc.solutionNorms.map((s) =>
      s.id === 'norm-solution-1' ? { ...s, standardDosagePerSession: 1.0 } : s
    ),
    isPublished: true, // Should remain false because status is DRAFT
  });
  const updatedNorm1 = updatedDoc.solutionNorms.find((s) => s.id === 'norm-solution-1');
  assert.equal(updatedNorm1?.standardDosagePerSession, 1.0);
  assert.equal(updatedNorm1?.costPerSession, 30000);
  assert.equal(updatedDoc.isPublished, false); // Invariant enforced

  // 3. Cô Giang Đàm Expert Review Endorsement
  const endorsedDoc = await PilotService.reviewMaterialSop(fakeFastify, {
    reviewerName: 'Cô Giang Đàm',
    decision: 'EXPERT_ENDORSE',
    note: 'Đã thẩm định chuẩn thao tác và định mức thuốc uốn.',
  });
  assert.equal(endorsedDoc.overallStatus, 'REVIEWED_BY_EXPERT');
  assert.equal(endorsedDoc.expertReviewer, 'Cô Giang Đàm');
  assert.ok(endorsedDoc.solutionNorms.every((s) => s.status === 'VERIFIED' && s.verifiedBy === 'Cô Giang Đàm'));
  assert.ok(endorsedDoc.glueRodStandards.every((g) => g.status === 'VERIFIED' && g.verifiedBy === 'Cô Giang Đàm'));
  assert.ok(
    endorsedDoc.sanitizationProcedures.every((p) => p.status === 'VERIFIED' && p.verifiedBy === 'Cô Giang Đàm')
  );
  assert.equal(endorsedDoc.summary.verifiedCount, endorsedDoc.summary.totalItemsCount);
  assert.equal(endorsedDoc.summary.pendingReviewCount, 0);

  // 4. CEO Scale Approval
  const approvedDoc = await PilotService.reviewMaterialSop(fakeFastify, {
    decision: 'APPROVE_SCALE',
    note: 'Phê duyệt ban hành SOP và triển khai Scale toàn chuỗi.',
  });
  assert.equal(approvedDoc.overallStatus, 'APPROVED_SCALE');
  assert.equal(approvedDoc.isPublished, true);
});

test('PilotService: Hạng mục 1 SOP Preparation Category 1 - get, update criterion, upload evidence and delete evidence (MOS-FEAT-176)', async () => {
  let storedConfigValue: string | null = null;

  const fakeFastify: SafeAny = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) => {
            if (where.key === PilotService.SOP_PREP_CAT1_CONFIG_KEY && storedConfigValue) {
              return { key: where.key, value: storedConfigValue, updatedAt: new Date() };
            }
            return null;
          },
          upsert: async ({ create, update }: { create: { value: string }; update: { value: string } }) => {
            storedConfigValue = update?.value || create?.value;
            return { key: PilotService.SOP_PREP_CAT1_CONFIG_KEY, value: storedConfigValue };
          },
        },
      },
    },
  };

  // 1. Initial get creates default document
  const initialDoc = await PilotService.getSopPreparationCategory1(fakeFastify, 'DARK_LASHES');
  assert.equal(initialDoc.categoryNumber, 1);
  assert.equal(initialDoc.owner, 'Cô Giang Phạm');
  assert.equal(initialDoc.criteria.length, 5);
  assert.equal(initialDoc.criteria[0].name, 'Độ dài mi');
  assert.equal(initialDoc.criteria[0].status, 'DRAFT_UNVERIFIED');
  assert.ok(initialDoc.criteria[0].evidenceFiles.length >= 1);

  // 2. Update specific criterion 1
  const updatedDoc = await PilotService.saveSopPrepCriterion(fakeFastify, 1, {
    expertiseKnowledge: 'Cập nhật kiến thức chuyên môn về chu kỳ Anagen chuẩn.',
    practicalMethod: 'Quy trình đo bằng cữ thước 2 bên khóe mắt.',
    evaluationGrounds: 'Đạt khi mi >= 8.5mm.',
    status: 'VERIFIED',
    updatedBy: 'Cô Giang Phạm',
  });
  const crit1 = updatedDoc.criteria.find((c) => c.id === 1);
  assert.equal(crit1?.expertiseKnowledge, 'Cập nhật kiến thức chuyên môn về chu kỳ Anagen chuẩn.');
  assert.equal(crit1?.status, 'VERIFIED');
  assert.equal(crit1?.statusLabel, 'Đã kiểm chứng thực tế');
  assert.equal(crit1?.updatedBy, 'Cô Giang Phạm');

  // 3. Upload evidence file for criterion 2
  const fakePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const uploadedFile = await PilotService.uploadSopPrepEvidence(fakeFastify, {
    fileData: `data:image/png;base64,${fakePngBase64}`,
    fileName: 'test-evidence-do-day.png',
    mimeType: 'image/png',
    description: 'Ảnh soi sợi mi 0.12mm',
    sourceOrigin: 'Ca Pilot thực tế',
    pilotSessionCode: 'PILOT-010',
    criterionId: 2,
    uploadedBy: 'Cô Giang Phạm',
  });
  assert.ok(uploadedFile.id.startsWith('ev-'));
  assert.equal(uploadedFile.fileType, 'image');
  assert.equal(uploadedFile.name, 'test-evidence-do-day.png');
  assert.equal(uploadedFile.pilotSessionCode, 'PILOT-010');

  // Verify the evidence was added to criterion 2
  const docAfterUpload = await PilotService.getSopPreparationCategory1(fakeFastify, 'DARK_LASHES');
  const crit2 = docAfterUpload.criteria.find((c) => c.id === 2);
  const foundFile = crit2?.evidenceFiles.find((f) => f.id === uploadedFile.id);
  assert.ok(foundFile);
  assert.equal(foundFile?.name, 'test-evidence-do-day.png');

  // 4. Delete the evidence file
  const docAfterDelete = await PilotService.deleteSopPrepEvidence(fakeFastify, 2, uploadedFile.id);
  const crit2AfterDelete = docAfterDelete.criteria.find((c) => c.id === 2);
  assert.equal(
    crit2AfterDelete?.evidenceFiles.some((f) => f.id === uploadedFile.id),
    false
  );
});
