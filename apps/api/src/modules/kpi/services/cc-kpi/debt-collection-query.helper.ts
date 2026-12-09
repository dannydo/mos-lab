import { computeNetDebtCollectedAmount, computeNetVndFromGross } from '@mos-lab/shared';
import { isLegacyPhantomDebtPayment } from '../../../career/career-service/career-cvl-debt-rewards.helper.js';

export { computeNetDebtCollectedAmount, computeNetVndFromGross };

/** Canonical timestamp expression for recognizing a `user_debt_payment` collection shift. */
export const DEBT_COLLECTION_DATE_EXPR =
  'COALESCE(ro.actual_booking_date_start, o.booking_date_start, udp.date_created)';

/**
 * Canonical SQL filter for real `user_debt_payment` rows.
 * Legacy PHP sets `udp.is_completed = 1` ONLY when the entire debt balance reaches zero;
 * partial payments on a `Completed` collection order carry `is_completed = 0`, so we require
 * `o.order_state = 'Completed'` (or `udp.order_id IS NULL AND udp.is_completed = 1`).
 */
export const DEBT_COLLECTION_VALID_WHERE = [
  'udp.paid_amount > 0',
  'COALESCE(udp.is_cancelled, 0) = 0',
  'ud.date_cancelled IS NULL',
  "(o.order_state = 'Completed' OR (udp.order_id IS NULL AND udp.is_completed = 1))",
].join('\n        AND ');

export interface DebtPaymentFilterCandidate {
  is_completed?: number | boolean | null;
  paid_amount?: number | string | null;
  orig_debt_amount?: number | string | null;
  max_op_debt_amount?: number | string | null;
  max_op_discount_amount?: number | string | null;
}

/**
 * Excludes phantom `user_debt_payment` rows emitted by legacy PHP on checkouts where the
 * customer's `user_debt` balance did not actually decrease (`order_payment.debt_amount >= user_debt.debt_amount`).
 */
export function filterValidDebtPaymentRows<T extends DebtPaymentFilterCandidate>(rows: T[]): T[] {
  return rows.filter(
    (row) =>
      !isLegacyPhantomDebtPayment({
        isCompleted: row.is_completed,
        paidAmount: Number(row.paid_amount || 0),
        originalDebtAmount: Number(row.orig_debt_amount || 0),
        orderPaymentDebtAmount: Number(row.max_op_debt_amount || 0),
        orderPaymentDiscountAmount: Number(row.max_op_discount_amount || 0),
      })
  );
}

/** SQL subquery aggregating active unpaid debt per order_id to prevent row duplication. */
export function buildUnpaidDebtAggJoin(orderIdExpr: string): string {
  return `LEFT JOIN (
        SELECT order_id, SUM(GREATEST(0, COALESCE(debt_amount, 0))) AS unpaid_debt_amount
        FROM \`user_debt\`
        WHERE date_cancelled IS NULL
        GROUP BY order_id
      ) ud_agg ON ud_agg.order_id = ${orderIdExpr}`;
}

/**
 * SQL subquery aggregating active unpaid debt only for orders without Combo purchases,
 * so combo debt stays on the Combo line and is never double-deducted from Product/Upgrade/Single lines.
 */
export function buildNonComboUnpaidDebtAggJoin(orderIdExpr: string): string {
  return `LEFT JOIN (
        SELECT ud.order_id, SUM(GREATEST(0, COALESCE(ud.debt_amount, 0))) AS unpaid_debt_amount
        FROM \`user_debt\` ud
        WHERE ud.date_cancelled IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM \`order_service_combo\` osc_d WHERE osc_d.order_id = ud.order_id
          )
        GROUP BY ud.order_id
      ) ud_agg ON ud_agg.order_id = ${orderIdExpr}`;
}
