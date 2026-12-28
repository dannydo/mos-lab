import {
  isIosFalBooking,
  isPackageSaleOnlyBooking,
  type ComboTodayUsageMode,
  type CvToCvPlusRequirements,
  type ExistingComboSnapshotForExpiry,
  type IosSelectedCombo,
  type IosSelectedUnderCombo,
  type MatchedComboPackageOption,
  type WelcomeComboEligibilityResult,
  type WingsComboCategoryId,
} from '@mos-lab/shared';
import type { BookingItem } from './mockData';
import {
  buildSelectedCombosFromCart,
  resolveCheckoutServiceFallbackPrice,
  type ComboCartEntry,
} from './iosComboCartHelpers';
import { getWingsMenuDetail } from '../components/screens/LashMaterialConstraintMatrix';
import { buildSelectedComboObjectsFromPackages } from '../components/screens/consultation/comboExpiryConsultHelpers';

export interface CheckoutComboCommitPayload {
  selectedCombo: BookingItem['selectedCombo'];
  selectedCombos?: BookingItem['selectedCombos'];
  selectedUnderCombo: BookingItem['selectedUnderCombo'];
  selectedUnderCombos?: BookingItem['selectedUnderCombos'];
  comboRedemption?: BookingItem['comboRedemption'];
}

export interface UseCheckoutComboSelectionParams {
  booking?: BookingItem;
  serviceName: string;
  servicePrice: number;
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  onUpdateCombos?: (payload: CheckoutComboCommitPayload) => void;
}

export interface CheckoutComboSelectionController {
  selectedCombo: BookingItem['selectedCombo'];
  selectedCombos: IosSelectedCombo[];
  selectedUnderCombo: BookingItem['selectedUnderCombo'];
  selectedUnderCombos: IosSelectedUnderCombo[];
  upperComboCart: ComboCartEntry[];
  underComboCart: ComboCartEntry[];
  comboRedemption: BookingItem['comboRedemption'];
  comboModalTarget: 'upper' | 'under' | null;
  openUpperComboModal: () => void;
  openUnderComboModal: () => void;
  closeComboModal: () => void;
  autoMatched: { categoryId: WingsComboCategoryId; volume: number | 'under' };
  welcomeEligibility: WelcomeComboEligibilityResult;
  existingUpperExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  existingUnderExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  upperTodayUsageMode: ComboTodayUsageMode;
  underTodayUsageMode: ComboTodayUsageMode;
  todayServiceType: 'Normal' | 'Retain';
  underServiceType: 'Normal' | 'Retain';
  hydratedSelectedUpperPkg: MatchedComboPackageOption | null;
  hydratedSelectedUnderPkg: MatchedComboPackageOption | null;
  isExistingUpperComboLive: boolean;
  todaySingleUpperPrice: number;
  handleApplyPackages: (payload: {
    upperPkg: MatchedComboPackageOption | null;
    underPkg: MatchedComboPackageOption | null;
  }) => void;
  handleSelectSinglePackage: (pkg: MatchedComboPackageOption) => void;
  handleChangeUpperUsageMode: (mode: ComboTodayUsageMode) => void;
  handleChangeUnderUsageMode: (mode: ComboTodayUsageMode) => void;
  handleRemoveUpperCombo: () => void;
  handleRemoveUnderCombo: () => void;
  handleApplyComboCarts: (payload: { upperCart: ComboCartEntry[]; underCart: ComboCartEntry[] }) => void;
  handleChangeComboQuantity: (pkgId: string, nextQty: number, isUnder?: boolean) => void;
  handleRemoveComboItem: (pkgId: string, isUnder?: boolean) => void;
}

export function resolveCheckoutBaseServicePrice(booking?: BookingItem | null, resolvedServiceName?: string): number {
  if (isPackageSaleOnlyBooking(booking)) return 0;
  if (isIosFalBooking(booking)) return booking?.servicePrice ?? 0;
  const serviceName = resolvedServiceName || booking?.serviceName || '';
  const menuDetail = getWingsMenuDetail(
    booking?.attributes?.material || serviceName || '',
    booking?.attributes?.count || '',
    booking?.attributes?.volume || ''
  );
  return resolveCheckoutServiceFallbackPrice(booking, menuDetail, serviceName);
}

