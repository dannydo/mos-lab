import { useState } from 'react';
import { Button, Card, Input, Select } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Search } from 'lucide-react';
import { removeVietnameseTones, SHAMPOO_MINUTES, SHAMPOO_STATUS, type ShampooPilotRow } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui/AppIcon';
import { DataTable } from '~/components/ui/DataTable';
import { StatusTag, type StatusType } from '~/components/ui/StatusTag';
import { formatVND } from '~/lib/format-utils';
import { shampooTime } from '../customers/components/shampoo/ShampooDrawer';

interface SessionListProps {
  rows: ShampooPilotRow[];
  loading: boolean;
  onOpen: (row: ShampooPilotRow) => void;
}

const colors: Record<ShampooPilotRow['status'], StatusType> = {
  BOOKED: 'default',
  CHECKED_IN: 'cyan',
  IN_PROGRESS: 'processing',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

const statusOptions = [
  { value: 'all', label: 'Mọi trạng thái' },
  ...Object.entries(SHAMPOO_STATUS).map(([value, label]) => ({ value, label })),
  { value: 'followUp', label: 'Chưa ghi chăm sóc' },
];

function statusTag(row: ShampooPilotRow) {
  return <StatusTag status={colors[row.status]} label={SHAMPOO_STATUS[row.status]} />;
}

function result(row: ShampooPilotRow) {
  if (row.status !== 'COMPLETED') return '—';
  return (
    <div>
      <strong>{formatVND(row.revenue)}</strong>
      <div className="text-xs">
        {row.rating ? row.rating + '/5' : 'Chưa đánh giá'} · {row.hasFollowUp ? 'Đã ghi chăm sóc' : 'Chưa ghi chăm sóc'}
      </div>
    </div>
  );
}

export function SessionList({ rows, loading, onOpen }: SessionListProps) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [minutes, setMinutes] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const search = removeVietnameseTones(query);
  const filtered = rows.filter((row) => {
    if (minutes && row.minutes !== minutes) return false;
    if (status === 'followUp') {
      if (row.status !== 'COMPLETED' || row.hasFollowUp) return false;
    } else if (status !== 'all' && row.status !== status) return false;
    return (
      !search ||
      [row.customerName, row.customerPhone, row.technician, row.branch].some((value) =>
        removeVietnameseTones(value).includes(search)
      )
    );
  });
  const action = (row: ShampooPilotRow) => (
    <Button size="small" onClick={() => onOpen(row)}>
      {row.status === 'COMPLETED' ? 'Chăm sóc' : row.status === 'CANCELLED' ? 'Xem ca' : 'Mở ca'}
    </Button>
  );
  const columns: ColumnsType<ShampooPilotRow> = [
    { title: 'Lịch hẹn', key: 'time', render: (_, row) => shampooTime.format(new Date(row.scheduledAt)) },
    {
      title: 'Khách hàng',
      key: 'customer',
      render: (_, row) => (
        <div>
          <strong>{row.customerName}</strong>
          <div>{row.customerPhone}</div>
        </div>
      ),
    },
    { title: 'Gói', key: 'minutes', render: (_, row) => row.minutes + ' phút' },
    {
      title: 'Chuyên viên / Chi nhánh',
      key: 'staff',
      render: (_, row) => (
        <div>
          {row.technician}
          <div className="text-xs">{row.branch}</div>
        </div>
      ),
    },
    { title: 'Trạng thái', key: 'status', render: (_, row) => statusTag(row) },
    { title: 'Kết quả', key: 'result', render: (_, row) => result(row) },
    { title: 'Thao tác', key: 'actions', fixed: 'right', align: 'center', render: (_, row) => action(row) },
  ];

  const empty = rows.length ? 'Không có ca phù hợp với bộ lọc.' : 'Chưa có ca gội đầu. Chọn “Thêm ca mới” để đặt lịch.';
  return (
    <Card size="small" className="tabular-nums shadow-sm">
      <div className="mb-3 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_7rem_11rem_auto]">
        <Input
          className="col-span-full md:col-span-1"
          allowClear
          placeholder="Tìm khách, SĐT, chuyên viên, chi nhánh"
          prefix={<AppIcon icon={Search} size="sm" />}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Gói dịch vụ"
          className="w-full"
          value={minutes}
          options={[
            { value: 0, label: 'Tất cả gói' },
            ...SHAMPOO_MINUTES.map((value) => ({ value, label: value + ' phút' })),
          ]}
          onChange={(value) => {
            setMinutes(value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Trạng thái ca"
          className="w-full"
          value={status}
          options={statusOptions}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <span className="whitespace-nowrap text-sm">{filtered.length} ca</span>
      </div>
      <DataTable<ShampooPilotRow>
        columns={columns}
        rowKey="id"
        dataSource={filtered}
        loading={loading}
        className="[&.has-horizontal-overflow]:pt-9"
        scroll={{ x: 870 }}
        size="small"
        locale={{ emptyText: empty }}
        mobileEmptyDescription={empty}
        pagination={{
          total: filtered.length,
          current: Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize))),
          pageSize,
          pageSizeOptions: [15, 30, 50],
          onChange: (next, size) => {
            setPage(next);
            setPageSize(size);
          },
        }}
        mobileRenderer={(row) => (
          <div className="grid gap-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <strong>{row.customerName}</strong>
              {statusTag(row)}
            </div>
            <span>
              {row.customerPhone} · {row.minutes} phút
            </span>
            <span>{shampooTime.format(new Date(row.scheduledAt))}</span>
            <span>
              {row.technician} · {row.branch}
            </span>
            <div className="flex items-center justify-between gap-2">
              {result(row)}
              {action(row)}
            </div>
          </div>
        )}
      />
    </Card>
  );
}
