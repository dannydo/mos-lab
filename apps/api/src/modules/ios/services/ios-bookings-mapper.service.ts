import {
  CvlTrainingMentorshipPair,
  IosBookingItem,
  IosBookingStatus,
  IosCartProductItem,
  IosPromotionOption,
  isIosFalServiceType,
  isPackageSaleOnlyBooking,
  NaturalLashConsultationAttributes,
  normalizeCustomerDateOfBirth,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveActiveBookingComboWallets,
  resolveEffectiveUpgradePrice,
  resolveIosCustomerTypeIcon,
  resolveIosHasDiscountTag,
} from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from '../../kpi/services/cvl-training-mentorship.service.js';
import { BookingOverrideRecord, CustomerComboExpiryOverrideEntry } from './ios-overrides.service.js';
import { applyCustomerComboExpiryOverridesToBooking } from './ios-combo-expiry.service.js';
import { mergeHydratedBookingProgress } from './ios-progress-sync.helper.js';
import { IosCustomerEnrichmentContext, RawIosOrderSnapshot } from './ios-bookings-sql.service.js';
import { computeCanonicalCvRotationPoints } from './ios-cv-points.helper.js';
import { resolveItemizedBookingPromotions } from './ios-promotions.service.js';
import { resolveEffectiveLiveOrderStateAndStatus } from './ios-legacy-state-reconciler.service.js';
import {
  buildCanonicalServiceNameFromSpecs,
  buildDefaultLiveOrderAttributes,
  computeBookingFinancials,
  formatPhoneNumberDots,
  formatTime12h,
  formatTimeSlot,
  hydrateSavedNaturalLashAttributes,
  normalizeLashMaterialLabel,
  resolveCanonicalBookedServicePrice,
  resolveCustomerAvatar,
  resolveStaffAvatar,
  stripNewLashLabel,
} from './ios-bookings-formatters.js';

export { buildDemoModeBookings } from './ios-demo-bookings-mapper.service.js';

