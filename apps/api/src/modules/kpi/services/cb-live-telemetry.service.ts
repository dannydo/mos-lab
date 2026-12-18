import { FastifyInstance } from 'fastify';
import {
  CbAttributionGroup,
  CbAttributionTelemetry,
  CbDrilldownItem,
  CbLiveTelemetryResponse,
  CbRevenueComparison,
  CbTargetConfig,
  CbTelemetryQueryParams,
  SafeAny,
  calculateFractionToday,
} from '@mos-lab/shared';
import { getPreviousReportPeriod } from './report-period-comparison.js';
import { cachedOrCompute } from '../../../plugins/cache.js';
import {
  getIctNow,
  formatIctYm,
  resolveCbStoreScope,
  getCbTargetConfig,
  saveCbTargetConfig,
  type CbStoreScope,
} from './cb-live-telemetry/cb-target-config.js';
import { buildCbDailyAndForecast } from './cb-live-telemetry/cb-telemetry-daily-forecast.js';
import { loadCbDebtCollections } from './cb-live-telemetry/cb-debt-collection.js';
import { getCbDrilldown } from './cb-live-telemetry/cb-drilldown.js';
import { computeCbCcComboReconciliation } from './cb-live-telemetry/cb-telemetry-cc-reconciliation.js';
import {
  CB_COMBO_IS_PAID_EXPR,
  CB_COMBO_NET_EXPR,
  CB_EFFECTIVE_DATE_EXPR,
  CB_PRODUCT_IS_PAID_EXPR,
  CB_PRODUCT_NET_EXPR,
  CB_REPORT_ORDER_JOIN,
} from './cb-live-telemetry/cb-telemetry-sql.helper.js';

export class CbLiveTelemetryService {
  /**
   * Resolve target config for given month and scope.
   * If not found in crmConfig, default to November 2026 targets if month === '2026-11',
   * otherwise return configured: false as per guidelines (e.g. month 10).
   */
  public static async getTargetConfig(
    fastify: FastifyInstance,
    month: string,
    storeScope: CbStoreScope = 'DE_THAM_ESTELLA'
  ): Promise<CbTargetConfig> {
    return getCbTargetConfig(fastify, month, storeScope);
  }

  /**
   * Save custom target configuration to crmConfig
   */
  public static async saveTargetConfig(
    fastify: FastifyInstance,
    target: Partial<CbTargetConfig> & { month: string; storeScope?: string; userStaffName?: string }
  ): Promise<CbTargetConfig> {
    const updated = await saveCbTargetConfig(fastify, target);
    fastify.cache?.invalidatePattern(/^kpi:cb-live-telemetry:/);
    return updated;
  }

