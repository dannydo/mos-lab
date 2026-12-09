import mysql from 'mysql2/promise';
import {
  expandSelectedCombosToUnits,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  SafeAny,
  sumSelectedCombosPrice,
} from '@mos-lab/shared';
import type { LegacyCatalogComboMatch, LegacyOrderCatalogSnapshot } from './ios-legacy-catalog.service.js';
import { syncSettledComboExpiryInLegacyDb } from './ios-combo-expiry.service.js';

export interface MultiComboUnitSpec {
  serviceId: number;
  servicePriceId: number;
  comboPriceAmount: number;
  orderServiceIndex: number;
  isUnder: boolean;
  dateExpired?: string | null;
}

export function buildSelectedServiceComboPayload(params: {
  hasUpperComboPurchase: boolean;
  hasUnderComboPurchase: boolean;
  includeUnderServiceSlot: boolean;
  upperCombos: LegacyCatalogComboMatch[];
  underCombos: LegacyCatalogComboMatch[];
  resolvedUpperComboPromoId: number | null;
  upperComboDiscount: number;
  resolvedUnderComboPromoId: number | null;
  underComboDiscount: number;
}): Array<Record<string, SafeAny>> {
  const {
    hasUpperComboPurchase,
    hasUnderComboPurchase,
    includeUnderServiceSlot,
    upperCombos,
    underCombos,
    resolvedUpperComboPromoId,
    upperComboDiscount,
    resolvedUnderComboPromoId,
    underComboDiscount,
  } = params;

  const selectedServiceCombo: Array<Record<string, SafeAny>> = [];
  const makeEntry = (
    match: LegacyCatalogComboMatch,
    promoId: number | null,
    discount: number,
    orderServiceIndex?: number
  ): Record<string, SafeAny> => ({
    service_id: String(match.serviceId),
    service_price_id: String(match.servicePriceId),
    service_price_ids: [String(match.servicePriceId)],
    ...(orderServiceIndex !== undefined ? { order_service_index: orderServiceIndex } : {}),
    ...(promoId && discount > 0 ? { promotion_id: String(promoId) } : {}),
    discount_amount: String(discount),
  });

  if (hasUpperComboPurchase && upperCombos.length > 0) {
    selectedServiceCombo.push(makeEntry(upperCombos[0], resolvedUpperComboPromoId, upperComboDiscount));
  } else if (hasUnderComboPurchase && includeUnderServiceSlot) {
    // Giữ chỗ {} ở index 0 để OrderServiceCombo::saveOrderService gắn đúng gói Mi Dưới vào $orderServices[1]
    selectedServiceCombo.push({});
  }

  if (hasUnderComboPurchase && underCombos.length > 0 && includeUnderServiceSlot) {
    selectedServiceCombo.push(makeEntry(underCombos[0], resolvedUnderComboPromoId, underComboDiscount));
  }

  if (hasUpperComboPurchase && upperCombos.length > 1) {
    for (let i = 1; i < upperCombos.length; i += 1) {
      selectedServiceCombo.push(makeEntry(upperCombos[i], null, 0, 0));
    }
  }

  if (hasUnderComboPurchase && underCombos.length > 1 && includeUnderServiceSlot) {
    for (let i = 1; i < underCombos.length; i += 1) {
      selectedServiceCombo.push(makeEntry(underCombos[i], null, 0, 1));
    }
  }

  return selectedServiceCombo;
}

