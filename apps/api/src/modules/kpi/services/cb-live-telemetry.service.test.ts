import test from 'node:test';
import assert from 'node:assert/strict';
import { CbLiveTelemetryService } from './cb-live-telemetry.service.js';
import { extractSqlDateKey } from './cb-live-telemetry/cb-telemetry-daily-forecast.js';
import { MemoryCache } from '../../../plugins/cache.js';
import type { FastifyInstance } from 'fastify';

test('Dashboard $CB Live Telemetry Target Config Defaults (MOS-FEAT-156)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
          upsert: async () => ({}),
        },
      },
      legacy: {
        $queryRawUnsafe: async () => [],
      },
    },
  } as unknown as FastifyInstance;

  // Month 11 default targets
  const t11 = await CbLiveTelemetryService.getTargetConfig(mockFastify, '2026-11', 'DE_THAM_ESTELLA');
  assert.equal(t11.configured, true);
  assert.equal(t11.comboSalesTarget, 550_000_000);
  assert.equal(t11.productSalesTarget, 10_000_000);
  assert.equal(t11.totalSalesTarget, 560_000_000);
  assert.equal(t11.dailyPlanPace, 18_666_667); // 560M / 30 days
  assert.equal(t11.greenFunnelDoneTarget, 540);
  assert.equal(t11.packageUsageDoneTarget, 1000);

  // Month 10 unconfigured targets
  const t10 = await CbLiveTelemetryService.getTargetConfig(mockFastify, '2026-10', 'DE_THAM_ESTELLA');
  assert.equal(t10.configured, false);
  assert.equal(t10.comboSalesTarget, 0);
  assert.equal(t10.totalSalesTarget, 0);
  assert.equal(t10.daysInMonth, 31);
});

test('Dashboard $CB Live Telemetry Mutually Exclusive Attribution & Forecast (MOS-FEAT-156)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('source_group') && sql.includes('GROUP BY source_group')) {
            if (sql.includes('combo_net')) {
              return [
                { source_group: 'VONG_XANH', order_count: 47, item_count: 51, combo_net: 159776000 },
                { source_group: 'DUNG_GOI_NGOAI_VX', order_count: 55, item_count: 57, combo_net: 301123000 },
                { source_group: 'LE_KHAC', order_count: 3, item_count: 3, combo_net: 11950000 },
              ];
            }
            return [
              { source_group: 'VONG_XANH', done_visits_count: 478 },
              { source_group: 'DUNG_GOI_NGOAI_VX', done_visits_count: 794 },
              { source_group: 'LE_KHAC', done_visits_count: 50 },
            ];
          }
          if (sql.includes('total_package_usage_done')) {
            return [{ total_package_usage_done: 850, unique_pax_count: 720 }];
          }
          if (sql.includes('total_done_count')) {
            return [{ total_done_count: 1322, all_unique_pax_count: 720 }];
          }
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 472849000, combo_order_count: 105, combo_item_count: 111 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 7638889, product_order_count: 8, product_item_count: 8 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-10' });

  // 1. Revenue
  assert.equal(result.revenue.comboSalesNet, 472849000);
  assert.equal(result.revenue.productSalesNet, 7638889);
  assert.equal(result.revenue.totalSalesNet, 480487889);
  assert.equal(result.revenue.comboOrderCount, 105);
  assert.equal(result.revenue.comboAov, 4503324);

  // 2. Attribution Reconciliation (100% matched)
  assert.equal(result.attribution.vongXanh.comboOrderCount, 47);
  assert.equal(result.attribution.vongXanh.comboSalesNet, 159776000);
  assert.equal(result.attribution.dungGoiNgoaiVx.comboOrderCount, 55);
  assert.equal(result.attribution.dungGoiNgoaiVx.comboSalesNet, 301123000);
  assert.equal(result.attribution.leKhac.comboOrderCount, 3);
  assert.equal(result.attribution.leKhac.comboSalesNet, 11950000);
  assert.equal(result.attribution.totalComboOrderCount, 105);
  assert.equal(result.attribution.totalComboSalesNet, 472849000);
  assert.equal(result.attribution.reconciliationStatus, 'MATCHED');

  // 3. Green Funnel
  assert.equal(result.greenFunnel.greenVisitsCount, 478);
  assert.equal(result.greenFunnel.greenComboOrdersCount, 47);
  assert.equal(result.greenFunnel.closingRatePercent, 9.8); // 47 / 478 = 9.8%

  // 4. Retention (Two distinct metrics per Guideline 2.2)
  assert.equal(result.retention.balanceDeductionVisitsCount, 850); // Total package usage done (target 1000)
  assert.equal(result.retention.packageUsageNonGreenVisitsCount, 794); // Non-green done (baseline 900)
  assert.equal(result.retention.repurchaseOrdersCount, 55); // Repeat package orders from non-green
  assert.equal(result.retention.repurchaseComboSalesNet, 301123000);

  // 5. Daily & Forecast
  assert.equal(result.daily.length, 31);
  assert.ok(result.forecast);
  assert.ok(result.meta.periodState);
});

