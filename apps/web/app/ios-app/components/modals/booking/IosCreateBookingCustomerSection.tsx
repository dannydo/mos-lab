'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Gem,
  Loader2,
  Search,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { IosBookingItem, IosCustomerLookupCandidate } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import type { IosReferrerLookupResult } from '~/lib/api/ios.api';

interface IosCreateBookingCustomerSectionProps {
  isDark: boolean;
  isSimulationMode: boolean;
  rebookFromBooking?: IosBookingItem | null;
  customerMode: 'EXISTING' | 'NEW';
  onChangeCustomerMode: (mode: 'EXISTING' | 'NEW') => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  lookupResults: IosCustomerLookupCandidate[];
  lookupLoading: boolean;
  selectedCandidate: IosCustomerLookupCandidate | null;
  onSelectCandidate: (candidate: IosCustomerLookupCandidate | null) => void;
  newCustomerName: string;
  onChangeNewCustomerName: (v: string) => void;
  newCustomerPhone: string;
  onChangeNewCustomerPhone: (v: string) => void;
  customerDateOfBirth: string;
  onChangeCustomerDateOfBirth: (v: string) => void;
  referrerPhone: string;
  onChangeReferrerPhone: (v: string) => void;
  onSwitchToNewFromSearch: () => void;
}

