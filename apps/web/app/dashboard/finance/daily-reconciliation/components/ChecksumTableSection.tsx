'use client';

import React from 'react';
import { Button, InputNumber } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Banknote, ClipboardPaste, CreditCard, Landmark, Search } from 'lucide-react';
import type { DailyReconciliationDaySummaryDto, ReconciliationChannelKey } from '@mos-lab/shared';
import { AppIcon, DataTable, SectionCard, StatusTag } from '../../../../../components/ui';

export interface ChecksumRowItem {
  key: ReconciliationChannelKey;
  label: string;
  scopeLabel: string;
  systemTotal: number;
  subDetail: string;
  actualValue: number | null;
  delta: number | null;
  supportsPaste: boolean;
  pastedLineCount?: number;
}

interface ChecksumTableSectionProps {
  data: DailyReconciliationDaySummaryDto;
  actuals: {
    bank: number | null;
    posDt: number | null;
    posEp: number | null;
    cashDt: number | null;
    cashEp: number | null;
  };
  pasteCounts: {
    bank: number;
    posDt: number;
    posEp: number;
  };
  onChangeActual: (key: ReconciliationChannelKey, value: number | null) => void;
  onOpenPaste: (channel: 'bank' | 'pos_dt' | 'pos_ep') => void;
  onOpenDrilldown: (channel: ReconciliationChannelKey) => void;
}

const fmt = (v: number) => Math.round(v).toLocaleString('vi-VN');

function renderChannelIcon(key: ReconciliationChannelKey) {
  if (key === 'bank') return <AppIcon icon={Landmark} size="sm" className="text-blue-500" />;
  if (key === 'pos_dt' || key === 'pos_ep') {
    return <AppIcon icon={CreditCard} size="sm" className="text-indigo-500" />;
  }
  return <AppIcon icon={Banknote} size="sm" className="text-emerald-500" />;
}