test('extractSqlDateKey normalizes both DATE_FORMAT strings and Prisma Date objects (MOS-BUG-272)', () => {
  assert.equal(extractSqlDateKey('2026-11-01'), '2026-11-01');
  assert.equal(extractSqlDateKey('2026-11-15 10:20:30'), '2026-11-15');
  assert.equal(extractSqlDateKey(new Date('2026-11-29T00:00:00.000Z')), '2026-11-29');
  assert.equal(extractSqlDateKey(null), '');
  assert.equal(extractSqlDateKey('invalid'), '');
});

test('Dashboard $CB daily breakdown aggregates November 2026 rows using DATE_FORMAT (MOS-BUG-272)', async () => {
  const seenSql: string[] = [];
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          seenSql.push(sql);
          if (sql.includes('AS day_val') && sql.includes('source_group')) {
            return [
              { day_val: '2026-11-01', source_group: 'VONG_XANH', combo_order_count: 3, combo_net: 24350000 },
              {
                day_val: new Date('2026-11-02T00:00:00.000Z'),
                source_group: 'DUNG_GOI_NGOAI_VX',
                combo_order_count: 1,
                combo_net: 7250000,
              },
            ];
          }
          if (sql.includes('AS day_val') && sql.includes('combo_net')) {
            return [
              { day_val: '2026-11-01', combo_net: 24350000 },
              { day_val: new Date('2026-11-02T00:00:00.000Z'), combo_net: 7250000 },
            ];
          }
          if (sql.includes('AS day_val') && sql.includes('product_net')) {
            return [{ day_val: '2026-11-02', product_net: 1018519 }];
          }
          if (sql.includes('AS day_val') && sql.includes('green_count')) {
            return [
              { day_val: '2026-11-01', green_count: 20 },
              { day_val: '2026-11-02', green_count: 9 },
            ];
          }
          if (sql.includes('AS day_val') && sql.includes('usage_count')) {
            return [
              { day_val: '2026-11-01', usage_count: 47 },
              { day_val: '2026-11-02', usage_count: 16 },
            ];
          }
          if (sql.includes('source_group') && sql.includes('GROUP BY source_group')) {
            if (sql.includes('combo_net')) {
              return [
                { source_group: 'VONG_XANH', order_count: 3, item_count: 3, combo_net: 24350000 },
                { source_group: 'DUNG_GOI_NGOAI_VX', order_count: 1, item_count: 1, combo_net: 7250000 },
              ];
            }
            return [
              { source_group: 'VONG_XANH', done_visits_count: 29 },
              { source_group: 'DUNG_GOI_NGOAI_VX', done_visits_count: 63 },
            ];
          }
          if (sql.includes('total_package_usage_done')) {
            return [{ total_package_usage_done: 63, unique_pax_count: 50 }];
          }
          if (sql.includes('total_done_count')) {
            return [{ total_done_count: 92, all_unique_pax_count: 80 }];
          }
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 31600000, combo_order_count: 4, combo_item_count: 4 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 1018519, product_order_count: 1, product_item_count: 1 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, {
    month: '2026-11',
    storeScope: 'DE_THAM_ESTELLA',
  });

  // Verify SQL uses DATE_FORMAT(COALESCE(ro.actual_booking_date_start, o.booking_date_start), '%Y-%m-%d') rather than raw DATE(...)
  const dailySqls = seenSql.filter((s) => s.includes('AS day_val'));
  assert.equal(dailySqls.length, 5);
  for (const sql of dailySqls) {
    assert.ok(sql.includes("DATE_FORMAT(COALESCE(ro.actual_booking_date_start, o.booking_date_start), '%Y-%m-%d') AS day_val"));
  }

  assert.equal(result.daily.length, 30);

  const nov01 = result.daily[0];
  assert.equal(nov01.date, '2026-11-01');
  assert.equal(nov01.comboSalesNet, 24350000);
  assert.equal(nov01.productSalesNet, 0);
  assert.equal(nov01.totalSalesNet, 24350000);
  assert.equal(nov01.greenVisitsCount, 20);
  assert.equal(nov01.greenComboOrdersCount, 3);
  assert.equal(nov01.packageUsageVisitsCount, 47);

  const nov02 = result.daily[1];
  assert.equal(nov02.date, '2026-11-02');
  assert.equal(nov02.comboSalesNet, 7250000);
  assert.equal(nov02.productSalesNet, 1018519);
  assert.equal(nov02.totalSalesNet, 8268519);
  assert.equal(nov02.greenVisitsCount, 9);
  assert.equal(nov02.packageUsageVisitsCount, 16);
  assert.equal(nov02.cumulativeSales, 32618519);

  const dailyTotalSales = result.daily.reduce((sum, d) => sum + d.totalSalesNet, 0);
  assert.equal(dailyTotalSales, result.revenue.totalSalesNet);
});

