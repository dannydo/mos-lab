import { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import {
  DEBT_COLLECTION_DATE_EXPR,
  DEBT_COLLECTION_VALID_WHERE,
  computeNetVndFromGross,
  filterValidDebtPaymentRows,
} from '../cc-kpi/debt-collection-query.helper.js';
import { extractSqlDateKey } from './cb-telemetry-daily-forecast.js';

export interface CbDebtCollectionPeriodSummary {
  debtCollectedNet: number;
  debtCollectedOrderCount: number;
  dailyDebtMap: Map<string, number>;
}

/**
 * Loads pre-VAT (Net) debt collection revenue (`user_debt_payment`) for $CB telemetry,
 * anchored on the collection shift's check-in timestamp while excluding cancelled and
 * legacy phantom rows.
 */
export async function loadCbDebtCollections(
  fastify: FastifyInstance,
  params: {
    startStr: string;
    endStr: string;
    debtStoreFilterSql: string;
  }
): Promise<CbDebtCollectionPeriodSummary> {
  const { startStr, endStr, debtStoreFilterSql } = params;
  const rawRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
      SELECT
        udp.id AS cb_debt_collection_row,
        COALESCE(udp.order_id, ud.order_id) AS order_id,
        DATE_FORMAT(${DEBT_COLLECTION_DATE_EXPR}, '%Y-%m-%d') AS debt_day_val,
        udp.paid_amount,
        udp.is_completed,
        COALESCE(ud.debt_amount, 0) AS orig_debt_amount,
        MAX(COALESCE(op.debt_amount, 0)) AS max_op_debt_amount,
        MAX(COALESCE(op.discount_amount, 0)) AS max_op_discount_amount
      FROM \`user_debt_payment\` udp
      JOIN \`user_debt\` ud ON ud.id = udp.user_debt_id
      LEFT JOIN \`order\` o ON o.id = udp.order_id
      LEFT JOIN \`report_order\` ro ON ro.order_id = o.id
      LEFT JOIN \`order_payment\` op ON op.order_id = udp.order_id
      WHERE ${DEBT_COLLECTION_VALID_WHERE}
        AND ${DEBT_COLLECTION_DATE_EXPR} >= ?
        AND ${DEBT_COLLECTION_DATE_EXPR} <= ?
        ${debtStoreFilterSql}
      GROUP BY udp.id
    `,
    startStr,
    endStr
  );

  const validRows = filterValidDebtPaymentRows(rawRows || []);
  const dailyDebtMap = new Map<string, number>();
  const orderIds = new Set<number>();
  let debtCollectedNet = 0;

  for (const row of validRows) {
    const netAmount = computeNetVndFromGross(row.paid_amount);
    if (netAmount <= 0) continue;

    debtCollectedNet += netAmount;
    const orderId = Number(row.order_id || 0);
    if (orderId > 0) orderIds.add(orderId);

    const dayKey = extractSqlDateKey(row.debt_day_val);
    if (dayKey) {
      dailyDebtMap.set(dayKey, (dailyDebtMap.get(dayKey) || 0) + netAmount);
    }
  }

  return {
    debtCollectedNet,
    debtCollectedOrderCount: orderIds.size || validRows.length,
    dailyDebtMap,
  };
}