export function mapLiveOrdersToBookings(params: {
  orders: RawIosOrderSnapshot[];
  customerContext: IosCustomerEnrichmentContext;
  overrides: Record<string, BookingOverrideRecord>;
  customerAvatarMap: Record<string, string>;
  customerNaturalLashMap?: Record<string, NaturalLashConsultationAttributes>;
  customerComboExpiryMap?: Record<string, Record<string, CustomerComboExpiryOverrideEntry>>;
  storeId: number;
  targetDate: string;
  todayVn: string;
  activeStaffId: number;
  canViewFullPhone: boolean;
  activeTrainingPairs?: CvlTrainingMentorshipPair[];
  promotionsById?: Map<number, IosPromotionOption>;
}): IosBookingItem[] {
  const {
    orders,
    customerContext,
    overrides,
    customerAvatarMap,
    customerNaturalLashMap = {},
    customerComboExpiryMap = {},
    storeId,
    targetDate,
    todayVn,
    activeStaffId,
    canViewFullPhone,
    activeTrainingPairs = [],
    promotionsById,
  } = params;

  return orders.map((r, index): IosBookingItem => {
    const rawOverride = overrides[String(r.id)] || {};
    const { state, status, revertedInLegacy } = resolveEffectiveLiveOrderStateAndStatus({
      dbOrderState: r.order_state,
      override: rawOverride,
      targetDate,
      todayVn,
    });
    const override: BookingOverrideRecord = revertedInLegacy
      ? {
          status,
          orderState: state,
          ...(rawOverride.customerAvatar ? { customerAvatar: rawOverride.customerAvatar } : {}),
        }
      : rawOverride;

    const duration = Number(r.booking_duration_minute) || 90;
    const resolvedServiceType = override.serviceType || r.service_type || 'Normal';
    const isPackageSaleLog = isPackageSaleOnlyBooking({
      serviceType: resolvedServiceType,
      isPackageSaleOnly: override.isPackageSaleOnly ?? (r.has_log_origin ? false : undefined),
    });
    const isFal = !isPackageSaleLog && isIosFalServiceType(resolvedServiceType);
    const servicePrice = isFal
      ? Number(override.servicePrice ?? r.os_service_price ?? 0)
      : resolveCanonicalBookedServicePrice(r, override.servicePrice, isPackageSaleLog, resolvedServiceType);
    const orderNum = r.order_number ? `BK-${r.order_number}` : `BK-${r.id}`;
    const note = r.booking_note || '';
    const rawVisits = Number(r.total_visits) || 0;
    const rawIsNew = r.is_new !== null && r.is_new !== undefined ? Number(r.is_new) : null;
    const customerId = Number(r.user_id) || 0;

    const checkInStaffId = override.checkInStaffId ?? (r.check_in_staff_id ? Number(r.check_in_staff_id) : undefined);
    const checkInStaffName = override.checkInStaffName ?? r.check_in_staff_name ?? undefined;
    const checkInStaffTier = override.checkInStaffTier ?? undefined;

    const checkOutStaffId =
      override.checkOutStaffId ?? (r.check_out_staff_id ? Number(r.check_out_staff_id) : undefined);
    const checkOutStaffName = override.checkOutStaffName ?? r.check_out_staff_name ?? undefined;
    const checkOutStaffTier = override.checkOutStaffTier ?? undefined;

    const isDbUnassigned = !r.assigned_staff_id || Number(r.assigned_staff_id) === 0;
    const isServicingOrDone =
      status === 'SERVICING' ||
      status === 'DONE' ||
      Boolean(checkInStaffId) ||
      Boolean(override.assignedStaffId) ||
      Boolean(r.check_in_staff_id) ||
      Boolean(r.assigned_staff_id && Number(r.assigned_staff_id) > 0);
    const isUnassignedQueue = !override.assignedStaffId && isDbUnassigned && !checkInStaffId && !isServicingOrDone;

    const overrideAssignedId = Number(override.assignedStaffId || 0);
    const dbAssignedId = Number(r.assigned_staff_id || 0);
    const assignedStaffId = isUnassignedQueue
      ? 0
      : overrideAssignedId > 0
        ? overrideAssignedId
        : dbAssignedId > 0
          ? dbAssignedId
          : 0;
    const assignedStaffName =
      assignedStaffId <= 0
        ? 'Chờ phân công (Đầu tua)'
        : overrideAssignedId > 0 &&
            override.assignedStaffName &&
            override.assignedStaffName !== 'Chờ phân công (Đầu tua)'
          ? override.assignedStaffName
          : r.staff_name && r.staff_name !== 'Chưa phân công'
            ? r.staff_name
            : override.assignedStaffName && override.assignedStaffName !== 'Chờ phân công (Đầu tua)'
              ? override.assignedStaffName
              : checkInStaffName || 'Chuyên Viên';

    const customerHistory = customerContext.lashHistoryMap.get(customerId) ?? [];
    const lastSpecs = customerContext.lastVisitSpecsMap.get(customerId);
    const baseComboInfo = customerContext.comboBalanceMap.get(customerId) || {
      isComboLive: false,
      remainingSessions: 0,
      normalRemaining: 0,
      retainRemaining: 0,
      comboName: 'Chưa có gói ❖ Live',
      serviceKey: undefined,
      packageKey: undefined,
      retainDaysLimit: 21,
      upsellOpportunity: true,
    };
    const baseUnderComboStatus = customerContext.underMinkComboMap.get(customerId);
    const rawCustomerWallets = customerContext.comboWalletsMap?.get(customerId) || [];

    const preHydratedExpiryBooking = applyCustomerComboExpiryOverridesToBooking(
      {
        customerId,
        serviceName: override.serviceName || r.service_name,
        comboLiveStatus: baseComboInfo,
        underMinkComboStatus: baseUnderComboStatus,
        comboWallets: rawCustomerWallets,
        selectedUpperComboBalanceId: override.selectedUpperComboBalanceId ?? null,
        selectedUnderComboBalanceId: override.selectedUnderComboBalanceId ?? null,
        skipUpperCombo: Boolean(override.skipUpperCombo),
        skipUnderCombo: Boolean(override.skipUnderCombo),
      } as IosBookingItem,
      customerComboExpiryMap[String(customerId)],
      todayVn
    );

    const resolvedWallets = resolveActiveBookingComboWallets({
      serviceType: resolvedServiceType,
      isPackageSaleOnly: isPackageSaleLog,
      comboWallets: preHydratedExpiryBooking.comboWallets,
      comboLiveStatus: preHydratedExpiryBooking.comboLiveStatus,
      underMinkComboStatus: preHydratedExpiryBooking.underMinkComboStatus,
      selectedUpperComboBalanceId: override.selectedUpperComboBalanceId ?? null,
      selectedUnderComboBalanceId: override.selectedUnderComboBalanceId ?? null,
      skipUpperCombo: Boolean(override.skipUpperCombo),
      skipUnderCombo: Boolean(override.skipUnderCombo),
      bookedServiceName: override.serviceName || r.service_name,
      lastVisitServiceKey: lastSpecs?.serviceKey,
      todayYmd: todayVn,
    });

    const comboInfo = resolvedWallets.effectiveComboLiveStatus;
    const underComboStatus = resolvedWallets.effectiveUnderMinkComboStatus;

    const selectedCombos = normalizeSelectedUpperCombos(override);
    const selectedUnderCombos = normalizeSelectedUnderCombos(override);
    const selectedCombo = selectedCombos[0] ?? null;
    const selectedUnderCombo = selectedUnderCombos[0] ?? null;
    const comboRedemption = override.comboRedemption || null;
    const rawCartProducts: IosCartProductItem[] = Array.isArray(override.cartProducts) ? override.cartProducts : [];
    const promoState = resolveItemizedBookingPromotions(
      override,
      r.promotion_id,
      r.os_promotion_id,
      r.product_promotion_map,
      rawCartProducts,
      promotionsById,
      {
        servicePrice,
        osDiscountAmount: r.os_discount_amount,
      }
    );
    const cartProducts = promoState.cartProducts;
    const hasUnderMinkComboActive = resolvedWallets.isRedeemingUnderToday;
    const overrideAttrs = override.attributes as IosBookingItem['attributes'] | undefined;
    const actualSpecs = r.actual_order_specs || undefined;
    const upgradePrice = resolveEffectiveUpgradePrice({
      servicePrice,
      upgradePrice: Number(override.upgradePrice || 0),
      serviceName: override.serviceName || r.service_name,
      serviceType: resolvedServiceType,
      isPackageSaleOnly: isPackageSaleLog,
      skipUpperCombo: Boolean(resolvedWallets.skipUpperCombo),
      hasUnderMink: overrideAttrs?.hasUnderMink ?? actualSpecs?.hasUnderMink,
      underMinkServiceType: overrideAttrs?.underMinkServiceType ?? actualSpecs?.underMinkServiceType,
      hasUnderMinkCombo: !isPackageSaleLog && hasUnderMinkComboActive,
      selectedCombo,
      selectedUnderCombo,
      comboRedemption: resolvedWallets.skipUpperCombo ? null : comboRedemption,
    });

    const matchedTrainingPair = CvlTrainingMentorshipService.findMatchingTrainingPairForOrder(
      activeTrainingPairs,
      assignedStaffId,
      targetDate
    );
    const isTrainingCvlOrder = Boolean(matchedTrainingPair);

    const { cvRewardBreakdown, billing } = computeBookingFinancials({
      servicePrice,
      upgradePrice,
      serviceName: override.serviceName || r.service_name,
      serviceType: resolvedServiceType,
      isPackageSaleOnly: isPackageSaleLog,
      isComboLive: !isPackageSaleLog && resolvedWallets.isRedeemingUpperToday,
      hasUnderMink: overrideAttrs?.hasUnderMink ?? actualSpecs?.hasUnderMink,
      underMinkServiceType: overrideAttrs?.underMinkServiceType ?? actualSpecs?.underMinkServiceType,
      hasUnderMinkCombo: !isPackageSaleLog && hasUnderMinkComboActive,
      selectedCombo,
      selectedCombos,
      selectedUnderCombo,
      selectedUnderCombos,
      comboRedemption,
      cartProducts,
      overrideBilling: override.billing,
      legacyTipAmount: r.legacy_tip_amount ?? 0,
      assignedStaffId,
      checkInStaffId,
      checkOutStaffId,
      activeStaffId,
      dbOrderState: r.order_state,
      isTrainingCvlOrder,
      promotionId: promoState.promotionId,
      appliedPromotion: promoState.appliedPromotion,
      servicePromotion: promoState.servicePromotion,
      comboPromotion: promoState.comboPromotion,
      underComboPromotion: promoState.underComboPromotion,
    });

    const isAnyServiceName = (name?: string | null) => !name || name.toLowerCase().includes('any');
    const isRawOrderPlaceholder =
      isAnyServiceName(r.service_name) ||
      String(r.service_key || '')
        .toLowerCase()
        .includes('any') ||
      Number(r.is_temporary) === 1;

    const hasPriorRelationship =
      customerHistory.length > 0 ||
      resolvedWallets.upperWallets.length > 0 ||
      resolvedWallets.underWallets.length > 0 ||
      Boolean(comboInfo.isComboLive) ||
      Boolean(comboInfo.isExpired) ||
      Boolean(underComboStatus?.hasUnderCombo) ||
      Boolean(underComboStatus?.isExpired);
    const visits =
      rawVisits > 0
        ? rawIsNew === 0 && rawVisits <= 1 && hasPriorRelationship
          ? 2
          : rawVisits
        : rawIsNew === 0 && hasPriorRelationship
          ? 2
          : 1;
    const effectiveIsNew = visits > 1 ? 0 : (rawIsNew ?? 0);

    let effectiveServiceName =
      override.serviceName && !isAnyServiceName(override.serviceName) ? String(override.serviceName) : '';

    if (!effectiveServiceName) {
      if (!isRawOrderPlaceholder) {
        effectiveServiceName = r.service_name;
      } else if (comboInfo.isComboLive && comboInfo.comboName && !isAnyServiceName(comboInfo.comboName)) {
        effectiveServiceName = comboInfo.comboName;
      } else if (customerHistory.length > 0) {
        const validHistory = customerHistory.find((h) => !isAnyServiceName(h.serviceName));
        if (validHistory?.serviceName) {
          effectiveServiceName = validHistory.serviceName;
        }
      }
    }

    if (!effectiveServiceName) {
      effectiveServiceName = buildCanonicalServiceNameFromSpecs(lastSpecs, visits);
    }
    effectiveServiceName = stripNewLashLabel(effectiveServiceName);
    if (String(resolvedServiceType).toLowerCase() === 'removal' && /^removal$/i.test(effectiveServiceName.trim())) {
      effectiveServiceName = 'Tháo Mi (Removal)';
    }
    const resolvedStoreId = Number(r.client_store_id) || storeId;
    const bookingDdMmYyyy = (() => {
      if (!r.booking_date_start) return '';
      const d = r.booking_date_start instanceof Date ? r.booking_date_start : new Date(String(r.booking_date_start));
      if (Number.isNaN(d.getTime())) return '';
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    })();
    const priorVisitEntry = customerHistory.find((h) => h.date && h.date !== bookingDdMmYyyy) || customerHistory[0];
    const isBookedAdvanceMatch = Boolean(
      (r.booked_staff_id && Number(r.booked_staff_id) > 0 && Number(r.booked_staff_id) === assignedStaffId) ||
      note.toLowerCase().includes('book') ||
      note.toLowerCase().includes('chỉ định')
    );

    const resolvedAttributes = hydrateSavedNaturalLashAttributes(
      (override.attributes
        ? {
            ...override.attributes,
            material: normalizeLashMaterialLabel(override.attributes.material) || override.attributes.material,
          }
        : null) ||
        buildDefaultLiveOrderAttributes({
          isFirstVisitClient: effectiveIsNew === 1 || (visits <= 1 && !hasPriorRelationship),
          savedProfile: customerNaturalLashMap[String(customerId)],
          isRawOrderPlaceholder,
          lastSpecs,
          actualSpecs,
          effectiveServiceName,
          serviceKey: r.service_key,
          serviceType: resolvedServiceType,
          servicePrice,
          note,
          normalizeLashMaterialLabel,
        }),
      customerNaturalLashMap[String(customerId)]
    );

    let resolvedCvPoints: number;
    let resolvedCvBreakdown: string | undefined;
    if (isPackageSaleLog) {
      resolvedCvPoints = 0;
      resolvedCvBreakdown = undefined;
    } else if (isFal) {
      resolvedCvPoints = r.ledger_cv_points ?? override.cvRotationPoints ?? 0;
      resolvedCvBreakdown = r.ledger_cv_breakdown || override.cvRotationBreakdown;
    } else if (typeof override.cvRotationPoints === 'number' && override.cvRotationPoints > 0) {
      resolvedCvPoints = Math.round(override.cvRotationPoints);
      resolvedCvBreakdown = override.cvRotationBreakdown;
    } else if (!override.attributes && typeof r.ledger_cv_points === 'number' && r.ledger_cv_points > 0) {
      resolvedCvPoints = r.ledger_cv_points;
      resolvedCvBreakdown = r.ledger_cv_breakdown || undefined;
    } else {
      const computed = computeCanonicalCvRotationPoints({
        material: resolvedAttributes?.material,
        volume: resolvedAttributes?.volume,
        count: resolvedAttributes?.count,
        serviceType: resolvedServiceType,
        serviceName: effectiveServiceName,
        style: resolvedAttributes?.style,
        color: resolvedAttributes?.color,
        hasUnderMink: resolvedAttributes?.hasUnderMink,
        underMinkServiceType: resolvedAttributes?.underMinkServiceType,
      });
      resolvedCvPoints = computed.totalPoints;
      resolvedCvBreakdown = (override.attributes ? override.cvRotationBreakdown : undefined) || computed.breakdownLabel;
    }

    return {
      id: Number(r.id),
      orderNumber: orderNum,
      customerName: (r.customer_name || 'Khách').replace(/\s*\(\s*Khách\s*Mới\s*\)/i, '').trim(),
      customerPhone: formatPhoneNumberDots(r.customer_phone, !canViewFullPhone),
      customerId,
      customerDateOfBirth: normalizeCustomerDateOfBirth(r.customer_dob),
      diamondBalance: customerContext.diamondBalanceMap.get(customerId) ?? 0,
      customerAvatar:
        (override.customerAvatar !== undefined ? override.customerAvatar : customerAvatarMap[String(customerId)]) ||
        resolveCustomerAvatar(r.customer_avatar, customerId),
      assignedStaffAvatar: isUnassignedQueue
        ? undefined
        : override.assignedStaffAvatar || resolveStaffAvatar(r.staff_avatar || r.check_in_staff_avatar),
      customerVisits: visits,
      lastVisitDate: priorVisitEntry?.date,
      customerNote: note,
      timeSlot: formatTimeSlot(r.booking_date_start, duration),
      time12h: formatTime12h(r.booking_date_start),
      storeId: resolvedStoreId,
      branchCode: resolvedStoreId === 16 ? 'EP' : 'DT',
      branchName: resolvedStoreId === 16 ? 'Estella Place' : 'Đề Thám',
      bookingDateYmd: targetDate,
      serviceName: effectiveServiceName,
      serviceType: resolvedServiceType,
      isPackageSaleOnly: isPackageSaleLog,
      servicePrice,
      serviceDuration: duration,
      bookerName: r.booker_name,
      bookerAvatar: resolveCustomerAvatar(r.booker_avatar),
      customerTypeIcon: resolveIosCustomerTypeIcon(note, visits, effectiveIsNew),
      hasDiscountTag: resolveIosHasDiscountTag(
        note,
        Number(r.combo_sale_required),
        r.promotion_id || r.os_promotion_id
      ),
      assignedStaffName,
      assignedStaffId,
      isUnassignedQueue,
      isNextQueueCustomer: isUnassignedQueue,
      isBookedInAdvance: !isUnassignedQueue && assignedStaffId > 0 && isBookedAdvanceMatch,
      isTuaAssigned: !isUnassignedQueue && assignedStaffId > 0 && !isBookedAdvanceMatch,
      bookingAccessTag: isUnassignedQueue
        ? 'NEXT_QUEUE_CUSTOMER'
        : assignedStaffId === activeStaffId || checkInStaffId === activeStaffId || checkOutStaffId === activeStaffId
          ? 'MY_BOOKED_CUSTOMER'
          : 'STORE_CUSTOMER',
      checkInStaffId,
      checkInStaffName,
      checkInStaffTier,
      checkInStaffAvatar: resolveCustomerAvatar(r.check_in_staff_avatar),
      checkOutStaffId,
      checkOutStaffName,
      checkOutStaffTier,
      checkOutStaffAvatar: resolveCustomerAvatar(r.check_out_staff_avatar),
      assignedBed: override.assignedBed || `Giường 0${(index % 6) + 1}`,
      status,
      orderState: state || undefined,
      comboLiveStatus: {
        ...comboInfo,
        retainDaysLimit: comboInfo.retainDaysLimit ?? 25,
        upsellOpportunity:
          comboInfo.upsellOpportunity ??
          (!comboInfo.isComboLive ||
            comboInfo.remainingSessions <= 2 ||
            Boolean(comboInfo.isExpiringSoon) ||
            Boolean(comboInfo.isExpired)),
      },
      underMinkComboStatus: underComboStatus,
      comboWallets: resolvedWallets.allWallets,
      selectedUpperComboBalanceId: resolvedWallets.selectedUpperComboBalanceId,
      selectedUnderComboBalanceId: resolvedWallets.selectedUnderComboBalanceId,
      skipUpperCombo: resolvedWallets.skipUpperCombo,
      skipUnderCombo: resolvedWallets.skipUnderCombo,
      lashHistory: customerHistory,
      cvlNotes: customerContext.cvlNotesMap?.get(customerId) || [],
      selectedCombo,
      selectedCombos,
      selectedUnderCombo,
      selectedUnderCombos,
      comboRedemption,
      attributes: resolvedAttributes,
      progress: mergeHydratedBookingProgress(r.legacy_progress, override.progress),
      survey: override.survey || undefined,
      upgradePrice,
      cvRotationPoints: resolvedCvPoints,
      cvRotationBreakdown: resolvedCvBreakdown,
      ...promoState,
      cvRewardBreakdown,
      billing,
      pendingPostCheckoutAdjustment: override.pendingPostCheckoutAdjustment || null,
      postCheckoutAdjustments: Array.isArray(override.postCheckoutAdjustments) ? override.postCheckoutAdjustments : [],
      isTrainingCvlOrder,
      trainingMentorName: matchedTrainingPair?.mentorDisplayName,
    };
  });
}

export { applyIosScopeAndCounts } from './ios-bookings-formatters.js';
