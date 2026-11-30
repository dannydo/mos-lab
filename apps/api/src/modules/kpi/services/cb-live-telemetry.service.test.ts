import test from 'node:test';
import assert from 'node:assert/strict';
import { CbLiveTelemetryService } from './cb-live-telemetry.service.js';
import { extractSqlDateKey } from './cb-live-telemetry/cb-telemetry-daily-forecast.js';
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

  // Verify SQL uses DATE_FORMAT(..., '%Y-%m-%d') rather than raw DATE(...)
  const dailySqls = seenSql.filter((s) => s.includes('AS day_val'));
  assert.equal(dailySqls.length, 5);
  for (const sql of dailySqls) {
    assert.ok(sql.includes("DATE_FORMAT(o.booking_date_start, '%Y-%m-%d') AS day_val"));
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
