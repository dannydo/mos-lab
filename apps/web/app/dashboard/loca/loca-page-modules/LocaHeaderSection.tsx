'use client';

import React, { useMemo } from 'react';
import { Button, Select, Space, Typography } from 'antd';
import { CalendarPlus, ClipboardList, Heart } from 'lucide-react';
import { isAdminOrSuperAdminRole, vietnameseSearchFilter, type Staff } from '@mos-lab/shared';
import { AppIcon, IconButton } from '~/components/ui';
import { buildBookerSelectOptions } from './locaPageUtils';

const { Title, Text } = Typography;

export interface LocaHeaderSectionProps {
  themeMode: 'light' | 'dark';
  currentUser: Staff | null;
  isComboExit: boolean;
  assignedStaffId: string | number;
  staffList: Staff[];
  onAssignedStaffChange: (value: string | number) => void;
  onOpenNewBooking: () => void;
}

export function LocaHeaderSection({
  themeMode,
  currentUser,
  isComboExit,
  assignedStaffId,
  staffList,
  onAssignedStaffChange,
  onOpenNewBooking,
}: LocaHeaderSectionProps) {
  const isDark = themeMode === 'dark';
  const canFilterStaff = currentUser?.role === 'admin' || currentUser?.role === 'manager';
  const staffOptions = useMemo(() => buildBookerSelectOptions(staffList), [staffList]);

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <Title
          level={2}
          className={`m-0 flex items-center gap-2 font-bold tracking-wide ${
            isDark ? 'text-[var(--color-primary)]' : 'text-amber-800'
          }`}
        >
          <AppIcon icon={Heart} size={22} className="shrink-0 text-rose-500" />
          <span>Chiến Dịch LoCa</span>
        </Title>
        <Text className="mt-1 block text-sm text-[var(--mos-text-secondary)]">
          {isComboExit
            ? 'Khách đã hết hạn hoặc dùng hết lượt và chưa mua thêm combo.'
            : 'Hệ thống chăm sóc đặc biệt dành cho khách hàng Combo Live (còn hạn, còn lần sử dụng).'}
        </Text>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Space wrap>
          {isAdminOrSuperAdminRole(currentUser?.role) && (
            <Button href="/dashboard/loca/ban-cham-soc" icon={<AppIcon icon={ClipboardList} size={16} />}>
              Bàn chăm sóc
            </Button>
          )}
          {canFilterStaff && (
            <Select
              showSearch
              filterOption={vietnameseSearchFilter}
              placeholder="Chọn Booker/Telesales"
              value={assignedStaffId}
              onChange={(val) => onAssignedStaffChange(val)}
              className="w-[200px]"
              options={staffOptions}
            />
          )}
          <IconButton label="Đặt lịch mới" icon={CalendarPlus} tone="primary" onClick={onOpenNewBooking} />
        </Space>
      </div>
    </div>
  );
}
