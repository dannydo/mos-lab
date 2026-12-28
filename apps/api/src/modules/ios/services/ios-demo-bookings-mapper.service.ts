import {
  CvlTrainingMentorshipPair,
  IosBookingItem,
  IosBookingStatus,
  IosCartProductItem,
  isPackageSaleOnlyBooking,
  NaturalLashConsultationAttributes,
  normalizeCustomerDateOfBirth,
  normalizeSelectedUnderCombos,
  normalizeSelectedUpperCombos,
  resolveActiveBookingComboWallets,
  resolveEffectiveUpgradePrice,
} from '@mos-lab/shared';
import { CvlTrainingMentorshipService } from '../../kpi/services/cvl-training-mentorship.service.js';
import { INITIAL_BOOKINGS } from '../mock-data.js';
import { BookingOverrideRecord, CustomerComboExpiryOverrideEntry } from './ios-overrides.service.js';
import { applyCustomerComboExpiryOverridesToBooking } from './ios-combo-expiry.service.js';
import { computeCanonicalCvRotationPoints } from './ios-cv-points.helper.js';
import { resolveItemizedBookingPromotions } from './ios-promotions.service.js';
import {
  computeBookingFinancials,
  formatPhoneNumberDots,
  hydrateSavedNaturalLashAttributes,
  normalizeLashMaterialLabel,
  stripNewLashLabel,
} from './ios-bookings-formatters.js';

