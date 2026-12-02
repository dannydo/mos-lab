'use client';

import React from 'react';
import { Building2, ChevronRight, Crown, Database, HeartHandshake, Layers, ShieldCheck, Star } from 'lucide-react';
import { AppleSurface } from './ApplePrimitives';
import {
  AUTONOMY_HARD_MAX_PCT,
  BRANCH_SPECS,
  CHO_BASE_SALARY_VND,
  COMBO_PROD_BONUS_RATE,
  CVLL_FIXED_COST_VND,
  CVL_FIXED_COST_VND,
  CV_FIXED_COST_VND,
  EMPLOYER_SS_FLOOR_VND,
  EMPLOYER_SS_MGMT_VND,
  LASH_PROD_BONUS_RATE,
  PILLAR_SPECS,
  formatK,
  formatM,
} from './fm-simulator.engine';

export function RulesBlueprintView({ compact, mode }: { readonly compact: boolean; readonly mode: 'fm' | 'pnl' }) {
  if (mode === 'pnl') {
    return (
      <div className={compact ? 'space-y-3' : 'grid grid-cols-2 gap-4'}>
        <AppleSurface className="space-y-3 p-4 sm:p-5">
          <div className="cp-text inline-flex items-center gap-2 text-xs font-semibold">
            <Database className="h-4 w-4 text-emerald-500" />
            <span>Hạch Toán Sàn Real-DB (0đ Lệch)</span>
          </div>
          <div className="cp-divider divide-y text-xs">
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Cứng + Phép + Phụ cấp (CV / CVL / CVLL)</span>
              <span className="cp-text font-medium tabular-nums">
                {formatM(CV_FIXED_COST_VND, 2)} · {formatM(CVL_FIXED_COST_VND, 2)} · {formatM(CVLL_FIXED_COST_VND, 2)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Thưởng Sản Lượng Mi</span>
              <span className="cp-text font-medium tabular-nums">
                {(LASH_PROD_BONUS_RATE * 100).toFixed(1)}% DT (ngoài Tip)
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Combo &amp; SP Phụ</span>
              <span className="cp-text font-medium tabular-nums">
                {(COMBO_PROD_BONUS_RATE * 100).toFixed(2)}% DT (T10 Verified)
              </span>
            </div>
          </div>
        </AppleSurface>

        <AppleSurface className="space-y-3 p-4 sm:p-5">
          <div className="cp-text inline-flex items-center gap-2 text-xs font-semibold">
            <Crown className="h-4 w-4 text-rose-500" />
            <span>CHO, Hòa Vốn &amp; BHXH</span>
          </div>
          <div className="cp-divider divide-y text-xs">
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Điểm Hòa Vốn (ĐT / EP)</span>
              <span className="cp-text font-medium tabular-nums">
                {formatM(BRANCH_SPECS.dt.breakevenVnd, 0)} · {formatM(BRANCH_SPECS.ep.breakevenVnd, 0)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Cứng CHO + Vượt Hòa Vốn</span>
              <span className="cp-text font-medium tabular-nums">
                {formatM(CHO_BASE_SALARY_VND, 0)} + 3M + 3% vượt BE
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted inline-flex items-center gap-1">
                <HeartHandshake className="h-3.5 w-3.5 text-blue-500" />
                <span>BHXH Doanh Nghiệp</span>
              </span>
              <span className="cp-text font-medium tabular-nums">
                {formatM(EMPLOYER_SS_FLOOR_VND, 2)}/Sàn · {formatM(EMPLOYER_SS_MGMT_VND, 2)}/QL
              </span>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <span className="cp-text-muted">Hub &amp; Spoke 100 Shop</span>
              <span className="cp-text font-medium tabular-nums">Vệ tinh 1 FM (+CVLL) · Lò Đúc 2 FM</span>
            </div>
          </div>
        </AppleSurface>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-3' : 'grid grid-cols-2 gap-4'}>
      <AppleSurface className="space-y-3 p-4 sm:p-5">
        <div className="cp-text inline-flex items-center gap-2 text-xs font-semibold">
          <Building2 className="h-4 w-4 text-blue-500" />
          <span>3 Cổng Điều Kiện FM</span>
        </div>
        <div className="cp-divider divide-y text-xs">
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">
              {BRANCH_SPECS.dt.name} ({BRANCH_SPECS.dt.beds} giường)
            </span>
            <span className="cp-text font-medium tabular-nums">Min {BRANCH_SPECS.dt.minCvsGate} CV (≥50% giường)</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">
              {BRANCH_SPECS.ep.name} ({BRANCH_SPECS.ep.beds} giường)
            </span>
            <span className="cp-text font-medium tabular-nums">Min {BRANCH_SPECS.ep.minCvsGate} CV (≥50% giường)</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">Tách 2 FM · Chuỗi 100 Shop</span>
            <span className="cp-text font-medium tabular-nums">Vệ tinh 1 FM (+2 CVLL) · Lò Đúc 2 FM (Pha 2)</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">% DT Mượt Theo Lấp Giường</span>
            <span className="cp-text font-medium tabular-nums">1.00% → 1.40% / FM × (REV/CV ÷ 48M · 0.70×–1.15×)</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">CV Mới ≤ 45N &amp; Đẻ Quân</span>
            <span className="cp-text font-medium tabular-nums">Miễn mẫu số 45N · Qua 60N +500K / +1M / +2M / +3M</span>
          </div>
        </div>
      </AppleSurface>

      <AppleSurface className="space-y-3 p-4 sm:p-5">
        <div className="cp-text inline-flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          <span>Đội Ngũ Tự Lái, Khiên &amp; Mây Đen</span>
        </div>
        <div className="cp-divider divide-y text-xs">
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">Trần Đội Ngũ Tự Lái</span>
            <span className="cp-text font-medium tabular-nums">Max {AUTONOMY_HARD_MAX_PCT}% (giữ ≥40% CV)</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">Hướng nghiệp CEO &amp; HR (Bắt buộc)</span>
            <span className="cp-text font-medium tabular-nums">Tối thiểu 3 buổi / tuần</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">4 Khiên Tuần (Quỹ Sao)</span>
            <span className="cp-text font-medium tabular-nums">25% Quỹ Sao / tuần · 0 Tiệc MXH = -1 Khiên</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">Trễ SOP &amp; Mây Đen Maps</span>
            <span className="cp-text font-medium tabular-nums">-200K / ca trễ · 3+ Mây Đen = 0★ Maps</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <span className="cp-text-muted">Quỹ Shop &amp; Weekly Quest</span>
            <span className="cp-text font-medium tabular-nums">Fun Fund + Quest (Rollover /dashboard/funds)</span>
          </div>
        </div>
      </AppleSurface>

      <AppleSurface className={compact ? 'p-4' : 'col-span-2 p-5'}>
        <div className="mb-3 flex items-center justify-between">
          <span className="cp-text inline-flex items-center gap-2 text-xs font-semibold">
            <Star className="h-4 w-4 text-amber-500" />
            <span>Bảng Thưởng 8 Trụ Cột Sao FM (Tối Đa 5.05M)</span>
          </span>
          <span className="cp-text-muted inline-flex items-center gap-1 text-[11px]">
            <Layers className="h-3 w-3" />
            <span>Không Lucky Wheel · HR &amp; CEO chỉnh Weekly Quest</span>
          </span>
        </div>

        <div className="cp-divider divide-y">
          {PILLAR_SPECS.map((p) => (
            <details key={p.key} className="group py-2.5">
              <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 text-xs">
                <span className="cp-text inline-flex items-center gap-1.5 font-medium">
                  <ChevronRight className="cp-text-muted h-3.5 w-3.5 transition-transform group-open:rotate-90" />
                  <span>{p.label}</span>
                </span>
                <span className="cp-text-muted font-medium tabular-nums">
                  {formatK(p.rewards[1])} · {formatK(p.rewards[2])} · {formatK(p.rewards[3])}
                </span>
              </summary>
              <p className="cp-text-muted mt-1.5 pl-5 text-[11px] font-normal">
                1★ {p.targets[0]} · 2★ {p.targets[1]} · 3★ {p.targets[2]} — {p.hint}
              </p>
            </details>
          ))}
        </div>
      </AppleSurface>
    </div>
  );
}