export function buildCheckoutCartCommitPayload(params: {
  upperCart: ComboCartEntry[];
  underCart: ComboCartEntry[];
  nextUpperMode: ComboTodayUsageMode;
  nextUnderMode: ComboTodayUsageMode;
  todaySingleUpperPrice: number;
  todaySingleUnderPrice: number;
  servicePrice: number;
  todayServiceType: 'Normal' | 'Retain';
  underServiceType: 'Normal' | 'Retain';
  isLogSale: boolean;
  existingUpperExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  existingUnderExpirySnapshot: ExistingComboSnapshotForExpiry | null;
  booking?: BookingItem;
  effectiveBookingForCombos?: BookingItem;
  autoMatchedCategoryId: WingsComboCategoryId;
  autoMatchedVolume: number | 'under';
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  localComboRedemption: BookingItem['comboRedemption'];
}): CheckoutComboCommitPayload {
  const {
    upperCart,
    underCart,
    nextUpperMode,
    nextUnderMode,
    todaySingleUpperPrice,
    todaySingleUnderPrice,
    servicePrice,
    todayServiceType,
    underServiceType,
    isLogSale,
    existingUpperExpirySnapshot,
    existingUnderExpirySnapshot,
    booking,
    effectiveBookingForCombos,
    autoMatchedCategoryId,
    autoMatchedVolume,
    cvPlusRules,
    localComboRedemption,
  } = params;

  const built = buildSelectedCombosFromCart({
    upperCart,
    underCart,
    todaySingleUpperPrice: todaySingleUpperPrice || servicePrice,
    todaySingleUnderPrice,
    primaryUpperUsageMode: nextUpperMode,
    primaryUnderUsageMode: nextUnderMode,
    todayServiceType,
    underServiceType,
    isPackageSaleOnly: isLogSale,
    existingPrimaryUpperWallet: existingUpperExpirySnapshot,
    existingPrimaryUnderWallet: existingUnderExpirySnapshot,
    allCustomerWallets: booking?.comboWallets || [],
    cvPlusRules,
  });
  const fallbackSingle = buildSelectedComboObjectsFromPackages({
    upperPkg: upperCart[0]?.pkg ?? null,
    underPkg: underCart[0]?.pkg ?? null,
    upperTodayUsageMode: nextUpperMode,
    underTodayUsageMode: nextUnderMode,
    booking: effectiveBookingForCombos,
    upperServicePrice: todaySingleUpperPrice || servicePrice,
    underServicePrice: todaySingleUnderPrice,
    autoMatchedCategoryId,
    autoMatchedVolume,
    cvPlusRules,
  });

  return {
    selectedCombo: built.selectedCombo ?? fallbackSingle.selectedCombo,
    selectedCombos: built.selectedCombos,
    selectedUnderCombo: built.selectedUnderCombo ?? fallbackSingle.selectedUnderCombo,
    selectedUnderCombos: built.selectedUnderCombos,
    comboRedemption:
      nextUpperMode === 'USE_OLD_COMBO' ? (fallbackSingle.comboRedemption ?? localComboRedemption) : null,
  };
}

export function buildRemovedUpperComboPayload(params: {
  isExistingUpperComboLive: boolean;
  hydratedSelectedUnderPkg: MatchedComboPackageOption | null;
  underTodayUsageMode: ComboTodayUsageMode;
  effectiveBookingForCombos?: BookingItem;
  todaySingleUpperPrice: number;
  servicePrice: number;
  todaySingleUnderPrice: number;
  autoMatchedCategoryId: WingsComboCategoryId;
  autoMatchedVolume: number | 'under';
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  localSelectedUnderCombo: BookingItem['selectedUnderCombo'];
}): CheckoutComboCommitPayload {
  const {
    isExistingUpperComboLive,
    hydratedSelectedUnderPkg,
    underTodayUsageMode,
    effectiveBookingForCombos,
    todaySingleUpperPrice,
    servicePrice,
    todaySingleUnderPrice,
    autoMatchedCategoryId,
    autoMatchedVolume,
    cvPlusRules,
    localSelectedUnderCombo,
  } = params;
  const fallbackMode: ComboTodayUsageMode = isExistingUpperComboLive ? 'USE_OLD_COMBO' : 'RETAIL_OR_VOUCHER';
  if (hydratedSelectedUnderPkg || isExistingUpperComboLive) {
    return buildSelectedComboObjectsFromPackages({
      upperPkg: null,
      underPkg: hydratedSelectedUnderPkg,
      upperTodayUsageMode: fallbackMode,
      underTodayUsageMode,
      booking: effectiveBookingForCombos,
      upperServicePrice: todaySingleUpperPrice || servicePrice,
      underServicePrice: todaySingleUnderPrice,
      autoMatchedCategoryId,
      autoMatchedVolume,
      cvPlusRules,
    });
  }
  return {
    selectedCombo: null,
    selectedUnderCombo: localSelectedUnderCombo,
    comboRedemption: null,
  };
}

export function buildRemovedUnderComboPayload(params: {
  isExistingUpperComboLive: boolean;
  hydratedSelectedUpperPkg: MatchedComboPackageOption | null;
  upperTodayUsageMode: ComboTodayUsageMode;
  effectiveBookingForCombos?: BookingItem;
  todaySingleUpperPrice: number;
  servicePrice: number;
  todaySingleUnderPrice: number;
  autoMatchedCategoryId: WingsComboCategoryId;
  autoMatchedVolume: number | 'under';
  cvPlusRules?: Partial<CvToCvPlusRequirements>;
  localSelectedCombo: BookingItem['selectedCombo'];
  localComboRedemption: BookingItem['comboRedemption'];
}): CheckoutComboCommitPayload {
  const {
    isExistingUpperComboLive,
    hydratedSelectedUpperPkg,
    upperTodayUsageMode,
    effectiveBookingForCombos,
    todaySingleUpperPrice,
    servicePrice,
    todaySingleUnderPrice,
    autoMatchedCategoryId,
    autoMatchedVolume,
    cvPlusRules,
    localSelectedCombo,
    localComboRedemption,
  } = params;
  if (hydratedSelectedUpperPkg || isExistingUpperComboLive) {
    return buildSelectedComboObjectsFromPackages({
      upperPkg: hydratedSelectedUpperPkg,
      underPkg: null,
      upperTodayUsageMode,
      underTodayUsageMode: 'RETAIL_OR_VOUCHER',
      booking: effectiveBookingForCombos,
      upperServicePrice: todaySingleUpperPrice || servicePrice,
      underServicePrice: todaySingleUnderPrice,
      autoMatchedCategoryId,
      autoMatchedVolume,
      cvPlusRules,
    });
  }
  return {
    selectedCombo: localSelectedCombo,
    selectedUnderCombo: null,
    comboRedemption: localComboRedemption,
  };
}
