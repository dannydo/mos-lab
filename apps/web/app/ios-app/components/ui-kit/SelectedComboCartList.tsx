'use client';

import React from 'react';
import { CalendarClock, Minus, Plus, Trash2 } from 'lucide-react';
import { ComboIcon } from '~/components/ui';
import {
  calculateMultiComboTierBonus,
  type CvToCvPlusRequirements,
  type IosSelectedCombo,
  type IosSelectedUnderCombo,
} from '@mos-lab/shared';
import { FeatherSvg } from './CvFeatherLabels';

export interface SelectedComboCartItemView {
  id: string;
  name: string;
  ruleName?: string;
  sessions: number;
  unitPrice: number;
  quantity: number;
  dateExpiredDisplay?: string;
  isUnder?: boolean;
  todayWaived?: boolean;
}

export interface SelectedComboCartListProps {
  isDark: boolean;
  title?: string;
  items: SelectedComboCartItemView[];
  allUpperForBonus?: Array<Pick<IosSelectedCombo, 'price' | 'quantity'>>;
  allUnderForBonus?: Array<Pick<IosSelectedUnderCombo, 'price' | 'quantity'>>;
  cvPlusRules?: Partial<CvToCvPlusRequirements> | null;
  showStaffRewards?: boolean;
  isActorCc?: boolean;
  canEdit?: boolean;
  onChangeQuantity: (id: string, nextQty: number, isUnder?: boolean) => void;
  onRemoveItem: (id: string, isUnder?: boolean) => void;
  onAddAnotherCombo?: () => void;
  addAnotherLabel?: string;
  compact?: boolean;
  totalAmountPrefix?: string;
}

