'use client';

import React from 'react';
import type { IosPromotionOption, IosScannedProductCatalogMatch } from '@mos-lab/shared';
import type { BookingItem } from '../../../state/mockData';
import type { CheckoutComboSelectionController } from '../../../state/useCheckoutComboSelection';
import type { IosCloudSyncStatus } from '../../ui-kit/IosCloudSyncBadge';
import type { ReceiptPromotionOpenTarget } from './CheckoutReceiptSection';
import { CheckoutVietQrModal, type VietQrSplitMode } from './CheckoutVietQrModal';
import { getClientTrainingSamplePhoto } from '../../simulation/IosSimulationWorkspaceBar';
import { CheckoutZaloConsentModal } from './CheckoutZaloConsentModal';
import { CheckoutPromotionPickerModal } from './CheckoutPromotionPickerModal';
import { ProductQrScannerModal } from '../../modals/ProductQrScannerModal';
import { ComboCatalogConsultModal } from '../ComboCatalogConsultModal';

export interface CheckoutBillingOverlaysProps {
  isDark: boolean;
  isSimulationMode?: boolean;
  booking?: BookingItem;
  customerName: string;
  customerPhone: string;
  branchCode: string;
  isQrModalOpen: boolean;
  onCloseQrModal: () => void;
  vietQrUrl: string;
  qrTransferContent: string;
  vietQrTransferAmount: number;
  totalBillGrandTotal?: number;
  copySuccess: string | null;
  onCopyToClipboard: (text: string, label: string) => void;
  transferProofPhoto: string | null;
  proofCloudSyncStatus: IosCloudSyncStatus;
  onTriggerFilePicker: () => void;
  serviceQrAmount?: number;
  serviceQrUrl?: string;
  serviceQrContent?: string;
  tipQrAmount?: number;
  tipQrUrl?: string;
  tipQrContent?: string;
  qrSplitMode?: VietQrSplitMode;
  onChangeQrSplitMode?: (mode: VietQrSplitMode) => void;
  tipTransferProofPhoto?: string | null;
  tipProofCloudSyncStatus?: IosCloudSyncStatus;
  onTriggerTipFilePicker?: () => void;
  onApplySampleProof?: (target: 'service' | 'tip', sampleUrl: string) => void;
  onConfirmQrPaid: () => void;
  isZaloModalOpen: boolean;
  zaloPhone: string;
  onSetZaloPhone: (phone: string) => void;
  isSendingZalo: boolean;
  isZaloSentSuccess: boolean;
  onConfirmZaloSend: () => void;
  onSkipZalo: () => void;
  promoPickerTarget: ReceiptPromotionOpenTarget | null;
  onClosePromoPicker: () => void;
  promotions: IosPromotionOption[];
  isPromotionsLoading: boolean;
  promotionsError: string | null;
  effectiveServiceCharge: number;
  upgradePrice: number;
  comboTotal: number;
  productTotal: number;
  vatRate: number;
  onSelectPromotion: (promo: IosPromotionOption | null, target: ReceiptPromotionOpenTarget) => void;
  isProductQrScannerOpen: boolean;
  onCloseProductQrScanner: () => void;
  cartProducts: NonNullable<BookingItem['cartProducts']>;
  onScannedProduct: (scanned: IosScannedProductCatalogMatch) => void;
  onRemoveScannedUnit: (productIndex: number, inventoryWarehouseItemId?: number) => void;
  comboSelection?: CheckoutComboSelectionController;
}