export function IosCreateBookingCustomerSection({
  isDark,
  isSimulationMode,
  rebookFromBooking,
  customerMode,
  onChangeCustomerMode,
  searchQuery,
  onChangeSearchQuery,
  lookupResults,
  lookupLoading,
  selectedCandidate,
  onSelectCandidate,
  newCustomerName,
  onChangeNewCustomerName,
  newCustomerPhone,
  onChangeNewCustomerPhone,
  customerDateOfBirth,
  onChangeCustomerDateOfBirth,
  referrerPhone,
  onChangeReferrerPhone,
  onSwitchToNewFromSearch,
}: IosCreateBookingCustomerSectionProps) {
  const [showOptionalMeta, setShowOptionalMeta] = useState(false);
  const [duplicateMatch, setDuplicateMatch] = useState<IosCustomerLookupCandidate | null>(null);
  const [referrerMatch, setReferrerMatch] = useState<IosReferrerLookupResult | null>(null);
  const [referrerChecking, setReferrerChecking] = useState(false);
  const [referrerError, setReferrerError] = useState<string | null>(null);

  // Proactive duplicate phone check when typing New Customer phone
  useEffect(() => {
    if (customerMode !== 'NEW' || rebookFromBooking) {
      setDuplicateMatch(null);
      return;
    }
    const digits = newCustomerPhone.replace(/\D/g, '');
    if (digits.length < 8) {
      setDuplicateMatch(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void apiClient.ios
        .lookupCustomers(digits)
        .then((res) => {
          if (!cancelled && res.success && Array.isArray(res.customers) && res.customers.length > 0) {
            setDuplicateMatch(res.customers[0]);
          } else if (!cancelled) {
            setDuplicateMatch(null);
          }
        })
        .catch(() => {
          if (!cancelled) setDuplicateMatch(null);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerMode, newCustomerPhone, rebookFromBooking]);

  // Debounced referrer lookup when optional referrer phone is typed
  useEffect(() => {
    if (customerMode !== 'NEW' || !showOptionalMeta) return;
    const digits = referrerPhone.replace(/\D/g, '');
    if (digits.length < 8) {
      setReferrerMatch(null);
      setReferrerError(null);
      return;
    }
    let cancelled = false;
    setReferrerChecking(true);
    setReferrerError(null);
    const timer = setTimeout(() => {
      void apiClient.ios
        .lookupReferrerByPhone(digits)
        .then((res) => {
          if (cancelled) return;
          if (res.success && res.referrer) {
            setReferrerMatch(res.referrer);
            setReferrerError(null);
          } else {
            setReferrerMatch(null);
            setReferrerError(res.error || 'Chưa tìm thấy người giới thiệu với SĐT này.');
          }
        })
        .catch(() => {
          if (!cancelled) {
            setReferrerMatch(null);
            setReferrerError('Không thể tra cứu người giới thiệu lúc này.');
          }
        })
        .finally(() => {
          if (!cancelled) setReferrerChecking(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerMode, showOptionalMeta, referrerPhone]);

  if (rebookFromBooking) {
    return (
      <div
        className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${
          isDark
            ? 'bg-amber-950/25 border-amber-500/40 text-amber-100'
            : 'bg-amber-50 border-amber-300 text-neutral-900'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <UserCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="text-[12.5px] font-black truncate">{rebookFromBooking.customerName}</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 tabular-nums leading-none">
              Lần {Math.max(1, rebookFromBooking.customerVisits || 1)}
            </span>
            {rebookFromBooking.comboLiveStatus?.isComboLive && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 tabular-nums leading-none">
                Combo {rebookFromBooking.comboLiveStatus.remainingSessions}
              </span>
            )}
          </div>
          <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
            {rebookFromBooking.customerPhone} · Đặt lịch hẹn kế tiếp
          </div>
        </div>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-black shrink-0">
          Re-book
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Search-first vs New Customer toggle */}
      <div
        className={`grid grid-cols-2 gap-1 p-1 rounded-2xl border ${
          isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-neutral-100 border-neutral-200'
        }`}
      >
        <button
          type="button"
          onClick={() => onChangeCustomerMode('EXISTING')}
          className={`py-2 px-3 rounded-xl text-[12px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            customerMode === 'EXISTING'
              ? 'bg-mos-accent text-mos-on-accent shadow-xs'
              : isDark
                ? 'text-neutral-400 hover:text-white'
                : 'text-neutral-600 hover:text-black'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Tìm Khách Quen</span>
        </button>
        <button
          type="button"
          onClick={onSwitchToNewFromSearch}
          className={`py-2 px-3 rounded-xl text-[12px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            customerMode === 'NEW'
              ? 'bg-mos-accent text-mos-on-accent shadow-xs'
              : isDark
                ? 'text-neutral-400 hover:text-white'
                : 'text-neutral-600 hover:text-black'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>+ Tạo Khách Mới (Lần 1)</span>
        </button>
      </div>

      {customerMode === 'EXISTING' ? (
        <div className="space-y-2">
          {selectedCandidate ? (
            <div
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                isDark ? 'bg-amber-950/45 border-amber-400 text-white' : 'bg-amber-50 border-amber-500 text-neutral-900'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Check className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-[12.5px] font-black truncate">{selectedCandidate.fullName}</span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 tabular-nums leading-none">
                    Lần {Math.max(1, selectedCandidate.customerVisits || 1)}
                  </span>
                  {selectedCandidate.hasActiveCombo && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 tabular-nums leading-none">
                      Combo {selectedCandidate.remainingSessions ?? 0}
                    </span>
                  )}
                </div>
                <div className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
                  {selectedCandidate.maskedPhone} ·{' '}
                  {selectedCandidate.naturalLashRecorded ? 'Đã có hồ sơ mi thật' : 'Chưa đo mi thật'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectCandidate(null)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer border ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                    : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                Đổi khách
              </button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onChangeSearchQuery(e.target.value)}
                  placeholder="Nhập SĐT hoặc Tên khách (vd: 0909..., Ngọc Phạm)..."
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-[12.5px] font-medium focus:outline-none focus:border-amber-500 ${
                    isDark
                      ? 'bg-neutral-900 border-neutral-800 text-white placeholder-neutral-500'
                      : 'bg-neutral-50 border-neutral-200 text-neutral-900 placeholder-neutral-400'
                  }`}
                />
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
                {lookupLoading ? (
                  <div className="py-4 text-center text-[11.5px] text-neutral-400 flex items-center justify-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                    <span>Đang tìm khách hàng real-time...</span>
                  </div>
                ) : searchQuery.trim().length < 2 ? (
                  <div className="py-3 text-center text-[11.5px] text-neutral-400">
                    Gõ ít nhất 2 ký tự (SĐT hoặc tên) để tra cứu, hoặc chọn tab tạo mới ở trên.
                  </div>
                ) : lookupResults.length === 0 ? (
                  <div className="py-3 text-center text-[11.5px] text-neutral-400">
                    Chưa thấy khách phù hợp với &ldquo;{searchQuery.trim()}&rdquo;. Bấm{' '}
                    <span className="font-bold text-amber-500">+ Tạo Khách Mới (Lần 1)</span> để điền sẵn.
                  </div>
                ) : (
                  lookupResults.map((c) => (
                    <button
                      key={c.customerId}
                      type="button"
                      onClick={() => onSelectCandidate(c)}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        isDark
                          ? 'bg-neutral-900/70 border-neutral-800 hover:border-amber-500/60'
                          : 'bg-white border-neutral-200 hover:border-amber-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[12.5px] font-black truncate">{c.fullName}</span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-500 tabular-nums leading-none">
                            Lần {Math.max(1, c.customerVisits || 1)}
                          </span>
                          {c.hasActiveCombo && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 tabular-nums leading-none">
                              Combo {c.remainingSessions ?? 0}
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 tabular-nums ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}
                        >
                          {c.maskedPhone} · {c.naturalLashRecorded ? 'Đã có hồ sơ mi thật' : 'Chưa đo mi thật'}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] font-bold mb-1 opacity-75">Tên khách hàng mới *</label>
            <input
              type="text"
              value={newCustomerName}
              onChange={(e) => onChangeNewCustomerName(e.target.value)}
              placeholder="Ví dụ: Chị Bảo Ngọc (Tập luyện)"
              className={`w-full px-3 py-2.5 rounded-xl border text-[12.5px] font-semibold focus:outline-none focus:border-amber-500 ${
                isDark
                  ? 'bg-neutral-900 border-neutral-800 text-white'
                  : 'bg-neutral-50 border-neutral-200 text-neutral-900'
              }`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold mb-1 opacity-75">
              Số điện thoại {isSimulationMode ? '(Tùy chọn trong Mô phỏng)' : '*'}
            </label>
            <input
              type="tel"
              value={newCustomerPhone}
              onChange={(e) => onChangeNewCustomerPhone(e.target.value)}
              placeholder="090xxxxxxx"
              className={`w-full px-3 py-2.5 rounded-xl border text-[12.5px] font-semibold tabular-nums focus:outline-none focus:border-amber-500 ${
                isDark
                  ? 'bg-neutral-900 border-neutral-800 text-white'
                  : 'bg-neutral-50 border-neutral-200 text-neutral-900'
              }`}
            />
          </div>

          {duplicateMatch && (
            <div
              data-testid="duplicate-phone-warning"
              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                isDark
                  ? 'bg-amber-950/40 border-amber-500/60 text-amber-200'
                  : 'bg-amber-50 border-amber-400 text-amber-950'
              }`}
            >
              <div className="min-w-0 flex items-start gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-[11px] leading-snug">
                  SĐT này đã thuộc về khách <span className="font-black">{duplicateMatch.fullName}</span> (Lần{' '}
                  {duplicateMatch.customerVisits}).
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectCandidate(duplicateMatch);
                  onChangeCustomerMode('EXISTING');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-mos-accent text-mos-on-accent text-[11px] font-black shrink-0 cursor-pointer"
              >
                Chọn khách quen này
              </button>
            </div>
          )}

          {/* Collapsible Optional Metadata: DOB & Referrer */}
          <div
            className={`rounded-xl border ${
              isDark ? 'border-neutral-800 bg-neutral-900/50' : 'border-neutral-200 bg-neutral-50'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowOptionalMeta((prev) => !prev)}
              className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold opacity-85 cursor-pointer"
            >
              <span>Thêm ngày sinh &amp; người giới thiệu (tùy chọn)</span>
              {showOptionalMeta ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showOptionalMeta && (
              <div className="px-3 pb-3 pt-1 space-y-2 border-t border-neutral-200/20">
                <div>
                  <label className="text-[11px] font-bold opacity-75 flex items-center gap-1 mb-1">
                    <Calendar className="w-3 h-3" /> Ngày sinh (Ưu đãi sinh nhật)
                  </label>
                  <input
                    type="date"
                    value={customerDateOfBirth}
                    onChange={(e) => onChangeCustomerDateOfBirth(e.target.value)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold tabular-nums focus:outline-none ${
                      isDark
                        ? 'bg-neutral-900 border-neutral-800 text-white'
                        : 'bg-white border-neutral-200 text-neutral-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold opacity-75 flex items-center gap-1 mb-1">
                    <Gem className="w-3 h-3 text-cyan-400" /> SĐT người giới thiệu (Nhận Kim Cương)
                  </label>
                  <input
                    type="tel"
                    value={referrerPhone}
                    onChange={(e) => onChangeReferrerPhone(e.target.value)}
                    placeholder="Nhập SĐT khách cũ đã giới thiệu..."
                    className={`w-full px-2.5 py-1.5 rounded-lg border text-[12px] font-semibold tabular-nums focus:outline-none ${
                      isDark
                        ? 'bg-neutral-900 border-neutral-800 text-white'
                        : 'bg-white border-neutral-200 text-neutral-900'
                    }`}
                  />
                  {referrerChecking && (
                    <div className="text-[10.5px] text-neutral-400 mt-1 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Đang kiểm tra người giới thiệu...
                    </div>
                  )}
                  {referrerMatch && (
                    <div className="text-[10.5px] text-emerald-500 font-bold mt-1">
                      ✓ Người giới thiệu: {referrerMatch.name}
                    </div>
                  )}
                  {referrerError && <div className="text-[10.5px] text-amber-500 mt-1">{referrerError}</div>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
