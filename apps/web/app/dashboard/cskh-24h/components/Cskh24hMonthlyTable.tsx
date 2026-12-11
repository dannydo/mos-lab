'use client';

import React, { useMemo } from 'react';
import { Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Cskh24hDrilldownFilter, Cskh24hMonthlyRow } from '@mos-lab/shared';
import { DataSection, DataTable, StatusTag } from '~/components/ui';

interface Cskh24hMonthlyTableProps {
  monthly: Cskh24hMonthlyRow[];
  loading: boolean;
  onOpenDrilldown: (month: string, filter: Cskh24hDrilldownFilter) => void;
}

export function Cskh24hMonthlyTable({ monthly, loading, onOpenDrilldown }: Cskh24hMonthlyTableProps) {
  const columns = useMemo<ColumnsType<Cskh24hMonthlyRow>>(
    () => [
      {
        title: 'Tháng',
        dataIndex: 'monthLabel',
        key: 'monthLabel',
        width: 95,
        fixed: 'left',
        render: (val: string, row) => (
          <Button
            type="link"
            size="small"
            className="px-0 font-semibold tabular-nums"
            onClick={() => onOpenDrilldown(row.month, 'ALL')}
          >
            {val}
          </Button>
        ),
      },
      {
        title: 'Lượt làm mi',
        dataIndex: 'totalVisits',
        key: 'totalVisits',
        width: 130,
        align: 'right',
        render: (val: number, row) => (
          <div className="whitespace-nowrap text-right tabular-nums">
            <div className="font-semibold">{val.toLocaleString('vi-VN')}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Mới {row.newLashVisits} · Dặm {row.refillLashVisits}
            </div>
          </div>
        ),
      },
      {
        title: 'Gọi 24h (D+1)',
        dataIndex: 'calledD1',
        key: 'calledD1',
        width: 125,
        align: 'right',
        render: (val: number, row) => (
          <Button
            type="link"
            size="small"
            className="px-0 tabular-nums"
            onClick={() => onOpenDrilldown(row.month, 'CALLED_D1')}
          >
            {val.toLocaleString('vi-VN')} ({row.calledD1Rate}%)
          </Button>
        ),
      },
      {
        title: 'Mở rộng D+2..3',
        dataIndex: 'calledD2ToD3',
        key: 'calledD2ToD3',
        width: 120,
        align: 'right',
        render: (val: number, row) => (
          <Button
            type="link"
            size="small"
            className="px-0 tabular-nums"
            onClick={() => onOpenDrilldown(row.month, 'CALLED_D2_D3')}
          >
            {val.toLocaleString('vi-VN')}
          </Button>
        ),
      },
      {
        title: 'Tổng gọi ≤72h',
        dataIndex: 'calledWithin72h',
        key: 'calledWithin72h',
        width: 140,
        align: 'right',
        render: (val: number, row) => (
          <div className="whitespace-nowrap text-right tabular-nums">
            <Button
              type="link"
              size="small"
              className="px-0 font-semibold tabular-nums"
              onClick={() => onOpenDrilldown(row.month, 'CALLED_72H')}
            >
              {val.toLocaleString('vi-VN')} ({row.calledWithin72hRate}%)
            </Button>
            {row.messageOnlyWithin72h > 0 && (
              <div className="text-[11px] text-amber-600 dark:text-amber-400">+{row.messageOnlyWithin72h} chỉ NT</div>
            )}
          </div>
        ),
      },
      {
        title: 'Nguồn xác thực',
        key: 'sources',
        width: 165,
        render: (_, row) => (
          <div className="flex flex-wrap gap-1 whitespace-nowrap tabular-nums">
            <StatusTag status="processing" label={`Omi ${row.omicallVerifiedVisits}`} />
            <StatusTag status="default" label={`CRM ${row.crmLogVisits + row.locaTouchpointVisits}`} />
          </div>
        ),
      },
      {
        title: 'Bốc máy',
        dataIndex: 'answeredWithin72h',
        key: 'answeredWithin72h',
        width: 135,
        align: 'right',
        render: (val: number, row) => (
          <div className="whitespace-nowrap text-right tabular-nums">
            <Button
              type="link"
              size="small"
              className="px-0 font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums"
              onClick={() => onOpenDrilldown(row.month, 'ANSWERED')}
            >
              {val.toLocaleString('vi-VN')} ({row.answerRateOfCalled}%)
            </Button>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.answerRateOfTotal}% tổng</div>
          </div>
        ),
      },
      {
        title: 'Book ngày gọi',
        dataIndex: 'rebookedSameDayAsCall',
        key: 'rebookedSameDayAsCall',
        width: 145,
        align: 'right',
        render: (val: number, row) => (
          <div className="whitespace-nowrap text-right tabular-nums">
            <Button
              type="link"
              size="small"
              className="px-0 font-semibold text-violet-600 dark:text-violet-400 tabular-nums"
              onClick={() => onOpenDrilldown(row.month, 'REBOOKED_CALL_DAY')}
            >
              {val.toLocaleString('vi-VN')} ({row.rebookRateOfAnswered}% nghe)
            </Button>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.rebookRateOfTotal}% tổng</div>
          </div>
        ),
      },
      {
        title: 'Book shop D+0',
        dataIndex: 'rebookedAtShopD0',
        key: 'rebookedAtShopD0',
        width: 115,
        align: 'right',
        render: (val: number, row) => (
          <Button
            type="link"
            size="small"
            className="px-0 tabular-nums"
            onClick={() => onOpenDrilldown(row.month, 'REBOOKED_D0')}
          >
            {val.toLocaleString('vi-VN')} ({row.rebookAtShopD0Rate}%)
          </Button>
        ),
      },
      {
        title: 'Vấn đề',
        dataIndex: 'issuesTotal',
        key: 'issuesTotal',
        width: 155,
        align: 'right',
        render: (val: number, row) => (
          <div className="whitespace-nowrap text-right tabular-nums">
            <Button
              type="link"
              size="small"
              className="px-0 font-semibold text-rose-600 dark:text-rose-400 tabular-nums"
              onClick={() => onOpenDrilldown(row.month, 'HAS_ISSUE')}
            >
              {val.toLocaleString('vi-VN')} ({row.issueRateOfTotal}%)
            </Button>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Gọi {row.issuesFromCalls} · BH≤6n {row.issuesFromWarrantyTicket6d}
            </div>
          </div>
        ),
      },
      {
        title: 'Tele / CSKH / Khác',
        key: 'teamSplit',
        width: 155,
        align: 'right',
        render: (_, row) => (
          <div className="whitespace-nowrap text-right text-xs tabular-nums">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {row.teams.TELESALES.calledWithin72h}
            </span>
            {' / '}
            <span className="font-semibold text-teal-600 dark:text-teal-400">{row.teams.CSKH.calledWithin72h}</span>
            {' / '}
            <span className="text-slate-500 dark:text-slate-400">{row.teams.OTHER.calledWithin72h}</span>
          </div>
        ),
      },
    ],
    [onOpenDrilldown]
  );

  return (
    <DataSection
      title={
        <div>
          <div>Báo cáo toàn diện theo từng tháng</div>
          <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
            Bấm vào số liệu từng tháng để mở danh sách khách hàng chi tiết kèm ghi chú cuộc gọi
          </div>
        </div>
      }
      state={loading && monthly.length === 0 ? 'loading' : undefined}
    >
      <DataTable<Cskh24hMonthlyRow>
        rowKey="month"
        columns={columns}
        dataSource={monthly}
        loading={loading}
        pagination={false}
        scroll={{ x: 'max-content' }}
        size="small"
      />
    </DataSection>
  );
}
