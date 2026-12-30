'use client';

import React from 'react';
import { Sparkles, ChevronRight, Zap, AlertTriangle, CalendarClock } from 'lucide-react';
import { ComboIcon } from '~/components/ui';
import {
  formatExpiryDateDdMmYyyy,
  type ComboPurchaseExpiryResult,
  type ComboTodayUsageMode,
  type MatchedComboPackageOption,
} from '@mos-lab/shared';
import type { BookingItem } from '../../../state/mockData';
import type { ComboCartEntry } from '../../../state/iosComboCartHelpers';
import { SelectedComboCartList, type SelectedComboCartItemView } from '../../ui-kit/SelectedComboCartList';

interface ConsultationComboSelectorSectionProps {
  isDark: boolean;
  isComboLive: boolean;
  hasUnderMinkCombo?: boolean;
  comboLiveStatus?: BookingItem['comboLiveStatus'];
  onOpenWalletModal?: () => void;
  upperTodayUsageMode?: ComboTodayUsageMode;
  setUpperTodayUsageMode?: (mode: ComboTodayUsageMode) => void;
  underTodayUsageMode?: ComboTodayUsageMode;
  setUnderTodayUsageMode?: (mode: ComboTodayUsageMode) => void;
  selectedUpperExpiry?: ComboPurchaseExpiryResult | null;
  selectedUnderExpiry?: ComboPurchaseExpiryResult | null;
  totalUpgradeAmount: number;
  comboPurchaseTotal: number;
  selectedNewComboPkg: MatchedComboPackageOption | null;
  setSelectedNewComboPkg: (pkg: MatchedComboPackageOption | null) => void;
  selectedUnderComboPkg: MatchedComboPackageOption | null;
  setSelectedUnderComboPkg: (pkg: MatchedComboPackageOption | null) => void;
  upperComboCart?: ComboCartEntry[];
  underComboCart?: ComboCartEntry[];
  selectedCombos?: BookingItem['selectedCombos'];
  selectedUnderCombos?: BookingItem['selectedUnderCombos'];
  onChangeUpperComboQty?: (pkgId: string, nextQty: number) => void;
  onRemoveUpperCombo?: (pkgId: string) => void;
  onChangeUnderComboQty?: (pkgId: string, nextQty: number) => void;
  onRemoveUnderCombo?: (pkgId: string) => void;
  showStaffRewards: boolean;
  setShowStaffRewards: (show: boolean) => void;
  handleOpenComboModal: (target: 'upper' | 'under') => void;
  handleSubmit: () => void;
}

