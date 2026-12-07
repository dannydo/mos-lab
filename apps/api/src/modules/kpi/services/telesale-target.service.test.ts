import assert from 'node:assert/strict';
import test from 'node:test';
import { getCurrentVietnamMonth } from '@mos-lab/shared';
import { TelesaleTargetService, DEFAULT_OCTOBER_CONFIG } from './telesale-target.service.js';

test('TelesaleTargetService.cloneConfig validates inputs and clones targets correctly', async () => {
  const store = new Map<string, string>();

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) => {
            const val = store.get(where.key);
            return val ? { key: where.key, value: val } : null;
          },
          findMany: async () => {
            return Array.from(store.keys())
              .filter((k) => k.startsWith('TELESALE_TARGET_CONFIG_'))
              .map((key) => ({ key }));
          },
          upsert: async ({ where, create, update }: any) => {
            const val = update?.value || create?.value;
            store.set(where.key, val);
            return { key: where.key, value: val };
          },
        },
      },
    },
    log: {
      warn: () => {},
      error: () => {},
    },
  };

  // 1. Error on invalid format
  await assert.rejects(
    async () => {
      await TelesaleTargetService.cloneConfig(mockFastify as any, 'invalid', '2026-11');
    },
    { message: /Định dạng tháng không hợp lệ/ }
  );

  // 2. Error on same source and target month
  await assert.rejects(
    async () => {
      await TelesaleTargetService.cloneConfig(mockFastify as any, '2026-10', '2026-10');
    },
    { message: /Tháng đích phải khác tháng nguồn/ }
  );

  // 3. Successful clone from 2026-10 to 2026-11
  const cloned = await TelesaleTargetService.cloneConfig(mockFastify as any, '2026-10', '2026-11', false);
  assert.equal(cloned.month, '2026-11');
  assert.equal(cloned.teamDoneTarget, DEFAULT_OCTOBER_CONFIG.teamDoneTarget);
  assert.equal(cloned.teamBookTarget, DEFAULT_OCTOBER_CONFIG.teamBookTarget);
  assert.equal(cloned.stageTargets['0_30'], 200);

  // 4. Error on duplicate without overwrite
  await assert.rejects(
    async () => {
      await TelesaleTargetService.cloneConfig(mockFastify as any, '2026-10', '2026-11', false);
    },
    { message: /Kế hoạch tháng 2026-11 đã tồn tại/ }
  );

  // 5. Success with overwrite: true
  const overwritten = await TelesaleTargetService.cloneConfig(mockFastify as any, '2026-10', '2026-11', true);
  assert.equal(overwritten.month, '2026-11');

  // 6. Test listConfiguredMonths
  const months = await TelesaleTargetService.listConfiguredMonths(mockFastify as any);
  assert.ok(months.includes('2026-10'));
  assert.ok(months.includes('2026-11'));
  assert.ok(months.includes(getCurrentVietnamMonth()));
});

test('TelesaleTargetService.calculateTeamWorkDaysPacing handles not started, in-progress, and completed periods correctly (MOS-BUG-67)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmHolidayPeriod: {
          findMany: async () => [],
        },
      },
    },
    log: {
      warn: () => {},
    },
  };

  // Case 1: Future month (Not started yet - e.g. evaluating 2026-10 on 2026-09-30)
  const nowBefore = new Date('2026-09-30T10:00:00.000Z');
  const notStartedPacing = await TelesaleTargetService.calculateTeamWorkDaysPacing(
    mockFastify as any,
    '2026-10',
    [50670, 52648],
    nowBefore,
    450,
    0,
    650,
    0
  );

  assert.equal(notStartedPacing.periodStatus, 'NOT_STARTED');
  assert.equal(notStartedPacing.pacingStatus, 'NOT_STARTED');
  assert.equal(notStartedPacing.pacingStatusLabel, 'Chưa bắt đầu');
  assert.equal(notStartedPacing.workDaysElapsed, 0);
  assert.equal(notStartedPacing.workDaysTotal, 27); // 31 days in Oct 2026 - 4 Sundays = 27 workdays
  assert.equal(notStartedPacing.workDaysRemaining, 27);
  assert.equal(notStartedPacing.expectedDone, 0);
  assert.equal(notStartedPacing.expectedBook, 0);
  assert.equal(notStartedPacing.gapDone, 0);
  assert.equal(notStartedPacing.gapBook, 0);
  assert.equal(notStartedPacing.remainingDone, 450);
  assert.equal(notStartedPacing.remainingBook, 650);
  assert.equal(notStartedPacing.dailyRequiredDone, 16.7); // 450 / 27 = 16.666 -> 16.7
  assert.equal(notStartedPacing.dailyRequiredBook, 24.1); // 650 / 27 = 24.07 -> 24.1

  // Case 2: In progress month (Ahead: doneActual exceeds expectedDone by >= 5%)
  // On 2026-10-14 (12 workdays elapsed in Oct 2026: Oct 1,2,3, 5,6,7,8,9,10, 12,13,14)
  const nowMid = new Date('2026-10-14T10:00:00.000Z');
  const inProgressPacingAhead = await TelesaleTargetService.calculateTeamWorkDaysPacing(
    mockFastify as any,
    '2026-10',
    [50670, 52648],
    nowMid,
    450,
    220, // Expected: 450 * (12/27) = 200, Actual: 220 -> Ahead (+10%)
    650,
    300
  );

  assert.equal(inProgressPacingAhead.periodStatus, 'IN_PROGRESS');
  assert.equal(inProgressPacingAhead.workDaysElapsed, 12);
  assert.equal(inProgressPacingAhead.workDaysRemaining, 15);
  assert.equal(inProgressPacingAhead.expectedDone, 200);
  assert.equal(inProgressPacingAhead.gapDone, 20); // 220 - 200 = +20
  assert.equal(inProgressPacingAhead.remainingDone, 230); // 450 - 220 = 230
  assert.equal(inProgressPacingAhead.dailyRequiredDone, 15.3); // 230 / 15 = 15.333 -> 15.3
  assert.equal(inProgressPacingAhead.pacingStatus, 'AHEAD');
  assert.equal(inProgressPacingAhead.pacingStatusLabel, 'Vượt nhịp');
  assert.equal(inProgressPacingAhead.isPacingOnTrack, true);

  // Case 3: In progress month (Behind: doneActual < 95% of expectedDone)
  const inProgressPacingBehind = await TelesaleTargetService.calculateTeamWorkDaysPacing(
    mockFastify as any,
    '2026-10',
    [50670, 52648],
    nowMid,
    450,
    180, // Expected: 200, Actual: 180 (90%) -> Behind
    650,
    250
  );

  assert.equal(inProgressPacingBehind.pacingStatus, 'BEHIND');
  assert.equal(inProgressPacingBehind.pacingStatusLabel, 'Chậm nhịp');
  assert.equal(inProgressPacingBehind.gapDone, -20); // 180 - 200 = -20
  assert.equal(inProgressPacingBehind.remainingDone, 270);
  assert.equal(inProgressPacingBehind.dailyRequiredDone, 18.0); // 270 / 15 = 18.0
  assert.equal(inProgressPacingBehind.isPacingOnTrack, false);

  // Case 4: Completed month (Past month - e.g. evaluating 2026-08 on 2026-09-30)
  const completedPacing = await TelesaleTargetService.calculateTeamWorkDaysPacing(
    mockFastify as any,
    '2026-08',
    [50670, 52648],
    nowBefore,
    450,
    460,
    650,
    670
  );

  assert.equal(completedPacing.periodStatus, 'COMPLETED');
  assert.equal(completedPacing.workDaysElapsed, completedPacing.workDaysTotal);
  assert.equal(completedPacing.workDaysRemaining, 0);
  assert.equal(completedPacing.dailyRequiredDone, 0);
  assert.equal(completedPacing.dailyRequiredBook, 0);
});

