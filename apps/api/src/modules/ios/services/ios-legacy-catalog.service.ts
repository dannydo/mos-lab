import mysql from 'mysql2/promise';
import { IosCartProductItem, isPackageSaleOnlyBooking, isRemovalOnlyBooking, SafeAny } from '@mos-lab/shared';
import { inferComboTotalSessions, inferLegacyUpperServiceKeyCandidates } from './ios-legacy-catalog-keys.helper.js';
import { resolveMultiComboCatalogMatches } from './ios-legacy-multi-combo-fallback.service.js';

export { inferComboTotalSessions, inferLegacyUpperServiceKeyCandidates };

export interface LegacyCatalogServiceMatch {
  serviceId: number;
  serviceGroup: string;
  singlePriceId: number;
  singlePriceAmount: number;
  balancePriceId: number;
  fixPriceId?: number;
  adjustPriceId?: number;
  logPriceId?: number;
  staffSurveySetId: number;
  customerSurveySetId: number;
}

export interface LegacyCatalogComboMatch {
  serviceId: number;
  servicePriceId: number;
  comboPriceAmount: number;
}

export interface LegacyCatalogProductMatch {
  productId: number;
  inventoryWarehouseItemId: number;
  firstInventoryWarehouseOrderItemId: number;
  unitPrice: number;
  quantity: number;
  discountAmount: number;
}

export type LegacySurveyAnswerPayload = Record<
  string,
  Array<{
    survey_answer_id: string;
    survey_answer: string;
  }>
>;

export interface LegacyOrderCatalogSnapshot {
  orderExists: boolean;
  orderId: number;
  customerUserId: number;
  clientStoreId: number;
  currentOrderState: string;
  bookingDateStart?: string;
  promotionId?: number | null;
  userUrlId?: number | null;
  existingOrderServiceIds: number[];
  upperService: LegacyCatalogServiceMatch;
  underService?: LegacyCatalogServiceMatch;
  upperCombo?: LegacyCatalogComboMatch;
  upperCombos?: LegacyCatalogComboMatch[];
  underCombo?: LegacyCatalogComboMatch;
  underCombos?: LegacyCatalogComboMatch[];
  products: LegacyCatalogProductMatch[];
  staffFiveStarSurveyAnswers: LegacySurveyAnswerPayload;
  customerHappySurveyAnswers: LegacySurveyAnswerPayload;
}

export interface ResolveLegacyCatalogParams {
  orderId: number;
  serviceName?: string;
  servicePrice?: number;
  serviceType?: string;
  isPackageSaleOnly?: boolean;
  attributes?: SafeAny;
  hasUnderMink?: boolean;
  underMinkServiceType?: 'Normal' | 'Retain';
  selectedCombo?: SafeAny;
  selectedCombos?: SafeAny[];
  selectedUnderCombo?: SafeAny;
  selectedUnderCombos?: SafeAny[];
  cartProducts?: IosCartProductItem[];
}

