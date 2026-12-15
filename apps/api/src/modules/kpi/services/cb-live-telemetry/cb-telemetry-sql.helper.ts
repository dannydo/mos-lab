/**
 * Canonical SQL fragments for $CB Live Telemetry & Drilldown.
 * - Date anchor: Rule #15 / MOS-002 actual check-in (`COALESCE(ro.actual_booking_date_start, o.booking_date_start)`).
 * - Net item revenue: caps 0đ / 100%-discounted orders (`o.total_price <= 0`) to 0 and avoids unsafe
 *   `NULLIF(..., 0)` fallbacks onto `service_price - discount_amount`.
 */

export const CB_REPORT_ORDER_JOIN = 'LEFT JOIN `report_order` ro ON ro.order_id = o.id';

export const CB_EFFECTIVE_DATE_EXPR = 'COALESCE(ro.actual_booking_date_start, o.booking_date_start)';

export const CB_COMBO_IS_PAID_EXPR =
  '(COALESCE(o.total_price, 0) > 0 AND COALESCE(osc.total_price, 0) - COALESCE(osc.tax_amount, 0) > 0)';

export const CB_COMBO_NET_EXPR = `CASE
  WHEN COALESCE(o.total_price, 0) <= 0 THEN 0
  ELSE GREATEST(0, COALESCE(osc.total_price, 0) - COALESCE(osc.tax_amount, 0))
END`;

export const CB_PRODUCT_IS_PAID_EXPR =
  '(COALESCE(o.total_price, 0) > 0 AND COALESCE(op.total_price, 0) - COALESCE(op.tax_amount, 0) > 0)';

export const CB_PRODUCT_NET_EXPR = `CASE
  WHEN COALESCE(o.total_price, 0) <= 0 THEN 0
  ELSE GREATEST(0, COALESCE(op.total_price, 0) - COALESCE(op.tax_amount, 0))
END`;