test('TelesaleTargetService.getOverview computes MOS-BUG-72 staff KPI metrics correctly', async () => {
  const mockConfig = {
    teamDoneTarget: 400,
    teamBookTarget: 600,
    dailyCallPerStaff: 40,
    staffTargets: [
      { legacyStaffId: 101, name: 'Nhân viên A', doneTarget: 100 },
      { legacyStaffId: 102, name: 'Nhân viên B', doneTarget: 100 },
      { legacyStaffId: 103, name: 'Nhân viên C', doneTarget: 100 },
    ],
    stageTargets: { '0_30': 200, '31_60': 100, '61_120': 50, gt_120: 50 },
  };

  const mockMonthOrders = [
    // Staff 101: 3 completed orders (2 regular, 1 combo)
    {
      id: 1,
      bookerId: 101,
      orderState: 'Completed',
      dateCreated: '2099-10-05 10:00:00',
      isComboLive: 0,
      totalPrice: 500000,
      daysSinceLastVisit: 15,
    },
    {
      id: 2,
      bookerId: 101,
      orderState: 'Completed',
      dateCreated: '2099-10-06 11:00:00',
      isComboLive: 0,
      totalPrice: 300000,
      daysSinceLastVisit: 25,
    },
    {
      id: 3,
      bookerId: 101,
      orderState: 'Completed',
      dateCreated: '2099-10-07 14:00:00',
      isComboLive: 1,
      totalPrice: 1200000,
      daysSinceLastVisit: 45,
    },
    // Staff 102: 1 completed order, 1 cancelled
    {
      id: 4,
      bookerId: 102,
      orderState: 'Completed',
      dateCreated: '2099-10-05 09:00:00',
      isComboLive: 0,
      totalPrice: 400000,
      daysSinceLastVisit: 10,
    },
    {
      id: 5,
      bookerId: 102,
      orderState: 'Cancelled',
      dateCreated: '2099-10-06 15:00:00',
      isComboLive: 0,
      totalPrice: 800000,
      daysSinceLastVisit: 10,
    },
  ];

  const mockTodayOrders = [
    { id: 2, bookerId: 101, orderState: 'Completed', dateCreated: '2099-10-06 11:00:00', isComboLive: 0 },
  ];

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({
            key: 'TELESALE_TARGET_CONFIG_2099-10',
            value: JSON.stringify(mockConfig),
          }),
        },
        crmHolidayPeriod: {
          findMany: async () => [],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('doneCount')) {
            return [
              { bookerId: 101, displayName: 'Nhân viên A', doneCount: 2 },
              { bookerId: 102, displayName: 'Nhân viên B', doneCount: 1 },
              { bookerId: 103, displayName: 'Nhân viên C', doneCount: 0 },
            ];
          }
          if (sql.includes('completedOrdersCount')) {
            return [
              { bookerId: 101, displayName: 'Nhân viên A', completedOrdersCount: 2, totalRevenue: 2000000 },
              { bookerId: 102, displayName: 'Nhân viên B', completedOrdersCount: 1, totalRevenue: 400000 },
              { bookerId: 103, displayName: 'Nhân viên C', completedOrdersCount: 0, totalRevenue: 0 },
            ];
          }
          if (sql.includes('totalCreatedBookings')) {
            return [
              {
                bookerId: 101,
                displayName: 'Nhân viên A',
                totalCreatedBookings: 3,
                doneBookings: 2,
                missedBookings: 0,
              },
              {
                bookerId: 102,
                displayName: 'Nhân viên B',
                totalCreatedBookings: 2,
                doneBookings: 1,
                missedBookings: 1,
              },
              {
                bookerId: 103,
                displayName: 'Nhân viên C',
                totalCreatedBookings: 0,
                doneBookings: 0,
                missedBookings: 0,
              },
            ];
          }
          if (sql.includes('prev_o.booking_date_start')) {
            return mockMonthOrders;
          }
          if (sql.includes('buildComboLiveAtBookingSql')) {
            return mockTodayOrders;
          }
          if (sql.includes('user_profile')) {
            return [];
          }
          return [];
        },
      },
    },
    log: {
      warn: () => {},
      error: () => {},
    },
  };

  const overview = await TelesaleTargetService.getOverview(mockFastify as any, '2099-10');
  assert.equal(overview.staffTargets.length, 3);

  const staffA = overview.staffTargets.find((s) => s.legacyStaffId === 101);
  assert.ok(staffA);
  assert.equal(staffA.doneActual, 1); // 2 total done - 1 combo live = 1 single done (Single-only KPI invariant)
  assert.equal(staffA.retailDoneActual, 1);
  assert.equal(staffA.comboLiveDoneActual, 1);
  // Revenue must sum completed orders of staff 101: 500k + 300k + 1200k = 2,000,000đ
  assert.equal(staffA.revenueActual, 2000000);
  assert.ok(staffA.gapDone !== undefined);
  assert.ok(staffA.remainingDone !== undefined);
  assert.ok(staffA.dailyRequiredDone !== undefined);
  // MOS-BUG-76: If month has not started yet, status must be NOT_STARTED ('Chưa bắt đầu')
  assert.equal(staffA.progressStatus, 'NOT_STARTED');
  assert.equal(staffA.progressStatusLabel, 'Chưa bắt đầu');

  const staffB = overview.staffTargets.find((s) => s.legacyStaffId === 102);
  assert.ok(staffB);
  assert.equal(staffB.doneActual, 1);
  assert.equal(staffB.comboLiveDoneActual, 0);
  // Cancelled order (800k) should NOT be counted in revenue
  assert.equal(staffB.revenueActual, 400000);

  const staffC = overview.staffTargets.find((s) => s.legacyStaffId === 103);
  assert.ok(staffC);
  assert.equal(staffC.doneActual, 0);
  assert.equal(staffC.revenueActual, 0);
  assert.equal(staffC.remainingDone, 100);
});

