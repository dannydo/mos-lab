'use client';

import React from 'react';
import { Form, Select } from 'antd';
import { Bookmark, Phone, Pin, Rocket, Users } from 'lucide-react';
import { vietnameseSearchFilter } from '@mos-lab/shared';
import FilterSectionHeader from '~/components/filters/FilterSectionHeader';
import RangeFilterField from '~/components/filters/RangeFilterField';
import { AppIcon } from '~/components/ui';
import {
  ASSIGNED_STAFF_BASE_OPTIONS,
  BOOKER_STAFF_ROLES,
  BOOKING_STATUS_OPTIONS,
  CALL_STATUS_GROUPED_OPTIONS,
  CAMPAIGN_FILTER_MODE_OPTIONS,
  RETAINED_ONLY_OPTIONS,
} from './constants';
import type { CustomerFiltersProps } from './types';

export type CustomerTelesalesAndCampaignSectionProps = Pick<
  CustomerFiltersProps,
  | 'themeMode'
  | 'bookingStatus'
  | 'setBookingStatus'
  | 'callStatuses'
  | 'setCallStatuses'
  | 'lastCallDaysMin'
  | 'setLastCallDaysMin'
  | 'lastCallDaysMax'
  | 'setLastCallDaysMax'
  | 'campaignId'
  | 'setCampaignId'
  | 'campaignFilterMode'
  | 'setCampaignFilterMode'
  | 'campaignList'
  | 'retainedOnly'
  | 'setRetainedOnly'
  | 'potentialOnly'
  | 'setPotentialOnly'
  | 'potentialBasketId'
  | 'setPotentialBasketId'
  | 'potentialBaskets'
  | 'assignedStaffId'
  | 'setAssignedStaffId'
  | 'assignedDaysMin'
  | 'setAssignedDaysMin'
  | 'assignedDaysMax'
  | 'setAssignedDaysMax'
  | 'staffList'
  | 'setActiveFilterId'
> & {
  isManagerOrAdmin: boolean;
};

