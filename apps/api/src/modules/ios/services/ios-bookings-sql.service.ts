import mysql from 'mysql2/promise';
import { IosBookingProgress } from '@mos-lab/shared';
import {
  createEmptyCustomerEnrichmentContext,
  fetchCustomerEnrichmentContext,
  IosCustomerEnrichmentContext,
  LastVisitSpecSummary,
} from './ios-customer-enrichment.service.js';
import { fetchLegacyProgressHydrationByOrderIds } from './ios-progress-sync.helper.js';
import {
  ActualOrderLashSpecs,
  OrderLedgerCvSummary,
  RawOrderBonusRuleRow,
  summarizeOrderLedgerCvPoints,
} from './ios-cv-points.helper.js';

export type { IosCustomerEnrichmentContext, LastVisitSpecSummary };
export { createEmptyCustomerEnrichmentContext };

export interface RawIosOrderSnapshot {
  id: number;
  order_number: string | null;
  order_state: string | null;
  booking_date_start: Date | string | null;
  booking_duration_minute: number | null;
  total_price: number | null;
  os_service_price?: number | null;
  os_discount_amount?: number | null;
  catalog_single_price?: number | null;
  client_store_id: number | null;
  booking_note: string | null;
  user_id: number | null;
  combo_sale_required: number | null;
  is_new: number | null;
  promotion_id: unknown;
  os_promotion_id?: unknown;
  product_promotion_map?: Record<number, number>;
  customer_name: string;
  customer_phone: string;
  customer_avatar: string | null;
  customer_dob?: string | null;
  booker_name: string;
  booker_avatar: string | null;
  service_name: string;
  service_key: string | null;
  is_temporary: number | null;
  service_type: string;
  has_log_origin?: boolean;
  staff_name: string;
  staff_avatar: string | null;
  assigned_staff_id: number | null;
  booked_staff_id: number | null;
  check_in_staff_id: number | null;
  check_out_staff_id: number | null;
  check_in_staff_name: string | null;
  check_in_staff_avatar: string | null;
  check_out_staff_name: string | null;
  check_out_staff_avatar: string | null;
  total_visits: number;
  ledger_cv_points?: number | null;
  ledger_cv_breakdown?: string | null;
  actual_order_specs?: ActualOrderLashSpecs | null;
  legacy_tip_amount?: number | null;
  legacy_progress?: Partial<IosBookingProgress>;
}

/**
 * Tính chính xác số thứ tự lần ghé ("Lần X") cho một ca đặt lịch tại Wings:
 * - Gộp lịch sử trọn đời từ `report_order` (không bị cắt 6 tháng khi refresh DB nhanh)
 *   và `order` (`order_state = 'Completed'`), lấy ngưỡng cao nhất với `MAX(report_order.order_number)`.
 * - Nếu ca hiện tại đã `Completed`, bản thân ca đó đã nằm trong tập đơn hoàn tất -> `Math.max(1, lifetimeCompleted)`.
 * - Nếu ca hiện tại chưa `Completed` (`New`, `Confirmed`, `CheckIn`, `ServiceStart`...), ca hôm nay là lần ghé kế tiếp -> `lifetimeCompleted + 1`.
 * - Chốt chặn an toàn: nếu `is_new = 0` và hồ sơ khách đã ghi nhận `last_order_booking` trước đó, tuyệt đối không bao giờ trả về `Lần 1`.
 */
export function resolveCustomerVisitNumber(params: {
  completedOrdersCount: number;
  maxReportOrderNumber?: number;
  orderState?: string | null;
  isNew?: number | null;
  hasPriorOrderBooking?: boolean;
}): number {
  const lifetimeCompleted = Math.max(
    0,
    Number(params.completedOrdersCount) || 0,
    Number(params.maxReportOrderNumber) || 0
  );
  const isDbOrderCompleted =
    String(params.orderState || '')
      .trim()
      .toLowerCase() === 'completed';
  let visitNumber = isDbOrderCompleted ? Math.max(1, lifetimeCompleted) : lifetimeCompleted + 1;
  if (visitNumber <= 1 && params.isNew === 0 && params.hasPriorOrderBooking) {
    visitNumber = 2;
  }
  return visitNumber;
}