async function resolveUpperServiceId(
  pool: mysql.Pool,
  existingServiceId: number,
  params: ResolveLegacyCatalogParams
): Promise<number> {
  if (existingServiceId === 127 || existingServiceId === 128) {
    return existingServiceId;
  }

  const isLogSale = isPackageSaleOnlyBooking(params);
  const primaryUpper = params.selectedCombos?.[0] ?? params.selectedCombo;
  const primaryUnder = params.selectedUnderCombos?.[0] ?? params.selectedUnderCombo;
  if (isLogSale && !primaryUpper && primaryUnder) {
    return 127;
  }

  if (!isLogSale && isRemovalOnlyBooking({ serviceType: params.serviceType, serviceName: params.serviceName })) {
    const [remRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT id FROM service WHERE is_disabled = 0 AND (service_type = 'Removal' OR service_key = 'removal' OR id = 8) ORDER BY (id = 8) DESC LIMIT 1`
    );
    return Number(remRows?.[0]?.id || 8);
  }

  const rawSvcLower = String(params.serviceName || '').toLowerCase();
  const isPureUnder =
    (rawSvcLower.includes('mi dưới') || rawSvcLower.includes('under mink') || rawSvcLower.includes('under lash')) &&
    !rawSvcLower.includes('+');
  if (isPureUnder) {
    const isUnderRetain =
      String(params.serviceType || '').toLowerCase() === 'retain' ||
      rawSvcLower.includes('dặm') ||
      rawSvcLower.includes('retain');
    return isUnderRetain ? 128 : 127;
  }

  const { upperDisplayName, isRetain, lineSlug, ivyLevel, candidateKeys } =
    inferLegacyUpperServiceKeyCandidates(params);

  if (upperDisplayName) {
    const [exactRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT s.id
       FROM service s
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id IN (1, 2)
       WHERE s.is_disabled = 0 AND s.is_temporary = 0 AND s.id > 1
         AND (sl.service_name = ? OR s.service_key = ?)
       ORDER BY s.position ASC, s.id DESC
       LIMIT 1`,
      [upperDisplayName, upperDisplayName.toLowerCase()]
    );
    if (exactRows.length > 0) {
      return Number(exactRows[0].id);
    }
  }

  if (candidateKeys.length > 0) {
    const placeholders = candidateKeys.map(() => '?').join(',');
    const [keyRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT s.id, s.service_key, sp.service_price AS single_price
       FROM service s
       LEFT JOIN service_price sp ON sp.service_id = s.id AND sp.is_disabled = 0 AND sp.service_price_package_key = 'single'
       WHERE s.is_disabled = 0 AND s.is_temporary = 0 AND s.service_key IN (${placeholders})`,
      candidateKeys
    );
    if (keyRows.length > 0) {
      const rawPrice = Math.round(Number(params.servicePrice || 0));
      const underAddon = params.hasUnderMink ? (params.underMinkServiceType === 'Retain' ? 250_000 : 390_000) : 0;
      const approxUpperPrice = rawPrice > underAddon ? rawPrice - underAddon : rawPrice;
      const shouldVerifyPrice = approxUpperPrice >= 100_000 && !params.selectedCombo && lineSlug !== 'ivylight';

      if (shouldVerifyPrice) {
        for (const key of candidateKeys) {
          const hit = keyRows.find(
            (r) =>
              String(r.service_key).toLowerCase() === key.toLowerCase() &&
              r.single_price != null &&
              Math.abs(Number(r.single_price) - approxUpperPrice) <= 20_000
          );
          if (hit) return Number(hit.id);
        }
        const hasAnyNullPrice = keyRows.some((r) => r.single_price == null);
        if (hasAnyNullPrice) {
          for (const key of candidateKeys) {
            const hit = keyRows.find((r) => String(r.service_key).toLowerCase() === key.toLowerCase());
            if (hit) return Number(hit.id);
          }
          return Number(keyRows[0].id);
        }
      } else {
        for (const key of candidateKeys) {
          const hit = keyRows.find((r) => String(r.service_key).toLowerCase() === key.toLowerCase());
          if (hit) return Number(hit.id);
        }
        return Number(keyRows[0].id);
      }
    }
  }

  if (lineSlug) {
    const rawPrice = Math.round(Number(params.servicePrice || 770_000));
    const underAddon = params.hasUnderMink ? (params.underMinkServiceType === 'Retain' ? 250_000 : 390_000) : 0;
    const approxUpperPrice = rawPrice > underAddon ? rawPrice - underAddon : rawPrice;
    const expectedServiceType = lineSlug === 'ivylight' ? 'Normal' : isRetain ? 'Retain' : 'Normal';
    const targetCatalogPrice =
      lineSlug === 'ivylight' && isRetain ? Math.round(approxUpperPrice / 0.6) : approxUpperPrice;
    const keyPattern =
      lineSlug === 'flawless-mink'
        ? 'new-flawless.mink-%'
        : lineSlug === 'ivylight'
          ? `ivylight-${ivyLevel ? `${ivyLevel}-` : ''}%`
          : `new-${lineSlug}-%`;

    const [matchedRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT s.id
       FROM service s
       JOIN service_price sp ON sp.service_id = s.id AND sp.is_disabled = 0 AND sp.service_price_package_key = 'single'
       WHERE s.is_disabled = 0 AND s.is_temporary = 0 AND s.id > 1
         AND s.id NOT IN (31, 32, 127, 128)
         AND s.service_type = ?
         AND s.service_key LIKE ?
       ORDER BY ABS(sp.service_price - ?) ASC, s.id DESC
       LIMIT 1`,
      [expectedServiceType, keyPattern, targetCatalogPrice]
    );
    if (matchedRows.length > 0) {
      return Number(matchedRows[0].id);
    }
  }

  if (existingServiceId > 1) {
    return existingServiceId;
  }

  // Fallback an toàn cho ca đặt lịch online 'Any Service (id=1)' chưa khớp tên
  return 77;
}

