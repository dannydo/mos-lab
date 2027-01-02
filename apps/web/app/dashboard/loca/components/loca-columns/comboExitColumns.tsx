import type { Customer } from '@mos-lab/shared';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { StatusTag } from '~/components/ui';
import { LocaActionCell, LocaCustomerCell } from './LocaColumnCells';
import { getSortOrder } from './locaColumnHelpers';
import type { LocaColumnsOptions } from './types';

function exitDate(date?: string) {
  return (
    <span className="whitespace-nowrap font-medium tabular-nums">
      {date ? dayjs(date).format('DD/MM/YYYY HH:mm') : '—'}
    </span>
  );
}

function exitReason(reason: Customer['comboExitReason']) {
  if (!reason) return '—';
  return reason === 'EXPIRED' ? (
    <StatusTag status="error" label="Hết hạn" />
  ) : (
    <StatusTag status="gold" label="Hết lượt" />
  );
}

export function comboExitMobileRenderer({
  themeMode,
  handleOpenDetailModal,
  makeCall,
  dailyPlanList,
  addingIds = [],
  handleAddToPlan,
  handleOpenSmsModal,
}: LocaColumnsOptions) {
  return function renderComboExit(customer: Customer) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <LocaCustomerCell
            name={customer.name}
            record={customer}
            themeMode={themeMode}
            onOpenDetail={handleOpenDetailModal}
            onMakeCall={makeCall}
          />
          <LocaActionCell
            customer={customer}
            isPlanned={dailyPlanList.includes(customer.id)}
            isAdding={addingIds.includes(customer.id)}
            onAddToPlan={handleAddToPlan}
            onOpenSms={handleOpenSmsModal}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          {exitDate(customer.comboExitAt)}
          {exitReason(customer.comboExitReason)}
        </div>
      </div>
    );
  };
}

export function getComboExitColumns(columns: ColumnsType<Customer>, sortField: string): ColumnsType<Customer> {
  const exitColumns: ColumnsType<Customer> = [
    {
      title: 'Ngày rời Live',
      key: 'comboExitAt',
      dataIndex: 'comboExitAt',
      width: 175,
      sorter: true,
      sortDirections: ['descend', 'ascend', 'descend'],
      sortOrder: getSortOrder(sortField, 'comboExitAt_asc', 'comboExitAt_desc'),
      render: exitDate,
    },
    {
      title: 'Lý do',
      key: 'comboExitReason',
      dataIndex: 'comboExitReason',
      width: 120,
      render: exitReason,
    },
  ];

  return columns.flatMap((column) => {
    if (column.key === 'comboBalance') return exitColumns;
    if (column.key === 'expiryDate' || column.key === 'touchpointGroup') return [];
    return [column];
  });
}
