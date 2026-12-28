import {
  computeIosCheckoutCollection,
  computePreCheckoutPaymentSummary,
  IosPromotionOption,
  isPromotionEligibleForCustomer,
  resolveNormalizedPaymentBreakdown,
  SafeAny,
} from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';
import { getLegacyPool } from './db-pools.js';
import type { IosAuthContext } from './ios-auth.service.js';
import type { ExecuteIosActionResult } from './ios-actions.types.js';
import type { BookingOverrideRecord, createOverrideRepository } from './ios-overrides.service.js';
import { settleIosOrderWithLegacyPhp, type SettleLegacyOrderBridgeDeps } from './ios-legacy-bridge.service.js';
import {
  applyStepSyncResultToOverride,
  STEP_SYNC_ELIGIBLE_ACTIONS,
  syncIosStepWithLegacyPhp,
} from './ios-legacy-step-sync.service.js';
import {
  applyTargetedPromotionToOverride,
  fetchPromotionsByIds,
  resolveCheckoutOverridePromotions,
} from './ios-promotions.service.js';
import { invalidateStaffStatsCache } from './ios-staff-stats.service.js';
import { grantReferralDiamond } from './ios-referral-diamond.service.js';
import { persistProgressPhotoToCloud } from './ios-photos.service.js';
import { extractMultiComboOverridePatch, syncOverrideUpgradePriceFromComboState } from './ios-action-wallet.helper.js';
import { hasActiveCashFloatWallet, recordOrderCashIn } from '../../cash-float/cash-float-wallet.service.js';

type IosOverrideRepository = ReturnType<typeof createOverrideRepository>;

export async function resolveSavePromotionOverride(params: {
  current: BookingOverrideRecord;
  body: SafeAny;
}): Promise<{ errorResult?: ExecuteIosActionResult; nextOverride?: BookingOverrideRecord }> {
  const { current, body } = params;
  const targetScopeRaw = String(body.targetScope || '')
    .trim()
    .toLowerCase();
  const requestedPromotionId =
    body.promotionId !== undefined && body.promotionId !== null && Number(body.promotionId) > 0
      ? Number(body.promotionId)
      : null;

  if ((targetScopeRaw === 'combo' || targetScopeRaw === 'under_combo') && requestedPromotionId) {
    return {
      errorResult: {
        statusCode: 400,
        payload: {
          success: false,
          error: 'Không áp dụng chương trình khuyến mãi giảm giá cho gói Combo nối mi.',
        },
      },
    };
  }

  let resolvedPromotion: IosPromotionOption | null =
    requestedPromotionId && body.appliedPromotion && Number(body.appliedPromotion?.promotionId) === requestedPromotionId
      ? (body.appliedPromotion as IosPromotionOption)
      : null;

  if (requestedPromotionId && !resolvedPromotion) {
    try {
      const map = await fetchPromotionsByIds(getLegacyPool(), [requestedPromotionId]);
      resolvedPromotion = map.get(requestedPromotionId) ?? null;
    } catch {
      resolvedPromotion = null;
    }
  }

  const customerVisits = Number(body.customerVisits ?? current.customerVisits ?? 1);
  if (resolvedPromotion && !isPromotionEligibleForCustomer(resolvedPromotion, customerVisits)) {
    return {
      errorResult: {
        statusCode: 400,
        payload: {
          success: false,
          error: 'Chương trình khuyến mãi này chỉ áp dụng cho khách hàng mới (lần đầu).',
        },
      },
    };
  }

  return {
    nextOverride: applyTargetedPromotionToOverride(current, body, requestedPromotionId, resolvedPromotion),
  };
}

