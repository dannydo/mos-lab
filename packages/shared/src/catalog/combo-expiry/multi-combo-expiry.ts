import {
  type ComboPurchaseExpiryResult,
  type ComboTodayUsageMode,
  type ExistingComboSnapshotForExpiry,
  type IosCustomerComboWalletItem,
  getVietnamDateYmd,
  normalizeComboDateYmd,
} from './combo-expiry-date-wallet.js';
import { calculateComboPurchaseExpiry } from './combo-purchase-expiry.js';

export interface MultiComboExpiryPackageInput {
  id: string;
  categoryId?: string;
  volume?: number | 'under';
  quantity?: number;
  validityMonths: number;
  normalCount: number;
  retainCount: number;
}

export interface MultiComboWalletGroupResult {
  walletKey: string;
  serviceGroup: 'upper' | 'under';
  isPrimaryGroup: boolean;
  packageIds: string[];
  totalQuantity: number;
  totalValidityMonths: number;
  totalNormalCount: number;
  totalRetainCount: number;
  todayUsageMode: ComboTodayUsageMode;
  expiryResult: ComboPurchaseExpiryResult;
}

export interface CalculateMultiComboPurchaseExpiryInput {
  todayDate?: string | Date;
  upperPackages: MultiComboExpiryPackageInput[];
  underPackages?: MultiComboExpiryPackageInput[];
  primaryUpperUsageMode: ComboTodayUsageMode;
  primaryUnderUsageMode?: ComboTodayUsageMode;
  todayServiceType?: 'Normal' | 'Retain';
  underServiceType?: 'Normal' | 'Retain';
  isPackageSaleOnly?: boolean;
  existingPrimaryUpperWallet?: ExistingComboSnapshotForExpiry | null;
  existingPrimaryUnderWallet?: ExistingComboSnapshotForExpiry | null;
  allCustomerWallets?: IosCustomerComboWalletItem[] | null;
}

export interface CalculateMultiComboPurchaseExpiryResult {
  upperGroupResults: MultiComboWalletGroupResult[];
  underGroupResult: MultiComboWalletGroupResult | null;
  primaryUpperExpiry: ComboPurchaseExpiryResult | null;
  primaryUnderExpiry: ComboPurchaseExpiryResult | null;
  byPackageId: Record<string, ComboPurchaseExpiryResult>;
}

function normalizeUpperWalletKey(pkg: Pick<MultiComboExpiryPackageInput, 'id' | 'categoryId' | 'volume'>): string {
  const parts = String(pkg.id || '').split(':');
  const rawCat = String(pkg.categoryId || parts[0] || 'UNKNOWN').trim();
  if (rawCat === 'VVIP') return 'VVIP';
  const rawVol = pkg.volume !== undefined ? String(pkg.volume) : String(parts[2] || 'default');
  return `${rawCat}:${rawVol}`;
}

function resolveLineFamilyHint(walletKey: string): { line: string | null; tier: string | null } {
  const s = walletKey.toLowerCase();
  let line: string | null = null;
  if (s.includes('hyper')) line = 'hyperlight';
  else if (s.includes('ultra')) line = 'ultralight';
  else if (s.includes('ivy')) line = 'ivylight';
  else if (s.includes('flawless') || s.includes('mink')) line = 'flawless-mink';
  else if (s.includes('volume') || s.includes('2d')) line = 'volume';
  else if (s.includes('classic') || s.includes('1d')) line = 'classic';
  else if (s.includes('vvip')) line = 'vvip';
  const tierMatch = s.match(/:(\d{3,4})$/);
  return { line, tier: tierMatch ? tierMatch[1] : null };
}

