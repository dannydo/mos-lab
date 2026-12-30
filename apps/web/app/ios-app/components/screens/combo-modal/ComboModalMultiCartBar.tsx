'use client';

import React from 'react';
import { Check, Eye, Minus, Plus, Sparkles, Trash2 } from 'lucide-react';
import { formatCompactVnd } from '../../ui-kit/combo-card/comboCardHelpers';
import { FeatherSvg } from '../../ui-kit/CvFeatherLabels';
import type { ComboCartEntry } from '../../../state/iosComboCartHelpers';

interface ComboModalMultiCartBarProps {
  isDark: boolean;
  includeVat: boolean;
  upperCart: ComboCartEntry[];
  underCart: ComboCartEntry[];
  activePreviewPkgId?: string | null;
  activePreviewPkgName?: string;
  activePreviewPkgPrice?: number;
  activePreviewIsLocked?: boolean;
  activePreviewIsUnder?: boolean;
  multiSelectMode: boolean;
  onAddFocusedPackage: () => void;
  onChangeQty: (pkgId: string, nextQty: number, isUnder: boolean) => void;
  onRemoveItem: (pkgId: string, isUnder: boolean) => void;
  onApply: () => void;
}

export function ComboModalMultiCartBar({
  isDark,
  includeVat,
  upperCart,
  underCart,
  activePreviewPkgId,
  activePreviewPkgName,
  activePreviewPkgPrice,
  activePreviewIsLocked,
  activePreviewIsUnder,
  multiSelectMode,
  onAddFocusedPackage,
  onChangeQty,
  onRemoveItem,
  onApply,
}: ComboModalMultiCartBarProps) {
  const allEntries = [
    ...upperCart.map((c) => ({ ...c, isUnder: false })),
    ...underCart.map((c) => ({ ...c, isUnder: true })),
  ];
  const totalUnits = allEntries.reduce((sum, item) => sum + item.quantity, 0);
  const totalSelectedPrice = allEntries.reduce((sum, item) => {
    const unitPrice = includeVat ? item.pkg.comboPriceWithVat : item.pkg.comboPrice;
    return sum + unitPrice * item.quantity;
  }, 0);

  const focusedInCart = activePreviewPkgId
    ? allEntries.find((e) => e.pkg.id === activePreviewPkgId && e.isUnder === Boolean(activePreviewIsUnder))
    : undefined;

  return (
    <div className="sticky bottom-0 bg-[var(--mos-surface)]/95 backdrop-blur-md border-t border-[var(--mos-surface-border)] px-3.5 py-2.5 z-30 shrink-0 shadow-2xl space-y-2">
      {multiSelectMode && !activePreviewIsLocked && activePreviewPkgId && (
        <div
          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${
            isDark ? 'bg-[#2C2C2E] border-amber-500/35' : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-extrabold text-[var(--mos-text)] truncate">
              {activePreviewPkgName || 'Gói đang xem'}
            </div>
            <div className="text-[9.5px] font-bold text-[var(--mos-text-muted)] tabular-nums">
              {formatCompactVnd(activePreviewPkgPrice || 0)}/gói
              {focusedInCart ? ` · Trong giỏ: ×${focusedInCart.quantity}` : ''}
            </div>
          </div>
          {focusedInCart ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onChangeQty(focusedInCart.pkg.id, focusedInCart.quantity - 1, focusedInCart.isUnder)}
                className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer active:scale-90 ${
                  isDark ? 'bg-neutral-800 text-neutral-200' : 'bg-white text-neutral-700 border border-neutral-300'
                }`}
                aria-label="Giảm số lượng gói"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="min-w-[20px] text-center text-[12px] font-black tabular-nums text-[var(--mos-text)]">
                ×{focusedInCart.quantity}
              </span>
              <button
                type="button"
                onClick={() => onChangeQty(focusedInCart.pkg.id, focusedInCart.quantity + 1, focusedInCart.isUnder)}
                className="w-6 h-6 rounded-lg bg-mos-accent text-mos-on-accent flex items-center justify-center cursor-pointer active:scale-90"
                aria-label="Tăng số lượng gói"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onAddFocusedPackage}
              className="px-2.5 py-1 rounded-lg bg-mos-accent text-mos-on-accent text-[10.5px] font-black flex items-center gap-1 shrink-0 cursor-pointer active:scale-95"
            >
              <Plus className="w-3 h-3" />
              <span>Thêm vào giỏ</span>
            </button>
          )}
        </div>
      )}

      {multiSelectMode && allEntries.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {allEntries.map((entry) => (
            <div
              key={`${entry.isUnder ? 'under' : 'upper'}-${entry.pkg.id}`}
              className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold tabular-nums ${
                entry.isUnder
                  ? isDark
                    ? 'bg-purple-950/50 border-purple-700/40 text-purple-200'
                    : 'bg-purple-50 border-purple-200 text-purple-900'
                  : isDark
                    ? 'bg-amber-950/40 border-amber-700/40 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {entry.isUnder ? <Sparkles className="w-2.5 h-2.5 shrink-0" /> : <Eye className="w-2.5 h-2.5 shrink-0" />}
              <span className="max-w-[115px] truncate">{entry.pkg.displayName}</span>
              <span className="font-black">×{entry.quantity}</span>
              <button
                type="button"
                onClick={() => onChangeQty(entry.pkg.id, entry.quantity + 1, entry.isUnder)}
                className="w-4 h-4 rounded bg-black/15 dark:bg-white/15 flex items-center justify-center cursor-pointer"
                aria-label={`Thêm ${entry.pkg.displayName}`}
              >
                <Plus className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => onRemoveItem(entry.pkg.id, entry.isUnder)}
                className="w-4 h-4 rounded hover:bg-red-500/20 text-red-500 flex items-center justify-center cursor-pointer"
                aria-label={`Xoá ${entry.pkg.displayName}`}
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col font-variant-numeric tabular-nums min-w-0 pr-2">
          <div className="text-[11px] font-bold text-[var(--mos-text-muted)] truncate flex items-center gap-1.5">
            {totalUnits > 0 ? (
              <>
                <span>
                  Đã chọn <strong className="text-[var(--mos-text)]">{totalUnits}</strong> gói:
                </span>
                {upperCart.length > 0 && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-extrabold text-[10.5px] ${
                      isDark ? 'text-amber-300' : 'text-amber-700'
                    }`}
                  >
                    <Eye className={`w-3 h-3 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                    <span>Trên ×{upperCart.reduce((s, c) => s + c.quantity, 0)}</span>
                  </span>
                )}
                {underCart.length > 0 && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-extrabold text-[10.5px] ${
                      isDark ? 'text-purple-300' : 'text-purple-700'
                    }`}
                  >
                    <Sparkles className={`w-3 h-3 ${isDark ? 'text-purple-400' : 'text-purple-600'}`} />
                    <span>Dưới ×{underCart.reduce((s, c) => s + c.quantity, 0)}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1">
                <FeatherSvg className="w-3 h-3 text-amber-500" />
                <span>Chưa chọn gói nào</span>
              </span>
            )}
          </div>
          <div
            className={`text-[16px] font-black leading-tight mt-0.5 flex items-baseline gap-1.5 ${
              isDark ? 'text-[#FFB400]' : 'text-amber-700'
            }`}
          >
            <span>{totalSelectedPrice.toLocaleString('vi-VN')}đ</span>
            {includeVat && (
              <span className={`text-[9.5px] font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                (Đã gồm 8% VAT)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onApply}
            className="px-5 py-2.5 rounded-full bg-[var(--mos-accent)] text-[var(--mos-accent-contrast)] text-[13px] font-black flex items-center gap-1.5 shadow-md active:scale-95 transition-transform cursor-pointer"
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>{totalUnits > 1 ? `Áp Dụng (${totalUnits})` : 'Áp Dụng'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