export async function resolveMultiComboCatalogMatches(params: {
  pool: mysql.Pool;
  upperServiceId: number;
  underServiceId?: number;
  isPureUnderLogComboOnly: boolean;
  selectedCombo?: SafeAny;
  selectedCombos?: SafeAny[];
  selectedUnderCombo?: SafeAny;
  selectedUnderCombos?: SafeAny[];
  resolveUpperUnitServiceId: (unit: SafeAny) => Promise<number>;
  resolveComboPriceRow: (preferredServiceId: number, unit: SafeAny) => Promise<LegacyCatalogComboMatch | undefined>;
}): Promise<{
  upperCombos: LegacyCatalogComboMatch[];
  underCombos: LegacyCatalogComboMatch[];
}> {
  const normalizedUpper = normalizeSelectedUpperCombos({
    selectedCombo: params.selectedCombo,
    selectedCombos: params.selectedCombos,
  });
  const normalizedUnder = normalizeSelectedUnderCombos({
    selectedUnderCombo: params.selectedUnderCombo,
    selectedUnderCombos: params.selectedUnderCombos,
  });

  const upperCache = new Map<string, LegacyCatalogComboMatch | undefined>();
  const upperCombos: LegacyCatalogComboMatch[] = [];
  if (params.isPureUnderLogComboOnly && normalizedUnder.length > 0) {
    for (const unit of expandSelectedCombosToUnits(normalizedUnder)) {
      const cacheKey = `pure_under:${unit.id || unit.name}:${unit.price}`;
      let match = upperCache.get(cacheKey);
      if (!upperCache.has(cacheKey)) {
        match = await params.resolveComboPriceRow(params.upperServiceId, unit);
        upperCache.set(cacheKey, match);
      }
      if (match) upperCombos.push(match);
    }
  } else {
    const upperUnits = expandSelectedCombosToUnits(normalizedUpper);
    for (let i = 0; i < upperUnits.length; i += 1) {
      const unit = upperUnits[i];
      const cacheKey = `upper:${i === 0 ? 'primary' : 'extra'}:${unit.id || unit.name}:${unit.price}`;
      let match = upperCache.get(cacheKey);
      if (!upperCache.has(cacheKey)) {
        const targetSvcId = i === 0 ? params.upperServiceId : await params.resolveUpperUnitServiceId(unit);
        match = await params.resolveComboPriceRow(targetSvcId || params.upperServiceId, unit);
        upperCache.set(cacheKey, match);
      }
      if (match) upperCombos.push(match);
    }
  }

  const underCache = new Map<string, LegacyCatalogComboMatch | undefined>();
  const underCombos: LegacyCatalogComboMatch[] = [];
  if (!params.isPureUnderLogComboOnly && params.underServiceId && params.underServiceId > 0) {
    for (const unit of expandSelectedCombosToUnits(normalizedUnder)) {
      const cacheKey = `under:${unit.id || unit.name}:${unit.price}`;
      let match = underCache.get(cacheKey);
      if (!underCache.has(cacheKey)) {
        match = await params.resolveComboPriceRow(params.underServiceId, unit);
        underCache.set(cacheKey, match);
      }
      if (match) underCombos.push(match);
    }
  }

  return { upperCombos, underCombos };
}

/**
 * Safe idempotent fallback when Legacy PHP server has not yet deployed the multi-combo patch:
 * checks if `order_service_combo` has fewer rows than expected in `selectedServiceCombo`,
 * inserts the missing extra rows, credits `user_service_balance` + transactions, and updates `order.total_price`.
 */