function findMatchingExistingWalletSnapshot(
  walletKey: string,
  allCustomerWallets?: IosCustomerComboWalletItem[] | null
): ExistingComboSnapshotForExpiry | null {
  if (!allCustomerWallets || allCustomerWallets.length === 0) return null;
  const { line, tier } = resolveLineFamilyHint(walletKey);
  if (!line) return null;
  const candidates = allCustomerWallets.filter((w) => {
    if (w.serviceGroup === 'under' || (w.remainingSessions || 0) <= 0) return false;
    const text = `${w.comboName || ''} ${w.serviceKey || ''}`.toLowerCase();
    const matchesLine =
      (line === 'hyperlight' && text.includes('hyper')) ||
      (line === 'ultralight' && text.includes('ultra')) ||
      (line === 'ivylight' && text.includes('ivy')) ||
      (line === 'flawless-mink' && (text.includes('flawless') || text.includes('mink'))) ||
      (line === 'volume' && (text.includes('volume') || text.includes('2d'))) ||
      (line === 'classic' && (text.includes('classic') || text.includes('1d'))) ||
      (line === 'vvip' && text.includes('vvip'));
    if (!matchesLine) return false;
    if (tier && /\d{3,4}/.test(text)) {
      return text.includes(tier);
    }
    return true;
  });
  if (candidates.length === 0) return null;
  // Prefer active non-expired wallet first, else expired to revive
  const best =
    candidates.find((w) => !w.isExpired && !w.isFrozen) || candidates.find((w) => !w.isExpired) || candidates[0];
  return {
    normalRemaining: Math.max(0, Number(best.normalRemaining || 0)),
    retainRemaining: Math.max(0, Number(best.retainRemaining || 0)),
    dateExpired: best.dateExpired ?? null,
    isFrozen: Boolean(best.isFrozen),
    validityMonthsFallback: 3,
  };
}

/**
 * Calculates stacked Combo Expiry (`COMBO-004`) when an order purchases 1 or more
 * Upper Lash combos (same or different lash lines, qty >= 1) and/or Under Mink combos:
 * - Same lash line (same wallet): stacks total validity months and sessions across all items
 *   in that wallet; early renewal `+1M` applies at most ONCE per renewed wallet.
 * - Primary Upper wallet uses `primaryUpperUsageMode` (deducting at most 1 session today if `USE_NEW_COMBO`);
 *   secondary Upper wallets (other lash lines) default to `RETAIL_OR_VOUCHER` (+21D, 0 sessions deducted today)
 *   unless `isPackageSaleOnly` (Log sale).
 */
