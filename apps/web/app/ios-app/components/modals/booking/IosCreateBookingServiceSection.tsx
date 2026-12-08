'use client';

import React from 'react';
import { Scissors, Search } from 'lucide-react';
import { ComboIcon } from '~/components/ui';
import { removeVietnameseTones, type IosBookingServiceCatalogItem } from '@mos-lab/shared';
import type { IosCreateBookingKind } from './IosCreateBookingSheet';
import { filterLashServicesExcludingRemoval } from './iosCreateBookingHelpers';

interface IosCreateBookingServiceSectionProps {
  isDark: boolean;
  bookingKind: IosCreateBookingKind;
  services: IosBookingServiceCatalogItem[];
  selectedService: IosBookingServiceCatalogItem;
  onSelectService: (svc: IosBookingServiceCatalogItem) => void;
  serviceSearch: string;
  onChangeServiceSearch: (val: string) => void;
  suggestedServiceId?: number;
  suggestedReasonLabel?: string;
}

export function IosCreateBookingServiceSection({
  isDark,
  bookingKind,
  services,
  selectedService,
  onSelectService,
  serviceSearch,
  onChangeServiceSearch,
  suggestedServiceId,
  suggestedReasonLabel,
}: IosCreateBookingServiceSectionProps) {
  if (bookingKind === 'PACKAGE_SALE_LOG') {
    return (
      <div
        className={`rounded-2xl border p-3 space-y-1 ${
          isDark
            ? 'bg-emerald-950/25 border-emerald-500/40 text-emerald-100'
            : 'bg-emerald-50 border-emerald-300 text-emerald-950'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-black flex items-center gap-1.5">
            <ComboIcon className="w-4 h-4 text-emerald-500 shrink-0" />
            Lịch Log Bán Gói · Không làm mi
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 tabular-nums">
            0đ công mi
          </span>
        </div>
        <p className="text-[11px] leading-relaxed opacity-85">
          Tạo đơn <span className="font-bold">Log</span> (bỏ qua 7 chỉ số đo mi &amp; chụp ảnh), vào thẳng bước{' '}
          <span className="font-bold">Chọn Combo / Dưỡng mi &amp; Thanh toán</span>. Không trừ buổi gói mới mua.
        </p>
      </div>
    );
  }

  if (bookingKind === 'REMOVAL') {
    const removalSvc = services.find((s) => s.serviceType === 'Removal' || s.serviceId === 8);
    return (
      <div
        className={`rounded-2xl border p-3 space-y-1 ${
          isDark ? 'bg-rose-950/25 border-rose-500/40 text-rose-100' : 'bg-rose-50 border-rose-300 text-rose-950'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-black flex items-center gap-1.5">
            <Scissors className="w-4 h-4 text-rose-500 shrink-0" />
            Tháo Mi (Removal) · {removalSvc?.durationMinute ?? 30} phút
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/20 text-rose-500 tabular-nums">
            {(removalSvc?.price ?? 100000).toLocaleString('vi-VN')}đ
          </span>
        </div>
        <p className="text-[11px] leading-relaxed opacity-85">
          Tạo lịch hẹn <span className="font-bold">Tháo Mi</span> (không nối mi mới, không trừ buổi gói Combo Nối/Dặm
          đang có).
        </p>
      </div>
    );
  }

  const normalizedQuery = removeVietnameseTones(serviceSearch);
  const lashOnlyServices = filterLashServicesExcludingRemoval(services);
  const filteredServices = lashOnlyServices
    .filter((svc) => !normalizedQuery || removeVietnameseTones(svc.serviceName).includes(normalizedQuery))
    .slice(0, normalizedQuery ? 60 : 40);

  return (
    <div className="space-y-1.5">
      <label className="block text-[11px] font-extrabold uppercase tracking-wider opacity-70">
        Dịch vụ nối mi dự kiến
      </label>
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
        <input
          type="text"
          value={serviceSearch}
          onChange={(e) => onChangeServiceSearch(e.target.value)}
          placeholder="Tìm dịch vụ (vd: HyperLight, Classic, Flawless Mink...)"
          className={`w-full pl-8 pr-2.5 py-1.5 rounded-xl border text-[12px] font-medium focus:outline-none focus:border-amber-500 ${
            isDark
              ? 'bg-neutral-900 border-neutral-800 text-white placeholder-neutral-500'
              : 'bg-neutral-50 border-neutral-200 text-neutral-900 placeholder-neutral-400'
          }`}
        />
      </div>
      <div className="max-h-40 overflow-y-auto grid grid-cols-1 gap-1.5 pr-0.5">
        {filteredServices.map((svc) => {
          const active = selectedService.serviceId === svc.serviceId;
          const isUnderOnly = svc.serviceGroup === 'LashesUnder' || /chỉ\s*mi\s*dưới|mi\s*dưới/i.test(svc.serviceName);
          const isSuggested = suggestedServiceId === svc.serviceId && Boolean(suggestedReasonLabel);
          return (
            <button
              key={svc.serviceId}
              type="button"
              onClick={() => onSelectService(svc)}
              className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                active
                  ? isDark
                    ? 'bg-amber-950/40 border-amber-400 text-white'
                    : 'bg-amber-50 border-amber-500 text-neutral-900'
                  : isDark
                    ? 'bg-neutral-900/60 border-neutral-800 text-neutral-200'
                    : 'bg-neutral-50 border-neutral-200 text-neutral-800'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[12px] font-bold truncate">{svc.serviceName}</span>
                  {isSuggested && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/20 text-emerald-500 shrink-0">
                      {suggestedReasonLabel}
                    </span>
                  )}
                  {isUnderOnly && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-purple-500/15 text-purple-400 shrink-0">
                      Mi Dưới
                    </span>
                  )}
                </div>
                <div className="text-[10px] opacity-70 tabular-nums">{svc.durationMinute} phút</div>
              </div>
              <span className="text-[12px] font-black text-amber-500 tabular-nums shrink-0">
                {svc.price.toLocaleString('vi-VN')}đ
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