/** Validate under the booking lock, before persisting proof or settling with PHP. */
export function checkCheckoutDebt(
  current: BookingOverrideRecord,
  body: SafeAny,
  alreadySettled: boolean
): ExecuteIosActionResult | undefined {
  const previousDebt = current.billing?.debtAmount ?? 0;
  const debt = body.billing?.debtAmount;
  if (!previousDebt && (debt === undefined || debt === 0)) return;

  const reject = (error: string, statusCode = 400) => ({ statusCode, payload: { success: false, error } });
  const channels = ['vietqrAmount', 'cashAmount', 'posAmount'] as const;
  if (alreadySettled) {
    if (
      debt !== previousDebt ||
      body.billing?.grandTotal !== current.billing?.grandTotal ||
      channels.some((key) => body.billing?.paymentBreakdown?.[key] !== current.billing?.paymentBreakdown?.[key])
    ) {
      return reject('Đơn đã chốt, không thể thay đổi công nợ.', 409);
    }
    // Replaying a completed order must not post a second cash entry.
    return {
      statusCode: 200,
      payload: {
        success: true,
        bookingId: body.bookingId,
        action: body.action,
        override: current,
        updatedOverride: current,
        settlementStatus: current.billing.settlementStatus,
        cloudSynced: true,
      },
    };
  }
  if (debt === undefined) return reject('Vui lòng tải lại đơn và xác nhận khoản nợ đang chờ chốt.', 409);

  const billing = { ...current.billing, ...body.billing };
  const { grandTotal, tipAmount = 0, paymentBreakdown, subtotal, vatAmount, promotionDiscountAmount = 0 } = billing;
  const validAmount = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const diamondDiscount = (billing.diamondUsed ?? 0) * 1000;
  const taxableTotal = Math.max(0, subtotal - promotionDiscountAmount);
  if (
    ![grandTotal, tipAmount, subtotal, vatAmount, promotionDiscountAmount, diamondDiscount].every(validAmount) ||
    !validAmount(billing.diamondUsed ?? 0) ||
    vatAmount !== Math.round(taxableTotal * 0.08) ||
    (billing.diamondDiscountAmount ?? diamondDiscount) !== diamondDiscount ||
    grandTotal !== taxableTotal + vatAmount + tipAmount - diamondDiscount
  ) {
    return reject('Tổng hóa đơn không khớp với tạm tính, giảm giá, VAT, Tip và Kim Cương.');
  }
  const prepaid = computePreCheckoutPaymentSummary({ grandTotal, billing: current.billing });
  const submitted = computePreCheckoutPaymentSummary({ grandTotal, billing });
  if (
    submitted.preCheckoutTipAmount !== prepaid.preCheckoutTipAmount ||
    channels.some((key) => submitted.preCheckoutBreakdown[key] !== prepaid.preCheckoutBreakdown[key])
  ) {
    return reject('Khoản thu trước đã thay đổi. Vui lòng tải lại đơn để đối soát.', 409);
  }
  const collection = computeIosCheckoutCollection(grandTotal, tipAmount, debt, prepaid);
  if (!collection.isDebtValid) return reject('Số nợ phải là số đồng nguyên trong phần còn phải thu, trừ Tip.');

  let paid = 0;
  for (const channel of channels) {
    const amount = paymentBreakdown?.[channel];
    if (!validAmount(amount) || amount < prepaid.preCheckoutBreakdown[channel]) {
      return reject('Kiểm tra số tiền từng hình thức thanh toán và khoản đã thu trước.');
    }
    paid += amount;
  }
  if (paid !== collection.collectedTotal) return reject('Tiền thực thu cộng công nợ phải bằng tổng hóa đơn.');
}

