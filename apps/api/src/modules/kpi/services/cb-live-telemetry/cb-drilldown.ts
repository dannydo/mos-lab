import { FastifyInstance } from 'fastify';
import type { CbDrilldownItem, SafeAny } from '@mos-lab/shared';
import { cachedOrCompute } from '../../../../plugins/cache.js';
import {
  DEBT_COLLECTION_DATE_EXPR,
  DEBT_COLLECTION_VALID_WHERE,
  computeNetVndFromGross,
  filterValidDebtPaymentRows,
} from '../cc-kpi/debt-collection-query.helper.js';
import { resolveCbStoreScope } from './cb-target-config.js';
import {
  CB_COMBO_NET_EXPR,
  CB_EFFECTIVE_DATE_EXPR,
  CB_PRODUCT_NET_EXPR,
  CB_REPORT_ORDER_JOIN,
} from './cb-telemetry-sql.helper.js';

const CUSTOMER_NAME_EXPR = `COALESCE(
  NULLIF(TRIM(up_cust.full_name), ''),
  NULLIF(TRIM(CONCAT(COALESCE(up_cust.first_name, ''), ' ', COALESCE(up_cust.last_name, ''))), ''),
  'Khách hàng'
)`;

function mapOrderDrilldownRows(
  rows: SafeAny[],
  category: Exclude<CbDrilldownItem['category'], 'DEBT_COLLECTION'>,
  formatDetails: (row: SafeAny) => string
): CbDrilldownItem[] {
  return (rows || []).map((r) => ({
    id: Number(r.id),
    bookingDateStart: String(r.booking_date_start || ''),
    storeName: String(r.store_name || 'Unknown'),
    customerName: String(r.customer_name || 'Khách hàng'),
    amountNet: Math.round(Number(r.amount_net || 0)),
    category,
    details: formatDetails(r),
  }));
}

/**
 * Drilldown orders for auditing transactions (Guideline Câu hỏi 6)
 */