async function resolveServiceMatch(
  pool: mysql.Pool,
  serviceId: number,
  fallbackPrice: number,
  defaultGroup: string = 'LashesTop'
): Promise<LegacyCatalogServiceMatch> {
  const [svcRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id,
            COALESCE(service_group, ?) AS serviceGroup,
            COALESCE(staff_survey_set_id, 0) AS staffSurveySetId,
            COALESCE(customer_survey_set_id, 0) AS customerSurveySetId
     FROM service
     WHERE id = ?
     LIMIT 1`,
    [defaultGroup, serviceId]
  );

  const [priceRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, service_price_package_key AS packageKey, service_price_type AS priceType, service_price
     FROM service_price
     WHERE service_id = ?
       AND is_disabled = 0
       AND currency_id = 2
       AND (service_price_package_key IN ('single', 'balance', 'log', 'fix', 'adjust')
            OR service_price_type IN ('Fix', 'Adjust', 'Log'))
     ORDER BY id ASC`,
    [serviceId]
  );

  const priceType = (row: mysql.RowDataPacket) => String(row.priceType).toLowerCase();
  const packageKey = (row: mysql.RowDataPacket) => String(row.packageKey).toLowerCase();
  const regularRows = priceRows.filter((row) => !['fix', 'adjust', 'log'].includes(priceType(row)));
  const singleRow = regularRows.find((row) => packageKey(row) === 'single');
  const balanceRow = regularRows.find((row) => packageKey(row) === 'balance') || singleRow;
  const isFree = (row: mysql.RowDataPacket) => row.service_price != null && Number(row.service_price) === 0;
  const falPriceId = (type: string) => {
    const match =
      priceRows.find((row) => isFree(row) && priceType(row) === type) ??
      regularRows.find((row) => isFree(row) && packageKey(row) === type);
    return Number(match?.id || 0);
  };

  return {
    serviceId,
    serviceGroup: String(svcRows?.[0]?.serviceGroup || defaultGroup),
    singlePriceId: Number(singleRow?.id || 0),
    singlePriceAmount: Number(singleRow?.service_price ?? fallbackPrice ?? 0),
    balancePriceId: Number(balanceRow?.id || singleRow?.id || 0),
    fixPriceId: falPriceId('fix'),
    adjustPriceId: falPriceId('adjust'),
    logPriceId: falPriceId('log'),
    staffSurveySetId: Number(svcRows?.[0]?.staffSurveySetId || 0),
    customerSurveySetId: Number(svcRows?.[0]?.customerSurveySetId || 0),
  };
}