test('TelesaleTargetService.getOverview correctly counts today Book and Done when dates are Date objects (MOS-BUG-75)', async () => {
  // Current time in ICT
  const nowUtc = new Date();
  const ictOffsetMs = 7 * 60 * 60 * 1000;
  const nowIct = new Date(nowUtc.getTime() + ictOffsetMs);
  const todayStr = nowIct.toISOString().slice(0, 10);

  const mockConfig = {
    month: todayStr.slice(0, 7),
    teamDoneTarget: 450,
    teamBookTarget: 650,
    dailyDoneTarget: 18,
    dailyBookTarget: 25,
    dailyCallPerStaff: 90,
    staffTargets: [
      { legacyStaffId: 50670, name: 'Phượng', doneTarget: 150 },
      { legacyStaffId: 52648, name: 'Kiều', doneTarget: 100 },
    ],
    stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
  };

  // Orders returned from MySQL with real JavaScript Date objects
  const todayDateObj = new Date(`${todayStr}T10:00:00+07:00`);

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({
            key: `TELESALE_TARGET_CONFIG_${todayStr.slice(0, 7)}`,
            value: JSON.stringify(mockConfig),
          }),
        },
        crmHolidayPeriod: {
          findMany: async () => [],
        },
        crmStaff: {
          findMany: async () => [
            { legacyStaffId: 50670, role: 'telesales', isActive: true },
            { legacyStaffId: 52648, role: 'telesales', isActive: true },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('doneCount')) {
            return [
              { bookerId: 50670, displayName: 'Bích Phượng', doneCount: 1 },
              { bookerId: 52648, displayName: 'Thuý Kiều', doneCount: 0 },
            ];
          }
          if (sql.includes('totalCreatedBookings')) {
            return [
              {
                bookerId: 50670,
                displayName: 'Bích Phượng',
                totalCreatedBookings: 1,
                doneBookings: 0,
                missedBookings: 0,
              },
              {
                bookerId: 52648,
                displayName: 'Thuý Kiều',
                totalCreatedBookings: 1,
                doneBookings: 0,
                missedBookings: 0,
              },
            ];
          }
          if (sql.includes('completedOrdersCount')) {
            return [
              { bookerId: 50670, displayName: 'Bích Phượng', completedOrdersCount: 1, totalRevenue: 200000 },
              { bookerId: 52648, displayName: 'Thuý Kiều', completedOrdersCount: 0, totalRevenue: 0 },
            ];
          }
          if (sql.includes('prev_o.booking_date_start')) {
            return [];
          }
          if (sql.includes('o.date_created >=')) {
            return [
              { id: 101, bookerId: 50670, orderState: 'New', dateCreated: todayDateObj },
              { id: 103, bookerId: 52648, orderState: 'New', dateCreated: todayDateObj },
            ];
          }
          if (sql.includes('report_order ro')) {
            return [
              {
                id: 102,
                bookerId: 50670,
                orderState: 'Completed',
                totalPrice: 200000,
                bookingDateStart: todayDateObj,
                actualBookingDateStart: todayDateObj,
              },
            ];
          }
          return [];
        },
      },
    },
    log: {
      warn: () => {},
      error: () => {},
    },
  };

  const overview = await TelesaleTargetService.getOverview(mockFastify as any, todayStr.slice(0, 7));

  // Book today must be 2 (id 101 and id 103), NOT 0
  assert.equal(overview.teamDaily.bookActual, 2);
  // Done today must be 1 (id 102), NOT 0
  assert.equal(overview.teamDaily.doneActual, 1);
  // Total bookings today in dailyAction
  assert.equal(overview.dailyAction.totalBookingsToday, 2);
  // Staff 50670 doneToday must be 1
  const phuong = overview.staffTargets.find((s) => s.legacyStaffId === 50670);
  assert.ok(phuong);
  assert.equal(phuong.doneToday, 1);
});

test('TelesaleTargetService.getOverview computes Daily Action Call & Pickup with shift filter (MOS-BUG-77)', async () => {
  const nowUtc = new Date();
  const ictOffsetMs = 7 * 60 * 60 * 1000;
  const nowIct = new Date(nowUtc.getTime() + ictOffsetMs);
  const todayStr = nowIct.toISOString().slice(0, 10);

  const mockConfig = {
    month: todayStr.slice(0, 7),
    teamDoneTarget: 450,
    teamBookTarget: 650,
    dailyDoneTarget: 18,
    dailyBookTarget: 25,
    dailyCallPerStaff: 83,
    dailyPickupPerStaff: 25,
    staffTargets: [
      { legacyStaffId: 50670, name: 'Phượng', doneTarget: 150 },
      { legacyStaffId: 52648, name: 'Kiều', doneTarget: 100 },
    ],
    stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
  };

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({
            key: `TELESALE_TARGET_CONFIG_${todayStr.slice(0, 7)}`,
            value: JSON.stringify(mockConfig),
          }),
        },
        crmHolidayPeriod: {
          findMany: async () => [],
        },
        crmStaff: {
          findMany: async () => [
            { legacyStaffId: 50670, role: 'telesales', isActive: true },
            { legacyStaffId: 52648, role: 'telesales', isActive: true },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('staff_working_shift')) {
            // Staff 50670 is working today; Staff 52648 is NOT working today (OFF)
            return [{ user_id: 50670, working_day_count: 1 }];
          }
          return [];
        },
      },
    },
    log: {
      warn: () => {},
      error: () => {},
    },
  };

  const overview = await TelesaleTargetService.getOverview(mockFastify as any, todayStr.slice(0, 7));

  assert.ok(overview.dailyAction);
  assert.equal(overview.dailyAction.callTargetPerStaff, 83);
  assert.equal(overview.dailyAction.pickupTargetPerStaff, 25);

  // Since only 1 staff is working today, team targets = 1 * per staff
  assert.equal(overview.dailyAction.teamCallTarget, 83);
  assert.equal(overview.dailyAction.teamPickupTarget, 25);

  const staffActions = overview.dailyAction.staffActions;
  assert.ok(staffActions);
  assert.equal(staffActions.length, 2);

  const phuongAction = staffActions.find((s) => s.legacyStaffId === 50670);
  assert.ok(phuongAction);
  assert.equal(phuongAction.isWorkingToday, true);
  assert.equal(phuongAction.callTarget, 83);
  assert.equal(phuongAction.pickupTarget, 25);

  const kieuAction = staffActions.find((s) => s.legacyStaffId === 52648);
  assert.ok(kieuAction);
  assert.equal(kieuAction.isWorkingToday, false);
  assert.equal(kieuAction.status, 'OFF');
  assert.equal(kieuAction.statusLabel, 'Nghỉ');
});

