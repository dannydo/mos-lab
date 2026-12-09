import { calculateComboBonus, type CvToCvPlusRequirements } from '../career-progression.js';
import type { IosSelectedCombo, IosSelectedUnderCombo } from './booking-models.js';

export interface MultiComboTierBonusResult {
  upperTotalPrice: number;
  underTotalPrice: number;
  combinedPrice: number;
  totalComboCount: number;
  upperComboCount: number;
  underComboCount: number;
  upperBonus: number;
  underBonus: number;
  totalBonus: number;
}

export function normalizeComboQuantity(quantity?: number | null): number {
  const num = Number(quantity ?? 1);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.max(1, Math.trunc(num));
}

function dedupeAndNormalizeCombos<T extends { id?: string; name?: string; price?: number; quantity?: number }>(
  items: Array<T | null | undefined>
): Array<T & { quantity: number }> {
  const merged = new Map<string, T & { quantity: number }>();
  for (const raw of items) {
    if (!raw) continue;
    const price = Number(raw.price || 0);
    const id = String(raw.id || '').trim();
    const name = String(raw.name || '').trim();
    if (!id && !name && price <= 0) continue;
    const qty = normalizeComboQuantity(raw.quantity);
    const key = id || `${name}:${price}`;
    const existing = merged.get(key);
    if (existing) {
      merged.set(key, {
        ...existing,
        quantity: existing.quantity + qty,
      });
    } else {
      merged.set(key, {
        ...raw,
        quantity: qty,
      });
    }
  }
  return Array.from(merged.values());
}

/**
 * Normalizes Upper Lash combos from either `selectedCombos[]` or legacy `selectedCombo`.
 */
export function normalizeSelectedUpperCombos(
  source?: {
    selectedCombo?: IosSelectedCombo | null;
    selectedCombos?: Array<IosSelectedCombo | null | undefined> | null;
  } | null
): Array<IosSelectedCombo & { quantity: number }> {
  if (!source) return [];
  if (Array.isArray(source.selectedCombos)) {
    return dedupeAndNormalizeCombos(source.selectedCombos);
  }
  if (source.selectedCombo) {
    return dedupeAndNormalizeCombos([source.selectedCombo]);
  }
  return [];
}

/**
 * Normalizes Under Mink combos from either `selectedUnderCombos[]` or legacy `selectedUnderCombo`.
 */
export function normalizeSelectedUnderCombos(
  source?: {
    selectedUnderCombo?: IosSelectedUnderCombo | null;
    selectedUnderCombos?: Array<IosSelectedUnderCombo | null | undefined> | null;
  } | null
): Array<IosSelectedUnderCombo & { quantity: number }> {
  if (!source) return [];
  if (Array.isArray(source.selectedUnderCombos)) {
    return dedupeAndNormalizeCombos(source.selectedUnderCombos);
  }
  if (source.selectedUnderCombo) {
    return dedupeAndNormalizeCombos([source.selectedUnderCombo]);
  }
  return [];
}

/**
 * Expands multi-quantity combo selections into unit entries (`quantity: 1` each)
 * for row-level Legacy DB persistence (`order_service_combo`).
 */
export function expandSelectedCombosToUnits<T extends { quantity?: number }>(
  list?: Array<T | null | undefined> | null
): Array<Omit<T, 'quantity'> & { quantity: 1 }> {
  const units: Array<Omit<T, 'quantity'> & { quantity: 1 }> = [];
  for (const item of list || []) {
    if (!item) continue;
    const qty = normalizeComboQuantity(item.quantity);
    for (let i = 0; i < qty; i += 1) {
      units.push({
        ...item,
        quantity: 1,
      });
    }
  }
  return units;
}

export function sumSelectedCombosPrice(
  list?: Array<{ price?: number | null; quantity?: number | null } | null | undefined> | null
): number {
  let total = 0;
  for (const item of list || []) {
    if (!item) continue;
    const unitPrice = Math.max(0, Number(item.price || 0));
    const qty = normalizeComboQuantity(item.quantity);
    total += unitPrice * qty;
  }
  return Math.round(total);
}

export function countSelectedComboUnits(list?: Array<{ quantity?: number | null } | null | undefined> | null): number {
  let count = 0;
  for (const item of list || []) {
    if (!item) continue;
    count += normalizeComboQuantity(item.quantity);
  }
  return count;
}

export function formatSelectedCombosSummary(
  list?: Array<{ name?: string | null; ruleName?: string | null; quantity?: number | null } | null | undefined> | null
): string | null {
  const parts: string[] = [];
  for (const item of list || []) {
    if (!item) continue;
    const base = String(item.name || item.ruleName || '').trim();
    if (!base) continue;
    const qty = normalizeComboQuantity(item.quantity);
    parts.push(qty > 1 ? `${base} ×${qty}` : base);
  }
  return parts.length > 0 ? parts.join(' + ') : null;
}

/**
 * Computes CVL/CVLL combo bonus across ALL Upper + Under combos in the same order:
 * sums the total value of every combo package (`price * quantity`) and applies
 * the simplified CVL tier formula ONCE (Kinh Thánh mOS CV-002).
 */
export function calculateMultiComboTierBonus(
  upperCombos?: Array<Pick<IosSelectedCombo, 'price' | 'quantity'> | null | undefined> | null,
  underCombos?: Array<Pick<IosSelectedUnderCombo, 'price' | 'quantity'> | null | undefined> | null,
  rules?: Partial<CvToCvPlusRequirements> | null
): MultiComboTierBonusResult {
  const upperTotalPrice = sumSelectedCombosPrice(upperCombos);
  const underTotalPrice = sumSelectedCombosPrice(underCombos);
  const upperComboCount = countSelectedComboUnits(upperCombos);
  const underComboCount = countSelectedComboUnits(underCombos);
  const totalComboCount = upperComboCount + underComboCount;
  const combinedPrice = upperTotalPrice + underTotalPrice;

  if (combinedPrice <= 0) {
    return {
      upperTotalPrice: 0,
      underTotalPrice: 0,
      combinedPrice: 0,
      totalComboCount,
      upperComboCount,
      underComboCount,
      upperBonus: 0,
      underBonus: 0,
      totalBonus: 0,
    };
  }

  const totalBonus = calculateComboBonus(combinedPrice, rules);
  return {
    upperTotalPrice,
    underTotalPrice,
    combinedPrice,
    totalComboCount,
    upperComboCount,
    underComboCount,
    upperBonus: upperTotalPrice > 0 ? totalBonus : 0,
    underBonus: upperTotalPrice > 0 ? 0 : underTotalPrice > 0 ? totalBonus : 0,
    totalBonus,
  };
}
