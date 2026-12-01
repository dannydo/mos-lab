'use client';

import React from 'react';
import { Form, Select } from 'antd';
import { Gift, Globe2, Users } from 'lucide-react';
import FilterSectionHeader from '~/components/filters/FilterSectionHeader';
import RangeFilterField from '~/components/filters/RangeFilterField';
import { AppIcon } from '~/components/ui';
import {
  AGE_PRESETS,
  BIRTHDAY_PRESETS,
  DOB_MONTH_OPTIONS,
  FOREIGN_FILTER_OPTIONS,
  PROMO_USED_OPTIONS,
  REFERRAL_USED_OPTIONS,
} from './constants';
import { FilterQuickChips } from './FilterQuickChips';
import type { CustomerFiltersProps } from './types';

export type CustomerPersonalAndPromoSectionProps = Pick<
  CustomerFiltersProps,
  | 'themeMode'
  | 'dobMonth'
  | 'setDobMonth'
  | 'birthdayPreset'
  | 'setBirthdayPreset'
  | 'ageMin'
  | 'setAgeMin'
  | 'ageMax'
  | 'setAgeMax'
  | 'isForeignFilter'
  | 'setIsForeignFilter'
  | 'promoUsed'
  | 'setPromoUsed'
  | 'promoCountMin'
  | 'setPromoCountMin'
  | 'promoCountMax'
  | 'setPromoCountMax'
  | 'referralUsed'
  | 'setReferralUsed'
  | 'referralCountMin'
  | 'setReferralCountMin'
  | 'referralCountMax'
  | 'setReferralCountMax'
  | 'setActiveFilterId'
>;