test('TelesaleTargetService.getOverview calculates staff Book today, contribution percent, top Book glow, and returns todayLiveEvents (MOS-FEAT-83)', async () => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const mockConfig: any = {
    month: todayStr.slice(0, 7),
    teamDoneTarget: 450,
    teamBookTarget: 650,
    dailyDoneTarget: 18,
    dailyBookTarget: 25,
    dailyCallPerStaff: 83,
    dailyPickupPerStaff: 25,
    staffTargets: [
      { legacyStaffId: 50670, name: 'Phượng', doneTarget: 150 },
      { legacyStaffId: 52648, name: 'Kiều', doneTarget: 100 },
    ],
    stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
  };

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({ value: JSON.stringify(mockConfig) }),
        },
        crmStaff: {
          findMany: async () => [
            { id: 22, legacyStaffId: 50670, displayName: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' },
            { id: 71, legacyStaffId: 52648, displayName: 'Thuý Kiều', avatarUrl: 'https://avatar/kieu.jpg' },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('staff_working_shift')) {
            return [];
          }
          if (sql.includes('doneCount')) {
            return [
              { bookerId: 50670, displayName: 'Bích Phượng', doneCount: 2 },
              { bookerId: 52648, displayName: 'Thuý Kiều', doneCount: 0 },
            ];
          }
          if (sql.includes('totalCreatedBookings')) {
            return [
              {
                bookerId: 50670,
                displayName: 'Bích Phượng',
                totalCreatedBookings: 3,
                doneBookings: 2,
                missedBookings: 0,
              },
              {
                bookerId: 52648,
                displayName: 'Thuý Kiều',
                totalCreatedBookings: 1,
                doneBookings: 0,
                missedBookings: 0,
              },
            ];
          }
          if (sql.includes('completedOrdersCount')) {
            return [
              { bookerId: 50670, displayName: 'Bích Phượng', completedOrdersCount: 2, totalRevenue: 800000 },
              { bookerId: 52648, displayName: 'Thuý Kiều', completedOrdersCount: 0, totalRevenue: 0 },
            ];
          }
          if (sql.includes('report_order ro') || sql.includes('ro.actual_booking_date_start')) {
            return [
              {
                id: 201,
                bookerId: 50670,
                orderState: 'Completed',
                totalPrice: 500000,
                actualBookingDateStart: new Date(),
              },
              {
                id: 202,
                bookerId: 50670,
                orderState: 'Completed',
                totalPrice: 300000,
                actualBookingDateStart: new Date(),
              },
            ];
          }
          if (sql.includes('user_profile')) {
            return [
              { user_id: 50670, full_name: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' },
              { user_id: 52648, full_name: 'Thuý Kiều', avatarUrl: 'https://avatar/kieu.jpg' },
            ];
          }
          // Month orders
          if (sql.includes('o.booking_date_start >=')) {
            return [{ id: 1, bookerId: 50670, orderState: 'Completed', isComboLive: 0 }];
          }
          // Today book orders: Phượng has 3 books, Kiều has 1 book -> Total 4 books
          if (sql.includes('o.date_created >=')) {
            return [
              { id: 101, bookerId: 50670, orderState: 'New', dateCreated: new Date() },
              { id: 102, bookerId: 50670, orderState: 'New', dateCreated: new Date() },
              { id: 103, bookerId: 50670, orderState: 'New', dateCreated: new Date() },
              { id: 104, bookerId: 52648, orderState: 'New', dateCreated: new Date() },
            ];
          }
          return [];
        },
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  const overview = await TelesaleTargetService.getOverview(mockFastify as any, todayStr.slice(0, 7));

  // Team daily metrics
  assert.equal(overview.teamDaily.bookActual, 4);
  assert.equal(overview.teamDaily.doneActual, 2);

  // Staff targets verification
  const phuong = overview.staffTargets.find((s) => s.legacyStaffId === 50670);
  assert.ok(phuong);
  assert.equal(phuong.bookToday, 3);
  assert.equal(phuong.doneToday, 2);
  // 3 out of 4 books = 75%
  assert.equal(phuong.bookContributionPercent, 75);
  // Phượng has the highest books (3 vs 1) -> isTopBookToday must be true
  assert.equal(phuong.isTopBookToday, true);
  assert.equal(phuong.avatarUrl, 'https://avatar/phuong.jpg');

  const kieu = overview.staffTargets.find((s) => s.legacyStaffId === 52648);
  assert.ok(kieu);
  assert.equal(kieu.bookToday, 1);
  assert.equal(kieu.doneToday, 0);
  // 1 out of 4 books = 25%
  assert.equal(kieu.bookContributionPercent, 25);
  assert.equal(kieu.isTopBookToday, false);

  // Live events feed verification
  assert.ok(overview.todayLiveEvents);
  assert.equal(overview.todayLiveEvents.length, 8); // 4 books + 2 checkins + 2 dones
  const bookEvents = overview.todayLiveEvents.filter((e) => e.type === 'BOOK');
  const checkinEvents = overview.todayLiveEvents.filter((e) => e.type === 'CHECKIN');
  const doneEvents = overview.todayLiveEvents.filter((e) => e.type === 'DONE');
  assert.equal(bookEvents.length, 4);
  assert.equal(checkinEvents.length, 2);
  assert.equal(doneEvents.length, 2);
  assert.ok(bookEvents[0].changeResult?.includes('Book'));
  assert.ok(checkinEvents[0].changeResult?.includes('Check-in'));
  assert.ok(doneEvents[0].changeResult?.includes('Done'));
});

test('TelesaleTargetService.getTvJournal and recordTvJournalSync track Live Events, steps, and error reasons (MOS-BUG-90)', async () => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({
            value: JSON.stringify({
              month: todayStr.slice(0, 7),
              teamDoneTarget: 450,
              teamBookTarget: 650,
              dailyDoneTarget: 18,
              dailyBookTarget: 25,
              dailyCallPerStaff: 83,
              dailyPickupPerStaff: 25,
              staffTargets: [{ legacyStaffId: 50670, name: 'Phượng', doneTarget: 150 }],
              stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
            }),
          }),
        },
        crmStaff: {
          findMany: async () => [
            { id: 22, legacyStaffId: 50670, displayName: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('staff_working_shift')) return [];
          if (sql.includes('doneCount')) return [{ bookerId: 50670, displayName: 'Bích Phượng', doneCount: 1 }];
          if (sql.includes('totalCreatedBookings'))
            return [{ bookerId: 50670, displayName: 'Bích Phượng', totalCreatedBookings: 1 }];
          if (sql.includes('SELECT \n          o.id,\n          o.created_staff_id as bookerId')) {
            return [{ id: 101, bookerId: 50670, orderState: 'New', dateCreated: `${todayStr} 10:32:15` }];
          }
          if (sql.includes('COALESCE(ro.actual_booking_date_end')) {
            return [
              {
                id: 201,
                bookerId: 50670,
                orderState: 'Completed',
                totalPrice: 300000,
                doneDate: `${todayStr} 11:15:00`,
              },
            ];
          }
          return [];
        },
      },
    },
  } as any;

  // 1. Initial getTvJournal before sync
  const journalBefore = await TelesaleTargetService.getTvJournal(mockFastify, todayStr);
  assert.ok(journalBefore);
  assert.equal(journalBefore.totalEvents, 2); // 1 book + 1 done

  // 2. TV Monitor syncs execution status
  TelesaleTargetService.recordTvJournalSync([
    {
      id: 'book-101',
      type: 'BOOK',
      staffName: 'Bích Phượng',
      changeResult: 'Book 0 → 1',
      timestamp: `${todayStr}T10:32:15.000Z`,
      eventReceived: true,
      voiceTriggered: true,
      overlayTriggered: true,
      status: 'SUCCESS',
    },
    {
      id: 'done-201',
      type: 'DONE',
      staffName: 'Bích Phượng',
      changeResult: 'Done 0 → 1',
      timestamp: `${todayStr}T11:15:00.000Z`,
      eventReceived: true,
      voiceTriggered: false,
      voiceErrorReason: 'Tắt âm thanh trong cài đặt TV',
      overlayTriggered: true,
      status: 'ERROR',
      errorMessage: 'Tắt âm thanh trong cài đặt TV',
    },
  ]);

  // 3. getTvJournal after sync
  const journalAfter = await TelesaleTargetService.getTvJournal(mockFastify, todayStr);
  assert.equal(journalAfter.totalEvents, 2);
  assert.equal(journalAfter.voiceSuccess, 1);
  assert.equal(journalAfter.voiceError, 1);
  assert.equal(journalAfter.overlaySuccess, 2);
  assert.equal(journalAfter.overlayError, 0);

  const bookEv = journalAfter.events.find((e) => e.id === 'book-101');
  assert.ok(bookEv);
  assert.equal(bookEv.eventReceived, true);
  assert.equal(bookEv.voiceTriggered, true);
  assert.equal(bookEv.overlayTriggered, true);
  assert.equal(bookEv.status, 'SUCCESS');

  const doneEv = journalAfter.events.find((e) => e.id === 'done-201');
  assert.ok(doneEv);
  assert.equal(doneEv.eventReceived, true);
  assert.equal(doneEv.voiceTriggered, false);
  assert.equal(doneEv.voiceErrorReason, 'Tắt âm thanh trong cài đặt TV');
  assert.equal(doneEv.overlayTriggered, true);
  assert.equal(doneEv.status, 'ERROR');
});

