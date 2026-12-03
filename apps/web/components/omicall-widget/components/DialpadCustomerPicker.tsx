'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Avatar, Button, Select, Tooltip } from 'antd';
import { CloseOutlined, SearchOutlined, UserOutlined } from '@ant-design/icons';
import type { DialpadPresetCustomer } from '../../../context/omicall/types';
import { apiClient } from '../../../lib/api-client';
import { resolveCustomerAvatarUrl } from '../../../lib/customer-avatar';

interface DialpadCustomerPickerProps {
  selectedCustomer: DialpadPresetCustomer | null;
  onChange: (customer: DialpadPresetCustomer | null) => void;
  placeholder?: string;
  borderColor: string;
  descColor: string;
  disabled?: boolean;
}

export const DialpadCustomerPicker: React.FC<DialpadCustomerPickerProps> = ({
  selectedCustomer,
  onChange,
  placeholder = 'Gắn khách hàng (tuỳ chọn)...',
  borderColor,
  descColor,
  disabled = false,
}) => {
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<DialpadPresetCustomer[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleSearch = (rawQuery: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      setOptions([]);
      setSearching(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      const seq = ++requestSeqRef.current;
      setSearching(true);
      try {
        const res = await apiClient.customers.list({
          search: trimmed,
          limit: '8',
          page: '1',
        });
        if (seq !== requestSeqRef.current) return;
        const rows = Array.isArray(res?.data) ? res.data : [];
        setOptions(
          rows.map((c) => ({
            id: c.id,
            name: c.name || `Khách #${c.id}`,
            phone: c.phone || null,
            avatar: c.avatar || null,
          }))
        );
      } catch {
        if (seq === requestSeqRef.current) {
          setOptions([]);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setSearching(false);
        }
      }
    }, 280);
  };

  if (selectedCustomer) {
    const avatarSrc = resolveCustomerAvatarUrl(selectedCustomer.avatar, selectedCustomer.id);
    return (
      <div
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border"
        style={{
          borderColor,
          background: 'rgba(245, 158, 11, 0.08)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Avatar size={22} src={avatarSrc} icon={!avatarSrc ? <UserOutlined /> : undefined} className="shrink-0" />
          <div className="min-w-0 flex flex-col">
            <span className="text-[11px] font-semibold truncate">{selectedCustomer.name}</span>
            {selectedCustomer.phone && (
              <span className="text-[10px] font-mono tabular-nums truncate" style={{ color: descColor }}>
                SĐT cũ: {selectedCustomer.phone}
              </span>
            )}
          </div>
        </div>
        {!disabled && (
          <Tooltip title="Bỏ gắn khách hàng">
            <Button
              type="text"
              size="small"
              icon={<CloseOutlined className="text-[11px]" />}
              onClick={() => onChange(null)}
              aria-label="Bỏ gắn khách hàng"
              className="!h-6 !w-6 !p-0 shrink-0 rounded-full hover:!bg-red-500/10 hover:!text-red-500"
            />
          </Tooltip>
        )}
      </div>
    );
  }

  return (
    <Select
      showSearch
      allowClear
      disabled={disabled}
      size="small"
      value={undefined}
      placeholder={placeholder}
      filterOption={false}
      loading={searching}
      onSearch={handleSearch}
      suffixIcon={<SearchOutlined />}
      notFoundContent={searching ? 'Đang tìm...' : 'Nhập tên hoặc SĐT khách để tìm'}
      className="w-full text-xs"
      popupMatchSelectWidth={false}
      getPopupContainer={(trigger) => trigger.parentElement || document.body}
      onChange={(selectedId: number) => {
        const picked = options.find((o) => o.id === selectedId);
        if (picked) {
          onChange(picked);
        }
      }}
      options={options.map((customer) => ({
        value: customer.id,
        label: (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium truncate">{customer.name}</span>
            {customer.phone && (
              <span className="font-mono text-[11px] tabular-nums opacity-70 shrink-0">{customer.phone}</span>
            )}
          </div>
        ),
      }))}
    />
  );
};

export default DialpadCustomerPicker;