export const CustomerPersonalAndPromoSection: React.FC<CustomerPersonalAndPromoSectionProps> = ({
  themeMode,
  dobMonth,
  setDobMonth,
  birthdayPreset,
  setBirthdayPreset,
  ageMin,
  setAgeMin,
  ageMax,
  setAgeMax,
  isForeignFilter,
  setIsForeignFilter,
  promoUsed,
  setPromoUsed,
  promoCountMin,
  setPromoCountMin,
  promoCountMax,
  setPromoCountMax,
  referralUsed,
  setReferralUsed,
  referralCountMin,
  setReferralCountMin,
  referralCountMax,
  setReferralCountMax,
  setActiveFilterId,
}) => {
  const labelClass = 'text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="flex flex-col gap-4">
      {/* SINH NHẬT, ĐỘ TUỔI & QUỐC TỊCH */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Gift} size={14} />}
          title="Sinh nhật, Độ tuổi & Quốc tịch"
          themeMode={themeMode}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className={`mb-1.5 ${labelClass}`}>Tháng sinh nhật</div>
            <Select
              aria-label="Lọc theo tháng sinh nhật"
              allowClear
              placeholder="Chọn tháng"
              value={dobMonth ? String(dobMonth) : undefined}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              onChange={(val) => {
                setDobMonth?.(val ? parseInt(val, 10) : undefined);
                setBirthdayPreset?.(undefined);
                setActiveFilterId(null);
              }}
              className="mb-2 w-full"
              options={DOB_MONTH_OPTIONS}
            />
            <FilterQuickChips
              size="xs"
              ariaLabel="Chọn nhanh sinh nhật"
              options={BIRTHDAY_PRESETS.map((p) => ({ key: p.value, label: p.label }))}
              isSelected={(key) => birthdayPreset === key}
              onToggle={(key) => {
                const presetVal = key as 'today' | 'this_month' | 'next_month';
                if (birthdayPreset === presetVal) {
                  setBirthdayPreset?.(undefined);
                } else {
                  setBirthdayPreset?.(presetVal);
                  setDobMonth?.(undefined);
                }
                setActiveFilterId(null);
              }}
            />
          </div>

          <div>
            <RangeFilterField
              minLabel="Tuổi tối thiểu"
              maxLabel="Tuổi tối đa"
              minPlaceholder="Min (VD: 20)"
              maxPlaceholder="Max (VD: 35)"
              minValue={ageMin}
              maxValue={ageMax}
              onChangeMin={(val) => {
                setAgeMin?.(val);
                setActiveFilterId(null);
              }}
              onChangeMax={(val) => {
                setAgeMax?.(val);
                setActiveFilterId(null);
              }}
              themeMode={themeMode}
            />
            <div className="mt-2">
              <FilterQuickChips
                size="xs"
                ariaLabel="Chọn nhanh khoảng tuổi"
                options={AGE_PRESETS.map((p) => ({ key: p.label, label: p.label }))}
                isSelected={(key) => {
                  const p = AGE_PRESETS.find((item) => item.label === key);
                  return Boolean(p && ageMin === p.min && ageMax === p.max);
                }}
                onToggle={(key) => {
                  const p = AGE_PRESETS.find((item) => item.label === key);
                  if (!p) return;
                  if (ageMin === p.min && ageMax === p.max) {
                    setAgeMin?.(undefined);
                    setAgeMax?.(undefined);
                  } else {
                    setAgeMin?.(p.min);
                    setAgeMax?.(p.max);
                  }
                  setActiveFilterId(null);
                }}
              />
            </div>
          </div>
        </div>

        <div className="mt-3.5 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800">
          <Form.Item
            label={
              <span className={`inline-flex items-center gap-1.5 ${labelClass}`}>
                <AppIcon icon={Globe2} size={13} />
                <span>Phân loại Quốc tịch</span>
              </span>
            }
            className="mb-0"
          >
            <Select
              aria-label="Lọc theo quốc tịch khách hàng"
              value={isForeignFilter || 'all'}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              onChange={(val) => {
                setIsForeignFilter?.(val as 'all' | 'foreign' | 'local');
                setActiveFilterId(null);
              }}
              className="w-full"
              options={FOREIGN_FILTER_OPTIONS}
            />
          </Form.Item>
        </div>
      </div>

      {/* KHUYẾN MÃI & GIỚI THIỆU BẠN */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <FilterSectionHeader
            icon={<AppIcon icon={Gift} size={14} />}
            title="Khuyến mãi & Ưu đãi"
            themeMode={themeMode}
          />
          <Form.Item label={<span className={labelClass}>Trạng thái dùng Khuyến mãi</span>} className="mb-2">
            <Select
              aria-label="Lọc trạng thái dùng khuyến mãi"
              value={promoUsed}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              className="w-full"
              onChange={(val) => {
                setPromoUsed(val);
                setActiveFilterId(null);
                if (val !== 'yes') {
                  setPromoCountMin(undefined);
                  setPromoCountMax(undefined);
                }
              }}
              options={PROMO_USED_OPTIONS}
            />
          </Form.Item>
          {promoUsed === 'yes' && (
            <RangeFilterField
              minLabel="Dùng tối thiểu"
              maxLabel="Dùng tối đa"
              minPlaceholder="VD: 1 lần"
              maxPlaceholder="VD: 5 lần"
              minValue={promoCountMin}
              maxValue={promoCountMax}
              onChangeMin={(val) => {
                setPromoCountMin(val);
                setActiveFilterId(null);
              }}
              onChangeMax={(val) => {
                setPromoCountMax(val);
                setActiveFilterId(null);
              }}
              min={1}
              themeMode={themeMode}
            />
          )}
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <FilterSectionHeader
            icon={<AppIcon icon={Users} size={14} />}
            title="Giới thiệu bạn (Referrals)"
            themeMode={themeMode}
          />
          <Form.Item label={<span className={labelClass}>Trạng thái giới thiệu</span>} className="mb-2">
            <Select
              aria-label="Lọc trạng thái giới thiệu"
              value={referralUsed}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              className="w-full"
              onChange={(val) => {
                setReferralUsed(val);
                setActiveFilterId(null);
                if (val !== 'yes') {
                  setReferralCountMin(undefined);
                  setReferralCountMax(undefined);
                }
              }}
              options={REFERRAL_USED_OPTIONS}
            />
          </Form.Item>
          {referralUsed === 'yes' && (
            <RangeFilterField
              minLabel="GT tối thiểu"
              maxLabel="GT tối đa"
              minPlaceholder="VD: 1 người"
              maxPlaceholder="VD: 5 người"
              minValue={referralCountMin}
              maxValue={referralCountMax}
              onChangeMin={(val) => {
                setReferralCountMin(val);
                setActiveFilterId(null);
              }}
              onChangeMax={(val) => {
                setReferralCountMax(val);
                setActiveFilterId(null);
              }}
              min={1}
              themeMode={themeMode}
            />
          )}
        </div>
      </div>
    </div>
  );
};
