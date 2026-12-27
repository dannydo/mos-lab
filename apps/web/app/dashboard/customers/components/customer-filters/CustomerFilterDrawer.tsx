'use client';

import React, { useEffect, useState } from 'react';
import { Button, Form } from 'antd';
import { CheckCircle2, Eraser, Filter, Gift, Layers, Phone, Save, TrendingUp } from 'lucide-react';
import { AdaptiveDrawer, AppIcon } from '~/components/ui';
import ActiveFilterTags from '../filters/ActiveFilterTags';
import { CustomerComboAndServiceSection } from './CustomerComboAndServiceSection';
import { CustomerLifecycleAndSpendSection } from './CustomerLifecycleAndSpendSection';
import { CustomerPersonalAndPromoSection } from './CustomerPersonalAndPromoSection';
import { CustomerTelesalesAndCampaignSection } from './CustomerTelesalesAndCampaignSection';
import { FilterCollapsibleSection } from './FilterCollapsibleSection';
import type { buildCustomerFilterParams } from './filterHelpers';
import type { CustomerFiltersProps } from './types';

export interface CustomerFilterDrawerProps extends CustomerFiltersProps {
  isCompactTier: boolean;
  isManagerOrAdmin: boolean;
  drawerWidth: number;
  isResizing: boolean;
  onResizeMouseDown: (e: React.MouseEvent) => void;
  activeFilterCount: number;
  filterParams: ReturnType<typeof buildCustomerFilterParams>;
  onClearFilter: (key: string) => void;
}

type FilterSectionKey = 'combo-service' | 'lifecycle-spend' | 'telesales-campaign' | 'personal-promo';

