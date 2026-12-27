'use client';

import React, { useMemo } from 'react';
import { Form, Select } from 'antd';
import { Ban, Clock, Layers, LayoutGrid, PackageCheck, Sparkles } from 'lucide-react';
import { vietnameseSearchFilter, SHAMPOO_FILTERS, isAdminOrSuperAdminRole } from '@mos-lab/shared';
import FilterSectionHeader from '~/components/filters/FilterSectionHeader';
import RangeFilterField from '~/components/filters/RangeFilterField';
import { AppIcon } from '~/components/ui';
import { COMBO_STATUS_OPTIONS } from './constants';
import { FilterQuickChips, type QuickChipOption } from './FilterQuickChips';
import type { CustomerFiltersProps } from './types';

export type CustomerComboAndServiceSectionProps = Pick<
  CustomerFiltersProps,
  | 'currentUser'
  | 'themeMode'
  | 'serviceIds'
  | 'setServiceIds'
  | 'serviceCategories'
  | 'setServiceCategories'
  | 'serviceVisitCountMin'
  | 'setServiceVisitCountMin'
  | 'serviceVisitCountMax'
  | 'setServiceVisitCountMax'
  | 'comboCategories'
  | 'setComboCategories'
  | 'comboPackageKeys'
  | 'setComboPackageKeys'
  | 'comboStatus'
  | 'setComboStatus'
  | 'comboRemainingMin'
  | 'setComboRemainingMin'
  | 'comboRemainingMax'
  | 'setComboRemainingMax'
  | 'comboExpiringDaysMax'
  | 'setComboExpiringDaysMax'
  | 'serviceFilterOptions'
  | 'serviceFilterCategories'
  | 'comboPackageOptions'
  | 'serviceFilterOptionsLoading'
  | 'setActiveFilterId'
>;

const COMBO_STATUS_ICONS = {
  ALL_OWNED: PackageCheck,
  LIVE: Sparkles,
  EXPIRED: Clock,
  NOT_OWNED: Ban,
} as const;