export async function executeCompleteOrderTransition(params: {
  authUser: IosAuthContext;
  bookingId: number;
  body: SafeAny;
  current: BookingOverrideRecord;
  walletSelectionPatch: Record<string, SafeAny>;
  effectiveCustomerId: number;
  actorStaffId: number;
  actorStaffName: string;
  actorStaffTier: string;
  isSimulationMode: boolean;
  repo: IosOverrideRepository;
  bridgeDepsOverride?: Partial<SettleLegacyOrderBridgeDeps>;
  fastify?: FastifyInstance;
}): Promise<BookingOverrideRecord> {
  const {
    authUser,
    bookingId,
    body,
    current,
    walletSelectionPatch,
    effectiveCustomerId,
    actorStaffId,
    actorStaffName,
    actorStaffTier,
    isSimulationMode,
    repo,
    bridgeDepsOverride,
    fastify,
  } = params;

  const checkOutStaffId = Number(current.checkOutStaffId || actorStaffId);
  const checkOutStaffName = current.checkOutStaffName || actorStaffName;
  const checkOutStaffTier = current.checkOutStaffTier || actorStaffTier;
  const checkInStaffId = Number(current.checkInStaffId || actorStaffId);
  const assignedStaffId = Number(current.assignedStaffId || actorStaffId);
  const completedAtIso = new Date().toISOString();
  const canAuthUserSettleCounter = authUser.careerTier === 'CC' || authUser.careerTier === 'ADMIN';
  const trustedSettlementTier = canAuthUserSettleCounter ? actorStaffTier : String(authUser.careerTier || 'CVL');

  const resolvedPromos = resolveCheckoutOverridePromotions(current, body);

  const rawBilling = {
    ...(current.billing || {}),
    ...(body.billing || {}),
  };
  let persistedProofPhoto = rawBilling.transferProofPhoto;
  if (!isSimulationMode && typeof persistedProofPhoto === 'string' && persistedProofPhoto.startsWith('data:image/')) {
    persistedProofPhoto = await persistProgressPhotoToCloud(bookingId, 'payment_proof', persistedProofPhoto);
  }
  const normalizedCheckoutPayment = resolveNormalizedPaymentBreakdown(
    Number(rawBilling.grandTotal ?? 0) - (rawBilling.debtAmount ?? 0),
    rawBilling.paymentMethod,
    rawBilling.paymentBreakdown
  );

  let actorHasActiveCashFloatWallet = Boolean(body?.hasActiveCashFloatWallet);
  if (!isSimulationMode && !actorHasActiveCashFloatWallet && fastify?.prisma?.crm) {
    try {
      const check = await hasActiveCashFloatWallet(fastify.prisma.crm, {
        staffId: authUser.id,
        legacyStaffId: checkOutStaffId,
      });
      actorHasActiveCashFloatWallet = check.active;
    } catch {
      actorHasActiveCashFloatWallet = false;
    }
  }

  const draftOverride: BookingOverrideRecord = syncOverrideUpgradePriceFromComboState({
    ...current,
    ...walletSelectionPatch,
    status: 'DONE',
    checkInStaffId,
    assignedStaffId,
    checkOutStaffId,
    checkOutStaffName,
    checkOutStaffTier,
    cartProducts: resolvedPromos.cartProducts,
    ...extractMultiComboOverridePatch(body, current),
    comboRedemption: body.comboRedemption !== undefined ? body.comboRedemption : current.comboRedemption,
    ...(body.hasUnderMinkCombo !== undefined ? { hasUnderMinkCombo: Boolean(body.hasUnderMinkCombo) } : {}),
    promotionId: resolvedPromos.promotionId,
    appliedPromotion: resolvedPromos.appliedPromotion,
    servicePromotionId: resolvedPromos.servicePromotionId,
    servicePromotion: resolvedPromos.servicePromotion,
    comboPromotionId: resolvedPromos.comboPromotionId,
    comboPromotion: resolvedPromos.comboPromotion,
    underComboPromotionId: resolvedPromos.underComboPromotionId,
    underComboPromotion: resolvedPromos.underComboPromotion,
    billing: {
      ...rawBilling,
      ...(rawBilling.debtAmount > 0 ? { paymentMethod: normalizedCheckoutPayment.paymentMethod } : {}),
      ...(persistedProofPhoto ? { transferProofPhoto: persistedProofPhoto } : {}),
      ...(normalizedCheckoutPayment.breakdown.posAmount > 0 && persistedProofPhoto
        ? { posProofPhotoUrl: persistedProofPhoto }
        : {}),
      promotionId: resolvedPromos.promotionId,
      ...(resolvedPromos.appliedPromotion ? { promotionName: resolvedPromos.appliedPromotion.name } : {}),
      ...(resolvedPromos.legacyCreditLocked ? { diamondUsed: 0, diamondDiscountAmount: 0 } : {}),
      settledByTier: trustedSettlementTier,
      completedAt: completedAtIso,
    },
    progress: {
      ...(current.progress || {}),
      completedAt: completedAtIso,
      timerRunning: false,
      currentStep: 1,
    },
    completedAt: completedAtIso,
  });

  const settlement = isSimulationMode
    ? {
        settledAt: completedAtIso,
        orderState: 'Completed',
        settlementStatus: 'DEMO_ONLY' as const,
        bankTransferRef: undefined,
      }
    : await settleIosOrderWithLegacyPhp(
        {
          bookingId,
          mergedOverride: draftOverride,
          checkInStaffId,
          assignedStaffId,
          checkOutStaffId,
          settlementActorTier: trustedSettlementTier,
          hasActiveCashFloatWallet: actorHasActiveCashFloatWallet,
        },
        {
          loadSettlementReceipt: (id) => repo.loadSettlementReceipt(id),
          saveSettlementReceipt: (id, receipt) => repo.saveSettlementReceipt(id, receipt),
          ...bridgeDepsOverride,
        }
      );

  const nextOverride: BookingOverrideRecord = {
    ...draftOverride,
    orderState:
      rawBilling.debtAmount > 0 && settlement.settlementStatus === 'BRIDGE_DEFERRED'
        ? 'CheckOut'
        : settlement.orderState,
    billing: {
      ...draftOverride.billing,
      settlementStatus: settlement.settlementStatus,
      ...(settlement.bankTransferRef ? { bankTransferRef: settlement.bankTransferRef } : {}),
      legacySyncedAt: settlement.settledAt,
    },
  };

  if (!isSimulationMode) {
    invalidateStaffStatsCache([actorStaffId, assignedStaffId, checkInStaffId, checkOutStaffId]);
    if (
      settlement.settlementStatus === 'SETTLED_COMPLETED' &&
      normalizedCheckoutPayment.breakdown.cashAmount > 0 &&
      fastify?.prisma?.crm
    ) {
      try {
        const cashAmount = normalizedCheckoutPayment.breakdown.cashAmount;
        const tipAmount = Math.max(0, Math.round(Number(rawBilling.tipAmount || 0)));
        const tipCashAmount = Math.min(cashAmount, tipAmount);
        const serviceCashAmount = Math.max(0, cashAmount - tipCashAmount);
        let customerName = String(body.customerName || current.customerName || '').trim() || null;
        if (!customerName && effectiveCustomerId > 0) {
          const prof = await fastify.prisma.legacy.user_profile.findFirst({
            where: { user_id: Number(effectiveCustomerId) },
            select: { full_name: true },
          });
          customerName = prof?.full_name ? String(prof.full_name).trim() : null;
        }
        await recordOrderCashIn(fastify.prisma.crm, {
          orderId: bookingId,
          legacyStaffId: checkOutStaffId,
          cashAmount,
          customerName,
          serviceCashAmount,
          tipCashAmount,
          actorStaffId,
          actorStaffName,
        });
      } catch (err) {
        fastify.log?.error?.({ err, bookingId }, '[cash-float] Failed to record ORDER_CASH_IN');
      }
    }
    // ── 💎 Referral Diamond Grant (100 KC cho người giới thiệu) ────────────
    const referralPending = body?.referralPending as { referrerUserId: number; referrerName?: string } | undefined;
    const newCustomerId = Number(current.customerId || effectiveCustomerId || 0);

    if (
      referralPending?.referrerUserId &&
      newCustomerId > 0 &&
      settlement.settlementStatus !== 'DEMO_ONLY' &&
      fastify
    ) {
      void grantReferralDiamond({
        fastify,
        referrerUserId: Number(referralPending.referrerUserId),
        newCustomerId,
        actorStaffId,
      });
    }
  }

  return nextOverride;
}