export async function getCbDrilldown(
  fastify: FastifyInstance,
  params: {
    category: CbDrilldownItem['category'];
    month: string;
    storeScope?: string;
    limit?: number;
  }
): Promise<CbDrilldownItem[]> {
  const selectedMonth = /^\d{4}-\d{2}$/.test(params.month || '') ? params.month : '2026-10';
  const [y, m] = selectedMonth.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const startStr = `${selectedMonth}-01 00:00:00`;
  const endStr = `${selectedMonth}-${String(lastDay).padStart(2, '0')} 23:59:59`;
  const rawLimit = Number(params.limit ?? 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 50;

  const { storeScope, storeFilterSql, debtStoreFilterSql } = resolveCbStoreScope(params.storeScope);
  const cacheKey = `kpi:cb-live-telemetry:drilldown:${params.category}:${selectedMonth}:${storeScope}:${limit}`;

  return cachedOrCompute(
    fastify,
    cacheKey,
    30_000,
    async () => {
      if (params.category === 'DEBT_COLLECTION') {
        const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
          `
        SELECT
          COALESCE(udp.order_id, ud.order_id) AS id,
          udp.id AS udp_id,
          DATE_FORMAT(${DEBT_COLLECTION_DATE_EXPR}, '%Y-%m-%d %H:%i') AS booking_date_start,
          COALESCE(csl.client_store_name, 'Unknown') AS store_name,
          ${CUSTOMER_NAME_EXPR} AS customer_name,
          udp.paid_amount,
          udp.is_completed,
          COALESCE(ud.debt_amount, 0) AS orig_debt_amount,
          COALESCE(ud.order_id, 0) AS orig_order_id,
          MAX(COALESCE(op.debt_amount, 0)) AS max_op_debt_amount,
          MAX(COALESCE(op.discount_amount, 0)) AS max_op_discount_amount
        FROM \`user_debt_payment\` udp
        JOIN \`user_debt\` ud ON ud.id = udp.user_debt_id
        LEFT JOIN \`order\` o ON o.id = udp.order_id
        LEFT JOIN \`report_order\` ro ON ro.order_id = o.id
        LEFT JOIN \`order_payment\` op ON op.order_id = udp.order_id
        LEFT JOIN \`client_store_language\` csl ON csl.client_store_id = COALESCE(o.client_store_id, ud.client_store_id) AND csl.language_id = 1
        LEFT JOIN \`user_profile\` up_cust ON up_cust.user_id = ud.user_id
        WHERE ${DEBT_COLLECTION_VALID_WHERE}
          AND ${DEBT_COLLECTION_DATE_EXPR} >= ?
          AND ${DEBT_COLLECTION_DATE_EXPR} <= ?
          ${debtStoreFilterSql}
        GROUP BY udp.id
        ORDER BY ${DEBT_COLLECTION_DATE_EXPR} DESC
        LIMIT ${limit}
      `,
          startStr,
          endStr
        );
        return filterValidDebtPaymentRows(rows || []).map((r) => ({
          id: Number(r.id || r.udp_id),
          bookingDateStart: String(r.booking_date_start || ''),
          storeName: String(r.store_name || 'Unknown'),
          customerName: String(r.customer_name || 'Khách hàng'),
          amountNet: computeNetVndFromGross(r.paid_amount),
          category: 'DEBT_COLLECTION',
          details: `Thu nợ HĐ cũ #${Number(r.orig_order_id || 0)} • ${Number(r.is_completed) === 1 ? 'Tất toán' : 'Thu một phần'}`,
        }));
      }

      if (params.category === 'COMBO') {
        const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
          `
        SELECT 
          o.id,
          DATE_FORMAT(${CB_EFFECTIVE_DATE_EXPR}, '%Y-%m-%d %H:%i') AS booking_date_start,
          COALESCE(csl.client_store_name, 'Unknown') AS store_name,
          ${CUSTOMER_NAME_EXPR} AS customer_name,
          ${CB_COMBO_NET_EXPR} AS amount_net,
          CASE 
            WHEN COALESCE(o.combo_sale_required, 0) <> 0 THEN 'Nguồn: Vòng Xanh'
            WHEN EXISTS (
              SELECT 1 FROM \`order_service\` os 
              WHERE os.order_id = o.id 
                AND os.user_service_balance_transaction_id IS NOT NULL 
                AND os.user_service_balance_transaction_id > 0
            ) THEN 'Nguồn: Dùng gói ngoài VX'
            ELSE 'Nguồn: Khách lẻ khác'
          END AS source_tag,
          COALESCE(sl.service_name, CONCAT('Gói #', osc.service_id)) AS details
        FROM \`order\` o
        ${CB_REPORT_ORDER_JOIN}
        JOIN \`order_service_combo\` osc ON osc.order_id = o.id
        LEFT JOIN \`client_store_language\` csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
        LEFT JOIN \`user_profile\` up_cust ON up_cust.user_id = o.user_id
        LEFT JOIN \`service_language\` sl ON sl.service_id = osc.service_id AND sl.language_id = 1
        WHERE o.order_state = 'Completed'
          AND COALESCE(o.total_price, 0) > 0
          AND ${CB_EFFECTIVE_DATE_EXPR} >= ?
          AND ${CB_EFFECTIVE_DATE_EXPR} <= ?
          ${storeFilterSql}
        ORDER BY ${CB_EFFECTIVE_DATE_EXPR} DESC
        LIMIT ${limit}
      `,
          startStr,
          endStr
        );
        return mapOrderDrilldownRows(rows, 'COMBO', (r) => `${r.source_tag} • ${String(r.details || '')}`);
      }

      if (params.category === 'PRODUCT') {
        const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
          `
        SELECT 
          o.id,
          DATE_FORMAT(${CB_EFFECTIVE_DATE_EXPR}, '%Y-%m-%d %H:%i') AS booking_date_start,
          COALESCE(csl.client_store_name, 'Unknown') AS store_name,
          ${CUSTOMER_NAME_EXPR} AS customer_name,
          ${CB_PRODUCT_NET_EXPR} AS amount_net,
          COALESCE(pl.product_name, CONCAT('Sản phẩm #', op.product_id)) AS details
        FROM \`order\` o
        ${CB_REPORT_ORDER_JOIN}
        JOIN \`order_product\` op ON op.order_id = o.id
        LEFT JOIN \`client_store_language\` csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
        LEFT JOIN \`user_profile\` up_cust ON up_cust.user_id = o.user_id
        LEFT JOIN \`product_language\` pl ON pl.product_id = op.product_id AND pl.language_id = 1
        WHERE o.order_state = 'Completed'
          AND COALESCE(o.total_price, 0) > 0
          AND ${CB_EFFECTIVE_DATE_EXPR} >= ?
          AND ${CB_EFFECTIVE_DATE_EXPR} <= ?
          ${storeFilterSql}
        ORDER BY ${CB_EFFECTIVE_DATE_EXPR} DESC
        LIMIT ${limit}
      `,
          startStr,
          endStr
        );
        return mapOrderDrilldownRows(rows, 'PRODUCT', (r) => String(r.details || ''));
      }

      if (params.category === 'GREEN_FUNNEL') {
        const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
          `
        SELECT 
          o.id,
          DATE_FORMAT(${CB_EFFECTIVE_DATE_EXPR}, '%Y-%m-%d %H:%i') AS booking_date_start,
          COALESCE(csl.client_store_name, 'Unknown') AS store_name,
          ${CUSTOMER_NAME_EXPR} AS customer_name,
          GREATEST(0, COALESCE(o.total_price, 0) - COALESCE(ro.tax_amount, 0)) AS amount_net,
          CASE WHEN EXISTS (SELECT 1 FROM \`order_service_combo\` osc WHERE osc.order_id = o.id) THEN 'Đã chốt gói' ELSE 'Chưa chốt gói' END AS details
        FROM \`order\` o
        ${CB_REPORT_ORDER_JOIN}
        LEFT JOIN \`client_store_language\` csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
        LEFT JOIN \`user_profile\` up_cust ON up_cust.user_id = o.user_id
        WHERE o.order_state = 'Completed'
          AND COALESCE(o.combo_sale_required, 0) <> 0
          AND ${CB_EFFECTIVE_DATE_EXPR} >= ?
          AND ${CB_EFFECTIVE_DATE_EXPR} <= ?
          ${storeFilterSql}
        ORDER BY ${CB_EFFECTIVE_DATE_EXPR} DESC
        LIMIT ${limit}
      `,
          startStr,
          endStr
        );
        return mapOrderDrilldownRows(rows, 'GREEN_FUNNEL', (r) => String(r.details || ''));
      }

      // PACKAGE_USAGE
      const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
        `
      SELECT 
        o.id,
        DATE_FORMAT(${CB_EFFECTIVE_DATE_EXPR}, '%Y-%m-%d %H:%i') AS booking_date_start,
        COALESCE(csl.client_store_name, 'Unknown') AS store_name,
        ${CUSTOMER_NAME_EXPR} AS customer_name,
        GREATEST(0, COALESCE(o.total_price, 0) - COALESCE(ro.tax_amount, 0)) AS amount_net,
        CONCAT(
          CASE 
            WHEN COALESCE(o.combo_sale_required, 0) <> 0 THEN '[Vòng Xanh có dùng gói] '
            ELSE '[Dùng gói ngoài VX] '
          END,
          CASE 
            WHEN EXISTS (SELECT 1 FROM \`order_service_combo\` osc WHERE osc.order_id = o.id) THEN 'Đã mua tiếp gói • '
            ELSE ''
          END,
          COALESCE(sl.service_name, CONCAT('Dịch vụ #', os.service_id))
        ) AS details
      FROM \`order\` o
      JOIN \`order_service\` os ON os.order_id = o.id
      ${CB_REPORT_ORDER_JOIN}
      LEFT JOIN \`client_store_language\` csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
      LEFT JOIN \`user_profile\` up_cust ON up_cust.user_id = o.user_id
      LEFT JOIN \`service_language\` sl ON sl.service_id = os.service_id AND sl.language_id = 1
      WHERE o.order_state = 'Completed'
        AND os.user_service_balance_transaction_id IS NOT NULL 
        AND os.user_service_balance_transaction_id > 0
        AND ${CB_EFFECTIVE_DATE_EXPR} >= ?
        AND ${CB_EFFECTIVE_DATE_EXPR} <= ?
        ${storeFilterSql}
      ORDER BY ${CB_EFFECTIVE_DATE_EXPR} DESC
      LIMIT ${limit}
    `,
        startStr,
        endStr
      );
      return mapOrderDrilldownRows(rows, 'PACKAGE_USAGE', (r) => String(r.details || ''));
    },
    { swrMs: 90_000 }
  );
}