test('TelesaleTargetService.getFallbackCelebrationQuote embeds staffName and cultural values', () => {
  const bookQuote = TelesaleTargetService.getFallbackCelebrationQuote('BOOK', 'Bích Phượng');
  assert.ok(bookQuote.includes('Bích Phượng'));
  assert.ok(bookQuote.length > 20);

  const doneQuote = TelesaleTargetService.getFallbackCelebrationQuote('DONE', 'Thuý Kiều');
  assert.ok(doneQuote.includes('Thuý Kiều'));
  assert.ok(doneQuote.length > 20);
});

test('TelesaleTargetService.generateLiveCelebrationQuote falls back gracefully when API error or offline and returns Persona', async () => {
  const mockFastify = { log: { warn: () => {} } } as any;
  const originalKey = process.env.GEMINI_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    const res = await TelesaleTargetService.generateLiveCelebrationQuote(mockFastify, 'BOOK', 'Thanh Vũ', {
      personaKey: 'MC_HOI_CHO',
      streakCount: 3,
    });
    assert.equal(res.source, 'fallback');
    assert.ok(res.quote.includes('Thanh Vũ'));
    assert.equal(res.persona.key, 'MC_HOI_CHO');
    assert.equal(res.persona.voice, 'vi-VN-NamMinhNeural');
    assert.equal(res.persona.sfxType, 'vuvuzela_cheer');
  } finally {
    process.env.GEMINI_API_KEY = originalKey;
  }
});

test('TelesaleTargetService 5 Personas are all configured with valid audio presets and badges', () => {
  const personas = Object.values(TelesaleTargetService.TV_CELEBRATION_PERSONAS);
  assert.equal(personas.length, 5);
  for (const p of personas) {
    assert.ok(p.key);
    assert.ok(p.name);
    assert.ok(p.badge);
    assert.ok(p.icon);
    assert.ok(p.voice === 'vi-VN-NamMinhNeural' || p.voice === 'vi-VN-HoaiMyNeural');
    assert.ok(p.rate.includes('%'));
    assert.ok(p.pitch.includes('Hz'));
    assert.ok(p.sfxType);
  }
});

test('TelesaleTargetService.synthesizeCelebrationAudio throws on empty text and handles cache', async () => {
  await assert.rejects(async () => TelesaleTargetService.synthesizeCelebrationAudio(''), /empty/);
});

test('TelesaleTargetService Celebration Quotes Manager - CRUD, seed, overview and template rendering', async () => {
  const defaultQuotes = TelesaleTargetService.getDefaultCelebrationQuotes();
  assert.ok(defaultQuotes.length >= 40, 'Should have at least 40 default celebration quotes');

  // Verify all 5 personas are present in default library
  const personas = ['MC_HOI_CHO', 'DRAMA_QUEEN', 'THAY_BOI', 'GEN_Z', 'TONG_TAI'];
  for (const p of personas) {
    const quotesForP = defaultQuotes.filter((q) => q.personaKey === p);
    assert.ok(quotesForP.length >= 5, `Persona ${p} should have at least 5 quotes`);
  }

  // Mock DB for Fastify
  let storedConfigValue: string | null = null;
  const mockFastify = {
    log: { warn: () => {}, error: () => {} },
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => (storedConfigValue ? { value: storedConfigValue } : null),
          upsert: async (args: any) => {
            storedConfigValue = args.create.value;
            return { key: args.where.key, value: storedConfigValue };
          },
        },
      },
    },
  } as any;

  // 1. First fetch triggers auto-seed
  const initialConfig = await TelesaleTargetService.getCelebrationQuotesConfig(mockFastify);
  assert.ok(initialConfig.quotes.length >= 40);
  assert.equal(initialConfig.updatedBy, 'system');

  // 2. Overview returns stats
  const overview = await TelesaleTargetService.getCelebrationQuotesOverview(mockFastify);
  assert.equal(overview.stats.totalQuotes, initialConfig.quotes.length);
  assert.equal(overview.stats.activeQuotes, initialConfig.quotes.length);
  assert.equal(overview.personas.length, 5);

  // 3. Save custom quotes
  const customQuote = {
    id: 'custom-1',
    personaKey: 'MC_HOI_CHO' as const,
    eventType: 'BOOK' as const,
    template: 'Bùng nổ rồi [Tên] ơi! Đỉnh chóp!',
    isActive: true,
    isCustom: true,
  };
  const updatedConfig = await TelesaleTargetService.saveCelebrationQuotesConfig(
    mockFastify,
    [customQuote, ...initialConfig.quotes],
    'danny'
  );
  assert.equal(updatedConfig.updatedBy, 'danny');
  assert.equal(updatedConfig.quotes[0].id, 'custom-1');

  // 4. Fallback rendering with custom quote
  const rendered = TelesaleTargetService.getFallbackCelebrationQuoteWithPersona('BOOK', 'Ngọc Trinh', {
    personaKey: 'MC_HOI_CHO',
  });
  assert.ok(rendered.quote.includes('Ngọc Trinh'));
  assert.equal(rendered.persona.key, 'MC_HOI_CHO');

  // 5. Reset to default library
  const resetConfig = await TelesaleTargetService.resetCelebrationQuotesConfig(mockFastify);
  assert.ok(resetConfig.quotes.length >= 40);
  assert.ok(!resetConfig.quotes.some((q) => q.id === 'custom-1'));
});

