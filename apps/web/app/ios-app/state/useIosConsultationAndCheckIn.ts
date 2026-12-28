'use client';

import { useCallback, useRef, Dispatch, SetStateAction, MutableRefObject } from 'react';
import {
  calculateActorTipBreakdown,
  hasCompleteNaturalLashAttributes,
  isIosFalBooking,
  isIosFalServiceType,
  resolveActiveBookingComboWallets,
  resolveEffectiveServiceTotal,
  sumSelectedCombosPrice,
} from '@mos-lab/shared';
import { BookingItem } from './mockData';
import type { IosUserRole, ActiveActorProfile } from './iosActorProfile';
import { applyComboWalletPatchToBooking, resolveConsultationComboLists } from './iosComboCartHelpers';
import { saveLocalProgressSnapshot, setActiveServicingBookingId } from './offlineSync';

export interface UseIosConsultationAndCheckInParams {
  role: IosUserRole;
  actor: ActiveActorProfile;
  bookings: BookingItem[];
  setBookings: Dispatch<SetStateAction<BookingItem[]>>;
  activeBooking: BookingItem;
  activeBookingId: number;
  setActiveBookingId: Dispatch<SetStateAction<number>>;
  activeBookingIdRef: MutableRefObject<number>;
  updateActiveBooking: (updater: (prev: BookingItem) => BookingItem) => void;
  postAction: (action: string, payload?: Record<string, any>) => Promise<any>;
  setCurrentStep: Dispatch<SetStateAction<number>>;
  setBookingSegment: Dispatch<SetStateAction<'INCOMING' | 'SERVICING' | 'DONE' | 'CANCEL'>>;
  consultationReturnStep: number | null;
  setConsultationReturnStep: Dispatch<SetStateAction<number | null>>;
}