export const CustomerTelesalesAndCampaignSection: React.FC<CustomerTelesalesAndCampaignSectionProps> = ({
  themeMode,
  isManagerOrAdmin,
  bookingStatus = 'ALL',
  setBookingStatus,
  callStatuses = [],
  setCallStatuses,
  lastCallDaysMin,
  setLastCallDaysMin,
  lastCallDaysMax,
  setLastCallDaysMax,
  campaignId,
  setCampaignId,
  campaignFilterMode = 'ALL',
  setCampaignFilterMode,
  campaignList = [],
  retainedOnly,
  setRetainedOnly,
  potentialOnly,
  setPotentialOnly,
  potentialBasketId,
  setPotentialBasketId,
  potentialBaskets = [],
  assignedStaffId,
  setAssignedStaffId,
  assignedDaysMin,
  setAssignedDaysMin,
  assignedDaysMax,
  setAssignedDaysMax,
  staffList,
  setActiveFilterId,
}) => {
  const labelClass = 'text-xs font-medium text-slate-600 dark:text-slate-300';

  return (
    <div className="flex flex-col gap-4">
      {/* LỊCH HẸN & TRẠNG THÁI CUỘC GỌI */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Phone} size={14} className="text-blue-500" />}
          title="Lịch hẹn & Trạng thái Cuộc gọi"
          themeMode={themeMode}
        />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <Form.Item label={<span className={labelClass}>Trạng thái lịch hẹn hiện tại</span>} className="mb-0">
            <Select
              aria-label="Lọc trạng thái lịch hẹn hiện tại"
              value={bookingStatus || 'ALL'}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              className="w-full"
              onChange={(val) => {
                setBookingStatus?.(val);
                setActiveFilterId(null);
              }}
              options={[...BOOKING_STATUS_OPTIONS]}
            />
          </Form.Item>

          <Form.Item label={<span className={labelClass}>Trạng thái cuộc gọi gần nhất</span>} className="mb-0">
            <Select
              aria-label="Lọc trạng thái cuộc gọi gần nhất"
              mode="multiple"
              allowClear
              optionFilterProp="label"
              placeholder="Chọn các trạng thái cuộc gọi..."
              value={callStatuses}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              className="w-full"
              onChange={(val) => {
                setCallStatuses?.(val || []);
                setActiveFilterId(null);
              }}
              maxTagCount="responsive"
              options={CALL_STATUS_GROUPED_OPTIONS}
            />
          </Form.Item>

          <div className="sm:col-span-2">
            <RangeFilterField
              minLabel="Ngày gọi gần nhất (tối thiểu)"
              maxLabel="Ngày gọi gần nhất (tối đa)"
              minPlaceholder="VD: 1 ngày"
              maxPlaceholder="VD: 30 ngày"
              minValue={lastCallDaysMin}
              maxValue={lastCallDaysMax}
              onChangeMin={(val) => {
                setLastCallDaysMin?.(val);
                setActiveFilterId(null);
              }}
              onChangeMax={(val) => {
                setLastCallDaysMax?.(val);
                setActiveFilterId(null);
              }}
              themeMode={themeMode}
            />
          </div>
        </div>
      </div>

      {/* CHIẾN DỊCH NYC */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Rocket} size={14} className="text-purple-500" />}
          title="Chiến dịch (NYC Campaign)"
          themeMode={themeMode}
        />
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <Form.Item label={<span className={labelClass}>Chọn Chiến dịch</span>} className="mb-0">
            <Select
              aria-label="Lọc theo chiến dịch"
              showSearch
              allowClear
              filterOption={vietnameseSearchFilter}
              placeholder="Chọn chiến dịch cần lọc..."
              value={campaignId || undefined}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              onChange={(val) => {
                const nextId = val ? Number(val) : undefined;
                setCampaignId?.(nextId);
                if (!nextId) {
                  setCampaignFilterMode?.('ALL');
                } else if (!campaignFilterMode || campaignFilterMode === 'ALL') {
                  setCampaignFilterMode?.('IN');
                }
                setActiveFilterId(null);
              }}
              className="w-full"
              options={(campaignList || []).map((c: SafeAny) => ({
                value: c.id,
                label: `${c.name || `Chiến dịch #${c.id}`}${c._count?.customers ? ` (${c._count.customers} KH)` : ''}`,
              }))}
            />
          </Form.Item>

          <Form.Item label={<span className={labelClass}>Lịch sử tham gia Campaign</span>} className="mb-0">
            <Select
              aria-label="Lọc theo lịch sử tham gia chiến dịch"
              value={campaignFilterMode || 'ALL'}
              disabled={!campaignId}
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
              onChange={(val) => {
                setCampaignFilterMode?.(val as 'ALL' | 'IN' | 'NOT_IN');
                setActiveFilterId(null);
              }}
              className="w-full"
              options={CAMPAIGN_FILTER_MODE_OPTIONS}
            />
          </Form.Item>
        </div>
        <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          Chọn <strong>Chưa từng thuộc Campaign này</strong> để lọc tệp khách mới chưa đưa vào chiến dịch, tránh chia
          trùng data.
        </div>
      </div>

      {/* GIỮ DATA & PHÂN BỔ BOOKER */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
        <FilterSectionHeader
          icon={<AppIcon icon={Pin} size={14} className="text-amber-500" />}
          title="Giữ Data & Phân bổ Booker"
          themeMode={themeMode}
        />

        <Form.Item label={<span className={labelClass}>Trạng thái Giữ Data</span>} className="mb-3">
          <Select
            aria-label="Lọc khách hàng đã giữ data"
            value={retainedOnly ? 'yes' : 'all'}
            getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
            className="w-full"
            onChange={(val) => {
              setRetainedOnly?.(val === 'yes');
              setActiveFilterId(null);
            }}
            options={RETAINED_ONLY_OPTIONS}
          />
        </Form.Item>

        <Form.Item
          label={
            <span className={`${labelClass} inline-flex items-center gap-1`}>
              <AppIcon icon={Bookmark} size={12} className="text-amber-500" />
              <span>Giỏ Khách Hàng Tiềm Năng (Cá nhân)</span>
            </span>
          }
          className="mb-3"
        >
          <Select
            aria-label="Lọc theo giỏ khách hàng tiềm năng cá nhân"
            value={
              potentialBasketId !== undefined
                ? `basket:${potentialBasketId}`
                : potentialOnly
                  ? 'ANY_POTENTIAL'
                  : 'ALL'
            }
            getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
            className="w-full"
            onChange={(val) => {
              if (val === 'ALL') {
                setPotentialOnly?.(false);
                setPotentialBasketId?.(undefined);
              } else if (val === 'ANY_POTENTIAL') {
                setPotentialOnly?.(true);
                setPotentialBasketId?.(undefined);
              } else if (String(val).startsWith('basket:')) {
                const parsedId = Number(String(val).slice('basket:'.length));
                setPotentialOnly?.(true);
                setPotentialBasketId?.(Number.isInteger(parsedId) && parsedId > 0 ? parsedId : undefined);
              }
              setActiveFilterId(null);
            }}
            options={[
              { value: 'ALL', label: 'Tất cả khách hàng' },
              { value: 'ANY_POTENTIAL', label: '⭐ Chỉ KH trong Giỏ Tiềm Năng của tôi' },
              ...potentialBaskets.map((b) => ({
                value: `basket:${b.id}`,
                label: `🏷️ ${b.name} (${b.itemCount} KH)`,
              })),
            ]}
          />
        </Form.Item>

        {isManagerOrAdmin && (
          <div className="border-t border-dashed border-slate-200 pt-3 dark:border-slate-800">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <AppIcon icon={Users} size={13} />
              <span>Phân bổ Booker</span>
            </div>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Form.Item label={<span className={labelClass}>Trạng thái phụ trách</span>} className="mb-0">
                <Select
                  aria-label="Lọc Booker phụ trách"
                  showSearch
                  filterOption={vietnameseSearchFilter}
                  value={assignedStaffId}
                  getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
                  className="w-full"
                  onChange={(val) => {
                    setAssignedStaffId(val);
                    setActiveFilterId(null);
                  }}
                  options={[
                    ...ASSIGNED_STAFF_BASE_OPTIONS,
                    ...staffList
                      .filter((s) => BOOKER_STAFF_ROLES.has(s.role?.toLowerCase() || ''))
                      .map((s) => ({
                        value: s.id.toString(),
                        label: `Booker: ${s.displayName}`,
                      })),
                  ]}
                />
              </Form.Item>

              <RangeFilterField
                minLabel="Số ngày phân bổ ít nhất"
                maxLabel="Số ngày phân bổ nhiều nhất"
                minPlaceholder="VD: 5 ngày"
                maxPlaceholder="VD: 30 ngày"
                minValue={assignedDaysMin}
                maxValue={assignedDaysMax}
                onChangeMin={(val) => {
                  setAssignedDaysMin?.(val);
                  setActiveFilterId(null);
                }}
                onChangeMax={(val) => {
                  setAssignedDaysMax?.(val);
                  setActiveFilterId(null);
                }}
                themeMode={themeMode}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
