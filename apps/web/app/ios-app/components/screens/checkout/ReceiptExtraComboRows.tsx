'use client';

import React from 'react';
import { normalizeComboQuantity, type IosSelectedCombo, type IosSelectedUnderCombo } from '@mos-lab/shared';
import { Minus, Plus, X } from 'lucide-react';
import type { CheckoutComboSelectionController } from '../../../state/useCheckoutComboSelection';
import { ReceiptComboExpiryLine } from './ReceiptComboExpiryLine';

function cleanTitle(name?: string | null): string {
  return name ? name.replace(/\s*\(\d+\s*lần\)/gi, '').trim() : '';
}

interface ReceiptExtraComboRowsProps {
  isDark: boolean;
  items: Array<IosSelectedCombo | IosSelectedUnderCombo>;
  variant: 'combo' | 'under';
  canEditCombo: boolean;
  comboSelection?: CheckoutComboSelectionController;
}

export function ReceiptExtraComboRows({
  isDark,
  items,
  variant,
  canEditCombo,
  comboSelection,
}: ReceiptExtraComboRowsProps) {
  if (items.length === 0) return null;
  const isUnder = variant === 'under';

  return (
    <>
      {items.map((item, extraIdx) => {
        const extraQty = normalizeComboQuantity(item.quantity);
        return (
          <div
            key={`${item.id}-${extraIdx}`}
            data-testid={
              isUnder
                ? `checkout-extra-under-combo-row-${extraIdx + 1}`
                : `checkout-extra-upper-combo-row-${extraIdx + 1}`
            }
            className={`px-3.5 py-2.5 flex items-start justify-between gap-2 border-t ${
              isUnder
                ? isDark
                  ? 'bg-purple-950/15 border-purple-900/30'
                  : 'bg-purple-50/20 border-purple-100'
                : isDark
                  ? 'bg-amber-950/15 border-amber-900/30'
                  : 'bg-amber-50/20 border-amber-100'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[12.5px] font-extrabold text-[var(--mos-text)] tracking-tight">
                  {cleanTitle(item.name)} ×{extraQty}
                </span>
                {canEditCombo && comboSelection && (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => comboSelection.handleChangeComboQuantity(item.id, extraQty - 1, isUnder)}
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md border cursor-pointer ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 text-neutral-300'
                          : 'bg-white border-neutral-200 text-neutral-700'
                      }`}
                    >
                      <Minus className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => comboSelection.handleChangeComboQuantity(item.id, extraQty + 1, isUnder)}
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md cursor-pointer ${
                        isUnder ? 'bg-purple-500 text-white' : 'bg-mos-accent text-mos-on-accent'
                      }`}
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => comboSelection.handleRemoveComboItem(item.id, isUnder)}
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md border cursor-pointer ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-rose-400'
                          : 'bg-white border-neutral-200 text-neutral-500 hover:text-rose-600'
                      }`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
              {!isUnder && (
                <div className="text-[10.5px] text-[var(--mos-text-muted)] font-medium tabular-nums">
                  {item.sessions || 10} buổi/gói (Giữ 100% buổi)
                </div>
              )}
              <ReceiptComboExpiryLine
                dateExpired={item.dateExpired}
                dateExpiredDisplay={item.dateExpiredDisplay}
                expiryFormulaSummary={item.expiryFormulaSummary}
                revivedExpiredSessions={item.revivedExpiredSessions}
                isDark={isDark}
                variant={variant}
              />
            </div>
            <span className="text-[12.5px] text-[var(--mos-text)] font-black tabular-nums shrink-0">
              {(item.price * extraQty).toLocaleString('vi-VN')}đ
            </span>
          </div>
        );
      })}
    </>
  );
}
