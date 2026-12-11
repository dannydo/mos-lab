'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Input, Select } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Download } from 'lucide-react';
import type {
  Cskh24hCallSource,
  Cskh24hDrilldownFilter,
  Cskh24hIssueCategory,
  Cskh24hQueryParams,
  Cskh24hVisitRecord,
  Cskh24hVisitsResponse,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface Cskh24hDrilldownDrawerProps {
  open: boolean;
  onClose: () => void;
  baseQuery: Cskh24hQueryParams;
  month?: string;
  staffId?: number;
  staffName?: string;
  initialFilter: Cskh24hDrilldownFilter;
  onExportCsv: (extra: {
    month?: string;
    drilldownFilter?: Cskh24hDrilldownFilter;
    staffId?: number;
    search?: string;
  }) => void;
}

const FILTER_OPTIONS: { value: Cskh24hDrilldownFilter; label: string }[] = [
  { value: 'ALL', label: 'Tất cả lượt làm mi' },
  { value: 'NOT_CALLED', label: 'Chưa gọi (trong 72h)' },
  { value: 'CALLED_D1', label: 'Đã gọi đúng hạn 24h (D+1)' },
  { value: 'CALLED_D2_D3', label: 'Gọi mở rộng (D+2..3)' },
  { value: 'CALLED_72H', label: 'Tất cả đã gọi ≤72h' },
  { value: 'MESSAGE_ONLY', label: 'Chỉ nhắn tin (không gọi)' },
  { value: 'ANSWERED', label: 'Khách bốc máy' },
  { value: 'REBOOKED_CALL_DAY', label: 'Book lại ngay ngày gọi' },
  { value: 'REBOOKED_D0', label: 'Book tại shop (D+0)' },
  { value: 'HAS_ISSUE', label: 'Có vấn đề (tổng hợp)' },
  { value: 'HAS_CALL_ISSUE', label: 'Vấn đề phát hiện qua gọi' },
  { value: 'HAS_WARRANTY_6D', label: 'Ticket bảo hành ≤6 ngày' },
];

const SOURCE_LABELS: Record<
  Cskh24hCallSource,
  { status: 'processing' | 'success' | 'warning' | 'default'; label: string }
> = {
  OMICALL: { status: 'processing', label: 'OmiCall CDR' },
  CRM_LOG: { status: 'default', label: 'CRM / ĐT ngoài' },
  LOCA_TOUCHPOINT: { status: 'default', label: 'LoCa 24h' },
  MESSAGE_ONLY: { status: 'warning', label: 'Chỉ nhắn tin' },
  NONE: { status: 'default', label: 'Chưa liên hệ' },
};

const ISSUE_SHORT_LABELS: Record<Cskh24hIssueCategory, string> = {
  SHEDDING: 'Rụng mi',
  DISCOMFORT: 'Cộm/Ngứa/Cay',
  FORM_QUALITY: 'Form/Lệch',
  WARRANTY_COMPLAINT: 'Yêu cầu BH/KN',
  CSAT_LOW: 'CSAT ≤3',
  WARRANTY_TICKET: 'BH ≤6 ngày',
  LEGACY_ISSUE_NOTE: 'Note lỗi',
};

export function Cskh24hDrilldownDrawer({
  open,
  onClose,
  baseQuery,
  month,
  staffId,
  staffName,
  initialFilter,
  onExportCsv,
}: Cskh24hDrilldownDrawerProps) {
  const [filter, setFilter] = useState<Cskh24hDrilldownFilter>(initialFilter);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Cskh24hVisitsResponse>({ data: [], total: 0, page: 1, pageSize: 20 });

  useEffect(() => {
    setFilter(initialFilter);
    setPage(1);
  }, [initialFilter, month, staffId, open]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    apiClient
      .getCskh24hVisits({
        ...baseQuery,
        month,
        staffId,
        drilldownFilter: filter,
        search: debouncedSearch || undefined,
        page,
        pageSize,
      })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, baseQuery, month, staffId, filter, debouncedSearch, page, pageSize]);

  const columns = useMemo<ColumnsType<Cskh24hVisitRecord>>(
    () => [
      {
        title: 'Ngày làm mi',
        dataIndex: 'visitDate',
        key: 'visitDate',
        width: 110,
        render: (val: string, row) => (
          <div className="whitespace-nowrap tabular-nums">
            <div className="font-medium">{val}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">#{row.orderId}</div>
          </div>
        ),
      },
      {
        title: 'Khách hàng',
        key: 'customer',
        width: 170,
        render: (_, row) => (
          <div className="whitespace-nowrap">
            <div className="font-medium">{row.customerName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{row.customerPhone}</div>
          </div>
        ),
      },
      {
        title: 'Chi nhánh & Dịch vụ',
        key: 'service',
        width: 185,
        render: (_, row) => (
          <div className="max-w-[180px] truncate">
            <div className="flex items-center gap-1.5">
              <StatusTag
                status={row.serviceCategory === 'NEW' ? 'processing' : 'gold'}
                label={row.serviceCategory === 'NEW' ? 'Mới' : 'Dặm'}
              />
              <span className="truncate text-xs font-medium">{row.storeName}</span>
            </div>
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {row.serviceNames}
              {row.technicianName ? ` · CV ${row.technicianName}` : ''}
            </div>
          </div>
        ),
      },
      {
        title: 'Trạng thái gọi',
        key: 'callStatus',
        width: 145,
        render: (_, row) => {
          if (row.calledD1) {
            return (
              <div className="space-y-1 whitespace-nowrap">
                <StatusTag status={row.answeredWithin72h ? 'success' : 'processing'} label="Gọi D+1 (24h)" />
                {row.answeredWithin72h && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">Đã bốc máy</div>
                )}
              </div>
            );
          }
          if (row.calledD2ToD3) {
            return (
              <div className="space-y-1 whitespace-nowrap">
                <StatusTag
                  status={row.answeredWithin72h ? 'success' : 'warning'}
                  label={`Gọi D+${row.primaryDayDiff ?? 2}`}
                />
                {row.answeredWithin72h && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">Đã bốc máy</div>
                )}
              </div>
            );
          }
          if (row.messageOnlyWithin72h) {
            return <StatusTag status="warning" label="Chỉ nhắn tin" />;
          }
          return <StatusTag status="default" label="Chưa gọi" />;
        },
      },
      {
        title: 'Người gọi & Nguồn',
        key: 'caller',
        width: 155,
        render: (_, row) => {
          const src = SOURCE_LABELS[row.callVerificationSource] || SOURCE_LABELS.NONE;
          return (
            <div className="space-y-1 whitespace-nowrap">
              <StatusTag status={src.status} label={src.label} />
              <div className="text-[11px] text-slate-600 dark:text-slate-300">
                {row.primaryCallerName ? `${row.primaryCallerName} (${row.primaryCallerTeam || 'Khác'})` : '—'}
              </div>
            </div>
          );
        },
      },
      {
        title: 'Book lại',
        key: 'rebook',
        width: 135,
        render: (_, row) => (
          <div className="space-y-1 whitespace-nowrap tabular-nums">
            {row.rebookedSameDayAsCall && <StatusTag status="purple" label="Book ngày gọi" />}
            {row.rebookedAtShopD0 && <StatusTag status="cyan" label="Book shop D+0" />}
            {row.nextBookingDate ? (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Hẹn: {row.nextBookingDate}</div>
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        title: 'Vấn đề & Ghi chú',
        key: 'issuesAndNotes',
        width: 260,
        render: (_, row) => (
          <div className="max-w-[250px] space-y-1">
            {row.issueCategories.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {row.issueCategories.map((cat) => (
                  <StatusTag key={cat} status="error" label={ISSUE_SHORT_LABELS[cat] || cat} />
                ))}
              </div>
            )}
            {row.callNotesPreview ? (
              <div className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{row.callNotesPreview}</div>
            ) : (
              !row.hasAnyIssue && <span className="text-xs text-slate-400">—</span>
            )}
          </div>
        ),
      },
    ],
    []
  );

  const titleParts = ['Chi tiết lượt làm mi & Gọi CSKH 24h'];
  if (month) titleParts.push(`Tháng ${month}`);
  if (staffName) titleParts.push(`NV: ${staffName}`);

  return (
    <AdaptiveDrawer open={open} onClose={onClose} title={titleParts.join(' · ')} intent="data">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select<Cskh24hDrilldownFilter>
              value={filter}
              onChange={(val) => {
                setFilter(val);
                setPage(1);
              }}
              options={FILTER_OPTIONS}
              className="w-56"
              getPopupContainer={(triggerNode) => triggerNode.parentElement || document.body}
            />
            <Input.Search
              allowClear
              placeholder="Tìm tên, SĐT, ghi chú..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-60"
            />
          </div>
          <Button
            icon={<AppIcon icon={Download} size="sm" />}
            onClick={() =>
              onExportCsv({ month, drilldownFilter: filter, staffId, search: debouncedSearch || undefined })
            }
          >
            Xuất CSV ({result.total.toLocaleString('vi-VN')})
          </Button>
        </div>

        <DataTable<Cskh24hVisitRecord>
          rowKey="orderId"
          columns={columns}
          dataSource={result.data}
          loading={loading}
          scroll={{ x: 'max-content' }}
          size="small"
          pagination={{
            current: page,
            pageSize,
            total: result.total,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (t) => `Tổng ${t.toLocaleString('vi-VN')} lượt`,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
          }}
        />
      </div>
    </AdaptiveDrawer>
  );
}