export async function fetchLiveOrderSnapshots(
  pool: mysql.Pool,
  params: { storeId: number; targetDate: string; limit: number }
): Promise<{ orders: RawIosOrderSnapshot[]; customerContext: IosCustomerEnrichmentContext }> {
  const { storeId, targetDate, limit } = params;
  const storeConditionBare = storeId > 0 ? 'AND client_store_id = ?' : '';
  const queryParams: (number | string)[] = [];
  if (storeId > 0) queryParams.push(storeId);
  queryParams.push(`${targetDate} 00:00:00`, `${targetDate} 23:59:59`);
  if (storeId > 0) queryParams.push(storeId);
  queryParams.push(targetDate, limit);

  const [orderRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT
       o.id,
       o.order_number,
       o.order_state,
       o.booking_date_start,
       o.booking_duration_minute,
       o.total_price,
       o.client_store_id,
       o.booking_note,
       o.user_id,
       o.user_contact_id,
       o.created_staff_id AS order_created_staff_id,
       o.combo_sale_required,
       o.is_new,
       o.promotion_id,
       up.full_name AS customer_name,
       up.avatar AS customer_avatar,
       up.last_order_booking AS customer_last_order_booking,
       CASE
         WHEN u.date_of_birth IS NOT NULL
          AND CAST(u.date_of_birth AS CHAR) != '0000-00-00'
          AND u.date_of_birth != '1970-01-01'
         THEN DATE_FORMAT(u.date_of_birth, '%Y-%m-%d')
         ELSE NULL
       END AS customer_dob,
       direct_uc.phone_number AS direct_contact_phone,
       order_booker_up.full_name AS order_booker_name,
       order_booker_up.avatar AS order_booker_avatar
     FROM (
       SELECT id FROM \`order\`
       WHERE 1=1 ${storeConditionBare} AND booking_date_start >= ? AND booking_date_start <= ?
       UNION
       SELECT id FROM \`order\`
       WHERE 1=1 ${storeConditionBare} AND booking_date_only = ?
     ) matched_orders
     INNER JOIN \`order\` o ON o.id = matched_orders.id
     LEFT JOIN user u ON u.id = o.user_id
     LEFT JOIN user_profile up ON up.user_id = o.user_id
     LEFT JOIN user_contact direct_uc ON direct_uc.id = o.user_contact_id
     LEFT JOIN user_profile order_booker_up ON order_booker_up.user_id = o.created_staff_id
     ORDER BY o.booking_date_start ASC, o.id ASC
     LIMIT ?`,
    queryParams
  );

  if (orderRows.length === 0) {
    return { orders: [], customerContext: createEmptyCustomerEnrichmentContext() };
  }

  const orderIds = Array.from(new Set(orderRows.map((r) => Number(r.id)).filter((id) => id > 0)));
  const customerIds = Array.from(new Set(orderRows.map((r) => Number(r.user_id)).filter((id) => id > 0)));
  const missingContactUserIds = Array.from(
    new Set(orderRows.filter((r) => !r.direct_contact_phone && Number(r.user_id) > 0).map((r) => Number(r.user_id)))
  );

  const emptyQueryResult = Promise.resolve([[] as mysql.RowDataPacket[], []] as unknown as [
    mysql.RowDataPacket[],
    mysql.FieldPacket[],
  ]);

  const primaryServicePromise =
    orderIds.length > 0
      ? pool.query<mysql.RowDataPacket[]>(
          `SELECT
             os.id AS os_id,
             os.order_id,
             os.service_type,
             CASE WHEN os.service_type = 'Log' THEN EXISTS (
               SELECT 1 FROM order_service origin_log WHERE origin_log.next_log_order_service_id = os.id
             ) ELSE 0 END AS has_log_origin,
             os.promotion_id AS os_promotion_id,
             os.service_price AS os_service_price,
             os.discount_amount AS os_discount_amount,
             os.created_staff_id AS os_created_staff_id,
             os.assigned_staff_id,
             os.booked_staff_id,
             os.check_in_staff_id,
             os.check_out_staff_id,
             s.service_key,
             s.is_temporary,
             sl.service_name,
             sp_single.service_price AS catalog_single_price,
             os_booker_up.full_name AS os_booker_name,
             os_booker_up.avatar AS os_booker_avatar,
             sp.full_name AS staff_name,
             sp.avatar AS staff_avatar,
             checkin_up.full_name AS check_in_staff_name,
             checkin_up.avatar AS check_in_staff_avatar,
             checkout_up.full_name AS check_out_staff_name,
             checkout_up.avatar AS check_out_staff_avatar
           FROM order_service os
           LEFT JOIN service s ON s.id = os.service_id
           LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
           LEFT JOIN service_price sp_single ON sp_single.service_id = s.id AND sp_single.service_price_package_key = 'single' AND sp_single.is_disabled = 0
           LEFT JOIN user_profile os_booker_up ON os_booker_up.user_id = os.created_staff_id
           LEFT JOIN user_profile sp ON sp.user_id = os.assigned_staff_id
           LEFT JOIN user_profile checkin_up ON checkin_up.user_id = os.check_in_staff_id
           LEFT JOIN user_profile checkout_up ON checkout_up.user_id = os.check_out_staff_id
           WHERE os.order_id IN (${orderIds.map(() => '?').join(',')})
           ORDER BY os.id ASC`,
          orderIds
        )
      : emptyQueryResult;

  const fallbackContactPromise =
    missingContactUserIds.length > 0
      ? pool.query<mysql.RowDataPacket[]>(
          `SELECT user_id, phone_number
           FROM user_contact
           WHERE user_id IN (${missingContactUserIds.map(() => '?').join(',')})
             AND is_disabled = 0
           ORDER BY id DESC`,
          missingContactUserIds
        )
      : emptyQueryResult;

  const visitCountsPromise =
    customerIds.length > 0
      ? pool.query<mysql.RowDataPacket[]>(
          `SELECT
             t.user_id,
             COUNT(DISTINCT t.order_id) AS completed_orders_count,
             COALESCE(MAX(t.ro_order_number), 0) AS max_ro_order_number
           FROM (
             SELECT ro.user_id, ro.order_id, ro.order_number AS ro_order_number
             FROM report_order ro
             WHERE ro.user_id IN (${customerIds.map(() => '?').join(',')})
             UNION ALL
             SELECT o.user_id, o.id AS order_id, NULL AS ro_order_number
             FROM \`order\` o
             WHERE o.user_id IN (${customerIds.map(() => '?').join(',')})
               AND o.order_state = 'Completed'
           ) t
           GROUP BY t.user_id`,
          [...customerIds, ...customerIds]
        )
      : emptyQueryResult;

  const productPromoPromise =
    orderIds.length > 0
      ? pool.query<mysql.RowDataPacket[]>(
          `SELECT op.order_id, op.product_id, op.promotion_id
           FROM order_product op
           WHERE op.order_id IN (${orderIds.map(() => '?').join(',')})
             AND op.promotion_id IS NOT NULL
             AND op.promotion_id > 0`,
          orderIds
        )
      : emptyQueryResult;

  const legacyTipPromise =
    orderIds.length > 0
      ? pool.query<mysql.RowDataPacket[]>(
          `SELECT
             o.id AS order_id,
             CASE
               WHEN COALESCE(MAX(ro.tip_amount), 0) > 0 THEN MAX(ro.tip_amount)
               ELSE COALESCE(st_agg.staff_tip_100, 0)
             END AS legacy_tip_amount
           FROM \`order\` o
           LEFT JOIN \`report_order\` ro ON ro.order_id = o.id
           LEFT JOIN (
             SELECT
               svc.order_id,
               SUM(svc.svc_customer_tip) AS staff_tip_100
             FROM (
               SELECT
                 st.order_id,
                 COALESCE(st.order_service_id, 0) AS svc_id,
                 MAX(
                   CASE
                     WHEN st.tip_percentage > 0 THEN ROUND(st.tip_amount * 100 / st.tip_percentage)
                     ELSE st.tip_amount
                   END
                 ) AS svc_customer_tip
               FROM \`staff_tip\` st
               WHERE st.order_id IN (${orderIds.map(() => '?').join(',')})
                 AND st.tip_amount > 0
                 AND st.is_academy = 0
                 AND st.tip_currency_id IN (1, 2)
               GROUP BY st.order_id, COALESCE(st.order_service_id, 0)
             ) svc
             GROUP BY svc.order_id
           ) st_agg ON st_agg.order_id = o.id
           WHERE o.id IN (${orderIds.map(() => '?').join(',')})
           GROUP BY o.id, st_agg.staff_tip_100`,
          [...orderIds, ...orderIds]
        )
      : emptyQueryResult;

  const [
    [osRows],
    [contactRows],
    [visitRows],
    [productPromoRows],
    [legacyTipRows],
    customerContext,
    legacyProgressByOrderId,
  ] = await Promise.all([
    primaryServicePromise,
    fallbackContactPromise,
    visitCountsPromise,
    productPromoPromise,
    legacyTipPromise,
    fetchCustomerEnrichmentContext(pool, customerIds),
    fetchLegacyProgressHydrationByOrderIds(pool, orderIds),
  ]);

  const legacyTipByOrderId = new Map<number, number>();
  for (const tipRow of legacyTipRows) {
    const oid = Number(tipRow.order_id || 0);
    const tipAmt = Math.round(Number(tipRow.legacy_tip_amount || 0));
    if (oid > 0 && tipAmt > 0) {
      legacyTipByOrderId.set(oid, tipAmt);
    }
  }

  const productPromoMapByOrderId = new Map<number, Record<number, number>>();
  for (const pr of productPromoRows) {
    const oid = Number(pr.order_id);
    const prodId = Number(pr.product_id);
    const promoId = Number(pr.promotion_id);
    if (oid > 0 && prodId > 0 && promoId > 0) {
      const existing = productPromoMapByOrderId.get(oid) ?? {};
      existing[prodId] = promoId;
      productPromoMapByOrderId.set(oid, existing);
    }
  }

  const allOsIds = Array.from(new Set(osRows.map((row) => Number(row.os_id)).filter((id) => id > 0)));
  let ledgerSummaryByOrderId = new Map<number, OrderLedgerCvSummary>();
  if (allOsIds.length > 0) {
    try {
      const [bonusRows] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT
           sb.order_service_id,
           sb.user_id,
           sb.bonus_amount,
           sbr.type,
           COALESCE(ao.attribute_option_key, sbr.value_required, '') AS opt_key
         FROM staff_bonus sb
         JOIN staff_bonus_rule sbr ON sbr.id = sb.staff_bonus_rule_id
         LEFT JOIN attribute_option ao ON sbr.value_required REGEXP '^[0-9]+$' AND ao.id = CAST(sbr.value_required AS UNSIGNED)
         WHERE sb.order_service_id IN (${allOsIds.map(() => '?').join(',')})
           AND sb.bonus_type = 'BonusPoint'`,
        allOsIds
      );
      ledgerSummaryByOrderId = summarizeOrderLedgerCvPoints({
        orderServices: osRows.map((row) => ({
          osId: Number(row.os_id),
          orderId: Number(row.order_id),
          assignedStaffId: row.assigned_staff_id ? Number(row.assigned_staff_id) : null,
          serviceKey: row.service_key ? String(row.service_key) : null,
          serviceName: row.service_name ? String(row.service_name) : null,
          serviceType: row.service_type ? String(row.service_type) : null,
          isTemporary: row.is_temporary !== undefined && row.is_temporary !== null ? Number(row.is_temporary) : null,
        })),
        bonusRows: bonusRows as unknown as RawOrderBonusRuleRow[],
      });
    } catch {
      // Non-blocking fallback to computed canonical points
    }
  }

  const isPlaceholderOrAuxRow = (row: mysql.RowDataPacket): boolean => {
    const key = String(row.service_key || '').toLowerCase();
    const name = String(row.service_name || '').toLowerCase();
    return (
      Number(row.is_temporary) === 1 ||
      key.includes('any') ||
      name.includes('any') ||
      key.includes('under') ||
      name.includes('under') ||
      name.includes('mi dưới') ||
      key.includes('remove') ||
      name.includes('tháo')
    );
  };

  const primaryOsByOrderId = new Map<number, mysql.RowDataPacket>();
  for (const row of osRows) {
    const oid = Number(row.order_id);
    if (oid <= 0) continue;
    const existing = primaryOsByOrderId.get(oid);
    if (!existing || (isPlaceholderOrAuxRow(existing) && !isPlaceholderOrAuxRow(row))) {
      primaryOsByOrderId.set(oid, row);
    }
  }

  const latestPhoneByUserId = new Map<number, string>();
  for (const row of contactRows) {
    const uid = Number(row.user_id);
    if (uid > 0 && row.phone_number && !latestPhoneByUserId.has(uid)) {
      latestPhoneByUserId.set(uid, String(row.phone_number));
    }
  }

  const visitSummaryByUserId = new Map<number, { completedOrdersCount: number; maxRoOrderNumber: number }>();
  for (const row of visitRows) {
    const uid = Number(row.user_id);
    if (uid > 0) {
      visitSummaryByUserId.set(uid, {
        completedOrdersCount: Number(row.completed_orders_count) || 0,
        maxRoOrderNumber: Number(row.max_ro_order_number) || 0,
      });
    }
  }

  const orders: RawIosOrderSnapshot[] = orderRows.map((r) => {
    const orderId = Number(r.id);
    const userId = r.user_id ? Number(r.user_id) : null;
    const os = primaryOsByOrderId.get(orderId);
    const resolvedBookerName = os?.os_created_staff_id ? os.os_booker_name : r.order_booker_name;
    const resolvedBookerAvatar = os?.os_created_staff_id ? os.os_booker_avatar : r.order_booker_avatar;
    const visitSummary = userId ? visitSummaryByUserId.get(userId) : undefined;
    const rawOrderState = r.order_state ? String(r.order_state) : null;
    const legacyProg = legacyProgressByOrderId.get(orderId);
    const resolvedOrderState =
      legacyProg?.upperCompleted && legacyProg?.activeServiceRound === 'UNDER' && rawOrderState === 'Consultation'
        ? 'Preparation'
        : rawOrderState;
    const resolvedIsNew = r.is_new !== null ? Number(r.is_new) : null;
    const ledgerSummary = ledgerSummaryByOrderId.get(orderId);

    return {
      id: orderId,
      order_number: r.order_number ? String(r.order_number) : null,
      order_state: resolvedOrderState,
      booking_date_start: r.booking_date_start ?? null,
      booking_duration_minute: r.booking_duration_minute !== null ? Number(r.booking_duration_minute) : null,
      total_price: r.total_price !== null ? Number(r.total_price) : null,
      os_service_price:
        os?.os_service_price !== undefined && os?.os_service_price !== null ? Number(os.os_service_price) : null,
      os_discount_amount:
        os?.os_discount_amount !== undefined && os?.os_discount_amount !== null ? Number(os.os_discount_amount) : null,
      catalog_single_price:
        os?.catalog_single_price !== undefined && os?.catalog_single_price !== null
          ? Number(os.catalog_single_price)
          : null,
      client_store_id: r.client_store_id !== null ? Number(r.client_store_id) : null,
      booking_note: r.booking_note ? String(r.booking_note) : null,
      user_id: userId,
      combo_sale_required: r.combo_sale_required !== null ? Number(r.combo_sale_required) : null,
      is_new: resolvedIsNew,
      promotion_id: r.promotion_id,
      os_promotion_id: os?.os_promotion_id ?? null,
      product_promotion_map: productPromoMapByOrderId.get(orderId),
      customer_name: r.customer_name ? String(r.customer_name) : 'Khách Vãng Lai',
      customer_phone:
        (r.direct_contact_phone ? String(r.direct_contact_phone) : undefined) ||
        (userId ? latestPhoneByUserId.get(userId) : undefined) ||
        '0901.xxx.xxx',
      customer_avatar: r.customer_avatar ? String(r.customer_avatar) : null,
      customer_dob: r.customer_dob ? String(r.customer_dob) : null,
      booker_name: resolvedBookerName ? String(resolvedBookerName) : 'Tư vấn',
      booker_avatar: resolvedBookerAvatar ? String(resolvedBookerAvatar) : null,
      service_name: String(os?.service_name || os?.service_key || 'Any - Lashes'),
      service_key: os?.service_key ? String(os.service_key) : null,
      is_temporary: os?.is_temporary !== undefined && os?.is_temporary !== null ? Number(os.is_temporary) : null,
      service_type: os?.service_type ? String(os.service_type) : 'Normal',
      has_log_origin: Number(os?.has_log_origin) === 1,
      staff_name: os?.staff_name ? String(os.staff_name) : 'Chưa phân công',
      staff_avatar: os?.staff_avatar ? String(os.staff_avatar) : null,
      assigned_staff_id: os?.assigned_staff_id ? Number(os.assigned_staff_id) : null,
      booked_staff_id: os?.booked_staff_id ? Number(os.booked_staff_id) : null,
      check_in_staff_id: os?.check_in_staff_id ? Number(os.check_in_staff_id) : null,
      check_out_staff_id: os?.check_out_staff_id ? Number(os.check_out_staff_id) : null,
      check_in_staff_name: os?.check_in_staff_name ? String(os.check_in_staff_name) : null,
      check_in_staff_avatar: os?.check_in_staff_avatar ? String(os.check_in_staff_avatar) : null,
      check_out_staff_name: os?.check_out_staff_name ? String(os.check_out_staff_name) : null,
      check_out_staff_avatar: os?.check_out_staff_avatar ? String(os.check_out_staff_avatar) : null,
      total_visits: userId
        ? resolveCustomerVisitNumber({
            completedOrdersCount: visitSummary?.completedOrdersCount ?? 0,
            maxReportOrderNumber: visitSummary?.maxRoOrderNumber ?? 0,
            orderState: resolvedOrderState,
            isNew: resolvedIsNew,
            hasPriorOrderBooking: Boolean(r.customer_last_order_booking),
          })
        : 1,
      ledger_cv_points: ledgerSummary?.ledgerPoints ?? null,
      ledger_cv_breakdown: ledgerSummary?.breakdownLabel ?? null,
      actual_order_specs: ledgerSummary?.actualSpecs ?? null,
      legacy_tip_amount: legacyTipByOrderId.get(Number(r.id)) ?? null,
      ...(legacyProg ? { legacy_progress: legacyProg } : {}),
    };
  });

  return { orders, customerContext };
}
