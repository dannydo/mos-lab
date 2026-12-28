'use client';

import { useState, useMemo, useEffect, useRef, type SetStateAction } from 'react';
import {
  type IosConsultationServiceType,
  isIosFalServiceType,
  isPackageSaleOnlyBooking,
  isRemovalOnlyBooking,
  resolveActiveBookingComboWallets,
} from '@mos-lab/shared';
import type { BookingItem } from '../../../state/mockData';
import type { InfoModalType } from '../LashConsultationInfoModal';
import {
  DEFAULT_LASH_MATERIAL_CATALOG,
  MATERIAL_MATRIX_UPDATED_EVENT,
  loadMaterialCatalog,
  resolveMaterialSpec,
  isAlwaysFullSetMaterial,
  parseDaysSinceLastVisit,
  resolveServiceSpecsFromComboOrHistory,
  COMBO_RETAIN_CYCLE_DAYS_LIMIT,
  SINGLE_RETAIN_CYCLE_DAYS_LIMIT,
  UNDER_MINK_PREP_SPEC,
  detectUnderMinkFromLastVisit,
  parseUnderMinkCountFibers,
  parseUnderMinkLengthMm,
  type LashMaterialSpec,
} from '../LashMaterialConstraintMatrix';
import type { PendingOverrideState } from './ConsultationTypes';
import {
  buildMaterialOverridePrompt,
  buildServiceTypeOverridePrompt,
  detectIsSuperAdminFromBrowser,
  parseLengthRangeList,
} from './lashDesignOverrideHelpers';