test('Dashboard $CB Live Telemetry attaches previous-month comparison and per-card projected metrics (MOS-FEAT-279)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('prev_combo_sales_net')) {
            return [{ prev_combo_sales_net: 400_000_000 }];
          }
          if (sql.includes('prev_product_sales_net')) {
            return [{ prev_product_sales_net: 10_000_000 }];
          }
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 300_000_000, combo_order_count: 60, combo_item_count: 60 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 12_000_000, product_order_count: 10, product_item_count: 10 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-10' });

  assert.equal(result.revenue.comparison?.mode, 'month');
  assert.equal(result.revenue.comparison?.dateFrom, '2026-09-01');
  assert.equal(result.revenue.comparison?.dateTo, '2026-09-30');
  assert.equal(result.revenue.comparison?.comboSalesNet, 400_000_000);
  assert.equal(result.revenue.comparison?.productSalesNet, 10_000_000);
  assert.equal(result.revenue.comparison?.totalSalesNet, 410_000_000);
  assert.equal(result.revenue.projectedComboSalesNet, 300_000_000);
  assert.equal(result.revenue.projectedProductSalesNet, 12_000_000);
  assert.equal(result.revenue.projectedTotalSalesNet, 312_000_000);
  assert.equal(result.revenue.elapsedRatioPercent, 100);
});

