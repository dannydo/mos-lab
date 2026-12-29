import { useEffect, useState } from 'react';
import { Alert, Input, Skeleton } from 'antd';
import { Search } from 'lucide-react';
import type { Customer } from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui/AdaptiveOverlay';
import { AppIcon } from '~/components/ui/AppIcon';
import { useDebounce } from '~/hooks/useDebounce';
import { apiClient } from '~/lib/api-client';

interface CustomerPickerProps {
  onPick: (customer: Pick<Customer, 'id' | 'name'>) => void;
  onClose: () => void;
}

export function CustomerPicker({ onPick, onClose }: CustomerPickerProps) {
  const [query, setQuery] = useState('');
  const search = useDebounce(query.trim());
  const [result, setResult] = useState<{ search: string; customers?: Customer[] }>();

  useEffect(() => {
    if (search.length < 2) return;
    let active = true;
    apiClient.customers
      .list({ search, limit: 10 })
      .then(({ data }) => {
        if (active) setResult({ search, customers: data });
      })
      .catch(() => {
        if (active) setResult({ search });
      });
    return () => {
      active = false;
    };
  }, [search]);

  return (
    <AdaptiveModal open title="Chọn khách đặt lịch" onCancel={onClose} footer={null}>
      <Input
        autoFocus
        allowClear
        prefix={<AppIcon icon={Search} size="sm" />}
        placeholder="Tìm theo tên hoặc số điện thoại"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="mt-3 grid max-h-[55vh] gap-1 overflow-y-auto">
        {query.trim().length < 2 ? (
          <span>Nhập ít nhất 2 ký tự để tìm khách hàng.</span>
        ) : result?.search !== query.trim() ? (
          <Skeleton active paragraph={{ rows: 2 }} />
        ) : !result.customers ? (
          <Alert type="error" message="Không tìm được khách. Vui lòng thử lại." />
        ) : !result.customers.length ? (
          <span>Không có khách hàng phù hợp.</span>
        ) : (
          result.customers.map((customer) => (
            <button
              key={customer.id}
              type="button"
              onClick={() => onPick(customer)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-left hover:bg-teal-500/10"
            >
              <strong>{customer.name}</strong>
              <span className="tabular-nums">
                {customer.phone} · #{customer.id}
              </span>
            </button>
          ))
        )}
      </div>
    </AdaptiveModal>
  );
}
