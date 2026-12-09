import mysql from 'mysql2/promise';
import { IosSettlementStatus, resolveNormalizedPaymentBreakdown, SafeAny } from '@mos-lab/shared';
import { getCrmPool, getLegacyPool } from './db-pools.js';
import { CvlTrainingMentorshipService } from '../../kpi/services/cvl-training-mentorship.service.js';
import { BookingOverrideRecord, LegacySettlementReceipt } from './ios-overrides.service.js';
import { syncOverrideUpgradePriceFromComboState } from './ios-action-wallet.helper.js';
import { syncSettledComboExpiryInLegacyDb } from './ios-combo-expiry.service.js';
import { runPostPaymentMultiComboFallbackAndExpirySync } from './ios-legacy-multi-combo-fallback.service.js';
import {
  buildLegacyWalletReconciliationPlan,
  findAvailableTxForBalanceId,
  pinSelectedWalletTransactionsBeforeReport,
  reconcileSelectedWalletDeductionInLegacyDb,
  refundSkippedWalletDeductionInLegacyDb,
  resolveEffectiveLegacyWalletFlags,
  type TargetWalletSlot,
} from './ios-legacy-wallet-reconciler.service.js';
import {
  buildLegacyOrderPayloads,
  LegacyOrderCatalogSnapshot,
  resolveLegacyOrderCatalogSnapshot,
  shouldAutoCompleteLegacyOrder,
} from './ios-legacy-payload.mapper.js';
import {
  DEMO_BOOKING_IDS,
  defaultCallLegacyPhpEndpoint,
  resolveActiveLegacyStaffToken,
  resolveLegacyPhpApiConfig,
  waitForReportOrderServiceRow,
  type LegacyPhpEndpointCaller,
  type LegacyPhpTransportResult,
  type LegacyStaffAuthToken,
} from './ios-legacy-transport.service.js';

export {
  buildLegacyWalletReconciliationPlan,
  findAvailableTxForBalanceId,
  pinSelectedWalletTransactionsBeforeReport,
  reconcileSelectedWalletDeductionInLegacyDb,
  refundSkippedWalletDeductionInLegacyDb,
  resolveEffectiveLegacyWalletFlags,
  type TargetWalletSlot,
};

export {
  DEMO_BOOKING_IDS,
  defaultCallLegacyPhpEndpoint,
  resolveActiveLegacyStaffToken,
  resolveLegacyPhpApiConfig,
  type LegacyPhpEndpointCaller,
  type LegacyPhpTransportResult,
  type LegacyStaffAuthToken,
};

export interface SettleLegacyOrderBridgeDeps {
  loadSettlementReceipt: (bookingId: number) => Promise<LegacySettlementReceipt | null>;
  saveSettlementReceipt: (bookingId: number, receipt: LegacySettlementReceipt) => Promise<void>;
  getPool?: () => mysql.Pool;
  resolveCatalog?: (
    pool: mysql.Pool,
    bookingId: number,
    state: BookingOverrideRecord
  ) => Promise<LegacyOrderCatalogSnapshot>;
  resolveAuthToken?: (pool: mysql.Pool, preferredStaffIds: number[]) => Promise<LegacyStaffAuthToken | null>;
  callEndpoint?: LegacyPhpEndpointCaller;
  waitNextSecond?: () => Promise<void>;
}

export interface SettleLegacyOrderResult {
  settlementStatus: IosSettlementStatus;
  orderState: string;
  bankTransferRef?: string;
  settledAt: string;
  idempotentHit: boolean;
  warning?: string;
}

/**
 * Thực thi đồng bộ Idempotent đơn hàng từ /ios-app sang hệ thống Legacy PHP (WingsLashes):
 * 1. Bảo vệ tuyệt đối bằng khóa chống ghi trùng IOS_LEGACY_SETTLE:<orderId>.
 * 2. Gắn chuẩn xác check_in_staff_id, assigned_staff_id, check_out_staff_id trên order_service.
 * 3. Phân luồng an toàn két tiền & thuế (Điều răn A3 / VAT-001):
 *    - Đơn 0đ hoặc VIETQR: Chốt thẳng Completed + phát sinh report_order, staff_bonus, staff_tip, accountant_revenue.
 *    - Đơn Tiền mặt (CASH) hoặc Máy POS (> 0đ): Khóa ở trạng thái CheckOut + check_out_staff_id để Quầy thu tiền & bấm Completed.
 */
