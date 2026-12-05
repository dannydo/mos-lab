export const BK_INCOMING_ORDER_STATES = ['New', 'Confirmed'] as const;

export interface BkIncomingConditionParams {
  startPart: string;
  endPart: string;
  todayIct?: string;
  orderAlias?: string;
  reportOrderAlias?: string;
}

export interface BkDoneMissedConditionParams {
  todayIct?: string;
  orderAlias?: string;
  reportOrderAlias?: string;
}

/**
 * Returns today's date string (`YYYY-MM-DD`) in ICT (`Asia/Ho_Chi_Minh`, UTC+7),
 * immune to host/database UTC timezone drift.
 */
export function getTodayIctDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
}

/**
 * Canonical SQL condition for a Done order in BK Leaderboard - Done.
 * Intentionally omits outer parentheses so `CASE WHEN ${buildBkDoneConditionSql()}`
 * preserves direct `o.order_state IN` prefix matching.
 */
export function buildBkDoneConditionSql(orderAlias = 'o', reportOrderAlias = 'ro'): string {
  return `${orderAlias}.order_state IN ('Completed', 'CheckOut') OR ${reportOrderAlias}.actual_booking_date_start IS NOT NULL OR ${orderAlias}.total_price > 0`;
}

/**
 * Single Source of Truth SQL condition for `Incoming` bookings across
 * BK Leaderboard - Done and War Room (`/dashboard/telesale-target`).
 *
 * Counts appointments scheduled within `[MAX(dateFrom, todayIct 00:00:00), dateTo 23:59:59]`
 * whose state is strictly `New` or `Confirmed`, without check-in (`actual_booking_date_start IS NULL`)
 * and without payment (`total_price IS NULL OR total_price = 0`).
 */
export function buildBkIncomingConditionSql({
  startPart,
  endPart,
  todayIct = getTodayIctDateString(),
  orderAlias = 'o',
  reportOrderAlias = 'ro',
}: BkIncomingConditionParams): string {
  const statesSql = BK_INCOMING_ORDER_STATES.map((s) => `'${s}'`).join(', ');
  return `(${orderAlias}.booking_date_start >= '${startPart} 00:00:00'
    AND ${orderAlias}.booking_date_start <= '${endPart} 23:59:59'
    AND ${orderAlias}.booking_date_start >= '${todayIct} 00:00:00'
    AND ${orderAlias}.order_state IN (${statesSql})
    AND ${reportOrderAlias}.actual_booking_date_start IS NULL
    AND (${orderAlias}.total_price IS NULL OR ${orderAlias}.total_price = 0))`;
}

/**
 * Canonical SQL condition for `Missed` in BK Leaderboard - Done aligned with
 * Kinh Thánh mOS `BK-002`: excludes today's `New` / `Confirmed` orders (counted in `Incoming`)
 * and only counts appointments strictly before `todayIct 00:00:00` or finalized today as
 * `Cancelled` / `Missed`.
 */
export function buildBkDoneMissedConditionSql({
  todayIct = getTodayIctDateString(),
  orderAlias = 'o',
  reportOrderAlias = 'ro',
}: BkDoneMissedConditionParams = {}): string {
  return `(${reportOrderAlias}.actual_booking_date_start IS NULL
    AND (${orderAlias}.total_price IS NULL OR ${orderAlias}.total_price = 0)
    AND ${orderAlias}.order_state NOT IN ('Completed', 'CheckOut')
    AND (
      COALESCE(${reportOrderAlias}.actual_booking_date_start, ${orderAlias}.booking_date_start) < '${todayIct} 00:00:00'
      OR (
        COALESCE(${reportOrderAlias}.actual_booking_date_start, ${orderAlias}.booking_date_start) <= '${todayIct} 23:59:59'
        AND ${orderAlias}.order_state IN ('Cancelled', 'Missed')
      )
    ))`;
}