export async function reconcileMissingMultiCombosInLegacyDb(
  pool: mysql.Pool,
  params: {
    bookingId: number;
    customerUserId: number;
    clientStoreId: number;
    checkInStaffId: number;
    checkOutStaffId: number;
    activeOrderServiceIds: number[];
    selectedServiceCombo: Array<Record<string, SafeAny>>;
  }
): Promise<{ insertedCount: number }> {
  const {
    bookingId,
    customerUserId,
    clientStoreId,
    checkInStaffId,
    checkOutStaffId,
    activeOrderServiceIds,
    selectedServiceCombo,
  } = params;

  const expectedItems = selectedServiceCombo
    .map((entry, idx) => ({
      serviceId: Number(entry?.service_id || 0),
      servicePriceId: Number(entry?.service_price_id || 0),
      discountAmount: Math.max(0, Math.round(Number(entry?.discount_amount || 0))),
      orderServiceIndex:
        entry?.order_service_index !== undefined ? Number(entry.order_service_index) : idx === 1 ? 1 : 0,
    }))
    .filter((x) => x.serviceId > 0 && x.servicePriceId > 0);

  if (expectedItems.length <= 1 || !bookingId || customerUserId <= 0) {
    return { insertedCount: 0 };
  }

  const [existingRows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT id, order_service_id, service_id, service_price_id FROM order_service_combo WHERE order_id = ?`,
    [bookingId]
  );
  if ((existingRows || []).length >= expectedItems.length) {
    return { insertedCount: 0 };
  }

  const existingCountByKey = new Map<string, number>();
  for (const row of existingRows || []) {
    const key = `${Number(row.service_price_id)}:${Number(row.order_service_id || 0)}`;
    existingCountByKey.set(key, (existingCountByKey.get(key) || 0) + 1);
  }

  let insertedCount = 0;
  for (const item of expectedItems) {
    const orderServiceId = Number(activeOrderServiceIds[item.orderServiceIndex] || activeOrderServiceIds[0] || 0);
    if (orderServiceId <= 0) continue;

    const key = `${item.servicePriceId}:${orderServiceId}`;
    const alreadyHave = existingCountByKey.get(key) || 0;
    if (alreadyHave > 0) {
      existingCountByKey.set(key, alreadyHave - 1);
      continue;
    }

    const [spRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT sp.id, sp.service_id, sp.service_price, sp.service_price_group,
              sp.normal_count, sp.retain_count, sp.per_normal_price, sp.per_retain_price,
              sp.expiry_after_day, s.service_group, s.parent_service_id
       FROM service_price sp
       JOIN service s ON s.id = sp.service_id
       WHERE sp.id = ? LIMIT 1`,
      [item.servicePriceId]
    );
    const sp = spRows?.[0];
    if (!sp) continue;

    const servicePriceAmt = Math.round(Number(sp.service_price || 0));
    const taxAmount = Math.round(((servicePriceAmt - item.discountAmount) * 8) / 100);
    const totalPrice = Math.max(0, servicePriceAmt - item.discountAmount + taxAmount);
    const serviceGroup = String(sp.service_group || 'LashesTop');

    await pool.query(
      `INSERT INTO order_service_combo
       (order_id, order_service_id, user_id, service_id, service_group, service_price_id,
        check_in_staff_id, check_out_staff_id, quantity, service_price, discount_amount,
        paid_credit_amount, tax_amount, upgrade_price, downgrade_price, refund_price, total_price, date_created)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, ?, 0, 0, 0, ?, NOW())`,
      [
        bookingId,
        orderServiceId,
        customerUserId,
        Number(sp.service_id),
        serviceGroup,
        item.servicePriceId,
        checkInStaffId || null,
        checkOutStaffId || null,
        servicePriceAmt,
        item.discountAmount,
        taxAmount,
        totalPrice,
      ]
    );
    insertedCount += 1;

    // Credit user_service_balance + transaction for the missing combo row
    const walletServiceId = Number(sp.parent_service_id || sp.service_id);
    const priceGroup = String(sp.service_price_group || 'Combo');
    const addNormal = Math.max(0, Number(sp.normal_count || 0));
    const addRetain = Math.max(0, Number(sp.retain_count || 0));
    const addNormalAmt = addNormal * Math.max(0, Number(sp.per_normal_price || 0));
    const addRetainAmt = addRetain * Math.max(0, Number(sp.per_retain_price || 0));
    const expiryDays = Math.max(30, Math.round(Number(sp.expiry_after_day || 90)));

    const [balRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT id FROM user_service_balance
       WHERE user_id = ? AND service_id = ? AND service_price_group = ?
       ORDER BY id DESC LIMIT 1`,
      [customerUserId, walletServiceId, priceGroup]
    );
    let balanceId = Number(balRows?.[0]?.id || 0);
    if (balanceId > 0) {
      await pool.query(
        `UPDATE user_service_balance
         SET normal_count = normal_count + ?, retain_count = retain_count + ?,
             total_normal_balance_amount = total_normal_balance_amount + ?,
             total_retain_balance_amount = total_retain_balance_amount + ?,
             updated_staff_id = ?, date_updated = NOW()
         WHERE id = ?`,
        [addNormal, addRetain, addNormalAmt, addRetainAmt, checkOutStaffId || checkInStaffId, balanceId]
      );
    } else {
      const [insBal] = await pool.query<mysql.ResultSetHeader>(
        `INSERT INTO user_service_balance
         (client_id, client_business_id, created_staff_id, updated_staff_id, user_id, service_id,
          service_group, service_price_id, service_price_group, normal_count, retain_count,
          total_normal_balance_amount, total_retain_balance_amount, date_expired, date_updated, date_created)
         VALUES (1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(CURDATE(), INTERVAL ? DAY), NOW(), NOW())`,
        [
          checkOutStaffId || checkInStaffId,
          checkOutStaffId || checkInStaffId,
          customerUserId,
          walletServiceId,
          serviceGroup,
          item.servicePriceId,
          priceGroup,
          addNormal,
          addRetain,
          addNormalAmt,
          addRetainAmt,
          expiryDays,
        ]
      );
      balanceId = Number(insBal.insertId || 0);
    }

    if (balanceId > 0 && (addNormal > 0 || addRetain > 0)) {
      await pool.query(
        `INSERT INTO user_service_balance_transaction
         (client_id, client_business_id, client_store_id, created_staff_id, order_id, order_service_id,
          user_id, user_service_balance_id, service_id, service_group, service_price_id, service_price_group,
          normal_count, retain_count, normal_balance_amount, retain_balance_amount, date_expired, date_created)
         VALUES (1, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(CURDATE(), INTERVAL ? DAY), NOW())`,
        [
          clientStoreId || 6,
          checkOutStaffId || checkInStaffId,
          bookingId,
          orderServiceId,
          customerUserId,
          balanceId,
          walletServiceId,
          serviceGroup,
          item.servicePriceId,
          priceGroup,
          addNormal,
          addRetain,
          addNormalAmt,
          addRetainAmt,
          expiryDays,
        ]
      );
    }
  }

  if (insertedCount > 0) {
    await pool.query(
      `UPDATE \`order\` o
       SET o.total_price = (
         COALESCE((SELECT SUM(total_price) FROM order_service WHERE order_id = o.id), 0) +
         COALESCE((SELECT SUM(total_price) FROM order_service_combo WHERE order_id = o.id), 0) +
         COALESCE((SELECT SUM(total_price) FROM order_product WHERE order_id = o.id), 0)
       )
       WHERE o.id = ?`,
      [bookingId]
    );
  }

  return { insertedCount };
}