export async function settleIosOrderWithLegacyPhp(
  params: {
    bookingId: number;
    mergedOverride: BookingOverrideRecord;
    checkInStaffId: number;
    assignedStaffId: number;
    checkOutStaffId: number;
    settlementActorTier?: string | null;
    hasActiveCashFloatWallet?: boolean;
  },
  deps: SettleLegacyOrderBridgeDeps
): Promise<SettleLegacyOrderResult> {
  const { bookingId, mergedOverride, checkInStaffId, assignedStaffId, checkOutStaffId, hasActiveCashFloatWallet } =
    params;
  const settlementActorTier =
    params.settlementActorTier || mergedOverride.billing?.settledByTier || mergedOverride.checkOutStaffTier;
  const nowIso = new Date().toISOString();

  if (DEMO_BOOKING_IDS.has(bookingId)) {
    return {
      settlementStatus: 'DEMO_ONLY',
      orderState: 'Completed',
      settledAt: nowIso,
      idempotentHit: false,
    };
  }

  const existingReceipt = await deps.loadSettlementReceipt(bookingId);
  if (existingReceipt?.settlementStatus === 'SETTLED_COMPLETED') {
    return {
      settlementStatus: 'SETTLED_COMPLETED',
      orderState: 'Completed',
      bankTransferRef: existingReceipt.bankTransferRef,
      settledAt: existingReceipt.settledAt,
      idempotentHit: true,
    };
  }

  const requestedGrandTotal = Math.max(0, Math.round(Number(mergedOverride.billing?.grandTotal ?? 0)));
  const normalizedRequested = resolveNormalizedPaymentBreakdown(
    requestedGrandTotal,
    mergedOverride.billing?.paymentMethod,
    mergedOverride.billing?.paymentBreakdown
  );
  const requestedMethod = normalizedRequested.paymentMethod;
  const wantsImmediateComplete = shouldAutoCompleteLegacyOrder(
    requestedMethod,
    requestedGrandTotal,
    settlementActorTier,
    normalizedRequested.breakdown,
    hasActiveCashFloatWallet
  );

  const prevBreakdown = existingReceipt?.paymentBreakdown;
  const sameBreakdown =
    !prevBreakdown ||
    (prevBreakdown.vietqrAmount === normalizedRequested.breakdown.vietqrAmount &&
      prevBreakdown.posAmount === normalizedRequested.breakdown.posAmount &&
      prevBreakdown.cashAmount === normalizedRequested.breakdown.cashAmount);

  const isExactPendingDuplicate =
    existingReceipt?.settlementStatus === 'PENDING_COUNTER_SETTLEMENT' &&
    !wantsImmediateComplete &&
    existingReceipt.paymentMethod === requestedMethod &&
    sameBreakdown &&
    Math.round(Number(existingReceipt.grandTotal ?? 0)) === requestedGrandTotal;

  if (isExactPendingDuplicate) {
    return {
      settlementStatus: 'PENDING_COUNTER_SETTLEMENT',
      orderState: 'CheckOut',
      settledAt: existingReceipt.settledAt,
      idempotentHit: true,
    };
  }

  let pool: mysql.Pool;
  try {
    pool = (deps.getPool || getLegacyPool)();
  } catch {
    return {
      settlementStatus: 'BRIDGE_DEFERRED',
      orderState: wantsImmediateComplete ? 'Completed' : 'CheckOut',
      settledAt: nowIso,
      idempotentHit: false,
      warning: 'Legacy database pool is not configured in this environment.',
    };
  }

  try {
    const catalog = deps.resolveCatalog
      ? await deps.resolveCatalog(pool, bookingId, mergedOverride)
      : await resolveLegacyOrderCatalogSnapshot(pool, {
          orderId: bookingId,
          serviceName: mergedOverride.serviceName,
          servicePrice: mergedOverride.servicePrice,
          serviceType: mergedOverride.serviceType,
          attributes: mergedOverride.attributes,
          hasUnderMink: mergedOverride.attributes?.hasUnderMink,
          underMinkServiceType: mergedOverride.attributes?.underMinkServiceType,
          selectedCombo: mergedOverride.selectedCombo,
          selectedCombos: mergedOverride.selectedCombos,
          selectedUnderCombo: mergedOverride.selectedUnderCombo,
          selectedUnderCombos: mergedOverride.selectedUnderCombos,
          cartProducts: mergedOverride.cartProducts,
        });

    if (!catalog.orderExists || catalog.upperService.serviceId <= 0) {
      return {
        settlementStatus: 'DEMO_ONLY',
        orderState: 'Completed',
        settledAt: nowIso,
        idempotentHit: false,
      };
    }

    if (catalog.currentOrderState === 'Completed') {
      const completedReceipt: LegacySettlementReceipt = {
        bookingId,
        settlementStatus: 'SETTLED_COMPLETED',
        orderState: 'Completed',
        paymentMethod: requestedMethod,
        paymentBreakdown: normalizedRequested.breakdown,
        grandTotal: requestedGrandTotal,
        bankTransferRef: mergedOverride.billing?.bankTransferRef,
        settledAt: nowIso,
      };
      await deps.saveSettlementReceipt(bookingId, completedReceipt);
      return {
        settlementStatus: 'SETTLED_COMPLETED',
        orderState: 'Completed',
        bankTransferRef: completedReceipt.bankTransferRef,
        settledAt: nowIso,
        idempotentHit: true,
      };
    }

    const authToken = await (deps.resolveAuthToken || resolveActiveLegacyStaffToken)(pool, [
      checkOutStaffId,
      assignedStaffId,
      checkInStaffId,
    ]);
    if (!authToken) {
      return {
        settlementStatus: 'BRIDGE_DEFERRED',
        orderState: wantsImmediateComplete ? 'Completed' : 'CheckOut',
        settledAt: nowIso,
        idempotentHit: false,
        warning: 'No active Legacy PHP staff token available.',
      };
    }

    const callPhp = deps.callEndpoint || defaultCallLegacyPhpEndpoint;
    const withAuth = (modifyStaffId: number, body: Record<string, SafeAny>): Record<string, SafeAny> => ({
      user_id: String(authToken.authUserId),
      login_token: authToken.loginToken,
      modify_staff_id: String(modifyStaffId),
      language_code: 'vi',
      language_id: '2',
      select_language_id: '2',
      client_business_id: '1',
      select_client_business_id: '1',
      select_client_store_id: String(catalog.clientStoreId),
      client_store_id: String(catalog.clientStoreId),
      device_platform: 'iOS',
      device_os: 'mOS-iOS-Bridge',
      ...body,
    });

    const walletFlags = resolveEffectiveLegacyWalletFlags(mergedOverride);
    const syncedOverride = syncOverrideUpgradePriceFromComboState(mergedOverride);
    const effectiveComboRedemption = walletFlags.skipUpperCombo ? null : syncedOverride.comboRedemption;

    const built = buildLegacyOrderPayloads({
      orderId: bookingId,
      assignedStaffId,
      serviceType: syncedOverride.serviceType,
      isPackageSaleOnly: syncedOverride.isPackageSaleOnly,
      upgradePrice: syncedOverride.upgradePrice,
      attributes: mergedOverride.attributes,
      hasUnderMink: mergedOverride.attributes?.hasUnderMink,
      underMinkServiceType: mergedOverride.attributes?.underMinkServiceType,
      isComboLive: walletFlags.effectiveRedeemUpper,
      hasUnderMinkCombo: walletFlags.effectiveRedeemUnder,
      selectedCombo: mergedOverride.selectedCombo,
      selectedCombos: mergedOverride.selectedCombos,
      selectedUnderCombo: mergedOverride.selectedUnderCombo,
      selectedUnderCombos: mergedOverride.selectedUnderCombos,
      comboRedemption: effectiveComboRedemption,
      cartProducts: mergedOverride.cartProducts,
      servicePrice: mergedOverride.servicePrice,
      serviceName: mergedOverride.serviceName,
      promotionId:
        mergedOverride.promotionId !== undefined ? mergedOverride.promotionId : mergedOverride.billing?.promotionId,
      appliedPromotion: mergedOverride.appliedPromotion,
      servicePromotionId: mergedOverride.servicePromotionId,
      servicePromotion: mergedOverride.servicePromotion,
      comboPromotionId: mergedOverride.comboPromotionId,
      comboPromotion: mergedOverride.comboPromotion,
      underComboPromotionId: mergedOverride.underComboPromotionId,
      underComboPromotion: mergedOverride.underComboPromotion,
      billing: mergedOverride.billing,
      settlementActorTier,
      hasActiveCashFloatWallet,
      catalog,
    });

    // Bước 1: Check-in (nếu đơn đang ở New / Confirmed / Parking) để gắn check_in_staff_id chuẩn xác
    if (['New', 'Confirmed', 'Parking', ''].includes(catalog.currentOrderState)) {
      await callPhp(
        '/order/booking/check-in',
        withAuth(checkInStaffId, {
          customer_user_id: String(catalog.customerUserId),
          order_id: String(bookingId),
          order_service_index: '0',
          selected_service: built.selectedService,
          attribute_value: built.checkInAttributeValue,
        })
      );
    }

    // Bước 2: Consultation (lưu selected_service + selected_service_combo + tách riêng attribute_group_key time() giữa Mi Trên & Mi Dưới)
    let activeOrderServiceIds = [...catalog.existingOrderServiceIds];
    const syncOrderServiceIds = async () => {
      if (deps.resolveCatalog) return;
      const [refreshedOs] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT id FROM order_service WHERE order_id = ? ORDER BY id ASC`,
        [bookingId]
      );
      if (refreshedOs.length > 0) {
        activeOrderServiceIds = refreshedOs.map((r) => Number(r.id));
        const withIds = built.selectedService.map((svc, idx) =>
          activeOrderServiceIds[idx] ? { ...svc, order_service_id: String(activeOrderServiceIds[idx]) } : svc
        );
        built.consultationPayload.selected_service = withIds;
        built.paymentUpdatePayload.selected_service = withIds;
      }
    };

    if (built.preConsultationUpperAttrPayload) {
      const preRes = await callPhp(
        '/order/booking/consultation',
        withAuth(checkInStaffId, built.preConsultationUpperAttrPayload)
      );
      if (!preRes.ok) {
        return {
          settlementStatus: 'BRIDGE_DEFERRED',
          orderState: wantsImmediateComplete ? 'Completed' : 'CheckOut',
          settledAt: nowIso,
          idempotentHit: false,
          warning: preRes.message || `Legacy pre-consultation returned code ${preRes.code}`,
        };
      }
      await syncOrderServiceIds();
      const waitStep =
        deps.waitNextSecond ||
        (deps.callEndpoint ? async () => {} : () => new Promise<void>((resolve) => setTimeout(resolve, 1100)));
      await waitStep();
    }

    const consultRes = await callPhp(
      '/order/booking/consultation',
      withAuth(checkInStaffId, built.consultationPayload)
    );
    if (!consultRes.ok) {
      return {
        settlementStatus: 'BRIDGE_DEFERRED',
        orderState: wantsImmediateComplete ? 'Completed' : 'CheckOut',
        settledAt: nowIso,
        idempotentHit: false,
        warning: consultRes.message || `Legacy consultation returned code ${consultRes.code}`,
      };
    }
    await syncOrderServiceIds();

    // Đồng bộ chính xác hạn sử dụng (date_expired) & cứu buổi gói hết hạn theo Kinh Thánh COMBO-004
    await syncSettledComboExpiryInLegacyDb(pool, {
      customerUserId: catalog.customerUserId,
      staffId: checkOutStaffId || checkInStaffId || assignedStaffId,
      selectedCombo: mergedOverride.selectedCombo,
      selectedCombos: mergedOverride.selectedCombos,
      selectedUnderCombo: mergedOverride.selectedUnderCombo,
      selectedUnderCombos: mergedOverride.selectedUnderCombos,
      comboRedemption: effectiveComboRedemption,
      selectedUpperComboBalanceId: walletFlags.selectedUpperBalanceId,
      selectedUnderComboBalanceId: walletFlags.selectedUnderBalanceId,
      skipUpperCombo: walletFlags.skipUpperCombo,
      skipUnderCombo: walletFlags.skipUnderCombo,
      hasUnderMinkComboRedemption: walletFlags.effectiveRedeemUnder,
      upperComboCatalogServiceId: catalog.upperCombo?.serviceId ?? null,
      upperComboCatalogServiceIds: (catalog.upperCombos || []).map((c) => c.serviceId),
      underComboCatalogServiceId: catalog.underCombo?.serviceId ?? null,
    });

    // Bước 3: Đồng bộ sản phẩm Dưỡng mi Yeppeum vào giỏ order_product (nếu có)
    for (const prod of catalog.products) {
      await callPhp(
        '/order/product/update',
        withAuth(checkOutStaffId, {
          order_id: String(bookingId),
          product_id: String(prod.productId),
          inventory_warehouse_item_id: String(prod.inventoryWarehouseItemId),
          quantity: String(prod.quantity),
        })
      );
    }

    // Bước 4: Hoàn tất ca kỹ thuật (/order/service/done -> kích hoạt FAL-001 ưu tiên xoay tua)
    for (const osId of activeOrderServiceIds) {
      await callPhp(
        '/order/service/done',
        withAuth(assignedStaffId, { order_service_id: String(osId), assigned_staff_id: String(assignedStaffId) })
      );
    }

    const hasStaffSurveyAnswers = Object.keys(catalog.staffFiveStarSurveyAnswers || {}).length > 0;
    const hasCustomerSurveyAnswers = Object.keys(catalog.customerHappySurveyAnswers || {}).length > 0;

    // Bước 5: Lưu tự đánh giá kỹ thuật 5 sao vào ItemSurveyAnswer
    if (hasStaffSurveyAnswers) {
      await callPhp(
        '/order/survey/staff/update',
        withAuth(assignedStaffId, { order_id: String(bookingId), survey_answer: catalog.staffFiveStarSurveyAnswers })
      );
    }

    // Bước 6: Khóa CheckOut & gắn chặt check_out_staff_id cho toàn bộ order_service của đơn
    if (activeOrderServiceIds[0]) {
      await callPhp(
        '/order/survey/customer/done',
        withAuth(checkOutStaffId, {
          order_id: String(bookingId),
          order_service_id: String(activeOrderServiceIds[0]),
          ...(hasCustomerSurveyAnswers ? { survey_answer: catalog.customerHappySurveyAnswers } : {}),
        })
      );
    }
    await callPhp('/order/booking/check-out/product', withAuth(checkOutStaffId, { order_id: String(bookingId) }));

    // Bước 7 (Cổng Két Tiền & Thuế A3): Dừng ở CheckOut nếu CASH/POS > 0đ
    if (!built.shouldSettleCompletedImmediately) {
      await deps.saveSettlementReceipt(bookingId, {
        bookingId,
        settlementStatus: 'PENDING_COUNTER_SETTLEMENT',
        orderState: 'CheckOut',
        paymentMethod: built.paymentMethod,
        paymentBreakdown: built.paymentBreakdown,
        grandTotal: built.grandTotal,
        settledAt: nowIso,
      });
      return {
        settlementStatus: 'PENDING_COUNTER_SETTLEMENT',
        orderState: 'CheckOut',
        settledAt: nowIso,
        idempotentHit: false,
      };
    }

    // Đơn 0đ hoặc VIETQR: chốt thẳng /order/payment/update + /order/booking/generate/report
    const paymentRes = await callPhp('/order/payment/update', withAuth(checkOutStaffId, built.paymentUpdatePayload));
    if (!paymentRes.ok) {
      return {
        settlementStatus: 'BRIDGE_DEFERRED',
        orderState: 'CheckOut',
        bankTransferRef: built.bankTransferRef || undefined,
        settledAt: nowIso,
        idempotentHit: false,
        warning: paymentRes.message || `Legacy payment/update returned code ${paymentRes.code}`,
      };
    }

    if (!deps.callEndpoint && built.selectedServiceCombo.length > 1) {
      await runPostPaymentMultiComboFallbackAndExpirySync(pool, {
        bookingId,
        customerUserId: catalog.customerUserId,
        clientStoreId: catalog.clientStoreId,
        checkInStaffId,
        checkOutStaffId,
        assignedStaffId,
        activeOrderServiceIds,
        selectedServiceCombo: built.selectedServiceCombo,
        mergedOverride,
        effectiveComboRedemption,
        walletFlags,
        catalog,
      });
    }

    const { targetWalletSlots, skippedOrderServiceIds } = buildLegacyWalletReconciliationPlan({
      mergedOverride,
      walletFlags,
      effectiveComboRedemption,
      activeOrderServiceIds,
    });

    if (targetWalletSlots.length > 0 && !deps.callEndpoint) {
      await pinSelectedWalletTransactionsBeforeReport(pool, {
        customerUserId: catalog.customerUserId,
        slots: targetWalletSlots,
      });
    }

    await callPhp('/order/booking/generate/report', withAuth(checkOutStaffId, { order_id: String(bookingId) }));
    if (!deps.callEndpoint) {
      await CvlTrainingMentorshipService.reconcileOrderTipsFromPools(pool, getCrmPool, bookingId);
    }

    if (targetWalletSlots.length > 0 && !deps.callEndpoint) {
      await reconcileSelectedWalletDeductionInLegacyDb(pool, {
        bookingId,
        customerUserId: catalog.customerUserId,
        staffId: checkOutStaffId || checkInStaffId || assignedStaffId,
        slots: targetWalletSlots,
      });
    }
    if (skippedOrderServiceIds.length > 0 && !deps.callEndpoint) {
      await refundSkippedWalletDeductionInLegacyDb(pool, {
        bookingId,
        staffId: checkOutStaffId || checkInStaffId || assignedStaffId,
        skippedOrderServiceIds,
      });
    }

    // Chờ report_order_service sinh xong rồi gọi lại survey/staff/update để giải ngân staff_bonus technician
    if (hasStaffSurveyAnswers && !deps.callEndpoint) {
      if (await waitForReportOrderServiceRow(pool, bookingId)) {
        await callPhp(
          '/order/survey/staff/update',
          withAuth(assignedStaffId, { order_id: String(bookingId), survey_answer: catalog.staffFiveStarSurveyAnswers })
        );
      }
    }

    await deps.saveSettlementReceipt(bookingId, {
      bookingId,
      settlementStatus: 'SETTLED_COMPLETED',
      orderState: 'Completed',
      paymentMethod: built.paymentMethod,
      paymentBreakdown: built.paymentBreakdown,
      grandTotal: built.grandTotal,
      bankTransferRef: built.bankTransferRef || undefined,
      settledAt: nowIso,
    });

    return {
      settlementStatus: 'SETTLED_COMPLETED',
      orderState: 'Completed',
      bankTransferRef: built.bankTransferRef || undefined,
      settledAt: nowIso,
      idempotentHit: false,
    };
  } catch (err: SafeAny) {
    return {
      settlementStatus: 'BRIDGE_DEFERRED',
      orderState: wantsImmediateComplete ? 'Completed' : 'CheckOut',
      settledAt: nowIso,
      idempotentHit: false,
      warning: err?.message || 'Legacy PHP bridge network timeout or error.',
    };
  }
}