test('Dashboard $CB Live Telemetry recognizes real debt collections on 2026-12-01 at De Tham and filters phantom rows (MOS-BUG-280)', async () => {
  const seenDebtSql: string[] = [];
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
          if (sql.includes('cb_debt_collection_row')) {
            seenDebtSql.push(sql);
            const startArg = String(params[0] ?? '');
            if (startArg.startsWith('2026-12-01')) {
              return [
                {
                  cb_debt_collection_row: 5610,
                  order_id: 340364,
                  debt_day_val: '2026-12-01',
                  paid_amount: 1_527_500,
                  is_completed: 0,
                  orig_debt_amount: 15_532_400,
                  max_op_debt_amount: 0,
                  max_op_discount_amount: 0,
                },
                {
                  cb_debt_collection_row: 5592,
                  order_id: 338929,
                  debt_day_val: '2026-12-01',
                  paid_amount: 31_000,
                  is_completed: 0,
                  orig_debt_amount: 1_900_000,
                  max_op_debt_amount: 1_900_000,
                  max_op_discount_amount: 390_000,
                },
              ];
            }
            return [];
          }
          if (sql.includes('udp_id') && sql.includes('orig_order_id')) {
            return [
              {
                id: 340364,
                udp_id: 5610,
                booking_date_start: '2026-12-01 10:41',
                store_name: 'Đề Thám',
                customer_name: 'Chị Test',
                paid_amount: 1_527_500,
                is_completed: 0,
                orig_debt_amount: 15_532_400,
                orig_order_id: 336895,
                max_op_debt_amount: 0,
                max_op_discount_amount: 0,
              },
              {
                id: 338929,
                udp_id: 5592,
                booking_date_start: '2026-12-01 15:03',
                store_name: 'Đề Thám',
                customer_name: 'Phantom Row',
                paid_amount: 31_000,
                is_completed: 0,
                orig_debt_amount: 1_900_000,
                orig_order_id: 337602,
                max_op_debt_amount: 1_900_000,
                max_op_discount_amount: 390_000,
              },
            ];
          }
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 0, combo_order_count: 0, combo_item_count: 0 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 0, product_order_count: 0, product_item_count: 0 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, {
    month: '2026-12',
    storeScope: 'DE_THAM',
  });

  // Verify De Tham store filter and Completed/partial-payment predicate in SQL
  assert.ok(seenDebtSql.length >= 1);
  assert.ok(seenDebtSql[0].includes('COALESCE(o.client_store_id, ud.client_store_id) = 6'));
  assert.ok(seenDebtSql[0].includes("o.order_state = 'Completed'"));

  const expectedNet = Math.round(1_527_500 / 1.08); // 1,414,352
  assert.equal(result.revenue.comboSalesNet, 0);
  assert.equal(result.revenue.productSalesNet, 0);
  assert.equal(result.revenue.debtCollectedNet, expectedNet);
  assert.equal(result.revenue.debtCollectedOrderCount, 1);
  assert.equal(result.revenue.totalSalesNet, expectedNet);

  const dec01 = result.daily[0];
  assert.equal(dec01.date, '2026-12-01');
  assert.equal(dec01.debtCollectedNet, expectedNet);
  assert.equal(dec01.totalSalesNet, expectedNet);

  const drilldown = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'DEBT_COLLECTION',
    month: '2026-12',
    storeScope: 'DE_THAM',
  });
  assert.equal(drilldown.length, 1);
  assert.equal(drilldown[0].id, 340364);
  assert.equal(drilldown[0].amountNet, expectedNet);
  assert.ok(drilldown[0].details?.includes('#336895'));
  assert.ok(drilldown[0].details?.includes('Thu một phần'));
});