export const CustomerComboAndServiceSection: React.FC<CustomerComboAndServiceSectionProps> = ({
  themeMode,
  currentUser,
  serviceIds,
  setServiceIds,
  serviceCategories,
  setServiceCategories,
  serviceVisitCountMin,
  setServiceVisitCountMin,
  serviceVisitCountMax,
  setServiceVisitCountMax,
  comboCategories,
  setComboCategories,
  comboPackageKeys,
  setComboPackageKeys,
  comboStatus,
  setComboStatus,
  comboRemainingMin,
  setComboRemainingMin,
  comboRemainingMax,
  setComboRemainingMax,
  comboExpiringDaysMax,
  setComboExpiringDaysMax,
  serviceFilterOptions,
  serviceFilterCategories,
  comboPackageOptions = [],
  serviceFilterOptionsLoading,
  setActiveFilterId,
}) => {
  const familyChipOptions = useMemo<QuickChipOption[]>(
    () =>
      serviceFilterCategories.map((category) => ({
        key: category.key,
        label: category.shortLabel || category.label.replace(/\s*\(.*?\)\s*/g, '').trim(),
        title: category.label,
      })),
    [serviceFilterCategories]
  );

  const comboSelectGroups = useMemo(() => {
    const active = comboPackageOptions
      .filter((pkg) => !pkg.isDisabled)
      .map((pkg) => ({
        value: pkg.key,
        label: pkg.label,
        title: `${pkg.serviceName} · ${pkg.packageKey}`,
      }));
    const historical = comboPackageOptions
      .filter((pkg) => pkg.isDisabled)
      .map((pkg) => ({
        value: pkg.key,
        label: `${pkg.label} (Lịch sử)`,
        title: `${pkg.serviceName} · ${pkg.packageKey}`,
      }));
    const groups: Array<{ label: string; options: Array<{ value: string; label: string; title: string }> }> = [];
    if (active.length > 0) groups.push({ label: 'Gói Combo đang mở bán', options: active });
    if (historical.length > 0) groups.push({ label: 'Gói Combo lịch sử (OLD / đã ẩn)', options: historical });
    return groups;
  }, [comboPackageOptions]);

  const serviceSelectGroups = useMemo(() => {
    const active = serviceFilterOptions
      .filter((service) => !service.isDisabled)
      .map((service) => ({
        value: String(service.id),
        label: service.name,
        title: [service.serviceType, service.serviceGroup].filter(Boolean).join(' · '),
      }));
    const historical = serviceFilterOptions
      .filter((service) => service.isDisabled)
      .map((service) => ({
        value: String(service.id),
        label: `${service.name} (Lịch sử)`,
        title: [service.serviceType, service.serviceGroup].filter(Boolean).join(' · '),
      }));
    const groups: Array<{ label: string; options: Array<{ value: string; label: string; title: string }> }> = [];
    if (active.length > 0) groups.push({ label: 'Dịch vụ đang hoạt động', options: active });
    if (historical.length > 0) groups.push({ label: 'Dịch vụ lịch sử (OLD / đã ẩn)', options: historical });
    return groups;
  }, [serviceFilterOptions]);

  const remainingChipOptions: QuickChipOption[] = [
    { key: 'rem-1', label: '⚡ Còn 1 lượt' },
    { key: 'rem-1-2', label: '🔥 Còn 1–2 lượt' },
    { key: 'hsd-30', label: '⏳ HSD ≤ 30 ngày' },
  ];

  const isRemainingChipSelected = (key: string) => {
    if (key === 'rem-1') return comboRemainingMin === 1 && comboRemainingMax === 1;
    if (key === 'rem-1-2') return comboRemainingMin === 1 && comboRemainingMax === 2;
    if (key === 'hsd-30') return comboExpiringDaysMax === 30;
    return false;
  };

  const toggleRemainingChip = (key: string) => {
    setActiveFilterId(null);
    if (key === 'rem-1') {
      if (comboRemainingMin === 1 && comboRemainingMax === 1) {
        setComboRemainingMin(undefined);
        setComboRemainingMax(undefined);
      } else {
        setComboRemainingMin(1);
        setComboRemainingMax(1);
        if (comboStatus === 'ALL_OWNED') setComboStatus('LIVE');
      }
      return;
    }
    if (key === 'rem-1-2') {
      if (comboRemainingMin === 1 && comboRemainingMax === 2) {
        setComboRemainingMin(undefined);
        setComboRemainingMax(undefined);
      } else {
        setComboRemainingMin(1);
        setComboRemainingMax(2);
        if (comboStatus === 'ALL_OWNED') setComboStatus('LIVE');
      }
      return;
    }
    if (key === 'hsd-30') {
      if (comboExpiringDaysMax === 30) {
        setComboExpiringDaysMax(undefined);
      } else {
        setComboExpiringDaysMax(30);
        if (comboStatus === 'ALL_OWNED') setComboStatus('LIVE');
      }
    }
  };

  const hasComboActive =
    comboCategories.length > 0 ||
    comboPackageKeys.length > 0 ||
    comboStatus !== 'ALL_OWNED' ||
    comboRemainingMin !== undefined ||
    comboRemainingMax !== undefined ||
    comboExpiringDaysMax !== undefined;

  const isCatalogCategory = (key: string) => !SHAMPOO_FILTERS.some(option => option.key === key);
  const hasServiceActive = serviceIds.length > 0 || serviceCategories.some(isCatalogCategory);
  const activeStatusMeta = COMBO_STATUS_OPTIONS.find((item) => item.value === comboStatus);
  const showRemainingControls = comboStatus !== 'EXPIRED' && comboStatus !== 'NOT_OWNED';

  return (
    <div className="flex flex-col gap-4">
      {/* SUB-BLOCK 1: GÓI COMBO */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Layers} size={14} />}
          title="Gói Combo (Sở hữu & Số lượt)"
          subtitle="Hỗ trợ đầy đủ Combo UnderMink, UltraLight, IvyLight, Mink, Volume..."
          themeMode={themeMode}
        />

        {/* 4-mode ownership selector */}
        <div className="mb-3">
          <div className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">Trạng thái gói Combo</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label="Trạng thái gói Combo">
            {COMBO_STATUS_OPTIONS.map((option) => {
              const selected = comboStatus === option.value;
              const IconComp = COMBO_STATUS_ICONS[option.value];
              const isExclude = option.value === 'NOT_OWNED';
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  title={option.hint}
                  onClick={() => {
                    setComboStatus(option.value);
                    if (option.value === 'EXPIRED' || option.value === 'NOT_OWNED') {
                      setComboRemainingMin(undefined);
                      setComboRemainingMax(undefined);
                      setComboExpiringDaysMax(undefined);
                    }
                    setActiveFilterId(null);
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mos-accent)] ${
                    selected
                      ? isExclude
                        ? 'border-rose-500 bg-rose-500/12 text-rose-700 dark:border-rose-400 dark:bg-rose-500/20 dark:text-rose-300'
                        : 'border-[var(--mos-accent)] bg-[var(--mos-accent)] text-[var(--mos-accent-contrast)] shadow-xs'
                      : 'border-slate-300 bg-white text-slate-700 hover:border-[var(--mos-accent)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <AppIcon icon={IconComp} size={13} />
                  <span className="truncate">{option.shortLabel}</span>
                </button>
              );
            })}
          </div>
          {activeStatusMeta && (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{activeStatusMeta.hint}</div>
          )}
        </div>

        {/* 1-tap Combo family chips */}
        <div className="mb-3">
          <div className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Chọn nhanh dòng Combo (chọn nhiều = HOẶC)
          </div>
          <FilterQuickChips
            ariaLabel="Chọn nhanh dòng Combo"
            options={familyChipOptions}
            isSelected={(key) => comboCategories.includes(key)}
            onToggle={(key) => {
              setComboCategories(
                comboCategories.includes(key)
                  ? comboCategories.filter((item) => item !== key)
                  : [...comboCategories, key]
              );
              setActiveFilterId(null);
            }}
          />
        </div>

        {/* Specific Combo package search */}
        <Form.Item
          label={<span className="text-xs font-medium text-slate-600 dark:text-slate-300">Tìm gói Combo cụ thể</span>}
          className="mb-3"
        >
          <Select
            aria-label="Tìm gói Combo cụ thể"
            mode="multiple"
            allowClear
            showSearch
            loading={serviceFilterOptionsLoading}
            placeholder="VD: 4+1, 10+6, Welcome IvyLight, VIP, FLEXI..."
            value={comboPackageKeys}
            filterOption={vietnameseSearchFilter}
            optionFilterProp="label"
            maxTagCount="responsive"
            getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
            className="w-full"
            onChange={(values: string[]) => {
              setComboPackageKeys(values || []);
              setActiveFilterId(null);
            }}
            options={comboSelectGroups}
            notFoundContent={serviceFilterOptionsLoading ? 'Đang tải gói Combo...' : 'Không có gói Combo phù hợp'}
          />
        </Form.Item>

        {showRemainingControls && (
          <div className="flex flex-col gap-2.5 border-t border-dashed border-slate-200 pt-3 dark:border-slate-800">
            <FilterQuickChips
              size="xs"
              ariaLabel="Lọc nhanh lượt còn và hạn sử dụng Combo"
              options={remainingChipOptions}
              isSelected={isRemainingChipSelected}
              onToggle={toggleRemainingChip}
            />
            <RangeFilterField
              minLabel="Lượt còn tối thiểu"
              maxLabel="Lượt còn tối đa"
              minPlaceholder="VD: 1 lượt"
              maxPlaceholder="VD: 5 lượt"
              minValue={comboRemainingMin}
              maxValue={comboRemainingMax}
              onChangeMin={(val) => {
                setComboRemainingMin(val);
                if (val !== undefined && comboStatus === 'ALL_OWNED') setComboStatus('LIVE');
                setActiveFilterId(null);
              }}
              onChangeMax={(val) => {
                setComboRemainingMax(val);
                if (val !== undefined && comboStatus === 'ALL_OWNED') setComboStatus('LIVE');
                setActiveFilterId(null);
              }}
              min={0}
              themeMode={themeMode}
            />
          </div>
        )}
      </div>

      {isAdminOrSuperAdminRole(currentUser?.role) && (
        <section className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
          <h4 className="font-semibold">Gội Đầu Bóng Tối</h4>
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">Lịch Pilot theo gói, loại trừ ca đã hủy</p>
          <FilterQuickChips
            ariaLabel="Gội Đầu Bóng Tối"
            options={SHAMPOO_FILTERS.map(({key, minutes}) => ({key, label: minutes + ' phút'}))}
            isSelected={key => serviceCategories.includes(key)}
            onToggle={key => {
              setServiceCategories(serviceCategories.includes(key) ? serviceCategories.filter(item => item !== key) : [...serviceCategories, key]);
              setActiveFilterId(null);
            }}
          />
        </section>
      )}

      {/* SUB-BLOCK 2: THỂ LOẠI & DỊCH VỤ ĐÃ LÀM */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={LayoutGrid} size={14} />}
          title="Thể loại & Dịch vụ đã làm (Completed)"
          subtitle="Khớp lịch sử hóa đơn Completed (bao gồm cả mã OLD)"
          themeMode={themeMode}
        />

        <div className="mb-3">
          <div className="mb-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            Chọn nhanh thể loại dịch vụ
          </div>
          <FilterQuickChips
            ariaLabel="Chọn nhanh thể loại dịch vụ"
            options={familyChipOptions}
            isSelected={(key) => serviceCategories.includes(key)}
            onToggle={(key) => {
              const nextCategories = serviceCategories.includes(key)
                ? serviceCategories.filter((item) => item !== key)
                : [...serviceCategories, key];
              setServiceCategories(nextCategories);
              if (!nextCategories.some(isCatalogCategory) && serviceIds.length === 0) {
                setServiceVisitCountMin(undefined);
                setServiceVisitCountMax(undefined);
              }
              setActiveFilterId(null);
            }}
          />
        </div>

        <Form.Item
          label={
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Chọn dịch vụ / sản phẩm cụ thể
            </span>
          }
          className="mb-3"
        >
          <Select
            aria-label="Lọc theo dịch vụ hoặc sản phẩm đã sử dụng"
            mode="multiple"
            allowClear
            showSearch
            loading={serviceFilterOptionsLoading}
            placeholder="Tìm theo tên dịch vụ: Under Mink, UltraLight 660, Lash Lift..."
            value={serviceIds.map(String)}
            filterOption={vietnameseSearchFilter}
            optionFilterProp="label"
            maxTagCount="responsive"
            getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
            className="w-full"
            onChange={(values: string[]) => {
              const nextIds = (values || []).map(Number).filter((id) => Number.isInteger(id) && id > 0);
              setServiceIds(nextIds);
              if (nextIds.length === 0 && !serviceCategories.some(isCatalogCategory)) {
                setServiceVisitCountMin(undefined);
                setServiceVisitCountMax(undefined);
              }
              setActiveFilterId(null);
            }}
            options={serviceSelectGroups}
            notFoundContent={serviceFilterOptionsLoading ? 'Đang tải dịch vụ...' : 'Không có dịch vụ'}
          />
        </Form.Item>

        <RangeFilterField
          minLabel="Số lần làm tối thiểu"
          maxLabel="Số lần làm tối đa"
          minPlaceholder="VD: 2 lần"
          maxPlaceholder="VD: 6 lần"
          minValue={serviceVisitCountMin}
          maxValue={serviceVisitCountMax}
          onChangeMin={(val) => {
            setServiceVisitCountMin(val);
            setActiveFilterId(null);
          }}
          onChangeMax={(val) => {
            setServiceVisitCountMax(val);
            setActiveFilterId(null);
          }}
          min={1}
          disabled={!hasServiceActive}
          themeMode={themeMode}
        />
      </div>

      {hasComboActive && hasServiceActive && (
        <div className="rounded-lg border border-amber-300/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          Đang kết hợp <strong>VÀ (AND)</strong>: Khách hàng phải thỏa đồng thời điều kiện ở cả khối{' '}
          <strong>Gói Combo</strong> và khối <strong>Thể loại & Dịch vụ đã làm</strong>.
        </div>
      )}
    </div>
  );
};