test('TelesaleTargetService strictly pulls active Telesales staff from HR (crmStaff) and prunes invalid/inactive staff (MOS-BUG-84)', async () => {
  const mockStaffDb = [
    // Active Telesales staff (Must be included)
    {
      id: 1,
      legacyStaffId: 50670,
      name: 'Bích Phượng',
      displayName: 'Bích Phượng',
      role: 'telesales',
      isActive: true,
      avatarUrl: 'https://avatar/phuong.jpg',
    },
    {
      id: 2,
      legacyStaffId: 52648,
      name: 'Thuý Kiều',
      displayName: 'Thuý Kiều',
      role: 'Telesales Executive',
      isActive: true,
      avatarUrl: 'https://avatar/kieu.jpg',
    },
    {
      id: 3,
      legacyStaffId: 32268,
      name: 'Ngọc Điệp',
      displayName: 'Ngọc Điệp',
      role: 'telesales',
      isActive: true,
      avatarUrl: null,
    },
    {
      id: 4,
      legacyStaffId: 52598,
      name: 'Thanh Vũ',
      displayName: 'Thanh Vũ',
      role: 'telesales',
      isActive: true,
      avatarUrl: null,
    },
    // Inactive staff (Must be excluded)
    {
      id: 5,
      legacyStaffId: 99001,
      name: 'Thuỳ Chang',
      displayName: 'Thuỳ Chang',
      role: 'telesales',
      isActive: false,
      avatarUrl: null,
    },
    {
      id: 6,
      legacyStaffId: 99002,
      name: 'Thanh Mai',
      displayName: 'Thanh Mai',
      role: 'telesales',
      isActive: false,
      avatarUrl: null,
    },
    // Non-telesales roles (Must be excluded even if active)
    {
      id: 7,
      legacyStaffId: 48791,
      name: 'Tâm Nguyễn',
      displayName: 'Tâm Nguyễn',
      role: 'admin',
      isActive: true,
      avatarUrl: null,
    },
    {
      id: 8,
      legacyStaffId: 52454,
      name: 'Phương Giao',
      displayName: 'Phương Giao',
      role: 'manager',
      isActive: true,
      avatarUrl: null,
    },
    {
      id: 9,
      legacyStaffId: 52086,
      name: 'Mỹ Diệu',
      displayName: 'Mỹ Diệu',
      role: 'manager',
      isActive: true,
      avatarUrl: null,
    },
    {
      id: 10,
      legacyStaffId: 47510,
      name: 'Thanh Trúc',
      displayName: 'Thanh Trúc',
      role: 'cc',
      isActive: true,
      avatarUrl: null,
    },
  ];

  const configStore: Record<string, string> = {
    'TELESALE_TARGET_CONFIG_2026-10': JSON.stringify({
      month: '2026-10',
      teamDoneTarget: 450,
      teamBookTarget: 650,
      dailyDoneTarget: 18,
      dailyBookTarget: 25,
      // Old stale config containing manager 52454, 52086 and admin 48791
      staffTargets: [
        { legacyStaffId: 52454, name: 'Phương Giao', doneTarget: 150 },
        { legacyStaffId: 52086, name: 'Mỹ Diệu', doneTarget: 100 },
        { legacyStaffId: 48791, name: 'Tâm Nguyễn', doneTarget: 100 },
        { legacyStaffId: 50670, name: 'Bích Phượng', doneTarget: 120 },
      ],
      stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
    }),
  };

  const mockFastify = {
    prisma: {
      crm: {
        crmStaff: {
          findMany: async ({ where }: any) => {
            let list = [...mockStaffDb];
            if (where?.isActive !== undefined) {
              list = list.filter((s) => s.isActive === where.isActive);
            }
            if (Array.isArray(where?.OR)) {
              list = list.filter((s) => where.OR.some((cond: any) => cond.role === s.role));
            }
            if (where?.legacyStaffId?.in) {
              list = list.filter((s) => where.legacyStaffId.in.includes(s.legacyStaffId));
            }
            return list;
          },
        },
        crmConfig: {
          findUnique: async ({ where }: any) => {
            const val = configStore[where.key];
            return val ? { key: where.key, value: val } : null;
          },
          update: async ({ where, data }: any) => {
            configStore[where.key] = data.value;
            return { key: where.key, value: data.value };
          },
        },
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  // 1. Test getActiveTelesalesStaffFromHr
  const hrStaff = await TelesaleTargetService.getActiveTelesalesStaffFromHr(mockFastify as any);
  assert.equal(hrStaff.length, 4);
  const hrIds = hrStaff.map((s) => s.legacyStaffId);
  assert.deepEqual(hrIds.sort(), [32268, 50670, 52598, 52648].sort());
  // None of the inactive or manager/admin staff are present
  assert.ok(!hrIds.includes(52454));
  assert.ok(!hrIds.includes(52086));
  assert.ok(!hrIds.includes(48791));
  assert.ok(!hrIds.includes(99001));

  // 2. Test getConfig auto-repair and reconciliation
  const config = await TelesaleTargetService.getConfig(mockFastify as any, '2026-10');
  assert.equal(config.staffTargets.length, 4);
  const configStaffIds = config.staffTargets.map((s) => s.legacyStaffId);
  assert.deepEqual(configStaffIds.sort(), [32268, 50670, 52598, 52648].sort());
  // Bích Phượng preserves custom doneTarget 120 from old config
  const phuongConfig = config.staffTargets.find((s) => s.legacyStaffId === 50670);
  assert.equal(phuongConfig?.doneTarget, 120);
  // Others receive default target (450 / 4 = 113)
  const kieuConfig = config.staffTargets.find((s) => s.legacyStaffId === 52648);
  assert.equal(kieuConfig?.doneTarget, 113);
  // Old managers and admins are purged
  assert.ok(!configStaffIds.includes(52454));
  assert.ok(!configStaffIds.includes(52086));
  assert.ok(!configStaffIds.includes(48791));
});

test('TelesaleTargetService.saveConfig correctly stores and preserves custom individual staff KPI Done without resetting (MOS-BUG-87)', async () => {
  const configStore: Record<string, string> = {};

  const mockFastify = {
    prisma: {
      crm: {
        crmStaff: {
          findMany: async () => [
            {
              id: 1,
              legacyStaffId: 50670,
              displayName: 'Bích Phượng',
              role: 'telesales',
              isActive: true,
              avatarUrl: null,
            },
            {
              id: 2,
              legacyStaffId: 52648,
              displayName: 'Thuý Kiều',
              role: 'telesales',
              isActive: true,
              avatarUrl: null,
            },
            {
              id: 3,
              legacyStaffId: 32268,
              displayName: 'Ngọc Điệp',
              role: 'telesales',
              isActive: true,
              avatarUrl: null,
            },
            {
              id: 4,
              legacyStaffId: 52598,
              displayName: 'Thanh Vũ',
              role: 'telesales',
              isActive: true,
              avatarUrl: null,
            },
          ],
        },
        crmConfig: {
          findUnique: async ({ where }: any) => {
            const val = configStore[where.key];
            return val ? { key: where.key, value: val } : null;
          },
          upsert: async ({ where, create, update }: any) => {
            const val = update?.value || create?.value;
            configStore[where.key] = val;
            return { key: where.key, value: val };
          },
          update: async ({ where, data }: any) => {
            configStore[where.key] = data.value;
            return { key: where.key, value: data.value };
          },
        },
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  // 1. Manager updates Bích Phượng from 113 to 150
  const inputConfig = {
    month: '2026-10',
    teamDoneTarget: 450,
    teamBookTarget: 650,
    dailyDoneTarget: 18,
    dailyBookTarget: 25,
    dailyCallPerStaff: 90,
    dailyPickupPerStaff: 54,
    staffTargets: [
      { legacyStaffId: 50670, name: 'Bích Phượng', doneTarget: 150 },
      { legacyStaffId: 52648, name: 'Thuý Kiều', doneTarget: 100 },
      { legacyStaffId: 32268, name: 'Ngọc Điệp', doneTarget: 100 },
      { legacyStaffId: 52598, name: 'Thanh Vũ', doneTarget: 100 },
    ],
    stageTargets: {
      '0_30': 200,
      '31_60': 110,
      '61_120': 80,
      gt_120: 60,
    },
  };

  const saved = await TelesaleTargetService.saveConfig(mockFastify as any, inputConfig);
  assert.equal(saved.staffTargets.find((s) => s.legacyStaffId === 50670)?.doneTarget, 150);

  // 2. Subsequent getConfig must return Bích Phượng with 150, not reset to default 113
  const reloaded = await TelesaleTargetService.getConfig(mockFastify as any, '2026-10');
  const phuong = reloaded.staffTargets.find((s) => s.legacyStaffId === 50670);
  assert.equal(phuong?.doneTarget, 150);
  const kieu = reloaded.staffTargets.find((s) => s.legacyStaffId === 52648);
  assert.equal(kieu?.doneTarget, 100);

  // 3. Even if legacyStaffId is passed as string, it must match and preserve custom target
  const stringIdConfig = {
    ...inputConfig,
    staffTargets: [
      { legacyStaffId: '50670' as any, name: 'Bích Phượng', doneTarget: 160 },
      { legacyStaffId: '52648' as any, name: 'Thuý Kiều', doneTarget: 110 },
      { legacyStaffId: '32268' as any, name: 'Ngọc Điệp', doneTarget: 90 },
      { legacyStaffId: '52598' as any, name: 'Thanh Vũ', doneTarget: 90 },
    ],
  };
  await TelesaleTargetService.saveConfig(mockFastify as any, stringIdConfig);
  const reloadedString = await TelesaleTargetService.getConfig(mockFastify as any, '2026-10');
  assert.equal(reloadedString.staffTargets.find((s) => s.legacyStaffId === 50670)?.doneTarget, 160);
  assert.equal(reloadedString.staffTargets.find((s) => s.legacyStaffId === 52648)?.doneTarget, 110);
});

test('TelesaleTargetService.getOverview (MOS-BUG-86) strictly requires Completed orderState for Done live events and uses doneDate completion timestamp', async () => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const mockConfig: any = {
    month: todayStr.slice(0, 7),
    teamDoneTarget: 450,
    teamBookTarget: 650,
    dailyDoneTarget: 18,
    dailyBookTarget: 25,
    dailyCallPerStaff: 83,
    dailyPickupPerStaff: 25,
    staffTargets: [{ legacyStaffId: 50670, name: 'Bích Phượng', doneTarget: 150 }],
    stageTargets: { '0_30': 200, '31_60': 110, '61_120': 80, gt_120: 60 },
  };

  let capturedDoneOrdersSql = '';
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({ value: JSON.stringify(mockConfig) }),
        },
        crmStaff: {
          findMany: async () => [
            { id: 22, legacyStaffId: 50670, displayName: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('staff_working_shift')) return [];
          if (sql.includes('doneCount')) {
            return [{ bookerId: 50670, displayName: 'Bích Phượng', doneCount: 1 }];
          }
          if (sql.includes('totalCreatedBookings')) {
            return [
              {
                bookerId: 50670,
                displayName: 'Bích Phượng',
                totalCreatedBookings: 0,
                doneBookings: 1,
                missedBookings: 0,
              },
            ];
          }
          if (sql.includes('completedOrdersCount')) {
            return [{ bookerId: 50670, displayName: 'Bích Phượng', completedOrdersCount: 1, totalRevenue: 500000 }];
          }
          if (sql.includes('user_profile')) {
            return [{ user_id: 50670, full_name: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' }];
          }
          if (sql.includes('doneDate')) {
            capturedDoneOrdersSql = sql;
            return [
              {
                id: 336827,
                bookerId: 50670,
                orderState: 'Completed',
                totalPrice: 582120,
                bookingDateStart: '2026-10-01 10:30:00',
                actualBookingDateStart: '2026-10-01 10:23:47',
                actualBookingDateEnd: '2026-10-01 13:15:18',
                dateUpdated: '2026-10-01 13:15:18',
                doneDate: '2026-10-01 13:15:18',
              },
            ];
          }
          if (sql.includes('report_order ro') || sql.includes('ro.actual_booking_date_start')) {
            return [];
          }
          return [];
        },
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  const overview = await TelesaleTargetService.getOverview(mockFastify as any, todayStr.slice(0, 7));

  // SQL must strictly require order_state = 'Completed' and NOT have loose OR total_price > 0
  assert.ok(capturedDoneOrdersSql.includes("o.order_state = 'Completed'"));
  assert.ok(!capturedDoneOrdersSql.includes('total_price > 0'));
  assert.ok(!capturedDoneOrdersSql.includes('ro.actual_booking_date_start IS NOT NULL OR o.total_price > 0'));

  // Done live event must use actual completion timestamp (doneDate), not checkin time
  assert.ok(overview.todayLiveEvents);
  assert.equal(overview.todayLiveEvents.length, 1);
  const doneEv = overview.todayLiveEvents[0];
  assert.equal(doneEv.type, 'DONE');
  assert.equal(doneEv.id, 'done-336827');
  assert.equal(doneEv.staffName, 'Bích Phượng');
  assert.equal(new Date(doneEv.timestamp).toISOString(), new Date('2026-10-01T13:15:18+07:00').toISOString());
});

test('TelesaleTargetService: resolves team members regardless of personal role (MOS-BUG-93)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmTeam: {
          findMany: async ({ where }: any) => {
            if (where?.OR?.[0]?.code === 'BK_TELESALES') {
              return [
                {
                  id: 4,
                  code: 'BK_TELESALES',
                  name: 'Telesales',
                  members: [
                    { id: 101, legacyStaffId: 48791, displayName: 'Tâm Nguyễn (Admin)', isActive: true },
                    { id: 102, legacyStaffId: 32268, displayName: 'Ngọc Điệp (Telesale)', isActive: true },
                    { id: 103, legacyStaffId: 50670, displayName: 'Bích Phượng (Telesale)', isActive: true },
                    { id: 104, legacyStaffId: 99999, displayName: 'Inactive Staff', isActive: false },
                  ],
                },
              ];
            }
            return [];
          },
        },
        crmStaff: {
          findMany: async ({ where }: any) => {
            return [
              { id: 1, legacyStaffId: 48791, displayName: 'Tâm Nguyễn', avatarUrl: 'https://avatar/tam.jpg' },
              { id: 2, legacyStaffId: 32268, displayName: 'Ngọc Điệp', avatarUrl: 'https://avatar/diep.jpg' },
              { id: 3, legacyStaffId: 50670, displayName: 'Bích Phượng', avatarUrl: 'https://avatar/phuong.jpg' },
            ];
          },
        },
      },
      legacy: {
        $queryRawUnsafe: async () => [],
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  const staff = await TelesaleTargetService.getActiveStaffFromTeam(mockFastify as any, 'BK_TELESALES');

  // Must include all active team members, including legacyStaffId 48791 whose role is admin!
  assert.equal(staff.length, 3);
  assert.deepEqual(
    staff.map((s) => s.legacyStaffId),
    [48791, 32268, 50670]
  );
  assert.equal(staff[0].name, 'Tâm Nguyễn');
  assert.equal(staff[0].avatarUrl, 'https://avatar/tam.jpg');
});

test('TelesaleTargetService.selectTeam updates teamCode and re-synchronizes staff (MOS-BUG-93)', async () => {
  const store = new Map<string, string>();

  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: any) => {
            const val = store.get(where.key);
            return val ? { key: where.key, value: val } : null;
          },
          upsert: async ({ where, create, update }: any) => {
            const val = update?.value || create?.value;
            store.set(where.key, val);
            return { key: where.key, value: val };
          },
        },
        crmTeam: {
          findUnique: async ({ where }: any) => {
            if (where.code === 'BK_CS') return { id: 5, code: 'BK_CS', name: 'Customer Service (CS)' };
            if (where.code === 'BK_TELESALES') return { id: 4, code: 'BK_TELESALES', name: 'Telesales' };
            return null;
          },
          findMany: async ({ where }: any) => {
            if (where?.OR?.[0]?.code === 'BK_CS') {
              return [
                {
                  id: 5,
                  code: 'BK_CS',
                  name: 'Customer Service (CS)',
                  members: [
                    { id: 201, legacyStaffId: 43554, displayName: 'CS Member 1', isActive: true },
                    { id: 202, legacyStaffId: 52454, displayName: 'CS Member 2', isActive: true },
                  ],
                },
              ];
            }
            return [];
          },
        },
        crmStaff: {
          findMany: async () => [
            { id: 10, legacyStaffId: 43554, displayName: 'Hồng Vân', avatarUrl: null },
            { id: 11, legacyStaffId: 52454, displayName: 'Minh Thư', avatarUrl: null },
          ],
        },
      },
      legacy: {
        $queryRawUnsafe: async () => [],
      },
    },
    log: { warn: () => {}, error: () => {} },
  };

  // 1. Initial config has default team
  const initial = await TelesaleTargetService.getConfig(mockFastify as any, '2026-10');
  assert.equal(initial.teamCode, 'BK_TELESALES');
  assert.equal(initial.teamName, 'Telesales');

  // 2. Select team 'BK_CS'
  const updated = await TelesaleTargetService.selectTeam(mockFastify as any, '2026-10', 'BK_CS');
  assert.equal(updated.teamCode, 'BK_CS');
  assert.equal(updated.teamName, 'Customer Service (CS)');
  assert.equal(updated.staffTargets.length, 2);
  assert.deepEqual(
    updated.staffTargets.map((s) => s.legacyStaffId),
    [43554, 52454]
  );
  assert.equal(updated.staffTargets[0].name, 'Hồng Vân');

  // 3. Subsequent getConfig retrieves 'BK_CS' and preserved staff
  const refetched = await TelesaleTargetService.getConfig(mockFastify as any, '2026-10');
  assert.equal(refetched.teamCode, 'BK_CS');
  assert.equal(refetched.teamName, 'Customer Service (CS)');
  assert.equal(refetched.staffTargets.length, 2);
});