  /**
   * Main telemetry method
   */
  public static async getTelemetry(
    fastify: FastifyInstance,
    params: CbTelemetryQueryParams & { refresh?: boolean | string }
  ): Promise<CbLiveTelemetryResponse> {
    const nowIct = getIctNow();
    const currentMonthStr = formatIctYm(nowIct);
    let startStr: string;
    let endStr: string;
    let selectedMonth: string;

    if (params.month && /^\d{4}-\d{2}$/.test(params.month)) {
      selectedMonth = params.month;
      const [y, m] = params.month.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      startStr = `${params.month}-01 00:00:00`;
      endStr = `${params.month}-${String(lastDay).padStart(2, '0')} 23:59:59`;
    } else if (params.dateFrom && params.dateTo) {
      startStr = `${params.dateFrom.slice(0, 10)} 00:00:00`;
      endStr = `${params.dateTo.slice(0, 10)} 23:59:59`;
      selectedMonth = params.dateFrom.slice(0, 7);
    } else {
      selectedMonth = currentMonthStr;
      const y = nowIct.getUTCFullYear();
      const m = nowIct.getUTCMonth() + 1;
      const lastDay = new Date(y, m, 0).getDate();
      startStr = `${currentMonthStr}-01 00:00:00`;
      endStr = `${currentMonthStr}-${String(lastDay).padStart(2, '0')} 23:59:59`;
    }

    // Determine Period State (Guideline Mục 11 & B)
    let periodState: 'future' | 'in_progress' | 'closed' = 'in_progress';
    if (selectedMonth > currentMonthStr) {
      periodState = 'future';
    } else if (selectedMonth < currentMonthStr) {
      periodState = 'closed';
    }

    // Branch Store Scope Filter (Guideline: Default is De Tham [6] + Estella [16])
    const { storeScope, storeFilterSql, debtStoreFilterSql } = resolveCbStoreScope(params.storeScope, params.storeId);
    const cacheKey = `kpi:cb-live-telemetry:v2:${selectedMonth}:${startStr.slice(0, 10)}:${endStr.slice(0, 10)}:${storeScope}`;
    const ttlMs = periodState === 'closed' ? 600_000 : 30_000;
    const swrMs = periodState === 'closed' ? 1_800_000 : 120_000;
    const isRefresh = params.refresh === true || params.refresh === 'true' || params.refresh === '1';

    const computeTelemetry = async (): Promise<CbLiveTelemetryResponse> => {
      // Wave 1: Load target config + all independent current-period metrics concurrently
      const [
        targets,
        comboSalesRaw,
        productSalesRaw,
        debtSummary,
        attributionSalesRaw,
        attributionDoneRaw,
        allPackageUsageDoneRaw,
        totalDoneRaw,
      ] = await Promise.all([
        this.getTargetConfig(fastify, selectedMonth, storeScope),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        COALESCE(SUM(${CB_COMBO_NET_EXPR}), 0) AS combo_sales_net,
        COUNT(DISTINCT CASE WHEN ${CB_COMBO_IS_PAID_EXPR} THEN osc.id END) AS combo_item_count,
        COUNT(DISTINCT CASE WHEN ${CB_COMBO_IS_PAID_EXPR} THEN osc.order_id END) AS combo_order_count
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      JOIN \`order_service_combo\` osc ON osc.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
    `),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        COALESCE(SUM(${CB_PRODUCT_NET_EXPR}), 0) AS product_sales_net,
        COUNT(DISTINCT CASE WHEN ${CB_PRODUCT_IS_PAID_EXPR} THEN op.id END) AS product_item_count,
        COUNT(DISTINCT CASE WHEN ${CB_PRODUCT_IS_PAID_EXPR} THEN op.order_id END) AS product_order_count
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      JOIN \`order_product\` op ON op.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
    `),
        loadCbDebtCollections(fastify, {
          startStr,
          endStr,
          debtStoreFilterSql,
        }),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        CASE 
          WHEN COALESCE(o.combo_sale_required, 0) <> 0 THEN 'VONG_XANH'
          WHEN EXISTS (
            SELECT 1 FROM \`order_service\` os 
            WHERE os.order_id = o.id 
              AND os.user_service_balance_transaction_id IS NOT NULL 
              AND os.user_service_balance_transaction_id > 0
          ) THEN 'DUNG_GOI_NGOAI_VX'
          ELSE 'LE_KHAC'
        END AS source_group,
        COUNT(DISTINCT CASE WHEN ${CB_COMBO_IS_PAID_EXPR} THEN o.id END) AS order_count,
        COUNT(DISTINCT CASE WHEN ${CB_COMBO_IS_PAID_EXPR} THEN osc.id END) AS item_count,
        COALESCE(SUM(${CB_COMBO_NET_EXPR}), 0) AS combo_net
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      JOIN \`order_service_combo\` osc ON osc.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
      GROUP BY source_group
    `),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        CASE 
          WHEN COALESCE(o.combo_sale_required, 0) <> 0 THEN 'VONG_XANH'
          WHEN EXISTS (
            SELECT 1 FROM \`order_service\` os 
            WHERE os.order_id = o.id 
              AND os.user_service_balance_transaction_id IS NOT NULL 
              AND os.user_service_balance_transaction_id > 0
          ) THEN 'DUNG_GOI_NGOAI_VX'
          ELSE 'LE_KHAC'
        END AS source_group,
        COUNT(DISTINCT o.id) AS done_visits_count
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      WHERE o.order_state = 'Completed'
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
      GROUP BY source_group
    `),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        COUNT(DISTINCT o.id) AS total_package_usage_done,
        COUNT(DISTINCT o.user_id) AS unique_pax_count
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      JOIN \`order_service\` os ON os.order_id = o.id
      WHERE o.order_state = 'Completed'
        AND os.user_service_balance_transaction_id IS NOT NULL 
        AND os.user_service_balance_transaction_id > 0
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
    `),
        fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        COUNT(DISTINCT o.id) AS total_done_count,
        COUNT(DISTINCT o.user_id) AS all_unique_pax_count
      FROM \`order\` o
      ${CB_REPORT_ORDER_JOIN}
      WHERE o.order_state = 'Completed'
        AND ${CB_EFFECTIVE_DATE_EXPR} >= '${startStr}'
        AND ${CB_EFFECTIVE_DATE_EXPR} <= '${endStr}'
        ${storeFilterSql}
    `),
      ]);

      const comboSalesNet = Math.round(Number(comboSalesRaw?.[0]?.combo_sales_net || 0));
      const comboOrderCount = Number(comboSalesRaw?.[0]?.combo_order_count || 0);
      const comboItemCount = Number(comboSalesRaw?.[0]?.combo_item_count || 0);
      const productSalesNet = Math.round(Number(productSalesRaw?.[0]?.product_sales_net || 0));
      const productOrderCount = Number(productSalesRaw?.[0]?.product_order_count || 0);
      const productItemCount = Number(productSalesRaw?.[0]?.product_item_count || 0);
      const { debtCollectedNet, debtCollectedOrderCount, dailyDebtMap } = debtSummary;
      const comboAov = comboOrderCount > 0 ? Math.round(comboSalesNet / comboOrderCount) : 0;
      const totalSalesNet = comboSalesNet + productSalesNet + debtCollectedNet;

      const doneMap = new Map<string, number>();
      for (const r of attributionDoneRaw) {
        doneMap.set(String(r.source_group), Number(r.done_visits_count || 0));
      }

      const salesMap = new Map<string, { orders: number; items: number; net: number }>();
      for (const r of attributionSalesRaw) {
        salesMap.set(String(r.source_group), {
          orders: Number(r.order_count || 0),
          items: Number(r.item_count || 0),
          net: Math.round(Number(r.combo_net || 0)),
        });
      }

      const vxDone = doneMap.get('VONG_XANH') || 0;
      const vxSales = salesMap.get('VONG_XANH') || { orders: 0, items: 0, net: 0 };
      const dgDone = doneMap.get('DUNG_GOI_NGOAI_VX') || 0;
      const dgSales = salesMap.get('DUNG_GOI_NGOAI_VX') || { orders: 0, items: 0, net: 0 };
      const lkDone = doneMap.get('LE_KHAC') || 0;
      const lkSales = salesMap.get('LE_KHAC') || { orders: 0, items: 0, net: 0 };

      const vongXanhGroup: CbAttributionGroup = {
        sourceGroup: 'VONG_XANH',
        name: 'Vòng Xanh (Khách lẻ Done)',
        doneVisitsCount: vxDone,
        comboOrderCount: vxSales.orders,
        comboItemCount: vxSales.items,
        comboSalesNet: vxSales.net,
        comboAov: vxSales.orders > 0 ? Math.round(vxSales.net / vxSales.orders) : 0,
      };

      const dungGoiGroup: CbAttributionGroup = {
        sourceGroup: 'DUNG_GOI_NGOAI_VX',
        name: 'Khách đang dùng gói (ngoài VX)',
        doneVisitsCount: dgDone,
        comboOrderCount: dgSales.orders,
        comboItemCount: dgSales.items,
        comboSalesNet: dgSales.net,
        comboAov: dgSales.orders > 0 ? Math.round(dgSales.net / dgSales.orders) : 0,
      };

      const leKhacGroup: CbAttributionGroup = {
        sourceGroup: 'LE_KHAC',
        name: 'Khách lẻ khác',
        doneVisitsCount: lkDone,
        comboOrderCount: lkSales.orders,
        comboItemCount: lkSales.items,
        comboSalesNet: lkSales.net,
        comboAov: lkSales.orders > 0 ? Math.round(lkSales.net / lkSales.orders) : 0,
      };

      const sumAttributionOrders = vxSales.orders + dgSales.orders + lkSales.orders;
      const sumAttributionNet = vxSales.net + dgSales.net + lkSales.net;
      const reconciliationStatus =
        sumAttributionOrders === comboOrderCount && Math.abs(sumAttributionNet - comboSalesNet) < 1000
          ? 'MATCHED'
          : 'DISCREPANCY';

      const attribution: CbAttributionTelemetry = {
        vongXanh: vongXanhGroup,
        dungGoiNgoaiVx: dungGoiGroup,
        leKhac: leKhacGroup,
        totalComboSalesNet: sumAttributionNet,
        totalComboOrderCount: sumAttributionOrders,
        totalDoneVisitsCount: vxDone + dgDone + lkDone,
        reconciliationStatus,
      };

      // 3. ĐỘNG CƠ VÒNG XANH (GREEN FUNNEL PULSE)
      const greenVisitsCount = vxDone;
      const greenComboOrdersCount = vxSales.orders;
      const greenVisitsTarget = targets.greenFunnelDoneTarget || 540;
      const benchmarkRatePercent = targets.greenFunnelConversionTarget || 10.0;
      const closingRatePercent =
        greenVisitsCount > 0 ? Number(((greenComboOrdersCount / greenVisitsCount) * 100).toFixed(1)) : 0;
      const greenProgressPercent =
        greenVisitsTarget > 0 ? Number(Math.min(100, (greenVisitsCount / greenVisitsTarget) * 100).toFixed(1)) : 0;

      let greenStatus: 'BELOW_BENCHMARK' | 'ON_TRACK' | 'EXCEEDING' = 'BELOW_BENCHMARK';
      if (closingRatePercent >= benchmarkRatePercent + 2.0) {
        greenStatus = 'EXCEEDING';
      } else if (closingRatePercent >= benchmarkRatePercent) {
        greenStatus = 'ON_TRACK';
      }

      // 4. ĐỘNG CƠ DÙNG GÓI & LƯỢT KHÁCH (từ Wave 1)
      const balanceDeductionVisitsCount = Number(allPackageUsageDoneRaw?.[0]?.total_package_usage_done || 0);
      const targetVisits = targets.packageUsageDoneTarget || 1000;
      const retentionProgressPercent =
        targetVisits > 0 ? Number(Math.min(100, (balanceDeductionVisitsCount / targetVisits) * 100).toFixed(1)) : 0;

      const totalDoneVisits = Number(totalDoneRaw?.[0]?.total_done_count || 0);
      const uniquePaxCount = Number(totalDoneRaw?.[0]?.all_unique_pax_count || 0);
      const uniquePaxPerVisit = uniquePaxCount > 0 ? Number((totalDoneVisits / uniquePaxCount).toFixed(2)) : 0;

      const periodStartDay = startStr.slice(0, 10);
      const periodEndDay = endStr.slice(0, 10);
      const comparisonWindow =
        periodState !== 'future' ? getPreviousReportPeriod(periodStartDay, periodEndDay, 'month') : null;

      // Wave 2: Daily breakdown + forecast + previous-month comparison concurrently
      const comparisonPromise: Promise<CbRevenueComparison | undefined> = comparisonWindow
        ? (async () => {
            const prevStart = `${comparisonWindow.dateFrom} 00:00:00`;
            const prevEnd = comparisonWindow.endAt;
            const [prevComboRaw, prevProductRaw, prevDebtSummary] = await Promise.all([
              fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
          SELECT
            COALESCE(SUM(${CB_COMBO_NET_EXPR}), 0) AS prev_combo_sales_net
          FROM \`order\` o
          ${CB_REPORT_ORDER_JOIN}
          JOIN \`order_service_combo\` osc ON osc.order_id = o.id
          WHERE o.order_state = 'Completed'
            AND ${CB_EFFECTIVE_DATE_EXPR} >= '${prevStart}'
            AND ${CB_EFFECTIVE_DATE_EXPR} <= '${prevEnd}'
            ${storeFilterSql}
        `),
              fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
          SELECT
            COALESCE(SUM(${CB_PRODUCT_NET_EXPR}), 0) AS prev_product_sales_net
          FROM \`order\` o
          ${CB_REPORT_ORDER_JOIN}
          JOIN \`order_product\` op ON op.order_id = o.id
          WHERE o.order_state = 'Completed'
            AND ${CB_EFFECTIVE_DATE_EXPR} >= '${prevStart}'
            AND ${CB_EFFECTIVE_DATE_EXPR} <= '${prevEnd}'
            ${storeFilterSql}
        `),
              loadCbDebtCollections(fastify, {
                startStr: prevStart,
                endStr: prevEnd,
                debtStoreFilterSql,
              }),
            ]);
            const prevComboNet = Math.round(Number(prevComboRaw?.[0]?.prev_combo_sales_net || 0));
            const prevProductNet = Math.round(Number(prevProductRaw?.[0]?.prev_product_sales_net || 0));
            const prevDebtNet = prevDebtSummary.debtCollectedNet;
            return {
              mode: 'month',
              dateFrom: comparisonWindow.dateFrom,
              dateTo: comparisonWindow.dateTo,
              comboSalesNet: prevComboNet,
              productSalesNet: prevProductNet,
              debtCollectedNet: prevDebtNet,
              totalSalesNet: prevComboNet + prevProductNet + prevDebtNet,
            };
          })()
        : Promise.resolve(undefined);

      const [{ daily, forecast, pacingStatus, isCurrentMonth }, comparison, ccReconciliation] = await Promise.all([
        buildCbDailyAndForecast(fastify, {
          startStr,
          endStr,
          storeFilterSql,
          selectedMonth,
          currentMonthStr,
          nowIct,
          periodState,
          targets,
          totalSalesNet,
          dailyDebtMap,
        }),
        comparisonPromise,
        computeCbCcComboReconciliation(fastify, {
          startStr,
          endStr,
          storeFilterSql,
          salonComboSalesNet: comboSalesNet,
        }),
      ]);

      // % Đạt các thẻ chính + Run-rate Dự kiến
      const comboAttainmentPercent =
        targets.comboSalesTarget > 0 ? Number(((comboSalesNet / targets.comboSalesTarget) * 100).toFixed(1)) : 0;
      const productAttainmentPercent =
        targets.productSalesTarget > 0 ? Number(((productSalesNet / targets.productSalesTarget) * 100).toFixed(1)) : 0;
      const totalAttainmentPercent =
        targets.totalSalesTarget > 0 ? Number(((totalSalesNet / targets.totalSalesTarget) * 100).toFixed(1)) : 0;
      const shortfallOrSurplus = targets.configured ? totalSalesNet - targets.totalSalesTarget : 0;

      const fractionToday = calculateFractionToday(nowIct.getUTCHours());
      const sDate = new Date(`${periodStartDay}T00:00:00.000Z`);
      const eDate = new Date(`${periodEndDay}T00:00:00.000Z`);
      const todayUtc = new Date(`${nowIct.toISOString().slice(0, 10)}T00:00:00.000Z`);
      const periodTotalDays = Math.max(1, Math.round((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
      const elapsedRatio =
        periodState === 'future'
          ? 0.001
          : periodState === 'closed'
            ? 1.0
            : Math.min(
                1.0,
                Math.max(
                  0.001,
                  (Math.max(0, Math.round((todayUtc.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24))) +
                    fractionToday) /
                    periodTotalDays
                )
              );
      const elapsedRatioPercent = Math.round(elapsedRatio * 1000) / 10;
      const projectedComboSalesNet = Math.round(comboSalesNet / elapsedRatio);
      const projectedProductSalesNet = Math.round(productSalesNet / elapsedRatio);
      const projectedDebtCollectedNet = Math.round(debtCollectedNet / elapsedRatio);
      const projectedTotalSalesNet = Math.round(totalSalesNet / elapsedRatio);

      return {
        targets,
        revenue: {
          comboSalesNet,
          ...(ccReconciliation
            ? {
                ccGroupComboSalesNet: ccReconciliation.ccGroupComboSalesNet,
                nonCcComboSalesNet: ccReconciliation.nonCcComboSalesNet,
              }
            : {}),
          productSalesNet,
          debtCollectedNet,
          debtCollectedOrderCount,
          totalSalesNet,
          comboOrderCount,
          comboItemCount,
          productOrderCount,
          productItemCount,
          comboAov,
          comboAttainmentPercent,
          productAttainmentPercent,
          totalAttainmentPercent,
          shortfallOrSurplus,
          projectedComboSalesNet,
          projectedProductSalesNet,
          projectedDebtCollectedNet,
          projectedTotalSalesNet,
          elapsedRatioPercent,
          comparison,
        },
        greenFunnel: {
          greenVisitsCount,
          greenVisitsTarget,
          greenComboOrdersCount,
          closingRatePercent,
          benchmarkRatePercent,
          progressPercent: greenProgressPercent,
          status: greenStatus,
          greenBookingsCount: targets.greenFunnelBookTarget || 780,
        },
        retention: {
          balanceDeductionVisitsCount,
          packageUsageNonGreenVisitsCount: dgDone,
          targetVisits,
          repurchaseOrdersCount: dgSales.orders,
          repurchaseComboSalesNet: dgSales.net,
          uniquePaxCount,
          progressPercent: retentionProgressPercent,
        },
        attribution,
        daily,
        forecast,
        meta: {
          lastSyncAt: new Date().toISOString(),
          dateFrom: startStr.slice(0, 10),
          dateTo: endStr.slice(0, 10),
          month: selectedMonth,
          isCurrentMonth,
          periodState,
          storeScope,
          pacingStatus,
          uniquePaxPerVisit,
          totalDoneVisits,
        },
      };
    };

    if (isRefresh) {
      const fresh = await computeTelemetry();
      fastify.cache?.set(cacheKey, fresh, ttlMs, swrMs);
      return fresh;
    }

    return cachedOrCompute(fastify, cacheKey, ttlMs, computeTelemetry, { swrMs });
  }

  /**
   * Drilldown orders for auditing transactions (Guideline Câu hỏi 6)
   */
  public static async getDrilldown(
    fastify: FastifyInstance,
    params: {
      category: CbDrilldownItem['category'];
      month: string;
      storeScope?: string;
      limit?: number;
    }
  ): Promise<CbDrilldownItem[]> {
    return getCbDrilldown(fastify, params);
  }
}