export function SelectedComboCartList({
  isDark,
  title = 'Giỏ Gói Combo Đã Chọn',
  items,
  allUpperForBonus,
  allUnderForBonus,
  cvPlusRules,
  showStaffRewards = false,
  isActorCc = false,
  canEdit = true,
  onChangeQuantity,
  onRemoveItem,
  onAddAnotherCombo,
  addAnotherLabel = '+ Thêm gói Combo khác',
  compact = false,
  totalAmountPrefix = '',
}: SelectedComboCartListProps) {
  if (items.length === 0) return null;

  const totalUnits = items.reduce((sum, item) => sum + Math.max(1, item.quantity), 0);
  const totalAmount = items.reduce((sum, item) => sum + item.unitPrice * Math.max(1, item.quantity), 0);

  const bonusCalc = calculateMultiComboTierBonus(
    allUpperForBonus ?? items.filter((i) => !i.isUnder).map((i) => ({ price: i.unitPrice, quantity: i.quantity })),
    allUnderForBonus ?? items.filter((i) => i.isUnder).map((i) => ({ price: i.unitPrice, quantity: i.quantity })),
    cvPlusRules
  );

  return (
    <div
      data-testid="selected-combo-cart-list"
      className={`rounded-2xl border overflow-hidden ${
        isDark ? 'bg-[#18181A] border-neutral-800' : 'bg-white border-neutral-200/90'
      }`}
    >
      <div
        className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 ${
          isDark ? 'bg-[#141416] border-neutral-800' : 'bg-neutral-50/90 border-neutral-200/70'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <ComboIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="text-[10.5px] font-black uppercase tracking-wider text-neutral-400 truncate">{title}</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
              isDark ? 'bg-amber-400/20 text-amber-300' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {totalUnits} gói
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`text-[12px] font-black tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
            {totalAmountPrefix}
            {totalAmount.toLocaleString('vi-VN')}đ
          </span>
        </div>
      </div>

      <div className={`divide-y ${isDark ? 'divide-neutral-800/80' : 'divide-neutral-100'}`}>
        {items.map((item) => {
          const lineTotal = item.unitPrice * Math.max(1, item.quantity);
          return (
            <div
              key={`${item.isUnder ? 'under' : 'upper'}:${item.id}`}
              data-testid={`combo-cart-item-${item.id}`}
              className={`${compact ? 'px-3 py-2' : 'px-3.5 py-2.5'} flex items-start justify-between gap-2.5`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[12.5px] font-black text-[var(--mos-text)] leading-snug">{item.name}</span>
                  {item.isUnder && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${
                        isDark ? 'bg-purple-950/70 text-purple-300' : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      Mi Dưới
                    </span>
                  )}
                  {item.todayWaived && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold ${
                        isDark ? 'bg-emerald-950/70 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      Trừ buổi 1 hôm nay
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap text-[10.5px] text-[var(--mos-text-muted)] font-semibold tabular-nums">
                  <span>
                    {item.sessions} buổi/gói × {item.quantity} = {item.sessions * item.quantity} buổi
                  </span>
                  <span>•</span>
                  <span>{item.unitPrice.toLocaleString('vi-VN')}đ/gói</span>
                  {item.dateExpiredDisplay && (
                    <>
                      <span>•</span>
                      <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                        <CalendarClock className="w-3 h-3 shrink-0" />
                        HSD: {item.dateExpiredDisplay}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <span className="text-[12.5px] font-black tabular-nums text-[var(--mos-text)]">
                  {lineTotal.toLocaleString('vi-VN')}đ
                </span>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <div
                      className={`inline-flex items-center rounded-lg border overflow-hidden ${
                        isDark ? 'bg-neutral-900 border-neutral-700' : 'bg-neutral-50 border-neutral-200'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`combo-cart-dec-${item.id}`}
                        aria-label={`Giảm số lượng ${item.name}`}
                        onClick={() => onChangeQuantity(item.id, item.quantity - 1, item.isUnder)}
                        className={`w-6 h-6 flex items-center justify-center cursor-pointer active:scale-95 ${
                          isDark ? 'hover:bg-neutral-800 text-neutral-300' : 'hover:bg-neutral-200 text-neutral-700'
                        }`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span
                        data-testid={`combo-cart-qty-${item.id}`}
                        className="px-2 text-[11.5px] font-black tabular-nums text-[var(--mos-text)]"
                      >
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        data-testid={`combo-cart-inc-${item.id}`}
                        aria-label={`Tăng số lượng ${item.name}`}
                        onClick={() => onChangeQuantity(item.id, item.quantity + 1, item.isUnder)}
                        className={`w-6 h-6 flex items-center justify-center cursor-pointer active:scale-95 ${
                          isDark ? 'hover:bg-neutral-800 text-amber-300' : 'hover:bg-amber-100 text-amber-700'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      data-testid={`combo-cart-remove-${item.id}`}
                      aria-label={`Xóa gói ${item.name}`}
                      onClick={() => onRemoveItem(item.id, item.isUnder)}
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center cursor-pointer active:scale-95 ${
                        isDark
                          ? 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-rose-400'
                          : 'bg-neutral-50 border-neutral-200 text-neutral-500 hover:text-rose-600'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(showStaffRewards || (canEdit && onAddAnotherCombo)) && (
        <div
          className={`px-3.5 py-2 border-t flex items-center justify-between gap-2 flex-wrap ${
            isDark ? 'bg-[#141416] border-neutral-800' : 'bg-neutral-50/70 border-neutral-200/70'
          }`}
        >
          {showStaffRewards ? (
            isActorCc ? (
              <span className={`text-[10.5px] font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                CC nhận doanh số {bonusCalc.totalComboCount} gói vào Báo Cáo CC
              </span>
            ) : (
              <span
                data-testid="multi-combo-cvl-bonus-pill"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums border ${
                  isDark
                    ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>
                  Thưởng gộp {bonusCalc.totalComboCount} gói ({bonusCalc.combinedPrice.toLocaleString('vi-VN')}đ): +
                  {Math.round(bonusCalc.totalBonus / 1000)}
                </span>
                <FeatherSvg className="w-3 h-3 text-amber-500 shrink-0" />
              </span>
            )
          ) : (
            <span />
          )}

          {canEdit && onAddAnotherCombo && (
            <button
              type="button"
              data-testid="combo-cart-add-another-btn"
              onClick={onAddAnotherCombo}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-black cursor-pointer active:scale-95 transition-all ${
                isDark
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-300 hover:bg-amber-400/25'
                  : 'bg-amber-400 border-amber-500/40 text-black hover:bg-amber-300'
              }`}
            >
              <Plus className="w-3 h-3 shrink-0" />
              <span>{addAnotherLabel.replace(/^\+\s*/, '')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