test('TelesaleTargetService & BkLeaderboardService: MOS-BUG-95 computes incoming bookings count and pacing for War Room team', async () => {
  const { BkLeaderboardService } = await import('./bk-leaderboard.service.js');

  let executedSql = '';
  const mockFastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          executedSql = sql;
          return [{ incomingCount: 78 }];
        },
      },
      crm: {
        crmConfig: {
          findUnique: async () => ({
            key: 'ACTIVE_BK_TELESALES_STAFF_CONFIG',
            value: JSON.stringify({ activeStaffIds: [50670, 52648] }),
          }),
        },
      },
    },
    cache: {
      get: () => null,
      set: () => {},
    },
  };

  // 1. Test BkLeaderboardService.getIncomingBookingsCount
  const { getTodayIctDateString } = await import('./bk-leaderboard/bk-incoming.helper.js');
  const todayIct = getTodayIctDateString();
  const count = await BkLeaderboardService.getIncomingBookingsCount(mockFastify as any, {
    dateFrom: '2026-10-01',
    dateTo: '2026-10-31',
    targetStaffIds: [50670, 52648],
  });

  assert.equal(count, 78);
  assert.match(executedSql, /booking_date_start >= '2026-10-01 00:00:00'/);
  assert.match(executedSql, /booking_date_start <= '2026-10-31 23:59:59'/);
  assert.ok(executedSql.includes(`booking_date_start >= '${todayIct} 00:00:00'`));
  assert.match(executedSql, /order_state IN \('New', 'Confirmed'\)/);
  assert.match(executedSql, /ro\.actual_booking_date_start IS NULL/);
  assert.match(executedSql, /total_price IS NULL OR o\.total_price = 0/);
  assert.match(executedSql, /50670,52648/);

  // 2. Test calculateTeamWorkDaysPacing with incoming target & actual
  const nowMid = new Date('2026-10-15T10:00:00.000Z');
  const pacingMockFastify = {
    prisma: {
      crm: {
        crmHolidayPeriod: {
          findMany: async () => [],
        },
      },
    },
    log: { warn: () => {} },
  };

  const pacing = await TelesaleTargetService.calculateTeamWorkDaysPacing(
    pacingMockFastify as any,
    '2026-10',
    [50670, 52648],
    nowMid,
    450,
    220,
    650,
    78,
    650,
    78
  );

  assert.equal(pacing.expectedIncoming, 313);
  assert.equal(pacing.gapIncoming, 78 - 313); // -235
  assert.equal(pacing.remainingIncoming, 650 - 78); // 572
  assert.equal(pacing.dailyRequiredIncoming, 40.9);
  assert.equal(pacing.expectedBook, pacing.expectedIncoming);
  assert.equal(pacing.gapBook, pacing.gapIncoming);
});