export function ConsultationComboSelectorSection({
  isDark,
  isComboLive,
  hasUnderMinkCombo = false,
  comboLiveStatus,
  onOpenWalletModal,
  upperTodayUsageMode = 'USE_NEW_COMBO',
  setUpperTodayUsageMode,
  underTodayUsageMode = 'USE_NEW_COMBO',
  setUnderTodayUsageMode,
  selectedUpperExpiry,
  selectedUnderExpiry,
  totalUpgradeAmount,
  comboPurchaseTotal,
  selectedNewComboPkg,
  setSelectedNewComboPkg,
  selectedUnderComboPkg,
  setSelectedUnderComboPkg,
  upperComboCart,
  underComboCart,
  selectedCombos,
  selectedUnderCombos,
  onChangeUpperComboQty,
  onRemoveUpperCombo,
  onChangeUnderComboQty,
  onRemoveUnderCombo,
  showStaffRewards,
  setShowStaffRewards,
  handleOpenComboModal,
  handleSubmit,
}: ConsultationComboSelectorSectionProps) {
  const isOldUpperExpired = Boolean(comboLiveStatus?.isExpired && (comboLiveStatus?.remainingSessions || 0) > 0);
  const expiredDateLabel = formatExpiryDateDdMmYyyy(comboLiveStatus?.dateExpired);
  const hasAnySelectedCombo =
    (upperComboCart && upperComboCart.length > 0) ||
    (underComboCart && underComboCart.length > 0) ||
    Boolean(selectedNewComboPkg || selectedUnderComboPkg);

  const cartItems: SelectedComboCartItemView[] = [
    ...(upperComboCart && upperComboCart.length > 0
      ? upperComboCart.map((entry, idx) => ({
          id: entry.pkg.id,
          name: `Combo ${entry.pkg.ruleName} · ${entry.pkg.categoryName} ${entry.pkg.volume !== 'under' ? entry.pkg.volume : ''}`.trim(),
          ruleName: entry.pkg.ruleName,
          sessions: entry.pkg.totalSessions,
          unitPrice: entry.pkg.comboPrice,
          quantity: entry.quantity,
          dateExpiredDisplay:
            selectedCombos?.find((c) => c.id === entry.pkg.id)?.dateExpiredDisplay ||
            (idx === 0 ? selectedUpperExpiry?.dateExpiredDisplay : undefined),
          isUnder: false,
          todayWaived:
            selectedCombos?.find((c) => c.id === entry.pkg.id)?.todaySingleServiceWaived ??
            (idx === 0 && upperTodayUsageMode === 'USE_NEW_COMBO'),
        }))
      : selectedNewComboPkg
        ? [
            {
              id: selectedNewComboPkg.id,
              name: `Combo ${selectedNewComboPkg.ruleName} · ${selectedNewComboPkg.categoryName} ${selectedNewComboPkg.volume}`,
              ruleName: selectedNewComboPkg.ruleName,
              sessions: selectedNewComboPkg.totalSessions,
              unitPrice: selectedNewComboPkg.comboPrice,
              quantity: 1,
              dateExpiredDisplay: selectedUpperExpiry?.dateExpiredDisplay,
              isUnder: false,
              todayWaived: upperTodayUsageMode === 'USE_NEW_COMBO',
            },
          ]
        : []),
    ...(underComboCart && underComboCart.length > 0
      ? underComboCart.map((entry, idx) => ({
          id: entry.pkg.id,
          name: `Combo ${entry.pkg.ruleName} · Mi Dưới`,
          ruleName: entry.pkg.ruleName,
          sessions: entry.pkg.totalSessions,
          unitPrice: entry.pkg.comboPrice,
          quantity: entry.quantity,
          dateExpiredDisplay:
            selectedUnderCombos?.find((c) => c.id === entry.pkg.id)?.dateExpiredDisplay ||
            (idx === 0 ? selectedUnderExpiry?.dateExpiredDisplay : undefined),
          isUnder: true,
          todayWaived:
            selectedUnderCombos?.find((c) => c.id === entry.pkg.id)?.todaySingleServiceWaived ??
            (idx === 0 && underTodayUsageMode === 'USE_NEW_COMBO'),
        }))
      : selectedUnderComboPkg
        ? [
            {
              id: selectedUnderComboPkg.id,
              name: `Combo ${selectedUnderComboPkg.ruleName} · Mi Dưới 390`,
              ruleName: selectedUnderComboPkg.ruleName,
              sessions: selectedUnderComboPkg.totalSessions,
              unitPrice: selectedUnderComboPkg.comboPrice,
              quantity: 1,
              dateExpiredDisplay: selectedUnderExpiry?.dateExpiredDisplay,
              isUnder: true,
              todayWaived: underTodayUsageMode === 'USE_NEW_COMBO',
            },
          ]
        : []),
  ];

  return (
    <>
      {/* CẢNH BÁO GÓI CŨ HẾT HẠN & CỨU BUỔI KHI MUA NỐI TIẾP */}
      {isOldUpperExpired && (
        <div
          className={`rounded-2xl p-3 border-2 space-y-2 transition-colors ${
            isDark ? 'bg-rose-950/35 border-rose-600/80 text-rose-100' : 'bg-rose-50/90 border-rose-400 text-rose-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center justify-center gap-1 leading-none py-1 px-2.5 rounded-full bg-rose-600 text-white text-[10.5px] font-black uppercase tracking-wide tabular-nums">
              <AlertTriangle className="w-3 h-3 shrink-0 stroke-[2.5]" />
              <span>HẾT HẠN {expiredDateLabel}</span>
            </span>
            {onOpenWalletModal && (
              <button
                type="button"
                onClick={onOpenWalletModal}
                className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border cursor-pointer transition-colors ${
                  isDark
                    ? 'bg-neutral-900 border-rose-500/50 text-rose-200 hover:bg-neutral-800'
                    : 'bg-white border-rose-300 text-rose-700 hover:bg-rose-100'
                }`}
              >
                Chi tiết Combo
              </button>
            )}
          </div>
          <div
            className={`text-[11.5px] font-semibold leading-snug tabular-nums ${isDark ? 'text-rose-200/95' : 'text-rose-900'}`}
          >
            Đang khóa trừ 0đ (<strong>{comboLiveStatus?.remainingSessions}</strong> buổi tồn: ✦
            {comboLiveStatus?.normalRemaining ?? 0} · ↻{comboLiveStatus?.retainRemaining ?? 0}). Mua gói mới hôm nay sẽ{' '}
            <strong>cứu toàn bộ buổi tồn</strong> (+1T/Mới · +25N/Dặm).
          </div>
        </div>
      )}

      {/* NÚT MUA THÊM GÓI COMBO — iOS Inset Grouped Cell */}
      {!hasAnySelectedCombo && (
        <div className={`pt-2 border-t border-[var(--mos-surface-border)]`}>
          <button
            type="button"
            onClick={() => handleOpenComboModal('upper')}
            className={`w-full p-3 rounded-2xl border flex items-center justify-between transition-all cursor-pointer active:scale-98 shadow-2xs group ${
              isDark
                ? 'bg-[#18181A] border-neutral-800 hover:border-amber-400/50'
                : 'bg-white border-neutral-200/90 hover:border-amber-300'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${
                  isDark ? 'bg-amber-950/60 border-amber-800/80' : 'bg-amber-50 border-amber-200/80'
                }`}
              >
                <ComboIcon className="w-3.5 h-3.5" />
              </div>
              <span className={`text-[13px] font-black ${isDark ? 'text-white' : 'text-neutral-800'}`}>+ Combo</span>
            </div>
            <div
              className={`flex items-center gap-1 text-[12px] font-bold transition-colors ${
                isDark ? 'text-neutral-400 group-hover:text-amber-300' : 'text-neutral-400 group-hover:text-amber-700'
              }`}
            >
              <span>Chọn gói</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </button>
        </div>
      )}

      {/* KHỐI COMBO ĐÃ CHỌN — Hỗ trợ mua nhiều gói & cộng dồn CVL/CVLL */}
      {hasAnySelectedCombo && (
        <div className="space-y-2">
          <SelectedComboCartList
            isDark={isDark}
            title="Combo Đã Chọn"
            items={cartItems}
            allUpperForBonus={selectedCombos || undefined}
            allUnderForBonus={selectedUnderCombos || undefined}
            showStaffRewards={showStaffRewards}
            onChangeQuantity={(id, nextQty, isUnder) => {
              if (isUnder) {
                if (onChangeUnderComboQty) onChangeUnderComboQty(id, nextQty);
                else if (nextQty <= 0) setSelectedUnderComboPkg(null);
              } else {
                if (onChangeUpperComboQty) onChangeUpperComboQty(id, nextQty);
                else if (nextQty <= 0) setSelectedNewComboPkg(null);
              }
            }}
            onRemoveItem={(id, isUnder) => {
              if (isUnder) {
                if (onRemoveUnderCombo) onRemoveUnderCombo(id);
                else setSelectedUnderComboPkg(null);
              } else {
                if (onRemoveUpperCombo) onRemoveUpperCombo(id);
                else setSelectedNewComboPkg(null);
              }
            }}
            onAddAnotherCombo={() => handleOpenComboModal('upper')}
            addAnotherLabel="+ Thêm gói Mi Trên / Dưới khác"
            totalAmountPrefix="+"
            compact
          />

          <div
            className={`rounded-2xl shadow-2xs overflow-hidden border divide-y text-[12px] ${
              isDark
                ? 'bg-[#18181A] border-neutral-800 divide-neutral-800'
                : 'bg-white border-neutral-200/90 divide-neutral-100'
            }`}
          >
            {selectedNewComboPkg && setUpperTodayUsageMode && (
              <div className="p-3 space-y-1">
                <div className="text-[11px] font-extrabold text-[var(--mos-text-muted)]">
                  Trạng thái trừ buổi hôm nay (Mi Trên):
                </div>
                <div className="pt-1.5 space-y-1.5">
                  <div
                    className={`grid ${isComboLive ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl border ${
                      isDark ? 'bg-[#121214] border-neutral-800' : 'bg-neutral-100/80 border-neutral-200/80'
                    }`}
                  >
                    {isComboLive ? (
                      <>
                        {(
                          [
                            { mode: 'USE_OLD_COMBO' as const, label: 'Trừ gói cũ (+1T)' },
                            { mode: 'USE_NEW_COMBO' as const, label: 'Trừ gói mới' },
                            { mode: 'RETAIL_OR_VOUCHER' as const, label: 'Đi lẻ (+1T+21N)' },
                          ] as const
                        ).map((opt) => {
                          const active = upperTodayUsageMode === opt.mode;
                          return (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() => setUpperTodayUsageMode(opt.mode)}
                              className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold leading-tight text-center transition-all cursor-pointer tabular-nums ${
                                active
                                  ? 'bg-mos-accent text-mos-on-accent shadow-2xs'
                                  : isDark
                                    ? 'text-neutral-400 hover:text-neutral-200'
                                    : 'text-neutral-600 hover:text-neutral-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </>
                    ) : (
                      <>
                        {(
                          [
                            { mode: 'USE_NEW_COMBO' as const, label: 'Trừ vào gói (0đ)' },
                            { mode: 'RETAIL_OR_VOUCHER' as const, label: 'Đi lẻ / Voucher (+21N)' },
                          ] as const
                        ).map((opt) => {
                          const active = upperTodayUsageMode === opt.mode;
                          return (
                            <button
                              key={opt.mode}
                              type="button"
                              onClick={() => setUpperTodayUsageMode(opt.mode)}
                              className={`py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold leading-tight text-center transition-all cursor-pointer tabular-nums ${
                                active
                                  ? 'bg-mos-accent text-mos-on-accent shadow-2xs'
                                  : isDark
                                    ? 'text-neutral-400 hover:text-neutral-200'
                                    : 'text-neutral-600 hover:text-neutral-900'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>

                  {selectedUpperExpiry && (
                    <div
                      className={`rounded-xl px-2.5 py-2 border text-[11px] space-y-0.5 tabular-nums ${
                        selectedUpperExpiry.revivedExpiredSessions > 0
                          ? isDark
                            ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : isDark
                            ? 'bg-neutral-900/90 border-neutral-800 text-neutral-200'
                            : 'bg-amber-50/60 border-amber-200/80 text-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-extrabold">
                          <CalendarClock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>HSD mới: {selectedUpperExpiry.dateExpiredDisplay}</span>
                        </span>
                        <span className="text-[10px] font-black text-amber-500">
                          Combo Mi Trên: {selectedUpperExpiry.combinedTotalAfterToday} buổi
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-medium leading-snug ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}
                      >
                        {selectedUpperExpiry.formulaSummaryVi}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedUnderComboPkg && setUnderTodayUsageMode && (
              <div className="p-3 space-y-1">
                <div className="text-[11px] font-extrabold text-[var(--mos-text-muted)]">
                  Trạng thái trừ buổi hôm nay (Mi Dưới):
                </div>
                <div className="pt-1.5 space-y-1.5">
                  <div
                    className={`grid ${hasUnderMinkCombo ? 'grid-cols-3' : 'grid-cols-2'} gap-1 p-1 rounded-xl border ${
                      isDark ? 'bg-[#121214] border-neutral-800' : 'bg-neutral-100/80 border-neutral-200/80'
                    }`}
                  >
                    {(hasUnderMinkCombo
                      ? [
                          { mode: 'USE_OLD_COMBO' as const, label: 'Trừ gói cũ (+1T)' },
                          { mode: 'USE_NEW_COMBO' as const, label: 'Trừ gói mới' },
                          { mode: 'RETAIL_OR_VOUCHER' as const, label: 'Đi lẻ (+1T+21N)' },
                        ]
                      : [
                          { mode: 'USE_NEW_COMBO' as const, label: 'Trừ vào gói (0đ)' },
                          { mode: 'RETAIL_OR_VOUCHER' as const, label: 'Đi lẻ / Voucher (+21N)' },
                        ]
                    ).map((opt) => {
                      const active = underTodayUsageMode === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => setUnderTodayUsageMode(opt.mode)}
                          className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold leading-tight text-center transition-all cursor-pointer tabular-nums ${
                            active
                              ? 'bg-purple-500 text-white shadow-2xs'
                              : isDark
                                ? 'text-neutral-400 hover:text-neutral-200'
                                : 'text-neutral-600 hover:text-neutral-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {selectedUnderExpiry && (
                    <div
                      className={`rounded-xl px-2.5 py-1.5 border text-[10.5px] space-y-0.5 tabular-nums ${
                        isDark
                          ? 'bg-neutral-900/90 border-neutral-800 text-neutral-200'
                          : 'bg-purple-50/60 border-purple-200/80 text-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-extrabold">
                        <span>HSD Mi Dưới: {selectedUnderExpiry.dateExpiredDisplay}</span>
                        <span className="text-[10px] text-purple-400">
                          Combo Mi Dưới: {selectedUnderExpiry.combinedTotalAfterToday} buổi
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-medium leading-snug ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}
                      >
                        {selectedUnderExpiry.formulaSummaryVi}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {isComboLive && (
        <button
          type="button"
          onClick={handleSubmit}
          className={`w-full py-2.5 px-3 rounded-xl font-extrabold text-[12px] flex items-center justify-center gap-1.5 shadow-sm active:scale-98 transition-all cursor-pointer ${
            totalUpgradeAmount > 0 || comboPurchaseTotal > 0
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-900/30'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }`}
        >
          {comboPurchaseTotal > 0 ? (
            <>
              <ComboIcon className="w-3.5 h-3.5" tone="inherit" />
              <span>Nhận Ca & Mua Combo (+{(totalUpgradeAmount + comboPurchaseTotal).toLocaleString('vi-VN')} đ)</span>
            </>
          ) : totalUpgradeAmount > 0 ? (
            <>
              <Sparkles className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Nhận Ca & Nâng Cấp (+{totalUpgradeAmount.toLocaleString('vi-VN')} đ)</span>
            </>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>Nhận Ca (Trừ 1 suất combo · 0đ)</span>
            </>
          )}
        </button>
      )}

      {!isComboLive && comboPurchaseTotal > 0 && (
        <button
          type="button"
          onClick={handleSubmit}
          className="w-full py-2.5 px-3 rounded-xl font-extrabold text-[12px] flex items-center justify-center gap-1.5 shadow-sm active:scale-98 transition-all cursor-pointer bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-black shadow-amber-900/30"
        >
          <ComboIcon className="w-3.5 h-3.5" tone="inherit" />
          <span>Nhận Ca & Mua Combo (+{comboPurchaseTotal.toLocaleString('vi-VN')} đ)</span>
        </button>
      )}
    </>
  );
}
