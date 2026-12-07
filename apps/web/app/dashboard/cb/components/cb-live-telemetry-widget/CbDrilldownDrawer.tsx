'use client';

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import type { CbDrilldownItem } from '@mos-lab/shared';
import { AdaptiveDrawer } from '~/components/ui';
import { formatVnd } from './cb-live-telemetry-utils';

interface CbDrilldownDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  loading: boolean;
  items: CbDrilldownItem[];
  error?: string | null;
}

export function CbDrilldownDrawer({ open, onClose, title, loading, items, error }: CbDrilldownDrawerProps) {
  return (
    <AdaptiveDrawer title={title} open={open} onClose={onClose} width={560} closable={{ placement: 'end' }}>
      {loading ? (
        <div className="flex flex-col items-center justify-center p-12 text-slate-500 dark:text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin text-blue-500 dark:text-blue-400 mb-2" />
          <p className="text-xs">Đang tải danh sách giao dịch chi tiết...</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center p-10 text-center text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 rounded-xl">
          <AlertCircle className="w-6 h-6 text-rose-500 dark:text-rose-400 mb-2" />
          <p className="text-xs font-medium">{error}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-10 text-center text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-xl">
          <p className="text-xs">Chưa có giao dịch phát sinh trong kỳ đã chọn.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Hiển thị tối đa {items.length} giao dịch gần nhất
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {items.map((item, index) => (
              <div key={`${item.category}-${item.id}-${index}`} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-200">
                    #{item.id} • {item.customerName || 'Khách hàng'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {item.bookingDateStart.slice(0, 16)} • {item.storeName}
                  </div>
                  {item.details && (
                    <div className="text-[11px] text-blue-600 dark:text-blue-300/80 mt-0.5">{item.details}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold text-amber-600 dark:text-amber-300 font-mono tabular-nums">
                    {formatVnd(item.amountNet)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </AdaptiveDrawer>
  );
}