test('Dashboard $CB Live Telemetry coalesces concurrent misses, serves warm cache, supports refresh, and invalidates on save', async () => {
  let legacyCalls = 0;
  const cache = new MemoryCache(50);
  const mockFastify = {
    cache,
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
          upsert: async () => ({}),
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          legacyCalls++;
          await new Promise((r) => setTimeout(r, 10));
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 100_000_000, combo_order_count: 10, combo_item_count: 10 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 5_000_000, product_order_count: 2, product_item_count: 2 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  // 1. Two concurrent calls share singleflight (only 1 compute cycle = 15 legacy SQL calls)
  const [resA, resB] = await Promise.all([
    CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-11', storeScope: 'DE_THAM' }),
    CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-11', storeScope: 'DE_THAM' }),
  ]);
  assert.equal(resA.revenue.comboSalesNet, 100_000_000);
  assert.equal(resB.revenue.comboSalesNet, 100_000_000);
  const callsAfterCold = legacyCalls;
  assert.ok(callsAfterCold > 0 && callsAfterCold <= 15);

  // 2. Warm repeat hit uses cache with 0 additional legacy SQL calls
  await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-11', storeScope: 'DE_THAM' });
  assert.equal(legacyCalls, callsAfterCold);

  // 3. Explicit refresh bypasses cache
  await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-11', storeScope: 'DE_THAM', refresh: true });
  assert.equal(legacyCalls, callsAfterCold * 2);

  // 4. Saving target config invalidates cached telemetry entries
  await CbLiveTelemetryService.saveTargetConfig(mockFastify, {
    month: '2026-11',
    storeScope: 'DE_THAM',
    comboSalesTarget: 600_000_000,
    productSalesTarget: 20_000_000,
  });
  await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-11', storeScope: 'DE_THAM' });
  assert.equal(legacyCalls, callsAfterCold * 3);
});

test('Dashboard $CB Live Telemetry executes Wave 1 and Wave 2 legacy queries in parallel', async () => {
  let active = 0;
  let maxConcurrent = 0;
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async () => null,
        },
      },
      legacy: {
        $queryRawUnsafe: async () => {
          active++;
          if (active > maxConcurrent) maxConcurrent = active;
          await new Promise((r) => setTimeout(r, 15));
          active--;
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  await CbLiveTelemetryService.getTelemetry(mockFastify, { month: '2026-10', storeScope: 'ALL' });
  assert.ok(maxConcurrent >= 5, `Expected parallel DB fan-out >= 5, got ${maxConcurrent}`);
});

test('Dashboard $CB Drilldown uses valid legacy schema columns for COMBO, PRODUCT, GREEN_FUNNEL, and PACKAGE_USAGE (MOS-BUG-286)', async () => {
  const capturedQueries: Array<{ sql: string; params: unknown[] }> = [];
  const mockFastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
          capturedQueries.push({ sql, params });
          if (sql.includes('JOIN `order_service_combo` osc')) {
            return [
              {
                id: 340857,
                booking_date_start: '2026-12-06 13:00',
                store_name: 'Estella Place',
                customer_name: 'Amy',
                amount_net: 8800000,
                source_tag: 'Nguồn: Vòng Xanh',
                details: 'Flawless Mink 880',
              },
            ];
          }
          if (sql.includes('order_product` op')) {
            return [
              {
                id: 340696,
                booking_date_start: '2026-12-03 14:30',
                store_name: 'De Tham',
                customer_name: 'Minh Tâm',
                amount_net: 550000,
                details: 'Eyelash supplements',
              },
            ];
          }
          if (sql.includes('AND COALESCE(o.combo_sale_required, 0) <> 0') && sql.includes('report_order` ro')) {
            return [
              {
                id: 340839,
                booking_date_start: '2026-12-05 11:00',
                store_name: 'De Tham',
                customer_name: 'Lan',
                amount_net: 220000,
                details: 'Đã chốt gói',
              },
            ];
          }
          if (sql.includes('order_service` os') && sql.includes('os.user_service_balance_transaction_id > 0')) {
            return [
              {
                id: 340878,
                booking_date_start: '2026-12-06 15:00',
                store_name: 'Estella Place',
                customer_name: 'Vy',
                amount_net: 0,
                details: '[Dùng gói ngoài VX] Volume 550',
              },
            ];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const comboItems = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'COMBO',
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });
  assert.equal(comboItems.length, 1);
  assert.equal(comboItems[0].customerName, 'Amy');
  assert.equal(comboItems[0].details, 'Nguồn: Vòng Xanh • Flawless Mink 880');

  const productItems = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'PRODUCT',
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });
  assert.equal(productItems.length, 1);
  assert.equal(productItems[0].customerName, 'Minh Tâm');
  assert.equal(productItems[0].details, 'Eyelash supplements');

  const greenItems = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'GREEN_FUNNEL',
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });
  assert.equal(greenItems.length, 1);
  assert.equal(greenItems[0].amountNet, 220000);
  assert.equal(greenItems[0].details, 'Đã chốt gói');

  const usageItems = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'PACKAGE_USAGE',
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });
  assert.equal(usageItems.length, 1);
  assert.equal(usageItems[0].customerName, 'Vy');
  assert.equal(usageItems[0].details, '[Dùng gói ngoài VX] Volume 550');

  assert.equal(capturedQueries.length, 4);
  for (const { sql, params } of capturedQueries) {
    assert.ok(!/\bu\.user_first_name\b/.test(sql), 'SQL must not reference non-existent u.user_first_name');
    assert.ok(!/\bosc\.service_title\b/.test(sql), 'SQL must not reference non-existent osc.service_title');
    assert.ok(!/\bop\.product_title\b/.test(sql), 'SQL must not reference non-existent op.product_title');
    assert.ok(!/\bos\.service_title\b/.test(sql), 'SQL must not reference non-existent os.service_title');
    assert.ok(!/\bo\.tax_amount\b/.test(sql), 'SQL must not reference non-existent o.tax_amount');
    assert.ok(sql.includes('user_profile'), 'SQL must join user_profile for customer name');
    assert.ok(
      sql.includes("DATE_FORMAT(COALESCE(ro.actual_booking_date_start, o.booking_date_start), '%Y-%m-%d %H:%i')"),
      'SQL must format actual check-in / booking_date_start'
    );
    assert.deepEqual(params, ['2026-12-01 00:00:00', '2026-12-31 23:59:59']);
  }
});