export function useIosConsultationAndCheckIn({
  role,
  actor,
  bookings,
  setBookings,
  activeBooking,
  activeBookingId,
  setActiveBookingId,
  activeBookingIdRef,
  updateActiveBooking,
  postAction,
  setCurrentStep,
  setBookingSegment,
  consultationReturnStep,
  setConsultationReturnStep,
}: UseIosConsultationAndCheckInParams) {
  const bookingsRef = useRef<BookingItem[]>(bookings);
  bookingsRef.current = bookings;

  // Cập nhật ảnh đại diện khách hàng (đồng bộ tức thì client & server)
  const handleUpdateCustomerAvatar = useCallback(
    async (avatarUrl: string, targetBookingId?: number) => {
      const targetId = targetBookingId !== undefined ? Number(targetBookingId) : activeBookingId;
      const targetBooking = bookings.find((b) => Number(b.id) === targetId);
      const customerId = targetBooking?.customerId;

      // 1. Phản hồi thị giác tức thì (0ms) trên client
      setBookings((prev) =>
        prev.map((b) => {
          if (Number(b.id) === targetId || (customerId && Number(b.customerId) === Number(customerId))) {
            return {
              ...b,
              customerAvatar: avatarUrl || undefined,
            };
          }
          return b;
        })
      );

      // 2. Gửi action đồng bộ lên server
      try {
        await postAction('UPDATE_CUSTOMER_AVATAR', {
          bookingId: targetId,
          customerId,
          customerAvatar: avatarUrl,
        });
      } catch (err) {
        console.warn('[useIosConsultationAndCheckIn] Failed to sync customer avatar:', err);
      }
    },
    [activeBookingId, bookings, postAction, setBookings]
  );

  // Step 2: Check-in action (Ai bấm Check-in nhận 10% Tip Check-in)
  const handleCheckIn = useCallback(
    (targetBookingId?: number) => {
      const targetId = targetBookingId !== undefined ? Number(targetBookingId) : activeBookingId;
      setActiveBookingId(targetId);
      activeBookingIdRef.current = targetId;

      setBookings((prev) =>
        prev.map((b) => {
          if (Number(b.id) === targetId) {
            const shouldAutoAssignToActor = role === 'CVL';
            return {
              ...b,
              status: 'CHECKED_IN',
              checkInStaffId: actor.staffId,
              checkInStaffName: actor.name,
              checkInStaffTier: actor.tier,
              checkInStaffAvatar: actor.avatar,
              assignedStaffId: b.assignedStaffId || (shouldAutoAssignToActor ? actor.staffId : 0),
              assignedStaffName:
                b.assignedStaffName && b.assignedStaffName !== 'Chờ phân công (Đầu tua)'
                  ? b.assignedStaffName
                  : shouldAutoAssignToActor
                    ? actor.name
                    : b.assignedStaffName || 'Chờ phân công (Đầu tua)',
              assignedStaffAvatar: b.assignedStaffAvatar || (shouldAutoAssignToActor ? actor.avatar : undefined),
              isUnassignedQueue: shouldAutoAssignToActor ? false : b.isUnassignedQueue,
              isNextQueueCustomer: shouldAutoAssignToActor ? false : b.isNextQueueCustomer,
              isTrainingCvlOrder:
                b.isTrainingCvlOrder ||
                (Boolean(actor.isTrainingMentee) &&
                  (b.assignedStaffId ? Number(b.assignedStaffId) === actor.staffId : shouldAutoAssignToActor)),
              progress: {
                ...(b.progress || { elapsedSeconds: 0, timerRunning: false }),
                currentStep: 3,
              },
            };
          }
          return b;
        })
      );
      setBookingSegment('SERVICING');
      void postAction('CHECK_IN', { bookingId: targetId });
      setCurrentStep(3); // Go to Consultation Matrix + Combo Selection
    },
    [
      activeBookingId,
      activeBookingIdRef,
      actor,
      postAction,
      role,
      setActiveBookingId,
      setBookingSegment,
      setBookings,
      setCurrentStep,
    ]
  );

  // Step 3: Save Consultation & Optional Combo Upsell
  const handleSaveConsultation = useCallback(
    (
      attributes: {
        style: string;
        curl: string;
        length: string;
        thickness: string;
        material?: string;
        color?: string;
        volume?: string;
        count?: string;
        hasUnderMink?: boolean;
        underMinkServiceType?: 'Normal' | 'Retain';
        underMinkCurl?: string;
        underMinkThickness?: string;
        underMinkLength?: string;
        underMinkCount?: string;
        isOverridden?: boolean;
        overrideReason?: string;
        eyeShape?: string;
        naturalLashLength?: string;
        naturalLashThickness?: string;
        naturalLashDensity?: string;
        naturalLashCount?: string;
        isNewClientDiagnosticDone?: boolean;
        lashHealth?: string;
        lashTrail?: string;
        medicalProblem?: string;
        notes?: string;
      },
      selectedCombo?: BookingItem['selectedCombo'] | null,
      skuPricing?: {
        skuName?: string;
        skuPrice?: number;
        upgradePrice?: number;
        cvPoints?: number;
        cvBreakdown?: string;
        serviceType?: string;
      } | null,
      targetBookingId?: number,
      selectedUnderCombo?: BookingItem['selectedUnderCombo'] | null,
      assignmentMode?: 'SELF_SERVICE' | 'ASSIGN_OTHER',
      selectedCombos?: BookingItem['selectedCombos'],
      selectedUnderCombos?: BookingItem['selectedUnderCombos']
    ) => {
      const targetId = targetBookingId !== undefined ? Number(targetBookingId) : activeBookingId;
      setActiveBookingId(targetId);
      activeBookingIdRef.current = targetId;

      const targetBooking = bookings.find((b) => Number(b.id) === targetId) || activeBooking;
      const targetCustomerId = Number(targetBooking?.customerId || 0);
      const mergedAttributes = {
        ...(targetBooking?.attributes || {}),
        ...attributes,
        isNewClientDiagnosticDone: true,
      };
      const hasFull7 = hasCompleteNaturalLashAttributes(mergedAttributes);
      const isSelfAssignedCv =
        role === 'CVL' ||
        (role === 'CVLL' &&
          (assignmentMode
            ? assignmentMode === 'SELF_SERVICE'
            : !targetBooking.assignedStaffId || targetBooking.assignedStaffId === actor.staffId));

      if (isSelfAssignedCv) {
        setActiveServicingBookingId(targetId);
        saveLocalProgressSnapshot(targetId, {
          currentStep: 6,
          status: 'SERVICING',
          bookingId: targetId,
        });
      }

      setBookings((prev) =>
        prev.map((b) => {
          if (Number(b.id) !== targetId) {
            if (
              hasFull7 &&
              targetCustomerId > 0 &&
              Number(b.customerId) === targetCustomerId &&
              !hasCompleteNaturalLashAttributes(b.attributes)
            ) {
              return {
                ...b,
                attributes: {
                  ...(b.attributes || { style: 'Natural', curl: 'C', length: '10-12 mm', thickness: '0.07 mm' }),
                  naturalLashLength: mergedAttributes.naturalLashLength,
                  naturalLashThickness: mergedAttributes.naturalLashThickness,
                  naturalLashCount: mergedAttributes.naturalLashCount,
                  naturalLashDensity: mergedAttributes.naturalLashDensity,
                  lashTrail: mergedAttributes.lashTrail,
                  eyeShape: mergedAttributes.eyeShape,
                  lashHealth: mergedAttributes.lashHealth,
                  medicalProblem: mergedAttributes.medicalProblem,
                  isNewClientDiagnosticDone: true,
                },
              };
            }
            return b;
          }
          const { nextCombos, nextUnderCombos, nextCombo, nextUnderCombo } = resolveConsultationComboLists({
            selectedCombo,
            selectedCombos,
            selectedUnderCombo,
            selectedUnderCombos,
            fallbackSource: b,
          });
          const nextServiceName =
            skuPricing?.skuName ||
            (b.serviceName && !b.serviceName.toLowerCase().includes('any') ? b.serviceName : 'HyperLight 550');
          const nextServicePrice = skuPricing?.skuPrice ?? b.servicePrice;
          const serviceType = skuPricing?.serviceType || b.serviceType || 'Normal';
          const isPackageSaleOnly = isIosFalServiceType(skuPricing?.serviceType) ? false : b.isPackageSaleOnly;
          const nextUpgradePrice = skuPricing?.upgradePrice ?? b.upgradePrice ?? 0;
          const originalBookedServiceName =
            b.originalBookedServiceName && !b.originalBookedServiceName.toLowerCase().includes('any')
              ? b.originalBookedServiceName
              : nextServiceName;
          const originalBookedServicePrice = b.originalBookedServicePrice || b.servicePrice;

          const resolvedWallets = resolveActiveBookingComboWallets({
            serviceType,
            isPackageSaleOnly,
            comboWallets: b.comboWallets,
            comboLiveStatus: b.comboLiveStatus,
            underMinkComboStatus: b.underMinkComboStatus,
            selectedUpperComboBalanceId: b.selectedUpperComboBalanceId ?? null,
            selectedUnderComboBalanceId: b.selectedUnderComboBalanceId ?? null,
            skipUpperCombo: Boolean(b.skipUpperCombo),
            skipUnderCombo: Boolean(b.skipUnderCombo),
            bookedServiceName: nextServiceName,
          });
          const isClientComboLive = resolvedWallets.isRedeemingUpperToday;
          const comboRedemption =
            resolvedWallets.skipUpperCombo || isIosFalBooking({ serviceType, isPackageSaleOnly })
              ? null
              : b.comboRedemption;
          const hasUnderMinkComboActive = resolvedWallets.isRedeemingUnderToday;
          const comboPrice = sumSelectedCombosPrice(nextCombos) + sumSelectedCombosPrice(nextUnderCombos);
          const effectiveServiceTotal = resolveEffectiveServiceTotal({
            servicePrice: nextServicePrice,
            upgradePrice: nextUpgradePrice,
            serviceName: nextServiceName,
            serviceType,
            isPackageSaleOnly,
            isComboLive: isClientComboLive,
            hasUnderMink: attributes.hasUnderMink,
            underMinkServiceType: attributes.underMinkServiceType,
            hasUnderMinkCombo: hasUnderMinkComboActive,
            selectedCombo: nextCombo,
            selectedUnderCombo: nextUnderCombo,
            comboRedemption,
          });
          const productTotal = (b.cartProducts || []).reduce((s, p) => s + p.price * p.quantity, 0);
          const subtotal = effectiveServiceTotal + comboPrice + productTotal;
          const promotionDiscountAmount = b.billing?.promotionDiscountAmount ?? 0;
          const subtotalAfterDiscount = Math.max(0, subtotal - promotionDiscountAmount);
          const vatRate = 0.08;
          const vatAmount = Math.round(subtotalAfterDiscount * vatRate);
          const tipAmount = b.billing?.tipAmount ?? 0;
          const diamondDiscountAmount = b.billing?.diamondDiscountAmount ?? 0;
          const grandTotal = Math.max(0, subtotalAfterDiscount + vatAmount + tipAmount - diamondDiscountAmount);

          const nextAssignedStaffId = isSelfAssignedCv
            ? b.assignedStaffId || actor.staffId
            : b.assignedStaffId && b.assignedStaffId !== actor.staffId
              ? b.assignedStaffId
              : 0;
          const nextAssignedStaffName = isSelfAssignedCv
            ? b.assignedStaffName && b.assignedStaffName !== 'Chờ phân công (Đầu tua)'
              ? b.assignedStaffName
              : actor.name
            : b.assignedStaffName && b.assignedStaffName !== actor.name
              ? b.assignedStaffName
              : 'Chờ phân công (Đầu tua)';

          const nextIsTrainingCvlOrder =
            Boolean(b.isTrainingCvlOrder) ||
            (Boolean(actor.isTrainingMentee) && nextAssignedStaffId > 0 && nextAssignedStaffId === actor.staffId);
          const tipBreakdown = calculateActorTipBreakdown(
            {
              ...b,
              assignedStaffId: nextAssignedStaffId,
              checkInStaffId: b.checkInStaffId || actor.staffId,
              isTrainingCvlOrder: nextIsTrainingCvlOrder,
            },
            actor,
            tipAmount
          );

          return {
            ...b,
            attributes: mergedAttributes,
            serviceType,
            isPackageSaleOnly,
            comboRedemption,
            serviceName: nextServiceName,
            servicePrice: nextServicePrice,
            originalBookedServiceName,
            originalBookedServicePrice,
            upgradePrice: nextUpgradePrice,
            cvRotationPoints: skuPricing?.cvPoints ?? b.cvRotationPoints,
            cvRotationBreakdown: skuPricing?.cvBreakdown ?? b.cvRotationBreakdown,
            selectedCombo: nextCombo,
            selectedCombos: nextCombos,
            selectedUnderCombo: nextUnderCombo,
            selectedUnderCombos: nextUnderCombos,
            _localComboUpdatedAt: Date.now(),
            checkInStaffId: b.checkInStaffId || actor.staffId,
            checkInStaffName: b.checkInStaffName || actor.name,
            checkInStaffTier: b.checkInStaffTier || actor.tier,
            checkInStaffAvatar: b.checkInStaffAvatar || actor.avatar,
            assignedStaffId: nextAssignedStaffId,
            assignedStaffName: nextAssignedStaffName,
            assignedStaffAvatar: isSelfAssignedCv ? b.assignedStaffAvatar || actor.avatar : b.assignedStaffAvatar,
            isUnassignedQueue: !isSelfAssignedCv && nextAssignedStaffId === 0,
            isNextQueueCustomer: !isSelfAssignedCv && nextAssignedStaffId === 0,
            isTrainingCvlOrder: nextIsTrainingCvlOrder,
            status: isSelfAssignedCv ? 'SERVICING' : 'CHECKED_IN',
            billing: {
              ...(b.billing || {}),
              subtotal,
              vatRate,
              vatAmount,
              serviceTotal: effectiveServiceTotal,
              comboTotal: comboPrice,
              productTotal,
              paymentMethod: b.billing?.paymentMethod || 'VIETQR',
              tipAmount,
              tipCvShare: tipBreakdown.techShareAmount,
              tipCheckInShare: tipBreakdown.checkInShareAmount,
              tipCheckOutShare: tipBreakdown.checkOutShareAmount,
              tipCcShare: tipBreakdown.checkInShareAmount + tipBreakdown.checkOutShareAmount,
              grandTotal,
            },
          };
        })
      );

      const saveComboLists = resolveConsultationComboLists({
        selectedCombo,
        selectedCombos,
        selectedUnderCombo,
        selectedUnderCombos,
        fallbackSource: targetBooking,
      });
      void postAction('SAVE_CONSULTATION', {
        bookingId: targetId,
        customerId: targetCustomerId || undefined,
        customerVisits: targetBooking?.customerVisits,
        attributes: mergedAttributes,
        selectedCombo: saveComboLists.nextCombo,
        selectedCombos: saveComboLists.nextCombos,
        selectedUnderCombo: saveComboLists.nextUnderCombo,
        selectedUnderCombos: saveComboLists.nextUnderCombos,
        selectedUpperComboBalanceId: targetBooking?.selectedUpperComboBalanceId ?? null,
        selectedUnderComboBalanceId: targetBooking?.selectedUnderComboBalanceId ?? null,
        skipUpperCombo: Boolean(targetBooking?.skipUpperCombo),
        skipUnderCombo: Boolean(targetBooking?.skipUnderCombo),
        skuPricing,
        assignmentMode: isSelfAssignedCv ? 'SELF_SERVICE' : 'ASSIGN_OTHER',
        nextStatus: isSelfAssignedCv ? 'SERVICING' : 'CHECKED_IN',
      });

      if (consultationReturnStep) {
        const nextStep = consultationReturnStep;
        setConsultationReturnStep(null);
        setCurrentStep(nextStep);
        return;
      }

      if (isSelfAssignedCv) {
        // CVL hoặc CVLL tự nhận làm mi -> vào thẳng màn hình Nhận ca / Chụp ảnh tiến trình mi, không cần qua CC chia ca
        setBookingSegment('SERVICING');
        setCurrentStep(6);
      } else {
        // CVLL tư vấn chéo hộ Chuyên Viên khác hoặc CC -> sang bước xác nhận Chuyên Viên làm mi (Step 4)
        setCurrentStep(4);
      }
    },
    [
      activeBooking,
      activeBookingId,
      activeBookingIdRef,
      actor,
      bookings,
      consultationReturnStep,
      postAction,
      role,
      setActiveBookingId,
      setBookingSegment,
      setBookings,
      setConsultationReturnStep,
      setCurrentStep,
    ]
  );

  // Tự động lưu bản nháp tư vấn mỗi khi thao tác (không nhảy step)
  const handleAutoSaveConsultationDraft = useCallback(
    async (
      attributes: Record<string, any>,
      selectedCombo?: BookingItem['selectedCombo'] | null,
      skuPricing?: Record<string, any> | null,
      targetBookingId?: number,
      selectedUnderCombo?: BookingItem['selectedUnderCombo'] | null,
      notes?: string,
      selectedCombos?: BookingItem['selectedCombos'],
      selectedUnderCombos?: BookingItem['selectedUnderCombos']
    ) => {
      const targetId = targetBookingId !== undefined ? Number(targetBookingId) : activeBookingIdRef.current;
      const targetBooking = bookingsRef.current.find((b) => Number(b.id) === targetId);

      // 1. Cập nhật state bookings tức thì trên client (chỉ lưu nháp thuộc tính & combo, không ghi đè tên dịch vụ gốc đặt lịch)
      setBookings((prev) =>
        prev.map((b) => {
          if (Number(b.id) === targetId) {
            const draftLists = resolveConsultationComboLists({
              selectedCombo,
              selectedCombos,
              selectedUnderCombo,
              selectedUnderCombos,
              fallbackSource: b,
            });
            return {
              ...b,
              ...(skuPricing?.serviceType && (isIosFalServiceType(skuPricing.serviceType) || isIosFalBooking(b))
                ? {
                    originalBookedServicePrice: b.originalBookedServicePrice ?? b.servicePrice,
                    originalBookedServiceName: b.originalBookedServiceName || b.serviceName,
                    serviceType: skuPricing.serviceType,
                    isPackageSaleOnly: false,
                    serviceName: skuPricing.skuName ?? b.serviceName,
                    servicePrice: skuPricing.skuPrice ?? b.servicePrice,
                    upgradePrice: skuPricing.upgradePrice ?? 0,
                    cvRotationPoints: skuPricing.cvPoints,
                    cvRotationBreakdown: skuPricing.cvBreakdown,
                    comboRedemption: null,
                  }
                : {}),
              attributes: { ...(b.attributes || {}), ...attributes } as BookingItem['attributes'],
              customerNote: notes !== undefined ? notes : b.customerNote,
              selectedCombo: draftLists.nextCombo,
              selectedCombos: draftLists.nextCombos,
              selectedUnderCombo: draftLists.nextUnderCombo,
              selectedUnderCombos: draftLists.nextUnderCombos,
              _localComboUpdatedAt: Date.now(),
            };
          }
          return b;
        })
      );

      // 2. Gửi action draft lên server
      try {
        await postAction('SAVE_CONSULTATION_DRAFT', {
          bookingId: targetId,
          customerId: targetBooking?.customerId,
          attributes,
          notes,
          selectedCombo,
          selectedCombos,
          selectedUnderCombo,
          selectedUnderCombos,
          selectedUpperComboBalanceId: targetBooking?.selectedUpperComboBalanceId ?? null,
          selectedUnderComboBalanceId: targetBooking?.selectedUnderComboBalanceId ?? null,
          skipUpperCombo: Boolean(targetBooking?.skipUpperCombo),
          skipUnderCombo: Boolean(targetBooking?.skipUnderCombo),
          skuPricing,
        });
      } catch (err) {
        console.warn('[useIosConsultationAndCheckIn] Failed to autosave consultation draft:', err);
      }
    },
    [activeBookingIdRef, postAction, setBookings]
  );

  const handleSelectComboWallet = useCallback(
    (params: {
      targetBookingId?: number;
      selectedUpperComboBalanceId?: number | null;
      selectedUnderComboBalanceId?: number | null;
      skipUpperCombo?: boolean;
      skipUnderCombo?: boolean;
      comboRedemption?: BookingItem['comboRedemption'] | null;
      serviceName?: string;
      servicePrice?: number;
      serviceType?: 'Normal' | 'Retain';
      upgradePrice?: number;
    }) => {
      const targetId =
        params.targetBookingId !== undefined ? Number(params.targetBookingId) : activeBookingIdRef.current;
      const targetBooking = bookingsRef.current.find((b) => Number(b.id) === targetId);

      setBookings((prev) =>
        prev.map((b) => (Number(b.id) === targetId ? applyComboWalletPatchToBooking(b, params) : b))
      );

      void postAction('SELECT_COMBO_WALLET', {
        bookingId: targetId,
        customerId: targetBooking?.customerId,
        ...(params.selectedUpperComboBalanceId !== undefined
          ? { selectedUpperComboBalanceId: params.selectedUpperComboBalanceId }
          : {}),
        ...(params.selectedUnderComboBalanceId !== undefined
          ? { selectedUnderComboBalanceId: params.selectedUnderComboBalanceId }
          : {}),
        ...(params.skipUpperCombo !== undefined ? { skipUpperCombo: Boolean(params.skipUpperCombo) } : {}),
        ...(params.skipUnderCombo !== undefined ? { skipUnderCombo: Boolean(params.skipUnderCombo) } : {}),
        ...(params.skipUpperCombo
          ? { comboRedemption: null }
          : params.comboRedemption !== undefined
            ? { comboRedemption: params.comboRedemption }
            : {}),
        ...(params.serviceName !== undefined ? { serviceName: params.serviceName } : {}),
        ...(params.servicePrice !== undefined ? { servicePrice: params.servicePrice } : {}),
        ...(params.serviceType !== undefined ? { serviceType: params.serviceType } : {}),
        ...(params.upgradePrice !== undefined ? { upgradePrice: params.upgradePrice } : {}),
      });
    },
    [activeBookingIdRef, postAction, setBookings]
  );

  // Step 4: Assign Staff & Bed
  const handleAssignStaff = useCallback(
    (staffId: number, staffName: string, bed: string) => {
      updateActiveBooking((prev) => ({
        ...prev,
        assignedStaffId: staffId,
        assignedStaffName: staffName,
        assignedBed: bed,
        status: 'SERVICING',
      }));
      void postAction('ASSIGN_STAFF', {
        assignedStaffId: staffId,
        assignedStaffName: staffName,
        assignedBed: bed,
      });
      setBookingSegment('SERVICING');
      setCurrentStep(5);
    },
    [postAction, setBookingSegment, setCurrentStep, updateActiveBooking]
  );

  // Step 5 -> Step 6: Handover to CV
  const handleTransferToCv = useCallback(() => {
    setCurrentStep(6);
  }, [setCurrentStep]);

  return {
    handleUpdateCustomerAvatar,
    handleCheckIn,
    handleSaveConsultation,
    handleAutoSaveConsultationDraft,
    handleSelectComboWallet,
    handleAssignStaff,
    handleTransferToCv,
  };
}