export function useLashDesignSelection(booking?: BookingItem) {
  const [materialCatalog, setMaterialCatalog] = useState<LashMaterialSpec[]>(() => loadMaterialCatalog());
  const [isConfiguratorOpen, setIsConfiguratorOpen] = useState<boolean>(false);
  const [infoModalKey, setInfoModalKey] = useState<InfoModalType>(null);
  const [showStaffRewards, setShowStaffRewards] = useState<boolean>(false);

  useEffect(() => {
    setShowStaffRewards(false);
  }, [booking?.id]);

  useEffect(() => {
    setMaterialCatalog(loadMaterialCatalog());
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('config') === '1') {
        setIsConfiguratorOpen(true);
      }
      const onMatrixUpdated = () => {
        setMaterialCatalog(loadMaterialCatalog());
      };
      window.addEventListener(MATERIAL_MATRIX_UPDATED_EVENT, onMatrixUpdated);
      return () => window.removeEventListener(MATERIAL_MATRIX_UPDATED_EVENT, onMatrixUpdated);
    }
  }, []);

  // Keep the original wallet selection available when switching back to Mới or Dặm.
  const resolvedWallets = useMemo(
    () => resolveActiveBookingComboWallets({ ...booking, serviceType: undefined }),
    [booking]
  );
  const effectiveComboLiveStatus = resolvedWallets.effectiveComboLiveStatus;
  const effectiveUnderMinkComboStatus = resolvedWallets.effectiveUnderMinkComboStatus;

  // Tự động nhận diện Gói Combo (25 ngày) vs Khách lẻ Single (21 ngày vô điều kiện)
  const isComboLive = resolvedWallets.isRedeemingUpperToday;
  const comboName = effectiveComboLiveStatus.comboName || '';
  const comboRemainingSessions = effectiveComboLiveStatus.remainingSessions ?? 0;
  const lastVisitDate = booking?.lashHistory?.[0]?.date || null;
  const daysSinceLastVisit = useMemo(() => parseDaysSinceLastVisit(lastVisitDate || undefined), [lastVisitDate]);
  const retainDaysLimit = isComboLive ? COMBO_RETAIN_CYCLE_DAYS_LIMIT : SINGLE_RETAIN_CYCLE_DAYS_LIMIT;
  const isFirstVisitWithoutHistory =
    (booking?.customerVisits ?? 1) <= 1 && (!booking?.lashHistory || booking.lashHistory.length === 0);
  const isWithin25Days =
    !isFirstVisitWithoutHistory && daysSinceLastVisit !== null && daysSinceLastVisit <= retainDaysLimit;

  const autoComboSpec = useMemo(() => {
    const sourceText = isComboLive
      ? effectiveComboLiveStatus.serviceKey || effectiveComboLiveStatus.comboName || booking?.serviceName
      : booking?.attributes?.material || booking?.lashHistory?.[0]?.serviceName || booking?.serviceName;
    return (
      resolveServiceSpecsFromComboOrHistory(sourceText || 'Flawless Mink 880', materialCatalog) || {
        materialId: 'Flawless Mink',
        materialCode: 'FLAWLESS_MINK',
        materialShortLabel: 'Flawless Mink',
        volume: '1D',
        count: '70 sợi',
      }
    );
  }, [
    isComboLive,
    effectiveComboLiveStatus.serviceKey,
    effectiveComboLiveStatus.comboName,
    booking?.serviceName,
    booking?.attributes?.material,
    booking?.lashHistory,
    materialCatalog,
  ]);

  const initialMat = useMemo(
    () => resolveMaterialSpec(autoComboSpec.materialId, materialCatalog),
    [autoComboSpec.materialId, materialCatalog]
  );

  const { comboNormalRemaining, comboRetainRemaining, hasComboNormalRemaining, hasComboRetainRemaining } =
    useMemo(() => {
      const alwaysFull = isAlwaysFullSetMaterial(initialMat.code || initialMat.id);
      let normalRem = effectiveComboLiveStatus.normalRemaining ?? 0;
      let retainRem = effectiveComboLiveStatus.retainRemaining ?? 0;
      if (isComboLive && normalRem === 0 && retainRem === 0 && comboRemainingSessions > 0) {
        if (alwaysFull) {
          normalRem = comboRemainingSessions;
          retainRem = 0;
        } else {
          normalRem = Math.max(1, Math.floor(comboRemainingSessions / 2));
          retainRem = Math.max(1, comboRemainingSessions - normalRem);
        }
      }
      return {
        comboNormalRemaining: normalRem,
        comboRetainRemaining: retainRem,
        hasComboNormalRemaining: normalRem > 0,
        hasComboRetainRemaining: alwaysFull ? normalRem > 0 : retainRem > 0,
      };
    }, [
      effectiveComboLiveStatus.normalRemaining,
      effectiveComboLiveStatus.retainRemaining,
      isComboLive,
      comboRemainingSessions,
      initialMat.code,
      initialMat.id,
    ]);

  const expectedAutoServiceType: 'Normal' | 'Retain' = useMemo(() => {
    if (isComboLive) {
      if (!hasComboRetainRemaining && hasComboNormalRemaining) {
        return 'Normal';
      }
      if (!hasComboNormalRemaining && hasComboRetainRemaining) {
        return isWithin25Days ? 'Retain' : 'Normal';
      }
      if (isWithin25Days && hasComboRetainRemaining) {
        return 'Retain';
      }
      return 'Normal';
    }
    return isWithin25Days ? 'Retain' : 'Normal';
  }, [isComboLive, hasComboRetainRemaining, hasComboNormalRemaining, isWithin25Days]);

  const [selectedMaterial, setSelectedMaterial] = useState<string>(initialMat.id);

  const currentMaterialSpec: LashMaterialSpec = useMemo(
    () =>
      materialCatalog.find((m) => m.id === selectedMaterial) || materialCatalog[0] || DEFAULT_LASH_MATERIAL_CATALOG[0],
    [selectedMaterial, materialCatalog]
  );

  const isAlwaysFullSet = useMemo(
    () => isAlwaysFullSetMaterial(currentMaterialSpec.code || selectedMaterial),
    [currentMaterialSpec.code, selectedMaterial]
  );

  const [selectedStyle, setSelectedStyle] = useState<string>(() => {
    const initStyle = booking?.attributes?.style || initialMat.defaultDesign;
    return initialMat.allowedDesigns.includes(initStyle) ? initStyle : initialMat.defaultDesign;
  });

  const [selectedCurl, setSelectedCurl] = useState<string>(() => {
    const initCurl = booking?.attributes?.curl || initialMat.defaultCurl;
    return initialMat.allowedCurls.includes(initCurl) ? initCurl : initialMat.defaultCurl;
  });

  const [selectedThickness, setSelectedThickness] = useState<string>(() => {
    const initThick = booking?.attributes?.thickness || initialMat.defaultThickness;
    return initialMat.allowedThicknesses.includes(initThick) ? initThick : initialMat.defaultThickness;
  });

  const [selectedLengths, setSelectedLengths] = useState<number[]>(() => {
    const parsed = parseLengthRangeList(booking?.attributes?.length || initialMat.defaultLength);
    return parsed.length > 0 ? parsed : [10, 11, 12];
  });

  const selectedLength = useMemo(() => {
    if (selectedLengths.length === 0) return '10 mm';
    return `${selectedLengths.join(' - ')} mm`;
  }, [selectedLengths]);

  const handleToggleLength = (sizeNum: number) => {
    setSelectedLengths((prev) => {
      if (prev.includes(sizeNum)) {
        if (prev.length > 1) {
          return prev.filter((n) => n !== sizeNum);
        }
        return prev;
      }
      if (prev.length >= 5) {
        return prev;
      }
      return [...prev, sizeNum].sort((a, b) => a - b);
    });
  };

  const [selectedColors, setSelectedColors] = useState<string[]>(() => {
    const raw = booking?.attributes?.color || 'Đen Tuyền (Jet Black)';
    const parts = raw.split(/\s*\+\s*/).filter(Boolean);
    return parts.length > 0 ? parts : [raw];
  });
  const selectedColor = useMemo(() => selectedColors.join(' + '), [selectedColors]);
  const isInitialRemoval = isRemovalOnlyBooking(booking);
  const resolvedInitialServiceType: IosConsultationServiceType =
    isIosFalServiceType(booking?.serviceType) && !isPackageSaleOnlyBooking(booking)
      ? booking.serviceType
      : isInitialRemoval
        ? 'Removal'
        : booking?.attributes?.isOverridden && (booking?.serviceType === 'Normal' || booking?.serviceType === 'Retain')
          ? booking.serviceType
          : expectedAutoServiceType;

  const [selectedVolume, setSelectedVolume] = useState<string>(autoComboSpec.volume || initialMat.defaultVolume);
  const [selectedCount, setSelectedCount] = useState<string>(autoComboSpec.count || initialMat.defaultCount);
  const [serviceType, setServiceType] = useState<IosConsultationServiceType>(resolvedInitialServiceType);

  // Trạng thái CVL Override & Cảnh báo xác nhận
  const [hasManualMaterialEdit, setHasManualMaterialEdit] = useState<boolean>(false);
  const [isOverridden, setIsOverridden] = useState<boolean>(Boolean(booking?.attributes?.isOverridden));
  const [overrideReason, setOverrideReason] = useState<string>(booking?.attributes?.overrideReason || '');
  const [pendingOverride, setPendingOverride] = useState<PendingOverrideState | null>(null);
  const [selectedOverrideReasonDraft, setSelectedOverrideReasonDraft] = useState<string>('');

  const handleSetSelectedVolumeManual = (next: SetStateAction<string>) => {
    setHasManualMaterialEdit(true);
    setSelectedVolume(next);
  };
  const handleSetSelectedCountManual = (next: SetStateAction<string>) => {
    setHasManualMaterialEdit(true);
    setSelectedCount(next);
  };

  const prevBookingIdRef = useRef<number | undefined>(booking?.id);
  const prevWalletSelectionKeyRef = useRef<string>(
    `${resolvedWallets.selectedUpperComboBalanceId ?? 'none'}:${resolvedWallets.skipUpperCombo ? 'skip' : 'use'}`
  );

  useEffect(() => {
    const currentWalletKey = `${resolvedWallets.selectedUpperComboBalanceId ?? 'none'}:${resolvedWallets.skipUpperCombo ? 'skip' : 'use'}`;
    const bookingChanged = prevBookingIdRef.current !== booking?.id;
    const walletChanged = prevWalletSelectionKeyRef.current !== currentWalletKey;

    if (bookingChanged) {
      prevBookingIdRef.current = booking?.id;
      prevWalletSelectionKeyRef.current = currentWalletKey;
      setHasManualMaterialEdit(false);
      setSelectedMaterial(initialMat.id);
      setSelectedVolume(
        initialMat.allowedVolumes.includes(autoComboSpec.volume) ? autoComboSpec.volume : initialMat.defaultVolume
      );
      setSelectedCount(
        initialMat.allowedCounts.includes(autoComboSpec.count) ? autoComboSpec.count : initialMat.defaultCount
      );
      setServiceType(resolvedInitialServiceType);
      setIsOverridden(Boolean(booking?.attributes?.isOverridden));
      setOverrideReason(booking?.attributes?.overrideReason || '');
      return;
    }

    if (walletChanged) {
      prevWalletSelectionKeyRef.current = currentWalletKey;
      setServiceType((current) => (isIosFalServiceType(current) ? current : expectedAutoServiceType));
      if (!hasManualMaterialEdit) {
        setSelectedMaterial(initialMat.id);
        setSelectedVolume(
          initialMat.allowedVolumes.includes(autoComboSpec.volume) ? autoComboSpec.volume : initialMat.defaultVolume
        );
        setSelectedCount(
          initialMat.allowedCounts.includes(autoComboSpec.count) ? autoComboSpec.count : initialMat.defaultCount
        );
      }
      return;
    }

    if (!hasManualMaterialEdit) {
      setSelectedMaterial(initialMat.id);
      setSelectedVolume(
        initialMat.allowedVolumes.includes(autoComboSpec.volume) ? autoComboSpec.volume : initialMat.defaultVolume
      );
      setSelectedCount(
        initialMat.allowedCounts.includes(autoComboSpec.count) ? autoComboSpec.count : initialMat.defaultCount
      );
      setServiceType(resolvedInitialServiceType);
      setIsOverridden(Boolean(booking?.attributes?.isOverridden));
      setOverrideReason(booking?.attributes?.overrideReason || '');
    }
  }, [
    booking?.id,
    booking?.serviceType,
    booking?.attributes?.isOverridden,
    booking?.attributes?.overrideReason,
    initialMat.id,
    autoComboSpec.volume,
    autoComboSpec.count,
    expectedAutoServiceType,
    resolvedInitialServiceType,
    resolvedWallets.selectedUpperComboBalanceId,
    resolvedWallets.skipUpperCombo,
    hasManualMaterialEdit,
  ]);

  useEffect(() => {
    if (!currentMaterialSpec.allowedDesigns.includes(selectedStyle)) {
      setSelectedStyle(currentMaterialSpec.defaultDesign || currentMaterialSpec.allowedDesigns[0] || 'Natural');
    }
    if (!currentMaterialSpec.allowedCurls.includes(selectedCurl)) {
      setSelectedCurl(currentMaterialSpec.defaultCurl || currentMaterialSpec.allowedCurls[0] || 'C');
    }
    if (!currentMaterialSpec.allowedThicknesses.includes(selectedThickness)) {
      setSelectedThickness(
        currentMaterialSpec.defaultThickness || currentMaterialSpec.allowedThicknesses[0] || '0.10 mm'
      );
    }
    if (selectedLengths.length === 0) {
      const parsed = parseLengthRangeList(currentMaterialSpec.defaultLength || '10-12 mm');
      if (parsed.length > 0) {
        setSelectedLengths(parsed);
      }
    }
    if (!currentMaterialSpec.allowedVolumes.includes(selectedVolume)) {
      setSelectedVolume(currentMaterialSpec.defaultVolume || currentMaterialSpec.allowedVolumes[0] || '1D');
    }
  }, [currentMaterialSpec]);

  const applyMaterialSelectionDirect = (mat: LashMaterialSpec) => {
    setHasManualMaterialEdit(true);
    setSelectedMaterial(mat.id);
    if (!mat.allowedDesigns.includes(selectedStyle)) {
      setSelectedStyle(mat.defaultDesign);
    }
    if (!mat.allowedCurls.includes(selectedCurl)) {
      setSelectedCurl(mat.defaultCurl);
    }
    if (!mat.allowedThicknesses.includes(selectedThickness)) {
      setSelectedThickness(mat.defaultThickness);
    }
    if (selectedLengths.length === 0) {
      const parsed = parseLengthRangeList(mat.defaultLength || '10-12 mm');
      if (parsed.length > 0) {
        setSelectedLengths(parsed);
      }
    }
    if (!mat.allowedVolumes.includes(selectedVolume)) {
      setSelectedVolume(mat.defaultVolume);
    }
    if (!mat.allowedCounts.includes(selectedCount)) {
      setSelectedCount(mat.defaultCount);
    }
  };

  const handleSelectMaterial = (mat: LashMaterialSpec) => {
    if (mat.id === selectedMaterial) return;

    if (isComboLive && mat.id !== initialMat.id) {
      const prompt = buildMaterialOverridePrompt({
        mat,
        comboName,
        comboRemainingSessions,
        initialMatShortLabel: initialMat.shortLabel,
        onConfirm: (reason: string) => {
          applyMaterialSelectionDirect(mat);
          setIsOverridden(true);
          setOverrideReason(reason);
          setPendingOverride(null);
        },
      });
      setSelectedOverrideReasonDraft(prompt.defaultReason);
      setPendingOverride(prompt);
      return;
    }

    applyMaterialSelectionDirect(mat);
  };

  const handleRequestServiceTypeChange = (targetType: IosConsultationServiceType) => {
    if (targetType === serviceType) return;

    if (targetType === 'Removal' || isIosFalServiceType(targetType)) {
      setServiceType(targetType);
      if (targetType === 'Removal') setHasUnderMink(false);
      setIsOverridden(false);
      setOverrideReason('');
      return;
    }

    // Nếu CVL bấm quay về đúng chuẩn tự động (expectedAutoServiceType) và đang đúng dòng mi gói Combo -> xóa cảnh báo override
    if (targetType === expectedAutoServiceType) {
      setServiceType(targetType);
      if (!isComboLive || selectedMaterial === initialMat.id) {
        setIsOverridden(false);
        setOverrideReason('');
      }
      return;
    }

    if (targetType === 'Normal' && isComboLive && !isAlwaysFullSet && hasComboNormalRemaining) {
      setServiceType('Normal');
      if (selectedMaterial === initialMat.id) {
        setIsOverridden(false);
        setOverrideReason('');
      }
      return;
    }

    const overridePrompt = buildServiceTypeOverridePrompt({
      targetType,
      isWithin25Days,
      daysSinceLastVisit,
      lastVisitDate,
      retainDaysLimit,
      isComboLive,
      isAlwaysFullSet,
      hasComboRetainRemaining,
      hasComboNormalRemaining,
      comboName,
      comboNormalRemaining,
      comboRetainRemaining,
      onConfirm: (reason: string) => {
        setServiceType(targetType);
        setIsOverridden(true);
        setOverrideReason(reason);
        setPendingOverride(null);
      },
    });

    if (overridePrompt) {
      setSelectedOverrideReasonDraft(overridePrompt.defaultReason);
      setPendingOverride(overridePrompt);
      return;
    }

    setServiceType(targetType);
  };

  const handleRestoreAutoRule = () => {
    setHasManualMaterialEdit(false);
    setSelectedMaterial(initialMat.id);
    setSelectedVolume(
      initialMat.allowedVolumes.includes(autoComboSpec.volume) ? autoComboSpec.volume : initialMat.defaultVolume
    );
    setSelectedCount(
      initialMat.allowedCounts.includes(autoComboSpec.count) ? autoComboSpec.count : initialMat.defaultCount
    );
    setServiceType(expectedAutoServiceType);
    setIsOverridden(false);
    setOverrideReason('');
  };

  // Option làm kèm: Mi Dưới (Under Mink)
  const hasUnderMinkCombo = resolvedWallets.isRedeemingUnderToday;
  const underComboNormalRemaining = Number(effectiveUnderMinkComboStatus?.normalRemaining ?? 0);
  const underComboRetainRemaining = Number(effectiveUnderMinkComboStatus?.retainRemaining ?? 0);

  const [hasUnderMink, setHasUnderMink] = useState<boolean>(() => {
    const s = (booking?.serviceName || '').toLowerCase();
    return (
      detectUnderMinkFromLastVisit(booking?.lashHistory, booking?.attributes?.hasUnderMink) ||
      hasUnderMinkCombo ||
      s.includes('under') ||
      s.includes('dưới')
    );
  });
  const [underMinkServiceType, setUnderMinkServiceType] = useState<'Normal' | 'Retain'>(() => {
    if (booking?.attributes?.underMinkServiceType) return booking.attributes.underMinkServiceType;
    if (hasUnderMinkCombo) {
      return isWithin25Days && underComboRetainRemaining > 0
        ? 'Retain'
        : underComboNormalRemaining > 0
          ? 'Normal'
          : 'Retain';
    }
    const hadUnderLastTime = detectUnderMinkFromLastVisit(booking?.lashHistory, booking?.attributes?.hasUnderMink);
    return hadUnderLastTime && isWithin25Days ? 'Retain' : 'Normal';
  });
  const [underMinkCurl, setUnderMinkCurl] = useState<'B' | 'C'>(
    (booking?.attributes?.underMinkCurl as 'B' | 'C') || UNDER_MINK_PREP_SPEC.defaultCurl
  );
  const [underMinkLength, setUnderMinkLength] = useState<string>(
    `${parseUnderMinkLengthMm(booking?.attributes?.underMinkLength)} mm`
  );
  const [underMinkCount, setUnderMinkCount] = useState<string>(
    `${parseUnderMinkCountFibers(booking?.attributes?.underMinkCount)} sợi`
  );

  useEffect(() => {
    const s = (booking?.serviceName || '').toLowerCase();
    const hadUnder =
      detectUnderMinkFromLastVisit(booking?.lashHistory, booking?.attributes?.hasUnderMink) ||
      hasUnderMinkCombo ||
      s.includes('under') ||
      s.includes('dưới');
    setHasUnderMink(hadUnder);
    setUnderMinkServiceType(
      booking?.attributes?.underMinkServiceType ||
        (hasUnderMinkCombo
          ? isWithin25Days && underComboRetainRemaining > 0
            ? 'Retain'
            : underComboNormalRemaining > 0
              ? 'Normal'
              : 'Retain'
          : hadUnder && isWithin25Days
            ? 'Retain'
            : 'Normal')
    );
    setUnderMinkCurl((booking?.attributes?.underMinkCurl as 'B' | 'C') || UNDER_MINK_PREP_SPEC.defaultCurl);
    setUnderMinkLength(`${parseUnderMinkLengthMm(booking?.attributes?.underMinkLength)} mm`);
    setUnderMinkCount(`${parseUnderMinkCountFibers(booking?.attributes?.underMinkCount)} sợi`);
  }, [booking?.id, isWithin25Days, hasUnderMinkCombo, underComboNormalRemaining, underComboRetainRemaining]);

  const [isCurlZoomOpen, setIsCurlZoomOpen] = useState(false);
  const [zoomCurlId, setZoomCurlId] = useState<string>('C');
  const [isCompareDesignsOpen, setIsCompareDesignsOpen] = useState<boolean>(false);
  const [zoomDesignId, setZoomDesignId] = useState<string>(selectedStyle);

  const isSuperAdmin = useMemo(() => detectIsSuperAdminFromBrowser(), []);

  return {
    resolvedWallets,
    hasManualMaterialEdit,
    setHasManualMaterialEdit,
    materialCatalog,
    setMaterialCatalog,
    isConfiguratorOpen,
    setIsConfiguratorOpen,
    infoModalKey,
    setInfoModalKey,
    showStaffRewards,
    setShowStaffRewards,
    isComboLive: !isIosFalServiceType(serviceType) && isComboLive,
    comboName,
    comboRemainingSessions,
    lastVisitDate,
    daysSinceLastVisit,
    retainDaysLimit,
    isWithin25Days,
    autoComboSpec,
    initialMat,
    comboNormalRemaining,
    comboRetainRemaining,
    hasComboNormalRemaining,
    hasComboRetainRemaining,
    expectedAutoServiceType,
    selectedMaterial,
    setSelectedMaterial,
    currentMaterialSpec,
    isAlwaysFullSet,
    selectedStyle,
    setSelectedStyle,
    selectedCurl,
    setSelectedCurl,
    selectedThickness,
    setSelectedThickness,
    selectedLengths,
    setSelectedLengths,
    selectedLength,
    handleToggleLength,
    selectedColors,
    setSelectedColors,
    selectedColor,
    selectedVolume,
    setSelectedVolume: handleSetSelectedVolumeManual,
    selectedCount,
    setSelectedCount: handleSetSelectedCountManual,
    serviceType,
    setServiceType,
    isOverridden,
    overrideReason,
    pendingOverride,
    setPendingOverride,
    selectedOverrideReasonDraft,
    setSelectedOverrideReasonDraft,
    handleSelectMaterial,
    handleRequestServiceTypeChange,
    handleRestoreAutoRule,
    hasUnderMinkCombo,
    underComboNormalRemaining,
    underComboRetainRemaining,
    hasUnderMink,
    setHasUnderMink,
    underMinkServiceType,
    setUnderMinkServiceType,
    underMinkCurl,
    setUnderMinkCurl,
    underMinkLength,
    setUnderMinkLength,
    underMinkCount,
    setUnderMinkCount,
    isCurlZoomOpen,
    setIsCurlZoomOpen,
    zoomCurlId,
    setZoomCurlId,
    isCompareDesignsOpen,
    setIsCompareDesignsOpen,
    zoomDesignId,
    setZoomDesignId,
    isSuperAdmin,
  };
}
