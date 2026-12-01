'use client';

import React from 'react';
import { Calendar, DollarSign, Eye } from 'lucide-react';
import FilterSectionHeader from '~/components/filters/FilterSectionHeader';
import RangeFilterField from '~/components/filters/RangeFilterField';
import { AppIcon } from '~/components/ui';
import { LAST_VISIT_PRESETS, TOTAL_SPENT_PRESETS, TOTAL_VISITS_PRESETS } from './constants';
import { formatVndInput, parseVndInput } from './filterHelpers';
import { FilterQuickChips } from './FilterQuickChips';
import type { CustomerFiltersProps } from './types';

export type CustomerLifecycleAndSpendSectionProps = Pick<
  CustomerFiltersProps,
  | 'themeMode'
  | 'daysSinceLastVisitMin'
  | 'setDaysSinceLastVisitMin'
  | 'daysSinceLastVisitMax'
  | 'setDaysSinceLastVisitMax'
  | 'totalSpentMin'
  | 'setTotalSpentMin'
  | 'totalSpentMax'
  | 'setTotalSpentMax'
  | 'totalVisitsMin'
  | 'setTotalVisitsMin'
  | 'totalVisitsMax'
  | 'setTotalVisitsMax'
  | 'setActiveFilterId'
>;

export const CustomerLifecycleAndSpendSection: React.FC<CustomerLifecycleAndSpendSectionProps> = ({
  themeMode,
  daysSinceLastVisitMin,
  setDaysSinceLastVisitMin,
  daysSinceLastVisitMax,
  setDaysSinceLastVisitMax,
  totalSpentMin,
  setTotalSpentMin,
  totalSpentMax,
  setTotalSpentMax,
  totalVisitsMin,
  setTotalVisitsMin,
  totalVisitsMax,
  setTotalVisitsMax,
  setActiveFilterId,
}) => {
  return (
    <div className="flex flex-col gap-4">
      {/* CHƯA TỚI TIỆM */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Calendar} size={14} />}
          title="Chưa tới tiệm (Ngày)"
          themeMode={themeMode}
        />
        <div className="mb-2.5">
          <FilterQuickChips
            size="xs"
            ariaLabel="Chọn nhanh số ngày chưa tới tiệm"
            options={LAST_VISIT_PRESETS.map((p) => ({ key: p.key, label: p.label }))}
            isSelected={(key) => {
              const p = LAST_VISIT_PRESETS.find((item) => item.key === key);
              return Boolean(p && daysSinceLastVisitMin === p.min && daysSinceLastVisitMax === p.max);
            }}
            onToggle={(key) => {
              const p = LAST_VISIT_PRESETS.find((item) => item.key === key);
              if (!p) return;
              if (daysSinceLastVisitMin === p.min && daysSinceLastVisitMax === p.max) {
                setDaysSinceLastVisitMin(undefined);
                setDaysSinceLastVisitMax(undefined);
              } else {
                setDaysSinceLastVisitMin(p.min);
                setDaysSinceLastVisitMax(p.max);
              }
              setActiveFilterId(null);
            }}
          />
        </div>
        <RangeFilterField
          minLabel="Số ngày ít nhất"
          maxLabel="Số ngày nhiều nhất"
          minPlaceholder="VD: 30 ngày"
          maxPlaceholder="VD: 90 ngày"
          minValue={daysSinceLastVisitMin}
          maxValue={daysSinceLastVisitMax}
          onChangeMin={(val) => {
            setDaysSinceLastVisitMin(val);
            setActiveFilterId(null);
          }}
          onChangeMax={(val) => {
            setDaysSinceLastVisitMax(val);
            setActiveFilterId(null);
          }}
          themeMode={themeMode}
        />
      </div>

      {/* CHI TIÊU TÍCH LŨY & SỐ LẦN GHÉ */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <FilterSectionHeader
            icon={<AppIcon icon={DollarSign} size={14} />}
            title="Chi tiêu tích lũy (VND)"
            themeMode={themeMode}
          />
          <div className="mb-2.5">
            <FilterQuickChips
              size="xs"
              ariaLabel="Chọn nhanh mức chi tiêu"
              options={TOTAL_SPENT_PRESETS.map((p) => ({ key: p.key, label: p.label }))}
              isSelected={(key) => {
                const p = TOTAL_SPENT_PRESETS.find((item) => item.key === key);
                return Boolean(p && totalSpentMin === p.min && totalSpentMax === p.max);
              }}
              onToggle={(key) => {
                const p = TOTAL_SPENT_PRESETS.find((item) => item.key === key);
                if (!p) return;
                if (totalSpentMin === p.min && totalSpentMax === p.max) {
                  setTotalSpentMin(undefined);
                  setTotalSpentMax(undefined);
                } else {
                  setTotalSpentMin(p.min);
                  setTotalSpentMax(p.max);
                }
                setActiveFilterId(null);
              }}
            />
          </div>
          <RangeFilterField
            minLabel="Tổng chi tối thiểu"
            maxLabel="Tổng chi tối đa"
            minPlaceholder="Từ đ"
            maxPlaceholder="Đến đ"
            minValue={totalSpentMin}
            maxValue={totalSpentMax}
            onChangeMin={(val) => {
              setTotalSpentMin(val);
              setActiveFilterId(null);
            }}
            onChangeMax={(val) => {
              setTotalSpentMax(val);
              setActiveFilterId(null);
            }}
            formatter={formatVndInput}
            parser={parseVndInput}
            themeMode={themeMode}
          />
        </div>

        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <FilterSectionHeader icon={<AppIcon icon={Eye} size={14} />} title="Số lần ghé tiệm" themeMode={themeMode} />
          <div className="mb-2.5">
            <FilterQuickChips
              size="xs"
              ariaLabel="Chọn nhanh số lần ghé tiệm"
              options={TOTAL_VISITS_PRESETS.map((p) => ({ key: p.key, label: p.label }))}
              isSelected={(key) => {
                const p = TOTAL_VISITS_PRESETS.find((item) => item.key === key);
                return Boolean(p && totalVisitsMin === p.min && totalVisitsMax === p.max);
              }}
              onToggle={(key) => {
                const p = TOTAL_VISITS_PRESETS.find((item) => item.key === key);
                if (!p) return;
                if (totalVisitsMin === p.min && totalVisitsMax === p.max) {
                  setTotalVisitsMin(undefined);
                  setTotalVisitsMax(undefined);
                } else {
                  setTotalVisitsMin(p.min);
                  setTotalVisitsMax(p.max);
                }
                setActiveFilterId(null);
              }}
            />
          </div>
          <RangeFilterField
            minLabel="Lần ghé tối thiểu"
            maxLabel="Lần ghé tối đa"
            minPlaceholder="VD: 3 lần"
            maxPlaceholder="VD: 10 lần"
            minValue={totalVisitsMin}
            maxValue={totalVisitsMax}
            onChangeMin={(val) => {
              setTotalVisitsMin(val);
              setActiveFilterId(null);
            }}
            onChangeMax={(val) => {
              setTotalVisitsMax(val);
              setActiveFilterId(null);
            }}
            themeMode={themeMode}
          />
        </div>
      </div>
    </div>
  );
};