export function buildDemoModeBookings(params: {
  overrides: Record<string, BookingOverrideRecord>;
  customerAvatarMap: Record<string, string>;
  customerNaturalLashMap?: Record<string, NaturalLashConsultationAttributes>;
  customerComboExpiryMap?: Record<string, Record<string, CustomerComboExpiryOverrideEntry>>;
  storeId: number;
  activeStaffId: number;
  canViewFullPhone: boolean;
  targetDate?: string;
  todayVn?: string;
  activeTrainingPairs?: CvlTrainingMentorshipPair[];
}): IosBookingItem[] {
  const {
    overrides,
    customerAvatarMap,
    customerNaturalLashMap = {},
    customerComboExpiryMap = {},
    storeId,
    activeStaffId,
    canViewFullPhone,
    targetDate = new Date().toISOString().slice(0, 10),
    todayVn = targetDate,
    activeTrainingPairs = [],
  } = params;

  return INITIAL_BOOKINGS.filter((b) => !b.storeId || storeId <= 0 || Number(b.storeId) === storeId).map((mock) => {
    const override = overrides[String(mock.id)] || {};
    const status = (override.status || mock.status) as IosBookingStatus;
    const assignedStaffId = Number(override.assignedStaffId ?? mock.assignedStaffId ?? 0);
    const isUnassignedQueue = !assignedStaffId && status !== 'SERVICING' && status !== 'DONE';
    const assignedStaffName = isUnassignedQueue
      ? 'Chờ phân công (Đầu tua)'
      : String(override.assignedStaffName || mock.assignedStaffName || 'Chuyên Viên');
    const checkInStaffId = override.checkInStaffId ?? mock.checkInStaffId;
    const checkInStaffName = override.checkInStaffName ?? mock.checkInStaffName;
    const checkInStaffTier = override.checkInStaffTier ?? mock.checkInStaffTier;
    const checkOutStaffId = override.checkOutStaffId ?? mock.checkOutStaffId;
    const checkOutStaffName = override.checkOutStaffName ?? mock.checkOutStaffName;
    const checkOutStaffTier = override.checkOutStaffTier ?? mock.checkOutStaffTier;
    const resolvedDemoServiceType = override.serviceType || mock.serviceType;
    const isDemoPackageSaleLog = isPackageSaleOnlyBooking({
      serviceType: resolvedDemoServiceType,
      isPackageSaleOnly: override.isPackageSaleOnly ?? (mock as unknown as IosBookingItem).isPackageSaleOnly,
    });
    const servicePrice = isDemoPackageSaleLog ? 0 : Number(override.servicePrice ?? mock.servicePrice ?? 550000);
    const rawUpgradePrice = Number(override.upgradePrice ?? mock.upgradePrice ?? 0);
    const selectedCombos = normalizeSelectedUpperCombos({
      selectedCombo: override.selectedCombo !== undefined ? override.selectedCombo : (mock.selectedCombo ?? null),
      selectedCombos: override.selectedCombos,
    });
    const selectedUnderCombos = normalizeSelectedUnderCombos({
      selectedUnderCombo:
        override.selectedUnderCombo !== undefined ? override.selectedUnderCombo : (mock.selectedUnderCombo ?? null),
      selectedUnderCombos: override.selectedUnderCombos,
    });
    const selectedCombo = selectedCombos[0] ?? null;
    const selectedUnderCombo = selectedUnderCombos[0] ?? null;
    const comboRedemption =
      override.comboRedemption !== undefined ? override.comboRedemption : (mock.comboRedemption ?? null);
    const rawDemoCartProducts: IosCartProductItem[] = Array.isArray(override.cartProducts)
      ? override.cartProducts
      : Array.isArray(mock.cartProducts)
        ? mock.cartProducts
        : [];
    const promoState = resolveItemizedBookingPromotions(override, null, null, undefined, rawDemoCartProducts);
    const cartProducts = promoState.cartProducts;

    const preHydratedDemo = applyCustomerComboExpiryOverridesToBooking(
      {
        ...(mock as unknown as IosBookingItem),
        selectedUpperComboBalanceId:
          override.selectedUpperComboBalanceId !== undefined
            ? override.selectedUpperComboBalanceId
            : (mock as unknown as IosBookingItem).selectedUpperComboBalanceId,
        selectedUnderComboBalanceId:
          override.selectedUnderComboBalanceId !== undefined
            ? override.selectedUnderComboBalanceId
            : (mock as unknown as IosBookingItem).selectedUnderComboBalanceId,
        skipUpperCombo:
          override.skipUpperCombo !== undefined
            ? Boolean(override.skipUpperCombo)
            : Boolean((mock as unknown as IosBookingItem).skipUpperCombo),
        skipUnderCombo:
          override.skipUnderCombo !== undefined
            ? Boolean(override.skipUnderCombo)
            : Boolean((mock as unknown as IosBookingItem).skipUnderCombo),
      },
      customerComboExpiryMap[String(mock.customerId)],
      todayVn
    );
    const resolvedDemoWallets = resolveActiveBookingComboWallets({
      serviceType: resolvedDemoServiceType,
      isPackageSaleOnly: isDemoPackageSaleLog,
      comboWallets: preHydratedDemo.comboWallets,
      comboLiveStatus: preHydratedDemo.comboLiveStatus,
      underMinkComboStatus: preHydratedDemo.underMinkComboStatus,
      selectedUpperComboBalanceId: preHydratedDemo.selectedUpperComboBalanceId ?? null,
      selectedUnderComboBalanceId: preHydratedDemo.selectedUnderComboBalanceId ?? null,
      skipUpperCombo: Boolean(preHydratedDemo.skipUpperCombo),
      skipUnderCombo: Boolean(preHydratedDemo.skipUnderCombo),
      bookedServiceName: override.serviceName || mock.serviceName,
      todayYmd: todayVn,
    });
    const effectiveAttrs = (override.attributes || mock.attributes) as IosBookingItem['attributes'];
    const hasUnderMinkComboMock = resolvedDemoWallets.isRedeemingUnderToday;
    const upgradePrice = resolveEffectiveUpgradePrice({
      servicePrice,
      upgradePrice: rawUpgradePrice,
      serviceName: override.serviceName || mock.serviceName,
      serviceType: resolvedDemoServiceType,
      isPackageSaleOnly: isDemoPackageSaleLog,
      skipUpperCombo: Boolean(resolvedDemoWallets.skipUpperCombo),
      hasUnderMink: effectiveAttrs?.hasUnderMink,
      underMinkServiceType: effectiveAttrs?.underMinkServiceType,
      hasUnderMinkCombo: !isDemoPackageSaleLog && hasUnderMinkComboMock,
      selectedCombo,
      selectedUnderCombo,
      comboRedemption: resolvedDemoWallets.skipUpperCombo ? null : comboRedemption,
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
      serviceName: override.serviceName || mock.serviceName,
      serviceType: resolvedDemoServiceType,
      isPackageSaleOnly: isDemoPackageSaleLog,
      isComboLive: !isDemoPackageSaleLog && resolvedDemoWallets.isRedeemingUpperToday,
      hasUnderMink: effectiveAttrs?.hasUnderMink,
      underMinkServiceType: effectiveAttrs?.underMinkServiceType,
      hasUnderMinkCombo: !isDemoPackageSaleLog && hasUnderMinkComboMock,
      selectedCombo,
      selectedCombos,
      selectedUnderCombo,
      selectedUnderCombos,
      comboRedemption,
      cartProducts,
      overrideBilling: override.billing ?? mock.billing,
      assignedStaffId,
      checkInStaffId,
      checkOutStaffId,
      activeStaffId,
      isTrainingCvlOrder,
      promotionId: promoState.promotionId,
      appliedPromotion: promoState.appliedPromotion,
      servicePromotion: promoState.servicePromotion,
      comboPromotion: promoState.comboPromotion,
      underComboPromotion: promoState.underComboPromotion,
    });

    const resolvedStoreId = Number(mock.storeId) || (storeId > 0 ? storeId : 6);

    return {
      ...preHydratedDemo,
      comboLiveStatus: resolvedDemoWallets.effectiveComboLiveStatus,
      underMinkComboStatus: resolvedDemoWallets.effectiveUnderMinkComboStatus,
      comboWallets: resolvedDemoWallets.allWallets,
      selectedUpperComboBalanceId: resolvedDemoWallets.selectedUpperComboBalanceId,
      selectedUnderComboBalanceId: resolvedDemoWallets.selectedUnderComboBalanceId,
      skipUpperCombo: resolvedDemoWallets.skipUpperCombo,
      skipUnderCombo: resolvedDemoWallets.skipUnderCombo,
      customerPhone: formatPhoneNumberDots(mock.customerPhone, !canViewFullPhone),
      customerDateOfBirth: normalizeCustomerDateOfBirth((mock as unknown as IosBookingItem).customerDateOfBirth),
      customerVisits: mock.customerVisits ?? 1,
      customerNote: mock.customerNote ?? '',
      customerAvatar:
        (override.customerAvatar !== undefined
          ? override.customerAvatar
          : customerAvatarMap[String(mock.customerId)]) || mock.customerAvatar,
      storeId: resolvedStoreId,
      branchCode: resolvedStoreId === 16 ? 'EP' : 'DT',
      branchName: resolvedStoreId === 16 ? 'Estella Place' : 'Đề Thám',
      bookingDateYmd: targetDate,
      status,
      orderState: override.orderState || (mock as unknown as IosBookingItem).orderState,
      serviceName: stripNewLashLabel(override.serviceName || mock.serviceName),
      serviceType: resolvedDemoServiceType,
      isPackageSaleOnly: isDemoPackageSaleLog,
      servicePrice,
      assignedStaffId,
      assignedStaffName,
      assignedBed: override.assignedBed || mock.assignedBed,
      isUnassignedQueue,
      isNextQueueCustomer: isUnassignedQueue,
      checkInStaffId,
      checkInStaffName,
      checkInStaffTier,
      checkOutStaffId,
      checkOutStaffName,
      checkOutStaffTier,
      selectedCombo,
      selectedCombos,
      selectedUnderCombo,
      selectedUnderCombos,
      comboRedemption,
      attributes: hydrateSavedNaturalLashAttributes(
        (() => {
          const baseAttr = (override.attributes || mock.attributes) as IosBookingItem['attributes'];
          return baseAttr
            ? {
                ...baseAttr,
                material: normalizeLashMaterialLabel(baseAttr.material) || baseAttr.material,
              }
            : baseAttr;
        })(),
        customerNaturalLashMap[String(mock.customerId)]
      ),
      progress:
        status === 'INCOMING' ? undefined : ((override.progress || mock.progress) as IosBookingItem['progress']),
      survey: override.survey || mock.survey,
      upgradePrice,
      cvRotationPoints: isDemoPackageSaleLog
        ? 0
        : override.cvRotationPoints !== undefined
          ? override.cvRotationPoints
          : mock.cvRotationPoints !== undefined
            ? mock.cvRotationPoints
            : computeCanonicalCvRotationPoints({
                material: effectiveAttrs?.material,
                volume: effectiveAttrs?.volume,
                count: effectiveAttrs?.count,
                serviceType: override.serviceType || mock.serviceType,
                serviceName: override.serviceName || mock.serviceName,
                style: effectiveAttrs?.style,
                color: effectiveAttrs?.color,
                hasUnderMink: effectiveAttrs?.hasUnderMink,
                underMinkServiceType: effectiveAttrs?.underMinkServiceType,
              }).totalPoints,
      cvRotationBreakdown: override.cvRotationBreakdown || mock.cvRotationBreakdown,
      ...promoState,
      cvRewardBreakdown,
      billing,
      pendingPostCheckoutAdjustment: override.pendingPostCheckoutAdjustment || null,
      postCheckoutAdjustments: Array.isArray(override.postCheckoutAdjustments) ? override.postCheckoutAdjustments : [],
      isTrainingCvlOrder,
      trainingMentorName: matchedTrainingPair?.mentorDisplayName,
      lashHistory: mock.lashHistory ?? [],
    };
  });
}