export function calculateMultiComboPurchaseExpiry(
  input: CalculateMultiComboPurchaseExpiryInput
): CalculateMultiComboPurchaseExpiryResult {
  const today = normalizeComboDateYmd(input.todayDate) || getVietnamDateYmd();
  const isLogSale = Boolean(input.isPackageSaleOnly);

  // Group Upper combos by wallet key in insertion order (index 0 = primary wallet)
  const upperGroupOrder: string[] = [];
  const upperGrouped = new Map<string, MultiComboExpiryPackageInput[]>();
  for (const pkg of input.upperPackages || []) {
    if (!pkg) continue;
    const key = normalizeUpperWalletKey(pkg);
    const list = upperGrouped.get(key) || [];
    if (list.length === 0) upperGroupOrder.push(key);
    list.push(pkg);
    upperGrouped.set(key, list);
  }

  const byPackageId: Record<string, ComboPurchaseExpiryResult> = {};
  const upperGroupResults: MultiComboWalletGroupResult[] = [];

  upperGroupOrder.forEach((walletKey, idx) => {
    const items = upperGrouped.get(walletKey) || [];
    const isPrimary = idx === 0;
    let totalQuantity = 0;
    let totalValidityMonths = 0;
    let totalNormalCount = 0;
    let totalRetainCount = 0;
    const packageIds: string[] = [];

    for (const item of items) {
      const qty = Math.max(1, Math.trunc(Number(item.quantity ?? 1)));
      totalQuantity += qty;
      totalValidityMonths += Math.max(1, Math.trunc(Number(item.validityMonths || 3))) * qty;
      totalNormalCount += Math.max(0, Math.trunc(Number(item.normalCount || 0))) * qty;
      totalRetainCount += Math.max(0, Math.trunc(Number(item.retainCount || 0))) * qty;
      packageIds.push(item.id);
    }

    const existingSnapshot = isPrimary
      ? (input.existingPrimaryUpperWallet ?? findMatchingExistingWalletSnapshot(walletKey, input.allCustomerWallets))
      : findMatchingExistingWalletSnapshot(walletKey, input.allCustomerWallets);

    const groupUsageMode: ComboTodayUsageMode = isPrimary
      ? input.primaryUpperUsageMode
      : isLogSale
        ? 'USE_NEW_COMBO'
        : 'RETAIL_OR_VOUCHER';

    const expiryResult = calculateComboPurchaseExpiry({
      todayDate: today,
      newComboValidityMonths: totalValidityMonths,
      newComboNormalCount: totalNormalCount,
      newComboRetainCount: totalRetainCount,
      todayUsageMode: groupUsageMode,
      todayServiceType: input.todayServiceType || 'Normal',
      isPackageSaleOnly: isLogSale,
      existingCombo: existingSnapshot,
    });

    for (const id of packageIds) {
      byPackageId[id] = expiryResult;
    }

    upperGroupResults.push({
      walletKey,
      serviceGroup: 'upper',
      isPrimaryGroup: isPrimary,
      packageIds,
      totalQuantity,
      totalValidityMonths,
      totalNormalCount,
      totalRetainCount,
      todayUsageMode: groupUsageMode,
      expiryResult,
    });
  });

  // Group all Under Mink combos into the single Under Mink wallet
  const underItems = (input.underPackages || []).filter(Boolean);
  let underGroupResult: MultiComboWalletGroupResult | null = null;
  if (underItems.length > 0) {
    let totalQuantity = 0;
    let totalValidityMonths = 0;
    let totalNormalCount = 0;
    let totalRetainCount = 0;
    const packageIds: string[] = [];

    for (const item of underItems) {
      const qty = Math.max(1, Math.trunc(Number(item.quantity ?? 1)));
      totalQuantity += qty;
      totalValidityMonths += Math.max(1, Math.trunc(Number(item.validityMonths || 3))) * qty;
      totalNormalCount += Math.max(0, Math.trunc(Number(item.normalCount || 0))) * qty;
      totalRetainCount += Math.max(0, Math.trunc(Number(item.retainCount || 0))) * qty;
      packageIds.push(item.id);
    }

    const underUsageMode: ComboTodayUsageMode =
      input.primaryUnderUsageMode || (isLogSale ? 'USE_NEW_COMBO' : 'RETAIL_OR_VOUCHER');
    const expiryResult = calculateComboPurchaseExpiry({
      todayDate: today,
      newComboValidityMonths: totalValidityMonths,
      newComboNormalCount: totalNormalCount,
      newComboRetainCount: totalRetainCount,
      todayUsageMode: underUsageMode,
      todayServiceType: input.underServiceType || 'Normal',
      isPackageSaleOnly: isLogSale,
      existingCombo: input.existingPrimaryUnderWallet ?? null,
    });

    for (const id of packageIds) {
      byPackageId[id] = expiryResult;
    }

    underGroupResult = {
      walletKey: 'FlawlessMink:under_390',
      serviceGroup: 'under',
      isPrimaryGroup: true,
      packageIds,
      totalQuantity,
      totalValidityMonths,
      totalNormalCount,
      totalRetainCount,
      todayUsageMode: underUsageMode,
      expiryResult,
    };
  }

  return {
    upperGroupResults,
    underGroupResult,
    primaryUpperExpiry: upperGroupResults[0]?.expiryResult ?? null,
    primaryUnderExpiry: underGroupResult?.expiryResult ?? null,
    byPackageId,
  };
}
