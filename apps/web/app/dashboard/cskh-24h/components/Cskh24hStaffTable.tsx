'use client';

import React, { useMemo, useState } from 'react';
import { Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { Cskh24hStaffRow, Cskh24hTeamGroup } from '@mos-lab/shared';
import { DataSection, DataTable, StatusTag } from '~/components/ui';

interface Cskh24hStaffTableProps {
  staffStats: Cskh24hStaffRow[];
  loading: boolean;
  onInspectStaff: (staff: Cskh24hStaffRow) => void;
}

const TEAM_TAG_MAP: Record<Cskh24hTeamGroup, { status: 'processing' | 'success' | 'default'; label: string }> = {
  TELESALES: { status: 'processing', label: 'Telesales' },
  CSKH: { status: 'success', label: 'CSKH' },
  OTHER: { status: 'default', label: 'Khác / Admin' },
};

export function Cskh24hStaffTable({ staffStats, loading, onInspectStaff }: Cskh24hStaffTableProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const columns = useMemo<ColumnsType<Cskh24hStaffRow>>(
    () => [
      {
        title: 'Nhân sự',
        dataIndex: 'staffName',
        key: 'staffName',
        width: 170,
        render: (val: string, row) => (
          <div className="whitespace-nowrap">
            <Button type="link" size="small" className="px-0 font-semibold" onClick={() => onInspectStaff(row)}>
              {val}
            </Button>
            {!row.isActive && <span className="ml-1.5 text-[11px] text-slate-400">(Nghỉ)</span>}
          </div>
        ),
      },
      {
        title: 'Nhóm',
        dataIndex: 'teamGroup',
        key: 'teamGroup',
        width: 130,
        render: (val: Cskh24hTeamGroup) => {
          const cfg = TEAM_TAG_MAP[val] || TEAM_TAG_MAP.OTHER;
          return <StatusTag status={cfg.status} label={cfg.label} />;
        },
      },
      {
        title: 'Gọi D+1 (24h)',
        dataIndex: 'calledD1',
        key: 'calledD1',
        width: 115,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'Gọi D+2..3',
        dataIndex: 'calledD2ToD3',
        key: 'calledD2ToD3',
        width: 105,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'Tổng gọi ≤72h',
        dataIndex: 'calledWithin72h',
        key: 'calledWithin72h',
        width: 120,
        align: 'right',
        render: (val: number) => <span className="font-semibold tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'OmiCall CDR',
        dataIndex: 'omicallVerified',
        key: 'omicallVerified',
        width: 115,
        align: 'right',
        render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}</span>,
      },
      {
        title: 'Bốc máy',
        dataIndex: 'answeredWithin72h',
        key: 'answeredWithin72h',
        width: 130,
        align: 'right',
        render: (val: number, row) => (
          <span className="whitespace-nowrap font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
            {val.toLocaleString('vi-VN')} ({row.answerRate}%)
          </span>
        ),
      },
      {
        title: 'Book ngày gọi',
        dataIndex: 'rebookedSameDayAsCall',
        key: 'rebookedSameDayAsCall',
        width: 135,
        align: 'right',
        render: (val: number, row) => (
          <span className="whitespace-nowrap font-medium text-violet-600 dark:text-violet-400 tabular-nums">
            {val.toLocaleString('vi-VN')} ({row.rebookRateOfAnswered}%)
          </span>
        ),
      },
      {
        title: 'Phát hiện vấn đề',
        dataIndex: 'issuesDetected',
        key: 'issuesDetected',
        width: 125,
        align: 'right',
        render: (val: number) => (
          <span className={val > 0 ? 'font-semibold text-rose-600 dark:text-rose-400 tabular-nums' : 'tabular-nums'}>
            {val.toLocaleString('vi-VN')}
          </span>
        ),
      },
      {
        title: 'Chỉ nhắn tin',
        dataIndex: 'messageOnlyCount',
        key: 'messageOnlyCount',
        width: 110,
        align: 'right',
        render: (val: number) => <span className="text-slate-500 dark:text-slate-400 tabular-nums">{val}</span>,
      },
    ],
    [onInspectStaff]
  );

  return (
    <DataSection
      title={
        <div>
          <div>Chi tiết thực hiện theo nhân sự</div>
          <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
            Phân nhóm ưu tiên: CSKH (BK_CS / BK_CONTROL) &gt; Telesales (BK_TELESALES / BK) &gt; Khác/Admin
          </div>
        </div>
      }
      state={loading && staffStats.length === 0 ? 'loading' : undefined}
    >
      <DataTable<Cskh24hStaffRow>
        rowKey="staffId"
        columns={columns}
        dataSource={staffStats}
        loading={loading}
        scroll={{ x: 'max-content' }}
        size="small"
        pagination={{
          current: page,
          pageSize,
          total: staffStats.length,
          showSizeChanger: true,
          pageSizeOptions: ['10', '20', '50', '100'],
          showTotal: (t) => `Tổng ${t} nhân sự`,
          onChange: (nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          },
        }}
      />
    </DataSection>
  );
}