export async function runPostSaveLegacyStepSync(params: {
  bookingId: number;
  action: string;
  current: BookingOverrideRecord;
  nextOverride: BookingOverrideRecord;
  actorStaffId: number;
  isSimulationMode: boolean;
  isDemoRequest: boolean;
  isDefaultRepo: boolean;
  bridgeDepsOverride?: Partial<SettleLegacyOrderBridgeDeps>;
  enableLegacyStepSync?: boolean;
  repo: IosOverrideRepository;
}): Promise<BookingOverrideRecord> {
  const {
    bookingId,
    action,
    current,
    nextOverride,
    actorStaffId,
    isSimulationMode,
    isDemoRequest,
    isDefaultRepo,
    bridgeDepsOverride,
    enableLegacyStepSync,
    repo,
  } = params;

  const canRunStepSync =
    !isSimulationMode &&
    !isDemoRequest &&
    STEP_SYNC_ELIGIBLE_ACTIONS.has(action) &&
    (isDefaultRepo || Boolean(bridgeDepsOverride) || Boolean(enableLegacyStepSync));

  if (!canRunStepSync) {
    return nextOverride;
  }

  const stepCheckInStaffId = Number(nextOverride.checkInStaffId || current.checkInStaffId || actorStaffId);
  const stepAssignedStaffId = Number(
    nextOverride.assignedStaffId ?? current.assignedStaffId ?? (actorStaffId > 0 ? actorStaffId : 0)
  );
  const stepCheckOutStaffId = Number(nextOverride.checkOutStaffId || current.checkOutStaffId || actorStaffId);

  const stepSync = await syncIosStepWithLegacyPhp(
    {
      bookingId,
      action,
      mergedOverride: nextOverride,
      actorStaffId,
      checkInStaffId: stepCheckInStaffId,
      assignedStaffId: stepAssignedStaffId,
      checkOutStaffId: stepCheckOutStaffId,
      isSimulationMode,
      isDemoRequest,
      previousLastLegacyProgressState: current.progress?.lastLegacyProgressState,
      previousLastLegacyUpperState: current.progress?.lastLegacyUpperState,
      previousLastLegacyUnderState: current.progress?.lastLegacyUnderState,
      previousLastLegacyUpperPhotoSigs: current.progress?.lastLegacyUpperPhotoSigs,
      previousLastLegacyUnderPhotoSigs: current.progress?.lastLegacyUnderPhotoSigs,
    },
    bridgeDepsOverride
  );

  const syncedOverride = applyStepSyncResultToOverride(nextOverride, stepSync);
  await repo.saveBookingOverride(bookingId, syncedOverride);

  if (stepSync.synced) {
    invalidateStaffStatsCache(
      [actorStaffId, stepAssignedStaffId, stepCheckInStaffId, stepCheckOutStaffId].filter((id) => id > 0)
    );
  }

  return syncedOverride;
}
