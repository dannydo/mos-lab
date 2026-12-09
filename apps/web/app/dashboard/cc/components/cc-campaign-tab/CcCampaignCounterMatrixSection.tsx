'use client';

import React from 'react';
import { Button, Input, InputNumber, Select } from 'antd';
import { Calculator, FileText, Gift, Plus, Trash2 } from 'lucide-react';
import type { CcCounterGiftMatrixConfig, CcGiftMatrixTierDto } from '@mos-lab/shared';
import { AppIcon, StatusTag } from '~/components/ui';

interface CcCampaignCounterMatrixSectionProps {
  counter: CcCounterGiftMatrixConfig;
  setCounter: React.Dispatch<React.SetStateAction<CcCounterGiftMatrixConfig>>;
}

const GIFT_CARD_OPTIONS = ['Phổ Thông', 'Phổ Thông Đặc Biệt', 'Thương Gia', 'Hạng Nhất'];

function emptyTier(order: number): CcGiftMatrixTierDto {
  return {
    tierOrder: order,
    thresholdAmount: 2_000_000,
    thresholdLabel: '2tr',
    existingPackageGiftLabel: 'Gift Card Phổ Thông',
    existingGiftCardTier: 'Phổ Thông',
    existingBuddyTicketCount: 0,
    existingVoucherLabel: null,
    walkInGiftLabel: 'Gift Card Phổ Thông',
    walkInGiftCardTier: 'Phổ Thông',
    walkInBuddyTicketCount: 0,
    walkInVoucherLabel: null,
  };
}