export function resolveLegacyMultiComboPricingInputs(params: {
  isPackageSaleLog: boolean;
  hasUnderMink: boolean;
  isComboLive: boolean;
  hasUnderMinkCombo: boolean;
  selectedCombo?: SafeAny;
  selectedCombos?: SafeAny[];
  selectedUnderCombo?: SafeAny;
  selectedUnderCombos?: SafeAny[];
  comboRedemption?: SafeAny;
  catalog: LegacyOrderCatalogSnapshot;
}) {
  const { isPackageSaleLog, hasUnderMink, isComboLive, hasUnderMinkCombo, comboRedemption, catalog } = params;
  const normalizedUpperList = normalizeSelectedUpperCombos({
    selectedCombo: params.selectedCombo,
    selectedCombos: params.selectedCombos,
  });
  const normalizedUnderList = normalizeSelectedUnderCombos({
    selectedUnderCombo: params.selectedUnderCombo,
    selectedUnderCombos: params.selectedUnderCombos,
  });
  const primarySelectedCombo = normalizedUpperList[0] ?? params.selectedCombo ?? null;
  const primarySelectedUnderCombo = normalizedUnderList[0] ?? params.selectedUnderCombo ?? null;
  const catalogUpperCombos = catalog.upperCombos?.length
    ? catalog.upperCombos
    : catalog.upperCombo
      ? [catalog.upperCombo]
      : [];
  const catalogUnderCombos = catalog.underCombos?.length
    ? catalog.underCombos
    : catalog.underCombo
      ? [catalog.underCombo]
      : [];
  const isPureUnderLogComboOnly = Boolean(
    isPackageSaleLog &&
    !primarySelectedCombo &&
    primarySelectedUnderCombo &&
    Number(primarySelectedUnderCombo.price || 0) > 0 &&
    (catalog.upperService.serviceId === 127 || catalog.upperService.serviceId === 128) &&
    catalogUpperCombos.length > 0
  );
  const hasUpperComboPurchase = Boolean(
    (sumSelectedCombosPrice(normalizedUpperList) > 0 && catalogUpperCombos.length > 0) || isPureUnderLogComboOnly
  );
  const hasUnderComboPurchase = Boolean(
    !isPureUnderLogComboOnly && sumSelectedCombosPrice(normalizedUnderList) > 0 && catalogUnderCombos.length > 0
  );
  const includeUnderServiceSlot = Boolean(
    !isPureUnderLogComboOnly && ((!isPackageSaleLog && hasUnderMink) || hasUnderComboPurchase) && catalog.underService
  );
  const upperUsesBalancePackage =
    !isPackageSaleLog &&
    Boolean(
      comboRedemption?.redeemSession ||
      (isComboLive && !hasUpperComboPurchase) ||
      (hasUpperComboPurchase && primarySelectedCombo?.todaySingleServiceWaived !== false)
    );
  const underUsesBalancePackage =
    !isPackageSaleLog &&
    Boolean(
      hasUnderMinkCombo || (hasUnderComboPurchase && primarySelectedUnderCombo?.todaySingleServiceWaived !== false)
    );
  const upperComboPrice = isPureUnderLogComboOnly
    ? sumSelectedCombosPrice(normalizedUnderList) || Number(catalogUpperCombos[0]?.comboPriceAmount || 0)
    : hasUpperComboPurchase
      ? sumSelectedCombosPrice(normalizedUpperList) ||
        catalogUpperCombos.reduce((s, c) => s + Number(c.comboPriceAmount || 0), 0)
      : 0;
  const underComboPrice = hasUnderComboPurchase
    ? sumSelectedCombosPrice(normalizedUnderList) ||
      catalogUnderCombos.reduce((s, c) => s + Number(c.comboPriceAmount || 0), 0)
    : 0;

  return {
    primarySelectedCombo,
    primarySelectedUnderCombo,
    catalogUpperCombos,
    catalogUnderCombos,
    isPureUnderLogComboOnly,
    hasUpperComboPurchase,
    hasUnderComboPurchase,
    includeUnderServiceSlot,
    upperUsesBalancePackage,
    underUsesBalancePackage,
    upperComboPrice,
    underComboPrice,
    comboTotal: upperComboPrice + underComboPrice,
  };
}