export function CheckoutBillingOverlays({
  isDark,
  isSimulationMode = false,
  booking,
  customerName,
  customerPhone,
  branchCode,
  isQrModalOpen,
  onCloseQrModal,
  vietQrUrl,
  qrTransferContent,
  vietQrTransferAmount,
  totalBillGrandTotal,
  copySuccess,
  onCopyToClipboard,
  transferProofPhoto,
  proofCloudSyncStatus,
  onTriggerFilePicker,
  serviceQrAmount,
  serviceQrUrl,
  serviceQrContent,
  tipQrAmount,
  tipQrUrl,
  tipQrContent,
  qrSplitMode,
  onChangeQrSplitMode,
  tipTransferProofPhoto,
  tipProofCloudSyncStatus,
  onTriggerTipFilePicker,
  onApplySampleProof,
  onConfirmQrPaid,
  isZaloModalOpen,
  zaloPhone,
  onSetZaloPhone,
  isSendingZalo,
  isZaloSentSuccess,
  onConfirmZaloSend,
  onSkipZalo,
  promoPickerTarget,
  onClosePromoPicker,
  promotions,
  isPromotionsLoading,
  promotionsError,
  effectiveServiceCharge,
  upgradePrice,
  comboTotal,
  productTotal,
  vatRate,
  onSelectPromotion,
  isProductQrScannerOpen,
  onCloseProductQrScanner,
  cartProducts,
  onScannedProduct,
  onRemoveScannedUnit,
  comboSelection,
}: CheckoutBillingOverlaysProps) {
  return (
    <>
      {isQrModalOpen && (
        <CheckoutVietQrModal
          open={isQrModalOpen}
          isDark={isDark}
          isSimulationMode={isSimulationMode || Boolean(booking?.isSimulationBooking)}
          branchCode={branchCode}
          vietQrUrl={vietQrUrl}
          qrTransferContent={qrTransferContent}
          finalGrandTotal={vietQrTransferAmount}
          totalBillGrandTotal={totalBillGrandTotal}
          copySuccess={copySuccess}
          onCopyToClipboard={onCopyToClipboard}
          transferProofPhoto={transferProofPhoto}
          proofCloudSyncStatus={proofCloudSyncStatus}
          onTriggerFilePicker={onTriggerFilePicker}
          serviceQrAmount={serviceQrAmount}
          serviceQrUrl={serviceQrUrl}
          serviceQrContent={serviceQrContent}
          tipQrAmount={tipQrAmount}
          tipQrUrl={tipQrUrl}
          tipQrContent={tipQrContent}
          qrSplitMode={qrSplitMode}
          onChangeQrSplitMode={onChangeQrSplitMode}
          tipTransferProofPhoto={tipTransferProofPhoto}
          tipProofCloudSyncStatus={tipProofCloudSyncStatus}
          onTriggerTipFilePicker={onTriggerTipFilePicker}
          onUseSampleProof={
            onApplySampleProof ? () => onApplySampleProof('service', getClientTrainingSamplePhoto('bill')) : undefined
          }
          onUseSampleTipProof={
            onApplySampleProof ? () => onApplySampleProof('tip', getClientTrainingSamplePhoto('tip_bill')) : undefined
          }
          onConfirmQrPaid={onConfirmQrPaid}
          onClose={onCloseQrModal}
        />
      )}

      {isZaloModalOpen && (
        <CheckoutZaloConsentModal
          open={isZaloModalOpen}
          isDark={isDark}
          customerName={customerName}
          customerPhone={customerPhone}
          zaloPhone={zaloPhone}
          onSetZaloPhone={onSetZaloPhone}
          isSendingZalo={isSendingZalo}
          isZaloSentSuccess={isZaloSentSuccess}
          onConfirmZaloSend={onConfirmZaloSend}
          onSkipZalo={onSkipZalo}
        />
      )}

      {promoPickerTarget !== null && (
        <CheckoutPromotionPickerModal
          open={promoPickerTarget !== null}
          isDark={isDark}
          promotions={promotions}
          isLoading={isPromotionsLoading}
          error={promotionsError}
          selectedPromotionId={promoPickerTarget?.currentPromo?.promotionId ?? null}
          targetScope={promoPickerTarget?.scope}
          targetLabel={promoPickerTarget?.label}
          targetAmount={promoPickerTarget?.amount}
          customerVisits={booking?.customerVisits ?? 1}
          serviceAmount={effectiveServiceCharge}
          upgradeAmount={upgradePrice}
          comboAmount={comboTotal}
          productAmount={productTotal}
          vatRate={vatRate}
          onSelectPromotion={(promo) => {
            if (promoPickerTarget) {
              onSelectPromotion(promo, promoPickerTarget);
            }
            onClosePromoPicker();
          }}
          onClose={onClosePromoPicker}
        />
      )}

      {isProductQrScannerOpen && (
        <ProductQrScannerModal
          open={isProductQrScannerOpen}
          isDark={isDark}
          bookingId={Number(booking?.id || 0)}
          cartProducts={cartProducts}
          onScannedProduct={onScannedProduct}
          onRemoveUnit={onRemoveScannedUnit}
          onClose={onCloseProductQrScanner}
        />
      )}

      {comboSelection && comboSelection.comboModalTarget !== null && (
        <ComboCatalogConsultModal
          open={comboSelection.comboModalTarget !== null}
          onClose={comboSelection.closeComboModal}
          initialCategoryId={comboSelection.autoMatched.categoryId}
          initialVolume={comboSelection.comboModalTarget === 'under' ? 'under' : comboSelection.autoMatched.volume}
          welcomeEligibility={comboSelection.welcomeEligibility}
          selectedPackageId={
            comboSelection.comboModalTarget === 'under'
              ? comboSelection.hydratedSelectedUnderPkg?.id || null
              : comboSelection.hydratedSelectedUpperPkg?.id || null
          }
          todaySingleServicePrice={comboSelection.todaySingleUpperPrice}
          existingUpperExpirySnapshot={comboSelection.existingUpperExpirySnapshot}
          existingUnderExpirySnapshot={comboSelection.existingUnderExpirySnapshot}
          upperTodayUsageMode={comboSelection.upperTodayUsageMode}
          underTodayUsageMode={comboSelection.underTodayUsageMode}
          todayServiceType={comboSelection.todayServiceType}
          underServiceType={comboSelection.underServiceType}
          onSelectPackage={comboSelection.handleSelectSinglePackage}
          initialSelectedUpperPkg={comboSelection.hydratedSelectedUpperPkg}
          initialSelectedUnderPkg={comboSelection.hydratedSelectedUnderPkg}
          initialUpperComboCart={comboSelection.upperComboCart}
          initialUnderComboCart={comboSelection.underComboCart}
          multiSelectMode
          onApplyPackages={comboSelection.handleApplyPackages}
          onApplyComboCarts={comboSelection.handleApplyComboCarts}
          customerName={customerName}
          customerPhone={customerPhone}
          customerAvatar={booking?.customerAvatar}
        />
      )}
    </>
  );
}