test('Dashboard $CB Live Telemetry caps 0đ orders and anchors on actual_booking_date_start (MOS-BUG-295)', async () => {
  const seenSql: string[] = [];
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: { findUnique: async () => null },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          seenSql.push(sql);
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 132_630_000, combo_order_count: 38, combo_item_count: 40 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 5_000_000, product_order_count: 5, product_item_count: 5 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, {
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });

  assert.equal(result.revenue.comboSalesNet, 132_630_000);
  const comboSql = seenSql.find((s) => s.includes('combo_sales_net')) || '';
  assert.ok(comboSql.includes('WHEN COALESCE(o.total_price, 0) <= 0 THEN 0'));
  assert.ok(!comboSql.includes('NULLIF(osc.total_price'));
  assert.ok(comboSql.includes('COALESCE(ro.actual_booking_date_start, o.booking_date_start)'));

  const drilldown = await CbLiveTelemetryService.getDrilldown(mockFastify, {
    category: 'COMBO',
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });
  assert.deepEqual(drilldown, []);
  const drilldownComboSql = seenSql.find((s) => s.includes('JOIN `order_service_combo` osc') && s.includes('LIMIT')) || '';
  assert.ok(drilldownComboSql.includes('AND COALESCE(o.total_price, 0) > 0'));
});

test('Dashboard $CB Live Telemetry computes ccGroupComboSalesNet and nonCcComboSalesNet reconciliation (MOS-BUG-295)', async () => {
  const mockFastify = {
    prisma: {
      crm: {
        crmConfig: { findUnique: async () => null },
        crmTeam: {
          findUnique: async () => ({
            members: [{ legacyStaffId: 48026, isActive: true }],
          }),
        },
      },
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          if (sql.includes('combo_sales_net')) {
            return [{ combo_sales_net: 180_724_000, combo_order_count: 50, combo_item_count: 55 }];
          }
          if (sql.includes('product_sales_net')) {
            return [{ product_sales_net: 5_092_593, product_order_count: 4, product_item_count: 5 }];
          }
          if (sql.includes('FROM report_order ro') && sql.includes('LEFT JOIN `client_store` cs')) {
            return [
              { order_id: 1, total_price: 162_771_120, client_store_id: 16, sale_date: '2026-12-10', store_code: 'EP' },
            ];
          }
          if (sql.includes('FROM `order_service_combo`')) {
            return [{ order_id: 1, total_price: 162_771_120, tax_amount: 12_057_120, check_in_staff_id: 48026, check_out_staff_id: 48026 }];
          }
          return [];
        },
      },
    },
  } as unknown as FastifyInstance;

  const result = await CbLiveTelemetryService.getTelemetry(mockFastify, {
    month: '2026-12',
    storeScope: 'DE_THAM_ESTELLA',
  });

  assert.equal(result.revenue.comboSalesNet, 180_724_000);
  assert.equal(result.revenue.ccGroupComboSalesNet, 150_714_000);
  assert.equal(result.revenue.nonCcComboSalesNet, 30_010_000);
});