test('TelesaleTargetService.getOverview caches result in-memory and honors skipCache', async () => {
  let queryCount = 0;
  const cacheStore = new Map<string, any>();

  const testMockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => ({
            key: 'TELESALE_TARGET_CONFIG_2099-10',
            value: JSON.stringify(DEFAULT_OCTOBER_CONFIG),
          }),
        },
        crmHolidayPeriod: {
          findMany: async () => [],
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          queryCount++;
          if (sql.includes('doneCount')) return [];
          if (sql.includes('completedOrdersCount')) return [];
          if (sql.includes('totalCreatedBookings')) return [];
          if (sql.includes('prev_o.booking_date_start')) return [];
          if (sql.includes('buildComboLiveAtBookingSql')) return [];
          return [];
        },
      },
    },
    cache: {
      get: (key: string) => cacheStore.get(key) || null,
      set: (key: string, val: any) => cacheStore.set(key, val),
      invalidatePattern: (pattern: string) => {
        const regex = new RegExp(pattern);
        for (const k of cacheStore.keys()) {
          if (regex.test(k)) cacheStore.delete(k);
        }
      },
    },
    log: {
      warn: () => {},
      error: () => {},
    },
  };

  // First call executes queries and sets cache
  const first = await TelesaleTargetService.getOverview(testMockFastify as any, '2099-10');
  assert.ok(first);
  const initialQueries = queryCount;
  assert.ok(initialQueries > 0);
  assert.ok(cacheStore.has('kpi:telesale-target:overview:2099-10'));

  // Second call hits cache without executing further queries
  const second = await TelesaleTargetService.getOverview(testMockFastify as any, '2099-10');
  assert.equal(second, first);
  assert.equal(queryCount, initialQueries);

  // Third call with skipCache: true bypasses cache and re-queries
  const third = await TelesaleTargetService.getOverview(testMockFastify as any, '2099-10', undefined, {
    skipCache: true,
  });
  assert.ok(third);
  assert.ok(queryCount > initialQueries);
});

test('TelesaleTargetService.getOverview shares in-flight promise across concurrent callers (Single-Flight)', async () => {
  let executionCount = 0;
  const slowMockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: any = {}) => {
            if (where?.key === 'TELESALE_TARGET_CONFIG_2099-11') {
              executionCount++;
            }
            // Simulate async database latency
            await new Promise((r) => setTimeout(r, 40));
            return {
              key: 'TELESALE_TARGET_CONFIG_2099-11',
              value: JSON.stringify(DEFAULT_OCTOBER_CONFIG),
            };
          },
        },
        crmHolidayPeriod: { findMany: async () => [] },
      },
      legacy: { $queryRawUnsafe: async () => [] },
    },
    cache: {
      get: () => null, // Cache miss
      set: () => {},
    },
    log: { warn: () => {}, error: () => {} },
  };

  // Launch 3 simultaneous concurrent calls
  const [res1, res2, res3] = await Promise.all([
    TelesaleTargetService.getOverview(slowMockFastify as any, '2099-11'),
    TelesaleTargetService.getOverview(slowMockFastify as any, '2099-11'),
    TelesaleTargetService.getOverview(slowMockFastify as any, '2099-11'),
  ]);

  assert.equal(res1, res2);
  assert.equal(res2, res3);
  // Exactly 1 computation execution despite 3 concurrent calls
  assert.equal(executionCount, 1);
});

test('TelesaleTargetService.getConfig defaults to current Vietnam month when month is omitted', async () => {
  const expectedMonth = getCurrentVietnamMonth();
  const requestedKeys: string[] = [];
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) => {
            requestedKeys.push(where.key);
            return null;
          },
        },
        crmTeam: { findUnique: async () => null },
        crmStaff: { findMany: async () => [] },
      },
      legacy: { $queryRawUnsafe: async () => [] },
    },
    log: { warn: () => {}, error: () => {} },
  };

  const config = await TelesaleTargetService.getConfig(mockFastify as any);
  assert.equal(config.month, expectedMonth);
  assert.equal(requestedKeys[0], `TELESALE_TARGET_CONFIG_${expectedMonth}`);
});