export async function runPostPaymentMultiComboFallbackAndExpirySync(
  pool: mysql.Pool,
  params: {
    bookingId: number;
    customerUserId: number;
    clientStoreId: number;
    checkInStaffId: number;
    checkOutStaffId: number;
    assignedStaffId: number;
    activeOrderServiceIds: number[];
    selectedServiceCombo: Array<Record<string, SafeAny>>;
    mergedOverride: Record<string, SafeAny>;
    effectiveComboRedemption: SafeAny;
    walletFlags: {
      selectedUpperBalanceId: number | null;
      selectedUnderBalanceId: number | null;
      skipUpperCombo: boolean;
      skipUnderCombo: boolean;
      effectiveRedeemUnder: boolean;
    };
    catalog: LegacyOrderCatalogSnapshot;
  }
): Promise<void> {
  if (params.selectedServiceCombo.length <= 1) return;
  const fallbackRes = await reconcileMissingMultiCombosInLegacyDb(pool, {
    bookingId: params.bookingId,
    customerUserId: params.customerUserId,
    clientStoreId: params.clientStoreId,
    checkInStaffId: params.checkInStaffId,
    checkOutStaffId: params.checkOutStaffId,
    activeOrderServiceIds: params.activeOrderServiceIds,
    selectedServiceCombo: params.selectedServiceCombo,
  });
  if (fallbackRes.insertedCount > 0) {
    await syncSettledComboExpiryInLegacyDb(pool, {
      customerUserId: params.customerUserId,
      staffId: params.checkOutStaffId || params.checkInStaffId || params.assignedStaffId,
      selectedCombo: params.mergedOverride.selectedCombo,
      selectedCombos: params.mergedOverride.selectedCombos,
      selectedUnderCombo: params.mergedOverride.selectedUnderCombo,
      selectedUnderCombos: params.mergedOverride.selectedUnderCombos,
      comboRedemption: params.effectiveComboRedemption,
      selectedUpperComboBalanceId: params.walletFlags.selectedUpperBalanceId,
      selectedUnderComboBalanceId: params.walletFlags.selectedUnderBalanceId,
      skipUpperCombo: params.walletFlags.skipUpperCombo,
      skipUnderCombo: params.walletFlags.skipUnderCombo,
      hasUnderMinkComboRedemption: params.walletFlags.effectiveRedeemUnder,
      upperComboCatalogServiceId: params.catalog.upperCombo?.serviceId ?? null,
      upperComboCatalogServiceIds: (params.catalog.upperCombos || []).map((c) => c.serviceId),
      underComboCatalogServiceId: params.catalog.underCombo?.serviceId ?? null,
    });
  }
}