export const CustomerFilterDrawer: React.FC<CustomerFilterDrawerProps> = (props) => {
  const {
    themeMode,
    hasActiveFilters,
    clearFilters,
    filterDrawerVisible,
    setFilterDrawerVisible,
    setSaveFilterModalVisible,
    isCompactTier,
    isManagerOrAdmin,
    drawerWidth,
    isResizing,
    onResizeMouseDown,
    activeFilterCount,
    totalCustomers = 0,
    customersLoading = false,
    filterParams,
    onClearFilter,
  } = props;

  const comboServiceCount =
    (props.comboCategories.length > 0 ||
    props.comboPackageKeys.length > 0 ||
    props.comboStatus !== 'ALL_OWNED' ||
    props.comboRemainingMin !== undefined ||
    props.comboRemainingMax !== undefined ||
    props.comboExpiringDaysMax !== undefined
      ? 1
      : 0) +
    (props.serviceIds.length > 0 ||
    props.serviceCategories.length > 0 ||
    props.serviceVisitCountMin !== undefined ||
    props.serviceVisitCountMax !== undefined
      ? 1
      : 0);

  const lifecycleSpendCount =
    (props.daysSinceLastVisitMin !== undefined || props.daysSinceLastVisitMax !== undefined ? 1 : 0) +
    (props.totalSpentMin !== undefined || props.totalSpentMax !== undefined ? 1 : 0) +
    (props.totalVisitsMin !== undefined || props.totalVisitsMax !== undefined ? 1 : 0);

  const defaultAssignedStaff = props.currentUser?.role === 'telesales' ? 'me' : 'all';
  const telesalesCampaignCount =
    (props.bookingStatus && props.bookingStatus !== 'ALL' ? 1 : 0) +
    (props.callStatuses && props.callStatuses.length > 0 ? 1 : 0) +
    (props.lastCallDaysMin !== undefined || props.lastCallDaysMax !== undefined ? 1 : 0) +
    (props.campaignId !== undefined ? 1 : 0) +
    (props.retainedOnly ? 1 : 0) +
    (props.potentialOnly || props.potentialBasketId !== undefined ? 1 : 0) +
    (props.assignedStaffId && props.assignedStaffId !== defaultAssignedStaff ? 1 : 0) +
    (props.assignedDaysMin !== undefined || props.assignedDaysMax !== undefined ? 1 : 0);

  const personalPromoCount =
    (props.dobMonth !== undefined || props.birthdayPreset !== undefined ? 1 : 0) +
    (props.ageMin !== undefined || props.ageMax !== undefined ? 1 : 0) +
    (props.isForeignFilter && props.isForeignFilter !== 'all' ? 1 : 0) +
    (props.promoUsed !== 'all' || props.promoCountMin !== undefined || props.promoCountMax !== undefined ? 1 : 0) +
    (props.referralUsed !== 'all' || props.referralCountMin !== undefined || props.referralCountMax !== undefined
      ? 1
      : 0);

  const [expandedSections, setExpandedSections] = useState<Record<FilterSectionKey, boolean>>({
    'combo-service': true,
    'lifecycle-spend': true,
    'telesales-campaign': telesalesCampaignCount > 0,
    'personal-promo': personalPromoCount > 0,
  });

  useEffect(() => {
    if (filterDrawerVisible) {
      setExpandedSections((prev) => ({
        ...prev,
        'telesales-campaign': prev['telesales-campaign'] || telesalesCampaignCount > 0,
        'personal-promo': prev['personal-promo'] || personalPromoCount > 0,
      }));
    }
  }, [filterDrawerVisible, telesalesCampaignCount, personalPromoCount]);

  const toggleSection = (key: FilterSectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const jumpToSection = (key: FilterSectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [key]: true }));
    requestAnimationFrame(() => {
      const targetEl = document.getElementById(`filter-section-${key}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const clearComboAndServiceSection = () => {
    props.setComboCategories([]);
    props.setComboPackageKeys([]);
    props.setComboStatus('ALL_OWNED');
    props.setComboRemainingMin(undefined);
    props.setComboRemainingMax(undefined);
    props.setComboExpiringDaysMax(undefined);
    props.setServiceIds([]);
    props.setServiceCategories([]);
    props.setServiceVisitCountMin(undefined);
    props.setServiceVisitCountMax(undefined);
    props.setActiveFilterId(null);
  };

  const clearLifecycleSection = () => {
    props.setDaysSinceLastVisitMin(undefined);
    props.setDaysSinceLastVisitMax(undefined);
    props.setTotalSpentMin(undefined);
    props.setTotalSpentMax(undefined);
    props.setTotalVisitsMin(undefined);
    props.setTotalVisitsMax(undefined);
    props.setActiveFilterId(null);
  };

  const clearTelesalesSection = () => {
    props.setBookingStatus?.('ALL');
    props.setCallStatuses?.([]);
    props.setLastCallDaysMin?.(undefined);
    props.setLastCallDaysMax?.(undefined);
    props.setCampaignId?.(undefined);
    props.setCampaignFilterMode?.('ALL');
    props.setRetainedOnly?.(false);
    props.setPotentialOnly?.(false);
    props.setPotentialBasketId?.(undefined);
    props.setAssignedStaffId(defaultAssignedStaff);
    props.setAssignedDaysMin?.(undefined);
    props.setAssignedDaysMax?.(undefined);
    props.setActiveFilterId(null);
  };

  const clearPersonalSection = () => {
    props.setDobMonth?.(undefined);
    props.setBirthdayPreset?.(undefined);
    props.setAgeMin?.(undefined);
    props.setAgeMax?.(undefined);
    props.setIsForeignFilter?.('all');
    props.setPromoUsed('all');
    props.setPromoCountMin(undefined);
    props.setPromoCountMax(undefined);
    props.setReferralUsed('all');
    props.setReferralCountMin(undefined);
    props.setReferralCountMax(undefined);
    props.setActiveFilterId(null);
  };

  const jumpPills: Array<{ key: FilterSectionKey; label: string; count: number; icon: typeof Layers }> = [
    { key: 'combo-service', label: 'Combo & Dịch vụ', count: comboServiceCount, icon: Layers },
    { key: 'lifecycle-spend', label: 'Vòng đời & Chi tiêu', count: lifecycleSpendCount, icon: TrendingUp },
    { key: 'telesales-campaign', label: 'Telesales & Chiến dịch', count: telesalesCampaignCount, icon: Phone },
    { key: 'personal-promo', label: 'Cá nhân & Ưu đãi', count: personalPromoCount, icon: Gift },
  ];

  const primaryButtonLabel = customersLoading
    ? 'Đang tính kết quả...'
    : `Xem ${totalCustomers.toLocaleString('vi-VN')} khách hàng`;

  return (
    <AdaptiveDrawer
      intent="data"
      className="customer-filter-overlay"
      title={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--mos-accent-soft)] text-[var(--mos-accent)]">
              <AppIcon icon={Filter} size={16} />
            </div>
            <div>
              <div className="text-[15px] font-bold tracking-[0.3px] text-slate-900 dark:text-slate-100">
                BỘ LỌC NÂNG CAO
              </div>
              <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                Lọc theo Gói Combo, Thể loại mi, Vòng đời & Chiến dịch
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <span className="inline-flex h-[22px] shrink-0 items-center justify-center rounded-full border border-[var(--mos-accent)] bg-amber-50 px-2.5 py-1 text-[11px] font-semibold leading-none text-[var(--mos-accent)] tabular-nums dark:bg-[var(--mos-accent-soft)]">
              {activeFilterCount} tiêu chí đang bật
            </span>
          )}
        </div>
      }
      placement="right"
      width={isCompactTier ? undefined : drawerWidth}
      onClose={() => setFilterDrawerVisible(false)}
      open={filterDrawerVisible}
      classNames={{
        header: 'border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900',
        body: 'relative bg-slate-100/80 px-6 pb-6 pt-0 dark:bg-slate-950',
        footer:
          'border-t border-slate-200 bg-white/95 px-6 py-3.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95',
      }}
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button
            icon={<AppIcon icon={Eraser} size={14} />}
            danger
            disabled={!hasActiveFilters}
            onClick={clearFilters}
            className="h-[38px] rounded-lg px-3.5 font-medium"
          >
            Xóa bộ lọc
          </Button>
          <div className="flex gap-2">
            <Button
              icon={<AppIcon icon={Save} size={14} />}
              disabled={!hasActiveFilters}
              onClick={() => setSaveFilterModalVisible(true)}
              className="h-[38px] rounded-lg border-[var(--mos-accent)] px-3.5 font-medium text-[var(--mos-accent)]"
            >
              Lưu bộ lọc
            </Button>
            <Button
              type="primary"
              icon={<AppIcon icon={CheckCircle2} size={14} />}
              onClick={() => setFilterDrawerVisible(false)}
              className="h-[38px] rounded-lg border-[var(--mos-accent)] bg-[var(--mos-accent)] px-4 font-semibold text-[var(--mos-accent-contrast)] tabular-nums shadow-sm"
            >
              {primaryButtonLabel}
            </Button>
          </div>
        </div>
      }
    >
      {/* DRAGGABLE RESIZE HANDLE ON LEFT EDGE */}
      {!isCompactTier && (
        <div
          onMouseDown={onResizeMouseDown}
          title="Kéo sang trái/phải để thay đổi kích thước bảng lọc"
          className={`fixed inset-y-0 left-0 z-[100] flex w-3 cursor-col-resize items-center justify-center transition-colors duration-150 ${
            isResizing ? 'bg-[var(--mos-accent-soft)]' : 'bg-transparent'
          }`}
        >
          <div
            className={`h-12 w-1 rounded-sm transition-all duration-150 ${
              isResizing ? 'bg-[var(--mos-accent)]' : 'bg-slate-300 dark:bg-slate-600'
            }`}
          />
        </div>
      )}

      {/* STICKY JUMP PILLS & ACTIVE FILTER STRIP */}
      <div className="sticky top-0 z-20 -mx-6 mb-4 border-b border-slate-200/90 bg-white/95 px-6 py-2.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-wrap gap-1.5" role="navigation" aria-label="Điều hướng nhanh nhóm bộ lọc">
          {jumpPills.map((pill) => {
            const IconComp = pill.icon;
            const isOpen = expandedSections[pill.key];
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => jumpToSection(pill.key)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--mos-accent)] ${
                  pill.count > 0
                    ? 'border-[var(--mos-accent)] bg-[var(--mos-accent-soft)] text-[var(--mos-accent)]'
                    : isOpen
                      ? 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <AppIcon icon={IconComp} size={12} />
                <span>{pill.label}</span>
                {pill.count > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--mos-accent)] px-1 text-[10px] font-bold leading-none text-[var(--mos-accent-contrast)] tabular-nums">
                    {pill.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {hasActiveFilters && (
          <div className="mt-2 max-h-20 overflow-y-auto border-t border-slate-200/70 pt-2 dark:border-slate-800">
            <ActiveFilterTags
              inline
              filterParams={filterParams}
              onClearFilter={onClearFilter}
              hasActiveFilters={hasActiveFilters}
              staffList={props.staffList}
              serviceFilterOptions={props.serviceFilterOptions}
              serviceFilterCategories={props.serviceFilterCategories}
              comboPackageOptions={props.comboPackageOptions}
              campaignList={props.campaignList}
            />
          </div>
        )}
      </div>

      <Form layout="vertical" className="flex flex-col gap-3.5">
        <FilterCollapsibleSection
          id="filter-section-combo-service"
          icon={<AppIcon icon={Layers} size={16} />}
          title="Gói Combo & Dịch vụ đã sử dụng"
          subtitle="Lọc theo dòng Combo (UnderMink, UltraLight, IvyLight...) và dịch vụ Completed"
          activeCount={comboServiceCount}
          expanded={expandedSections['combo-service']}
          onToggleExpand={() => toggleSection('combo-service')}
          onClearSection={clearComboAndServiceSection}
        >
          <CustomerComboAndServiceSection
            currentUser={props.currentUser}
            themeMode={themeMode}
            serviceIds={props.serviceIds}
            setServiceIds={props.setServiceIds}
            serviceCategories={props.serviceCategories}
            setServiceCategories={props.setServiceCategories}
            serviceVisitCountMin={props.serviceVisitCountMin}
            setServiceVisitCountMin={props.setServiceVisitCountMin}
            serviceVisitCountMax={props.serviceVisitCountMax}
            setServiceVisitCountMax={props.setServiceVisitCountMax}
            comboCategories={props.comboCategories}
            setComboCategories={props.setComboCategories}
            comboPackageKeys={props.comboPackageKeys}
            setComboPackageKeys={props.setComboPackageKeys}
            comboStatus={props.comboStatus}
            setComboStatus={props.setComboStatus}
            comboRemainingMin={props.comboRemainingMin}
            setComboRemainingMin={props.setComboRemainingMin}
            comboRemainingMax={props.comboRemainingMax}
            setComboRemainingMax={props.setComboRemainingMax}
            comboExpiringDaysMax={props.comboExpiringDaysMax}
            setComboExpiringDaysMax={props.setComboExpiringDaysMax}
            serviceFilterOptions={props.serviceFilterOptions}
            serviceFilterCategories={props.serviceFilterCategories}
            comboPackageOptions={props.comboPackageOptions}
            serviceFilterOptionsLoading={props.serviceFilterOptionsLoading}
            setActiveFilterId={props.setActiveFilterId}
          />
        </FilterCollapsibleSection>

        <FilterCollapsibleSection
          id="filter-section-lifecycle-spend"
          icon={<AppIcon icon={TrendingUp} size={16} />}
          title="Vòng đời, Chi tiêu & Tần suất"
          subtitle="Số ngày chưa ghé tiệm, tổng chi tiêu tích lũy và số lần ghé"
          activeCount={lifecycleSpendCount}
          expanded={expandedSections['lifecycle-spend']}
          onToggleExpand={() => toggleSection('lifecycle-spend')}
          onClearSection={clearLifecycleSection}
        >
          <CustomerLifecycleAndSpendSection
            themeMode={themeMode}
            daysSinceLastVisitMin={props.daysSinceLastVisitMin}
            setDaysSinceLastVisitMin={props.setDaysSinceLastVisitMin}
            daysSinceLastVisitMax={props.daysSinceLastVisitMax}
            setDaysSinceLastVisitMax={props.setDaysSinceLastVisitMax}
            totalSpentMin={props.totalSpentMin}
            setTotalSpentMin={props.setTotalSpentMin}
            totalSpentMax={props.totalSpentMax}
            setTotalSpentMax={props.setTotalSpentMax}
            totalVisitsMin={props.totalVisitsMin}
            setTotalVisitsMin={props.setTotalVisitsMin}
            totalVisitsMax={props.totalVisitsMax}
            setTotalVisitsMax={props.setTotalVisitsMax}
            setActiveFilterId={props.setActiveFilterId}
          />
        </FilterCollapsibleSection>

        <FilterCollapsibleSection
          id="filter-section-telesales-campaign"
          icon={<AppIcon icon={Phone} size={16} />}
          title="Telesales, Chiến dịch & Phân bổ"
          subtitle="Trạng thái cuộc gọi, chiến dịch NYC, giữ data và Booker phụ trách"
          activeCount={telesalesCampaignCount}
          expanded={expandedSections['telesales-campaign']}
          onToggleExpand={() => toggleSection('telesales-campaign')}
          onClearSection={clearTelesalesSection}
        >
          <CustomerTelesalesAndCampaignSection
            themeMode={themeMode}
            isManagerOrAdmin={isManagerOrAdmin}
            bookingStatus={props.bookingStatus}
            setBookingStatus={props.setBookingStatus}
            callStatuses={props.callStatuses}
            setCallStatuses={props.setCallStatuses}
            lastCallDaysMin={props.lastCallDaysMin}
            setLastCallDaysMin={props.setLastCallDaysMin}
            lastCallDaysMax={props.lastCallDaysMax}
            setLastCallDaysMax={props.setLastCallDaysMax}
            campaignId={props.campaignId}
            setCampaignId={props.setCampaignId}
            campaignFilterMode={props.campaignFilterMode}
            setCampaignFilterMode={props.setCampaignFilterMode}
            campaignList={props.campaignList}
            retainedOnly={props.retainedOnly}
            setRetainedOnly={props.setRetainedOnly}
            assignedStaffId={props.assignedStaffId}
            setAssignedStaffId={props.setAssignedStaffId}
            assignedDaysMin={props.assignedDaysMin}
            setAssignedDaysMin={props.setAssignedDaysMin}
            assignedDaysMax={props.assignedDaysMax}
            setAssignedDaysMax={props.setAssignedDaysMax}
            staffList={props.staffList}
            setActiveFilterId={props.setActiveFilterId}
          />
        </FilterCollapsibleSection>

        <FilterCollapsibleSection
          id="filter-section-personal-promo"
          icon={<AppIcon icon={Gift} size={16} />}
          title="Thông tin cá nhân, Khuyến mãi & Giới thiệu"
          subtitle="Sinh nhật, độ tuổi, quốc tịch, lịch sử dùng ưu đãi và giới thiệu bạn"
          activeCount={personalPromoCount}
          expanded={expandedSections['personal-promo']}
          onToggleExpand={() => toggleSection('personal-promo')}
          onClearSection={clearPersonalSection}
        >
          <CustomerPersonalAndPromoSection
            themeMode={themeMode}
            dobMonth={props.dobMonth}
            setDobMonth={props.setDobMonth}
            birthdayPreset={props.birthdayPreset}
            setBirthdayPreset={props.setBirthdayPreset}
            ageMin={props.ageMin}
            setAgeMin={props.setAgeMin}
            ageMax={props.ageMax}
            setAgeMax={props.setAgeMax}
            isForeignFilter={props.isForeignFilter}
            setIsForeignFilter={props.setIsForeignFilter}
            promoUsed={props.promoUsed}
            setPromoUsed={props.setPromoUsed}
            promoCountMin={props.promoCountMin}
            setPromoCountMin={props.setPromoCountMin}
            promoCountMax={props.promoCountMax}
            setPromoCountMax={props.setPromoCountMax}
            referralUsed={props.referralUsed}
            setReferralUsed={props.setReferralUsed}
            referralCountMin={props.referralCountMin}
            setReferralCountMin={props.setReferralCountMin}
            referralCountMax={props.referralCountMax}
            setReferralCountMax={props.setReferralCountMax}
            setActiveFilterId={props.setActiveFilterId}
          />
        </FilterCollapsibleSection>
      </Form>
    </AdaptiveDrawer>
  );
};