export function ChecksumTableSection({
  data,
  actuals,
  pasteCounts,
  onChangeActual,
  onOpenPaste,
  onOpenDrilldown,
}: ChecksumTableSectionProps) {
  const bankTip = data.tipTotals.bank;
  const posDtTip = data.tipTotals.byStore.dt.pos;
  const posEpTip = data.tipTotals.byStore.ep.pos;
  const cashDtTip = data.tipTotals.byStore.dt.cash;
  const cashEpTip = data.tipTotals.byStore.ep.cash;

  const rows: ChecksumRowItem[] = [
    {
      key: 'bank',
      label: 'Bank Transfer — VCB 1024731897',
      scopeLabel: 'Chung Đề Thám + Estella',
      systemTotal: data.system.bank,
      subDetail: `ĐT: ${fmt(data.bankByStore.dt)}đ · EP: ${fmt(data.bankByStore.ep)}đ · ♥ Tip Bank: ${fmt(bankTip)}đ${
        data.sweepIntoVcbTotal > 0 ? ` · (+${fmt(data.sweepIntoVcbTotal)}đ nộp quỹ cash-float tự tách)` : ''
      }`,
      actualValue: actuals.bank,
      delta: actuals.bank !== null ? actuals.bank - data.system.bank : null,
      supportsPaste: true,
      pastedLineCount: pasteCounts.bank,
    },
    {
      key: 'pos_dt',
      label: 'mPOS — Đề Thám (#6)',
      scopeLabel: 'Riêng Đề Thám',
      systemTotal: data.system.posDt,
      subDetail: `DV+SP: ${fmt(Math.max(0, data.system.posDt - posDtTip))}đ · ♥ Tip mPOS: ${fmt(posDtTip)}đ`,
      actualValue: actuals.posDt,
      delta: actuals.posDt !== null ? actuals.posDt - data.system.posDt : null,
      supportsPaste: true,
      pastedLineCount: pasteCounts.posDt,
    },
    {
      key: 'pos_ep',
      label: 'mPOS — Estella Place (#16)',
      scopeLabel: 'Riêng Estella',
      systemTotal: data.system.posEp,
      subDetail: `DV+SP: ${fmt(Math.max(0, data.system.posEp - posEpTip))}đ · ♥ Tip mPOS: ${fmt(posEpTip)}đ`,
      actualValue: actuals.posEp,
      delta: actuals.posEp !== null ? actuals.posEp - data.system.posEp : null,
      supportsPaste: true,
      pastedLineCount: pasteCounts.posEp,
    },
    {
      key: 'cash_dt',
      label: 'Cash — Đề Thám (#6)',
      scopeLabel: 'Tiền mặt Đề Thám',
      systemTotal: data.system.cashDt,
      subDetail: `DV+SP: ${fmt(Math.max(0, data.system.cashDt - cashDtTip))}đ · ♥ Tip Cash: ${fmt(cashDtTip)}đ · Ví Cash-Float: ${fmt(data.cashFloatWalletCashByStore.dt)}đ`,
      actualValue: actuals.cashDt,
      delta: actuals.cashDt !== null ? actuals.cashDt - data.system.cashDt : null,
      supportsPaste: false,
    },
    {
      key: 'cash_ep',
      label: 'Cash — Estella Place (#16)',
      scopeLabel: 'Tiền mặt Estella',
      systemTotal: data.system.cashEp,
      subDetail: `DV+SP: ${fmt(Math.max(0, data.system.cashEp - cashEpTip))}đ · ♥ Tip Cash: ${fmt(cashEpTip)}đ · Ví Cash-Float: ${fmt(data.cashFloatWalletCashByStore.ep)}đ`,
      actualValue: actuals.cashEp,
      delta: actuals.cashEp !== null ? actuals.cashEp - data.system.cashEp : null,
      supportsPaste: false,
    },
  ];

  const columns: ColumnsType<ChecksumRowItem> = [
    {
      title: 'Kênh & Chi nhánh',
      key: 'channel',
      width: 310,
      render: (_, r) => (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {renderChannelIcon(r.key)}
            <span className="font-semibold text-sm text-neutral-800 dark:text-neutral-100">{r.label}</span>
            <StatusTag status="default" label={r.scopeLabel} />
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">{r.subDetail}</div>
        </div>
      ),
    },
    {
      title: 'Hệ thống (mOS)',
      dataIndex: 'systemTotal',
      key: 'systemTotal',
      width: 155,
      align: 'right',
      render: (val: number) => (
        <span className="font-bold text-sm text-neutral-800 dark:text-neutral-100 tabular-nums whitespace-nowrap">
          {fmt(val)}đ
        </span>
      ),
    },
    {
      title: 'Thực tế (Dán sao kê / Nhập tay)',
      key: 'actual',
      width: 270,
      render: (_, r) => (
        <div className="flex items-center gap-2">
          <InputNumber
            className="w-40 tabular-nums"
            value={r.actualValue}
            min={0}
            step={1000}
            placeholder={r.supportsPaste ? 'Dán hoặc nhập...' : 'Nhập tiền mặt...'}
            formatter={(value) => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
            parser={(value) => {
              const cleaned = (value || '').replace(/[^\d]/g, '');
              return cleaned ? Number(cleaned) : (null as unknown as number);
            }}
            onChange={(val) => onChangeActual(r.key, val === null || val === undefined ? null : Number(val))}
          />
          {r.supportsPaste ? (
            <Button
              size="small"
              icon={<AppIcon icon={ClipboardPaste} size="sm" />}
              onClick={() => onOpenPaste(r.key as 'bank' | 'pos_dt' | 'pos_ep')}
            >
              {r.pastedLineCount ? `Đã dán (${r.pastedLineCount})` : 'Dán sao kê'}
            </Button>
          ) : null}
        </div>
      ),
    },
    {
      title: 'Checksum (Lệch)',
      key: 'delta',
      width: 170,
      align: 'right',
      render: (_, r) => {
        if (r.delta === null) {
          return <StatusTag status="default" label="Chưa nhập thực tế" />;
        }
        if (r.delta === 0) {
          return <StatusTag status="success" label="Khớp 0đ" />;
        }
        const prefix = r.delta > 0 ? '+' : '';
        return (
          <StatusTag
            status="error"
            label={`Lệch ${prefix}${fmt(r.delta)}đ`}
            className="tabular-nums whitespace-nowrap"
          />
        );
      },
    },
    {
      title: 'Chi tiết',
      key: 'action',
      width: 135,
      align: 'center',
      render: (_, r) => {
        const isMismatch = r.delta !== null && r.delta !== 0;
        return (
          <Button
            size="small"
            type={isMismatch ? 'primary' : 'default'}
            danger={isMismatch}
            icon={<AppIcon icon={Search} size="sm" />}
            onClick={() => onOpenDrilldown(r.key)}
          >
            {isMismatch ? 'Đào sâu lệch' : 'Xem đơn'}
          </Button>
        );
      },
    },
  ];

  const totalActual =
    actuals.bank !== null &&
    actuals.posDt !== null &&
    actuals.posEp !== null &&
    actuals.cashDt !== null &&
    actuals.cashEp !== null
      ? actuals.bank + actuals.posDt + actuals.posEp + actuals.cashDt + actuals.cashEp
      : null;

  const totalDelta = totalActual !== null ? totalActual - data.system.totalAll : null;

  return (
    <SectionCard
      title={
        <div>
          <div>1. Bảng Checksum Tiền Vào Theo Kênh &amp; Shop</div>
          <div className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
            Bank &amp; mPOS có thể dán sao kê tự động cộng; kế toán chỉ cần nhập 2 ô Cash thực tế
          </div>
        </div>
      }
      extra={
        <div className="flex items-center gap-3 text-xs tabular-nums">
          <span className="text-neutral-500 dark:text-neutral-400">
            Tổng tiền vào mOS:{' '}
            <strong className="text-neutral-800 dark:text-neutral-100">{fmt(data.system.totalAll)}đ</strong>
          </span>
          {totalDelta !== null ? (
            totalDelta === 0 ? (
              <StatusTag status="success" label="Tổng toàn ngày: Khớp 100%" />
            ) : (
              <StatusTag status="error" label={`Tổng lệch: ${totalDelta > 0 ? '+' : ''}${fmt(totalDelta)}đ`} />
            )
          ) : null}
        </div>
      }
    >
      <DataTable<ChecksumRowItem>
        rowKey="key"
        columns={columns}
        dataSource={rows}
        pagination={false}
        scroll={{ x: 'max-content' }}
      />
    </SectionCard>
  );
}
