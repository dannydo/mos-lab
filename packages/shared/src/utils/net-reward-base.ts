export const REWARD_VAT_DIVISOR = 1.08;

/**
 * Converts a gross VND amount (including 8% VAT) to rounded pre-VAT Net VND.
 */
export function computeNetVndFromGross(grossAmount: number | string | null | undefined): number {
  const gross = Number(grossAmount || 0);
  if (!Number.isFinite(gross) || gross <= 0) return 0;
  return Math.round(gross / REWARD_VAT_DIVISOR);
}

export interface NetComboCollectedInput {
  grossPrice: number;
  taxAmount?: number;
  unpaidDebtGross?: number;
  extraDiamondVnd?: number;
}

export interface NetComboCollectedResult {
  grossPrice: number;
  taxAmount: number;
  netComboFull: number;
  deductedDebtGross: number;
  deductedDebtNet: number;
  actualCollectedNet: number;
}

/**
 * Computes actual net cash collected (ex-8% VAT, ex-discount, ex-diamond, ex-unpaid debt)
 * for a new Combo purchase order.
 *
 * Legacy DB stores `osc.total_price = service_price - discount_amount + tax_amount - paid_credit_amount * 1000`.
 * When an order has unpaid debt (`user_debt.debt_amount`), 8% VAT is split evenly between
 * initial sale and subsequent debt collection (`Math.round(unpaidDebtGross / 1.08)`), so
 * Initial Net + Debt Collection Net equals the exact package Net.
 */
export function computeNetComboCollectedAmount(params: NetComboCollectedInput): NetComboCollectedResult {
  const safeGross = Math.max(0, Math.round(Number(params.grossPrice || 0)));
  const safeTax = Math.max(0, Math.round(Number(params.taxAmount || 0)));
  const safeExtraDiamond = Math.max(0, Math.round(Number(params.extraDiamondVnd || 0)));
  const netComboFull = Math.max(0, safeGross - safeTax - safeExtraDiamond);
  const deductedDebtGross = Math.min(safeGross, Math.max(0, Math.round(Number(params.unpaidDebtGross || 0))));
  const deductedDebtNet = computeNetVndFromGross(deductedDebtGross);
  const actualCollectedNet = Math.max(0, netComboFull - deductedDebtNet);

  return {
    grossPrice: safeGross,
    taxAmount: safeTax,
    netComboFull,
    deductedDebtGross,
    deductedDebtNet,
    actualCollectedNet,
  };
}

export interface NetDebtCollectedInput {
  paidAmountGross: number;
  diamondCreditUnits?: number;
}

export interface NetDebtCollectedResult {
  paidAmountGross: number;
  diamondVnd: number;
  actualCollectedNet: number;
}

/**
 * Computes actual net cash collected (ex-8% VAT, ex-diamond) for a debt payment (`user_debt_payment`).
 */
export function computeNetDebtCollectedAmount(params: NetDebtCollectedInput): NetDebtCollectedResult {
  const paidAmountGross = Math.max(0, Math.round(Number(params.paidAmountGross || 0)));
  const netBeforeDiamond = computeNetVndFromGross(paidAmountGross);
  const diamondVnd = Math.max(0, Math.round(Number(params.diamondCreditUnits || 0))) * 1000;
  const actualCollectedNet = Math.max(0, netBeforeDiamond - diamondVnd);

  return {
    paidAmountGross,
    diamondVnd,
    actualCollectedNet,
  };
}

/**
 * Computes net actual cash received for a Combo Upgrade (`order_service.upgrade_price > 0`).
 * Zeroes out 100%-discounted and 100%-diamond-paid upgrades while safely preserving legacy rows
 * where `os.tax_amount = 0` and `os.total_price = os.upgrade_price`.
 */
export function computeNetUpgradeAmount(params: {
  upgradePrice: number;
  orderServiceTotalPrice: number;
  orderServiceTaxAmount?: number;
  unpaidDebtGross?: number;
}): number {
  const safeUpgrade = Math.max(0, Math.round(Number(params.upgradePrice || 0)));
  const netLine = Math.max(
    0,
    Math.round(Number(params.orderServiceTotalPrice || 0) - Number(params.orderServiceTaxAmount || 0))
  );
  const cappedNet = Math.min(safeUpgrade, netLine);
  const debtNet = computeNetVndFromGross(params.unpaidDebtGross || 0);
  return Math.max(0, cappedNet - debtNet);
}

/**
 * Computes net actual cash received for a retail product line (`order_product`).
 */
export function computeNetProductAmount(params: {
  totalPrice: number;
  taxAmount?: number;
  unpaidDebtGross?: number;
}): number {
  const netLine = Math.max(0, Math.round(Number(params.totalPrice || 0) - Number(params.taxAmount || 0)));
  const debtNet = computeNetVndFromGross(params.unpaidDebtGross || 0);
  return Math.max(0, netLine - debtNet);
}

export interface IosPreviewDiamondAllocationResult {
  comboNetForBonus: number;
  productNetForBonus: number;
  serviceNetForBonus: number;
  comboDiamond: number;
  productDiamond: number;
  serviceDiamond: number;
}

/**
 * Allocates order-level Diamond credit discount across Combo -> Product -> Service
 * for `/ios-app` reward previews (matching legacy PHP line-item credit attribution).
 */
export function allocateOrderDiamondForIosPreview(params: {
  comboNetAfterDiscount: number;
  productNetAfterDiscount: number;
  serviceNetAfterDiscount: number;
  diamondDiscountVnd: number;
}): IosPreviewDiamondAllocationResult {
  const safeCombo = Math.max(0, Math.round(Number(params.comboNetAfterDiscount || 0)));
  const safeProduct = Math.max(0, Math.round(Number(params.productNetAfterDiscount || 0)));
  const safeService = Math.max(0, Math.round(Number(params.serviceNetAfterDiscount || 0)));
  const safeDiamond = Math.max(0, Math.round(Number(params.diamondDiscountVnd || 0)));

  const comboDiamond = Math.min(safeCombo, safeDiamond);
  const remainingAfterCombo = Math.max(0, safeDiamond - comboDiamond);
  const productDiamond = Math.min(safeProduct, remainingAfterCombo);
  const remainingAfterProduct = Math.max(0, remainingAfterCombo - productDiamond);
  const serviceDiamond = Math.min(safeService, remainingAfterProduct);

  return {
    comboNetForBonus: Math.max(0, safeCombo - comboDiamond),
    productNetForBonus: Math.max(0, safeProduct - productDiamond),
    serviceNetForBonus: Math.max(0, safeService - serviceDiamond),
    comboDiamond,
    productDiamond,
    serviceDiamond,
  };
}