export function CcCampaignCounterMatrixSection({ counter, setCounter }: CcCampaignCounterMatrixSectionProps) {
  const handleRecalculateTargets = () => {
    setCounter((prev) => {
      const monthlyPerCcTarget = Math.round(prev.dailyPerCcTarget * prev.workingDays);
      const teamDailyTarget = Math.round(prev.dailyPerCcTarget * prev.teamSize);
      const monthlyTotalTarget = Math.round(teamDailyTarget * prev.workingDays);
      return { ...prev, monthlyPerCcTarget, teamDailyTarget, monthlyTotalTarget };
    });
  };

  const handleTierChange = (idx: number, patch: Partial<CcGiftMatrixTierDto>) => {
    setCounter((prev) => {
      const next = [...prev.tiers];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, tiers: next };
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm flex items-center gap-2 text-slate-800 dark:text-slate-100">
            <AppIcon icon={FileText} size="action" className="text-emerald-500" />
            <span>Bảng Target Tháng & Thông Điệp Chiến Dịch</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusTag status="gold" label="Quy tắc: Mốc cao nhất · Không cộng dồn" />
            <Button
              size="small"
              icon={<AppIcon icon={Calculator} size="disclosure" />}
              onClick={handleRecalculateTargets}
            >
              Tính tự động Target
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Target / CC / Ngày công
            </label>
            <InputNumber
              min={0}
              step={500_000}
              value={counter.dailyPerCcTarget}
              formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
              parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
              onChange={(v) => setCounter((c) => ({ ...c, dailyPerCcTarget: Number(v || 0) }))}
              className="w-full tabular-nums"
              addonAfter="đ"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Số ngày công / tháng
            </label>
            <InputNumber
              min={1}
              max={31}
              value={counter.workingDays}
              onChange={(v) => setCounter((c) => ({ ...c, workingDays: Number(v || 26) }))}
              className="w-full tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Target / CC / Tháng
            </label>
            <InputNumber
              min={0}
              step={5_000_000}
              value={counter.monthlyPerCcTarget}
              formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
              parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
              onChange={(v) => setCounter((c) => ({ ...c, monthlyPerCcTarget: Number(v || 0) }))}
              className="w-full tabular-nums"
              addonAfter="đ"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Số CC trong Team
            </label>
            <InputNumber
              min={1}
              max={50}
              value={counter.teamSize}
              onChange={(v) => setCounter((c) => ({ ...c, teamSize: Number(v || 4) }))}
              className="w-full tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Target Team / Ngày
            </label>
            <InputNumber
              min={0}
              step={5_000_000}
              value={counter.teamDailyTarget}
              formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
              parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
              onChange={(v) => setCounter((c) => ({ ...c, teamDailyTarget: Number(v || 0) }))}
              className="w-full tabular-nums"
              addonAfter="đ"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Tổng Target Tháng (Team)
            </label>
            <InputNumber
              min={0}
              step={50_000_000}
              value={counter.monthlyTotalTarget}
              formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
              parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
              onChange={(v) => setCounter((c) => ({ ...c, monthlyTotalTarget: Number(v || 0) }))}
              className="w-full tabular-nums font-bold"
              addonAfter="đ"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Nhãn nhóm 1 (Khách còn gói)
            </label>
            <Input
              value={counter.existingGroupLabel}
              onChange={(e) => setCounter((c) => ({ ...c, existingGroupLabel: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Nhãn nhóm 2 (Khách lẻ)
            </label>
            <Input
              value={counter.walkInGroupLabel}
              onChange={(e) => setCounter((c) => ({ ...c, walkInGroupLabel: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Thông điệp chiến dịch tại quầy
          </label>
          <Input.TextArea
            rows={2}
            value={counter.campaignMessage}
            onChange={(e) => setCounter((c) => ({ ...c, campaignMessage: e.target.value }))}
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm flex items-center gap-2 text-slate-800 dark:text-slate-100">
            <AppIcon icon={Gift} size="action" className="text-amber-500" />
            <span>Ma trận Quà tặng theo Giá trị thực thanh toán ({counter.tiers.length} mốc)</span>
          </div>
          <Button
            size="small"
            type="dashed"
            icon={<AppIcon icon={Plus} size="disclosure" />}
            onClick={() =>
              setCounter((c) => ({
                ...c,
                tiers: [...c.tiers, emptyTier(c.tiers.length + 1)],
              }))
            }
          >
            Thêm mốc thanh toán
          </Button>
        </div>

        <div className="flex flex-col gap-3">
          {counter.tiers.map((tier, idx) => (
            <div
              key={`${idx}-${tier.thresholdAmount}`}
              className="rounded-lg border border-slate-200 dark:border-white/10 p-3 bg-slate-50/70 dark:bg-white/[0.02] flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    Mốc #{idx + 1}
                  </span>
                  <InputNumber
                    min={0}
                    step={500_000}
                    value={tier.thresholdAmount}
                    formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '0')}
                    parser={(v) => Number(String(v || '0').replace(/,/g, ''))}
                    onChange={(v) => handleTierChange(idx, { thresholdAmount: Number(v || 0) })}
                    className="w-44 tabular-nums"
                    addonAfter="đ"
                  />
                  <Input
                    value={tier.thresholdLabel || ''}
                    onChange={(e) => handleTierChange(idx, { thresholdLabel: e.target.value })}
                    placeholder="Nhãn (VD: 2tr)"
                    className="w-24"
                  />
                </div>
                <Button
                  size="small"
                  danger
                  type="text"
                  disabled={counter.tiers.length <= 1}
                  icon={<AppIcon icon={Trash2} size="disclosure" />}
                  onClick={() =>
                    setCounter((c) => ({
                      ...c,
                      tiers: c.tiers.filter((_, i) => i !== idx),
                    }))
                  }
                >
                  Xóa mốc
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-md border border-emerald-200/80 dark:border-emerald-500/25 p-2.5 bg-emerald-50/40 dark:bg-emerald-500/5 flex flex-col gap-2">
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Nhóm 1: Khách còn gói (Renew sớm)
                  </div>
                  <Input
                    value={tier.existingPackageGiftLabel}
                    onChange={(e) => handleTierChange(idx, { existingPackageGiftLabel: e.target.value })}
                    placeholder="Mô tả trọn bộ quà mốc này..."
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <Select
                      allowClear
                      value={tier.existingGiftCardTier || undefined}
                      onChange={(v) => handleTierChange(idx, { existingGiftCardTier: v || null })}
                      placeholder="Gift Card"
                      getPopupContainer={(n) => n.parentElement || document.body}
                      options={GIFT_CARD_OPTIONS.map((g) => ({ value: g, label: g }))}
                    />
                    <InputNumber
                      min={0}
                      max={10}
                      value={tier.existingBuddyTicketCount}
                      onChange={(v) => handleTierChange(idx, { existingBuddyTicketCount: Number(v || 0) })}
                      addonAfter="Buddy"
                      className="w-full tabular-nums"
                    />
                    <Input
                      value={tier.existingVoucherLabel || ''}
                      onChange={(e) => handleTierChange(idx, { existingVoucherLabel: e.target.value || null })}
                      placeholder="Yeppeum 390K"
                    />
                  </div>
                </div>

                <div className="rounded-md border border-sky-200/80 dark:border-sky-500/25 p-2.5 bg-sky-50/40 dark:bg-sky-500/5 flex flex-col gap-2">
                  <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                    Nhóm 2: Khách lẻ (Mở gói mới)
                  </div>
                  <Input
                    value={tier.walkInGiftLabel}
                    onChange={(e) => handleTierChange(idx, { walkInGiftLabel: e.target.value })}
                    placeholder="Mô tả trọn bộ quà mốc này..."
                  />
                  <div className="grid grid-cols-3 gap-1.5">
                    <Select
                      allowClear
                      value={tier.walkInGiftCardTier || undefined}
                      onChange={(v) => handleTierChange(idx, { walkInGiftCardTier: v || null })}
                      placeholder="Gift Card"
                      getPopupContainer={(n) => n.parentElement || document.body}
                      options={GIFT_CARD_OPTIONS.map((g) => ({ value: g, label: g }))}
                    />
                    <InputNumber
                      min={0}
                      max={10}
                      value={tier.walkInBuddyTicketCount}
                      onChange={(v) => handleTierChange(idx, { walkInBuddyTicketCount: Number(v || 0) })}
                      addonAfter="Buddy"
                      className="w-full tabular-nums"
                    />
                    <Input
                      value={tier.walkInVoucherLabel || ''}
                      onChange={(e) => handleTierChange(idx, { walkInVoucherLabel: e.target.value || null })}
                      placeholder="Yeppeum 550K"
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
