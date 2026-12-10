'use client';

import React from 'react';
import type {
  ComboTodayUsageMode,
  IosCustomerComboWalletItem,
  IosScannedProductCatalogMatch,
  MatchedComboPackageOption,
  ResolveActiveBookingComboWalletsResult,
  WingsComboCategoryId,
} from '@mos-lab/shared';
import { BookingItem } from '../../../state/mockData';
import type { ComboCartEntry } from '../../../state/iosComboCartHelpers';
import { ComboCatalogConsultModal } from '../ComboCatalogConsultModal';
import { ComboWalletDetailModal } from '../../ui-kit/ComboWalletDetailModal';
import { ProductQrScannerModal } from '../../modals/ProductQrScannerModal';
import { UpsellModals } from './UpsellModals';

export interface UpsellOverlaysProps {
  isDark: boolean;
  booking?: BookingItem;
  customerName: string;
  isAdmin: boolean;
  isSimulationMode?: boolean;
  onRefreshDb?: () => Promise<any> | void;
  isConsultModalOpen: boolean;
  onCloseConsultModal: () => void;
  activeCategoryId: WingsComboCategoryId;
  activeVolume: number | 'under';
  welcomeEligibility: any;
  selectedNewComboPkg: MatchedComboPackageOption | null;
  selectedUnderComboPkg: MatchedComboPackageOption | null;
  upperComboCart?: ComboCartEntry[];
  underComboCart?: ComboCartEntry[];
  onApplyComboCarts?: (payload: { upperCart: ComboCartEntry[]; underCart: ComboCartEntry[] }) => void;
  todaySingleServicePrice: number;
  existingUpperExpirySnapshot: any;
  existingUnderExpirySnapshot: any;
  upperTodayUsageMode: ComboTodayUsageMode;
  underTodayUsageMode: ComboTodayUsageMode;
  todayServiceType: 'Normal' | 'Retain';
  underServiceType: 'Normal' | 'Retain';
  onSelectComboPackage: (pkg: MatchedComboPackageOption) => void;
  onApplyComboPackages: (selection: {
    upperPkg: MatchedComboPackageOption | null;
    underPkg: MatchedComboPackageOption | null;
  }) => void;
  isSerumInfoModalOpen: boolean;
  onCloseSerumInfoModal: () => void;
  selectedSerumTierId: string;
  yeppeumCount: number;
  onSelectSerumTier: (tierId: string) => void;
  isLockedWelcomeModalOpen: boolean;
  onCloseLockedWelcomeModal: () => void;
  isQrScannerOpen: boolean;
  onCloseQrScanner: () => void;
  localCartProducts: NonNullable<BookingItem['cartProducts']>;
  onScannedProduct: (scanned: IosScannedProductCatalogMatch) => void;
  onRemoveScannedUnit: (productIndex: number, inventoryWarehouseItemId?: number) => void;
  isWalletModalOpen: boolean;
  onCloseWalletModal: () => void;
  resolvedWallets?: ResolveActiveBookingComboWalletsResult;
  onSelectWalletFromModal?: (wallet: IosCustomerComboWalletItem) => void;
}

export function UpsellOverlays({
  isDark,
  booking,
  customerName,
  isAdmin,
  isSimulationMode = false,
  onRefreshDb,
  isConsultModalOpen,
  onCloseConsultModal,
  activeCategoryId,
  activeVolume,
  welcomeEligibility,
  selectedNewComboPkg,
  selectedUnderComboPkg,
  upperComboCart,
  underComboCart,
  onApplyComboCarts,
  todaySingleServicePrice,
  existingUpperExpirySnapshot,
  existingUnderExpirySnapshot,
  upperTodayUsageMode,
  underTodayUsageMode,
  todayServiceType,
  underServiceType,
  onSelectComboPackage,
  onApplyComboPackages,
  isSerumInfoModalOpen,
  onCloseSerumInfoModal,
  selectedSerumTierId,
  yeppeumCount,
  onSelectSerumTier,
  isLockedWelcomeModalOpen,
  onCloseLockedWelcomeModal,
  isQrScannerOpen,
  onCloseQrScanner,
  localCartProducts,
  onScannedProduct,
  onRemoveScannedUnit,
  isWalletModalOpen,
  onCloseWalletModal,
  resolvedWallets,
  onSelectWalletFromModal,
}: UpsellOverlaysProps) {
  return (
    <>
      {isConsultModalOpen && (
        <ComboCatalogConsultModal
          open={isConsultModalOpen}
          onClose={onCloseConsultModal}
          initialCategoryId={activeCategoryId}
          initialVolume={activeVolume}
          welcomeEligibility={welcomeEligibility}
          selectedPackageId={selectedNewComboPkg?.id || null}
          todaySingleServicePrice={todaySingleServicePrice}
          existingUpperExpirySnapshot={existingUpperExpirySnapshot}
          existingUnderExpirySnapshot={existingUnderExpirySnapshot}
          upperTodayUsageMode={upperTodayUsageMode}
          underTodayUsageMode={underTodayUsageMode}
          todayServiceType={todayServiceType}
          underServiceType={underServiceType}
          initialSelectedUpperPkg={selectedNewComboPkg}
          initialSelectedUnderPkg={selectedUnderComboPkg}
          initialUpperComboCart={upperComboCart}
          initialUnderComboCart={underComboCart}
          multiSelectMode
          onSelectPackage={onSelectComboPackage}
          onApplyPackages={onApplyComboPackages}
          onApplyComboCarts={onApplyComboCarts}
        />
      )}

      <UpsellModals
        isDark={isDark}
        booking={booking}
        customerName={customerName}
        isSerumInfoModalOpen={isSerumInfoModalOpen}
        onCloseSerumInfoModal={onCloseSerumInfoModal}
        selectedSerumTierId={selectedSerumTierId}
        yeppeumCount={yeppeumCount}
        onSelectSerumTier={onSelectSerumTier}
        isLockedWelcomeModalOpen={isLockedWelcomeModalOpen}
        onCloseLockedWelcomeModal={onCloseLockedWelcomeModal}
      />

      {isQrScannerOpen && (
        <ProductQrScannerModal
          open={isQrScannerOpen}
          isDark={isDark}
          bookingId={Number(booking?.id || 0)}
          cartProducts={localCartProducts}
          onScannedProduct={onScannedProduct}
          onRemoveUnit={onRemoveScannedUnit}
          onClose={onCloseQrScanner}
        />
      )}

      {isWalletModalOpen && (
        <ComboWalletDetailModal
          booking={booking || null}
          isOpen={isWalletModalOpen}
          onClose={onCloseWalletModal}
          isAdmin={isAdmin}
          isSimulationMode={isSimulationMode}
          theme={isDark ? 'dark' : 'light'}
          onUpdated={onRefreshDb}
          selectedUpperBalanceId={resolvedWallets?.selectedUpperComboBalanceId}
          selectedUnderBalanceId={resolvedWallets?.selectedUnderComboBalanceId}
          skipUpperCombo={resolvedWallets?.skipUpperCombo}
          skipUnderCombo={resolvedWallets?.skipUnderCombo}
          onSelectWallet={(wallet) => {
            onSelectWalletFromModal?.(wallet);
            onCloseWalletModal();
          }}
        />
      )}
    </>
  );
}
