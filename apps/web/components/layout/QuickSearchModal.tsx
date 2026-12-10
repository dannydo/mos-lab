'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Avatar, Modal, Input, Spin, Tag, Empty, Button, Space, Typography } from 'antd';
import { Search, Phone, User, Calendar, ExternalLink } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { apiClient } from '../../lib/api-client';
import { resolveCustomerAvatarUrl } from '../../lib/customer-avatar';
import { useOmiCall } from '../../context/OmiCallContext';
import { useTheme } from '../../context/ThemeContext';
import {
  Customer,
  CustomerOwnershipLookupItem,
  isEligiblePhoneLookupQuery,
  maskPhoneNumber,
  shouldMaskCustomerPhone,
} from '@mos-lab/shared';
import { CopyPhoneButton } from '../ui';
import { CustomerOwnershipBadge } from '../customers/CustomerOwnershipBadge';
import { CustomerOwnershipLookupCard } from '../customers/CustomerOwnershipLookupCard';

const { Text } = Typography;

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCustomerDetail?: (customer: Customer) => void;
}

export default function QuickSearchModal({ open, onClose, onOpenCustomerDetail }: QuickSearchModalProps) {
  const router = useRouter();
  const { themeMode } = useTheme();
  const { makeCall } = useOmiCall();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<Customer[]>([]);
  const [ownershipResults, setOwnershipResults] = useState<CustomerOwnershipLookupItem[]>([]);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const isMaskedRole = React.useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      const stored = localStorage.getItem('mos_user');
      if (stored) {
        const u = JSON.parse(stored);
        return shouldMaskCustomerPhone(u?.role);
      }
    } catch {
      return false;
    }
    return false;
  }, []);

  const handleSearch = useCallback((searchTerm: string) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setResults([]);
      setOwnershipResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const shouldLookupOwnership = isEligiblePhoneLookupQuery(trimmed);
        const [res, ownershipRes] = await Promise.all([
          apiClient.customers.list({
            search: trimmed,
            limit: 6,
            assignedStaffId: 'all',
          }),
          shouldLookupOwnership
            ? apiClient.customers.lookupOwnership(trimmed).catch(() => ({
                data: [],
                queryDigits: '',
                minDigitsRequired: 8,
              }))
            : Promise.resolve({ data: [], queryDigits: '', minDigitsRequired: 8 }),
        ]);
        const items = Array.isArray(res) ? res : res?.data || [];
        setResults(items);
        setOwnershipResults(ownershipRes?.data || []);
      } catch (err) {
        console.error('Quick search error:', err);
        setResults([]);
        setOwnershipResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    handleSearch(val);
  };

  const handleCall = (customer: Customer, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!customer.phone) return;
    const avatarSrc = resolveCustomerAvatarUrl(customer.avatar, customer.id);
    makeCall(customer.phone, customer.name || 'Khách hàng', customer.id, avatarSrc);
    onClose();
  };

  const handleSelectCustomer = (customer: Customer) => {
    onClose();
    if (onOpenCustomerDetail) {
      onOpenCustomerDetail(customer);
    } else {
      router.push(`/dashboard/customers?search=${encodeURIComponent(customer.phone || customer.name || '')}`);
    }
  };

  const handleViewAll = () => {
    if (query.trim()) {
      router.push(`/dashboard/customers?search=${encodeURIComponent(query.trim())}`);
      onClose();
    }
  };

  useEffect(() => {
    if (!open) {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = null;
      }
      setQuery('');
      setResults([]);
      setOwnershipResults([]);
      setLoading(false);
    }
  }, [open]);

  const resultIds = new Set(results.map((item) => Number(item.id)));
  const extraOwnershipResults = ownershipResults.filter((item) => !resultIds.has(Number(item.id)));

  const handleOpenLookupCustomer = (item: CustomerOwnershipLookupItem) => {
    handleSelectCustomer({
      id: item.id,
      name: item.name,
      phone: item.phone,
      avatar: item.avatar || null,
      email: null,
      gender: null,
      dob: null,
      lastVisit: null,
      daysSinceLastVisit: null,
      totalSpent: 0,
      totalVisits: 0,
      bucket: 'SINGLE',
      ownership: item.ownership,
    });
  };

  const handleOpenCampaign = (campaignUrl: string) => {
    onClose();
    router.push(campaignUrl);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title={
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Search className="w-4 h-4 text-amber-500" />
          <span>Tìm kiếm nhanh Khách hàng / SĐT</span>
        </div>
      }
      width="min(92vw, 420px)"
      centered
      destroyOnClose
      styles={{
        content: {
          padding: '16px',
          borderRadius: '16px',
        },
      }}
    >
      <div className="space-y-3 pt-2">
        <Input
          autoFocus
          placeholder="Nhập tên hoặc số điện thoại..."
          value={query}
          onChange={handleChange}
          onPressEnter={handleViewAll}
          prefix={<Search className="w-4 h-4 text-slate-400 mr-1" />}
          allowClear
          className="h-11 rounded-lg text-base"
        />

        <div className="min-h-[160px] max-h-[380px] overflow-y-auto mobile-scroll-container space-y-2">
          {loading ? (
            <div className="flex justify-center items-center py-8">
              <Spin size="default" />
            </div>
          ) : results.length > 0 || extraOwnershipResults.length > 0 ? (
            <div className="space-y-2">
              {results.map((c) => {
                const avatarSrc = resolveCustomerAvatarUrl(c.avatar, c.id);
                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectCustomer(c)}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:border-amber-400 cursor-pointer transition-all flex items-center justify-between gap-3 active:scale-[0.98]"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectCustomer(c);
                      }}
                      className="min-w-0 flex-1 flex items-center gap-3 text-left bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <Avatar
                        size={38}
                        src={avatarSrc}
                        alt={c.name ? `Avatar ${c.name}` : 'Avatar khách hàng'}
                        icon={<User className="w-4 h-4" />}
                        className="shrink-0 border border-slate-200 dark:border-slate-700 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-sm truncate">{c.name || 'Khách chưa có tên'}</span>
                          {c.bucket && (
                            <Tag color="cyan" className="text-[10px] px-1 py-0 leading-none">
                              {c.bucket}
                            </Tag>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-1">
                          <span>{isMaskedRole ? maskPhoneNumber(c.phone) : c.phone || 'Chưa có SĐT'}</span>
                          {!isMaskedRole && c.phone && !c.phone.includes('*') && (
                            <CopyPhoneButton phone={c.phone} size="xs" as="span" />
                          )}
                        </div>
                        <div className="mt-1">
                          <CustomerOwnershipBadge
                            ownership={c.ownership}
                            assignedStaff={c.assignedStaff}
                            size="compact"
                            prefix
                          />
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {c.phone && !isMaskedRole && !c.phone.includes('*') && (
                        <Button
                          type="primary"
                          size="small"
                          icon={<Phone className="w-3.5 h-3.5" />}
                          className="bg-emerald-600 hover:bg-emerald-500 rounded-lg h-8 px-2.5 text-xs flex items-center gap-1"
                          onClick={(e) => handleCall(c, e)}
                        >
                          Gọi
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}

              {extraOwnershipResults.length > 0 && (
                <CustomerOwnershipLookupCard
                  items={extraOwnershipResults}
                  compact
                  isMaskedRole={isMaskedRole}
                  title={
                    results.length === 0
                      ? 'SĐT này không thuộc danh sách của bạn'
                      : 'Kết quả tra cứu chủ sở hữu khác theo SĐT'
                  }
                  subtitle="Thông tin BK telesales đang chăm sóc:"
                  onOpenCustomer={handleOpenLookupCustomer}
                  onOpenCampaign={handleOpenCampaign}
                />
              )}

              {results.length >= 6 && (
                <Button block type="link" onClick={handleViewAll} className="text-amber-500 text-xs text-center pt-2">
                  {`Xem thêm kết quả tìm kiếm cho "${query}" →`}
                </Button>
              )}
            </div>
          ) : query.trim().length > 1 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={<span className="text-xs text-slate-400">Không tìm thấy khách hàng nào</span>}
              className="py-4 my-0"
            />
          ) : (
            <div className="text-center py-8 text-xs text-slate-400">
              Gõ số điện thoại hoặc tên khách để tìm kiếm ngay
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