async function resolveComboPriceRow(
  pool: mysql.Pool,
  preferredServiceId: number,
  comboSelection: SafeAny
): Promise<LegacyCatalogComboMatch | undefined> {
  const targetPrice = Math.round(Number(comboSelection?.price || 0));
  if (targetPrice <= 0) return undefined;

  if (comboSelection?.servicePriceId && Number(comboSelection.servicePriceId) > 0) {
    return {
      serviceId: Number(comboSelection.serviceId || preferredServiceId),
      servicePriceId: Number(comboSelection.servicePriceId),
      comboPriceAmount: targetPrice,
    };
  }

  const expectedSessions = inferComboTotalSessions(comboSelection);
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, service_id, service_price
     FROM service_price
     WHERE is_disabled = 0
       AND service_price_type = 'Combo'
       AND service_price_package_key NOT IN ('single', 'balance')
       AND (service_id = ? OR ABS(service_price - ?) <= 5000)
     ORDER BY
       (service_id = ?) DESC,
       ABS(service_price - ?) ASC,
       (? > 0 AND (COALESCE(normal_count, 0) + COALESCE(retain_count, 0)) = ?) DESC,
       id ASC
     LIMIT 1`,
    [preferredServiceId, targetPrice, preferredServiceId, targetPrice, expectedSessions, expectedSessions]
  );

  if (!rows.length) return undefined;
  return {
    serviceId: Number(rows[0].service_id),
    servicePriceId: Number(rows[0].id),
    comboPriceAmount: Number(rows[0].service_price || targetPrice),
  };
}

export async function resolveLegacyOrderCatalogSnapshot(
  pool: mysql.Pool,
  params: ResolveLegacyCatalogParams
): Promise<LegacyOrderCatalogSnapshot> {
  const {
    orderId,
    servicePrice = 0,
    underMinkServiceType = 'Normal',
    selectedCombo,
    selectedCombos,
    selectedUnderCombo,
    selectedUnderCombos,
  } = params;
  const primarySelectedCombo = selectedCombos?.[0] ?? selectedCombo;
  const primarySelectedUnderCombo = selectedUnderCombos?.[0] ?? selectedUnderCombo;

  const [orderRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, user_id, client_store_id, order_state, promotion_id, user_url_id,
            DATE_FORMAT(booking_date_start, '%Y-%m-%d %H:%i:%s') AS bookingDateStart
     FROM \`order\`
     WHERE id = ?
     LIMIT 1`,
    [orderId]
  );

  if (!orderRows.length) {
    return {
      orderExists: false,
      orderId,
      customerUserId: 0,
      clientStoreId: 6,
      currentOrderState: '',
      existingOrderServiceIds: [],
      upperService: {
        serviceId: 0,
        serviceGroup: 'LashesTop',
        singlePriceId: 0,
        singlePriceAmount: servicePrice,
        balancePriceId: 0,
        staffSurveySetId: 0,
        customerSurveySetId: 0,
      },
      products: [],
      staffFiveStarSurveyAnswers: {},
      customerHappySurveyAnswers: {},
    };
  }

  const orderRow = orderRows[0];
  const clientStoreId = Number(orderRow.client_store_id || 6);
  const [osRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, service_id FROM order_service WHERE order_id = ? ORDER BY id ASC`,
    [orderId]
  );

  const existingUpperServiceId = Number(osRows?.[0]?.service_id || 0);
  const upperServiceId = await resolveUpperServiceId(pool, existingUpperServiceId, params);
  const upperService = await resolveServiceMatch(pool, upperServiceId, servicePrice, 'LashesTop');

  const isPureUnderOrder =
    upperService.serviceGroup === 'LashesUnder' || upperService.serviceId === 127 || upperService.serviceId === 128;

  let underService: LegacyCatalogServiceMatch | undefined;
  if (!isPureUnderOrder && (params.hasUnderMink || primarySelectedUnderCombo || osRows.length > 1)) {
    let underServiceId = Number(osRows?.[1]?.service_id || 0);
    const targetUnderId = underMinkServiceType === 'Retain' ? 128 : 127;
    if (underServiceId <= 1 || underServiceId === 127 || underServiceId === 128) {
      const [underRows] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT id FROM service WHERE id = ? OR service_key LIKE '%under%' ORDER BY (id = ?) DESC LIMIT 1`,
        [targetUnderId, targetUnderId]
      );
      underServiceId = Number(underRows?.[0]?.id || targetUnderId);
    }
    underService = await resolveServiceMatch(
      pool,
      underServiceId,
      underMinkServiceType === 'Retain' ? 250_000 : 390_000,
      'LashesUnder'
    );
  }

  const isPureUnderLogComboOnly =
    isPureUnderOrder && isPackageSaleOnlyBooking(params) && !primarySelectedCombo && Boolean(primarySelectedUnderCombo);

  const { upperCombos, underCombos } = await resolveMultiComboCatalogMatches({
    pool,
    upperServiceId: upperService.serviceId,
    underServiceId: underService?.serviceId,
    isPureUnderLogComboOnly,
    selectedCombo: primarySelectedCombo,
    selectedCombos,
    selectedUnderCombo: primarySelectedUnderCombo,
    selectedUnderCombos,
    resolveUpperUnitServiceId: (unit) => resolveUpperServiceId(pool, 0, { orderId, selectedCombo: unit }),
    resolveComboPriceRow: (prefSvcId, unit) => resolveComboPriceRow(pool, prefSvcId, unit),
  });
  const upperCombo = upperCombos[0];
  const underCombo = underCombos[0];

  const products: LegacyCatalogProductMatch[] = [];
  for (const item of params.cartProducts || []) {
    const qty = Math.max(1, Number(item.quantity || 1));
    const paidUnit = Math.max(0, Math.round(Number(item.price || 0)));
    const scannedUnits = Array.isArray(item.scannedUnits) ? item.scannedUnits : [];

    if (scannedUnits.length > 0) {
      const unitIds = scannedUnits
        .map((u) => Number(u.inventoryWarehouseItemId))
        .filter((id) => Number.isFinite(id) && id > 0);
      if (unitIds.length > 0) {
        const [scannedRows] = await pool.query<mysql.RowDataPacket[]>(
          `SELECT p.id AS productId,
                  COALESCE(pp.product_price, 1100000) AS catalogPrice,
                  iwi.id AS warehouseItemId,
                  COALESCE(iwi.first_inventory_warehouse_order_item_id, 0) AS firstOrderItemId
           FROM inventory_warehouse_item iwi
           JOIN product p ON p.inventory_item_id = iwi.inventory_item_id AND p.is_disabled = 0
           LEFT JOIN product_price pp ON pp.product_id = p.id
           WHERE iwi.id IN (${unitIds.map(() => '?').join(',')})
           GROUP BY iwi.id
           ORDER BY iwi.id ASC`,
          unitIds
        );
        if (scannedRows.length > 0) {
          for (const row of scannedRows) {
            const catalogUnit = Math.round(Number(row.catalogPrice || paidUnit));
            const discountAmount = Math.max(0, catalogUnit - paidUnit);
            products.push({
              productId: Number(row.productId),
              inventoryWarehouseItemId: Number(row.warehouseItemId),
              firstInventoryWarehouseOrderItemId: Number(row.firstOrderItemId || 0),
              unitPrice: catalogUnit,
              quantity: 1,
              discountAmount,
            });
          }
          continue;
        }
      }
    }

    const explicitProductId = Number(item.productId || 0);
    const [prodRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT p.id AS productId,
              COALESCE(pp.product_price, 1100000) AS catalogPrice,
              iwi.id AS warehouseItemId,
              COALESCE(iwi.first_inventory_warehouse_order_item_id, 0) AS firstOrderItemId
       FROM product p
       LEFT JOIN product_language pl ON pl.product_id = p.id AND pl.language_id IN (1, 2)
       LEFT JOIN product_price pp ON pp.product_id = p.id
       LEFT JOIN inventory_warehouse iw ON iw.client_store_id = ? AND iw.is_disabled = 0
       LEFT JOIN inventory_warehouse_item iwi
         ON iwi.inventory_item_id = p.inventory_item_id
         AND iwi.inventory_warehouse_id = iw.id
         AND iwi.item_state = 'New'
       WHERE p.is_disabled = 0
         AND (
           (? > 0 AND p.id = ?)
           OR p.product_sku LIKE '%yeppeum%'
           OR pl.product_name LIKE '%Yeppeum%'
           OR pl.product_name LIKE ?
         )
       GROUP BY p.id, iwi.id
       ORDER BY iwi.id ASC
       LIMIT ?`,
      [
        clientStoreId,
        explicitProductId,
        explicitProductId,
        `%${String(item.productName || 'Yeppeum').slice(0, 20)}%`,
        qty,
      ]
    );
    for (const row of prodRows) {
      if (Number(row.warehouseItemId) <= 0) continue;
      const catalogUnit = Math.round(Number(row.catalogPrice || paidUnit));
      const discountAmount = Math.max(0, catalogUnit - paidUnit);
      products.push({
        productId: Number(row.productId),
        inventoryWarehouseItemId: Number(row.warehouseItemId),
        firstInventoryWarehouseOrderItemId: Number(row.firstOrderItemId || 0),
        unitPrice: catalogUnit,
        quantity: 1,
        discountAmount,
      });
    }
  }

  const staffFiveStarSurveyAnswers: LegacySurveyAnswerPayload = {};
  if (upperService.staffSurveySetId > 0) {
    const [sRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT DISTINCT s.id AS surveyId, sa.id AS surveyAnswerId, sa.survey_answer_key AS answerKey
       FROM survey_set_group_survey ssgs
       JOIN survey s ON s.id = ssgs.survey_id AND s.is_disabled = 0
       JOIN survey_answer sa ON sa.survey_id = s.id AND sa.is_disabled = 0
       WHERE ssgs.survey_set_id = ?
         AND s.render_style = 'rating'
         AND sa.survey_answer_key = '5'`,
      [upperService.staffSurveySetId]
    );
    for (const row of sRows) {
      const surveyKey = String(row.surveyId);
      staffFiveStarSurveyAnswers[surveyKey] = [
        {
          survey_answer_id: String(row.surveyAnswerId),
          survey_answer: String(row.answerKey || '5'),
        },
      ];
    }
  }

  return {
    orderExists: true,
    orderId,
    customerUserId: Number(orderRow.user_id || 0),
    clientStoreId,
    currentOrderState: String(orderRow.order_state || ''),
    bookingDateStart: orderRow.bookingDateStart ? String(orderRow.bookingDateStart) : undefined,
    promotionId: orderRow.promotion_id ? Number(orderRow.promotion_id) : null,
    userUrlId: orderRow.user_url_id ? Number(orderRow.user_url_id) : null,
    existingOrderServiceIds: osRows.map((r) => Number(r.id)),
    upperService,
    underService,
    upperCombo,
    upperCombos,
    underCombo,
    underCombos,
    products,
    staffFiveStarSurveyAnswers,
    customerHappySurveyAnswers: {},
  };
}
