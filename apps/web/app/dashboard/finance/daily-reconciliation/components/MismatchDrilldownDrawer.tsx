'use client';

import React, { useMemo, useState } from 'react';
import { Button, Checkbox, Image, Input, Switch } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AlertTriangle, ClipboardPaste, Search, UserCheck } from 'lucide-react';
import {
  matchStatementWithOrders,
  parsePastedBankStatement,
  parsePastedPosStatement,
  type DailyReconciliationDaySummaryDto,
  type DailyReconciliationOrderRowDto,
  type ReconciliationChannelKey,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, StatusTag } from '../../../../../components/ui';

export type DrilldownTarget = ReconciliationChannelKey | 'tip';

interface MismatchDrilldownDrawerProps {
  open: boolean;
  target: DrilldownTarget;
  data: DailyReconciliationDaySummaryDto;
  actualValue: number | null;
  statementRaw: string;
  excludedBankLineIds: string[];
  checkedOrderIds: Set<number>;
  onToggleCheckedOrder: (orderId: number) => void;
  onOpenPaste: (channel: 'bank' | 'pos_dt' | 'pos_ep') => void;
  onClose: () => void;
}

const fmt = (v: number) => Math.round(v).toLocaleString('vi-VN');

function getChannelAmount(order: DailyReconciliationOrderRowDto, target: DrilldownTarget): number {
  if (target === 'bank') return order.bankAmount;
  if (target === 'pos_dt' || target === 'pos_ep') return order.posAmount;
  if (target === 'cash_dt' || target === 'cash_ep') return order.cashAmount;
  return order.tipAmount;
}

function getChannelServiceAndTip(
  order: DailyReconciliationOrderRowDto,
  target: DrilldownTarget
): { service: number; tip: number } {
  if (target === 'bank') return { service: order.serviceBank, tip: order.tipBreakdown.bank };
  if (target === 'pos_dt' || target === 'pos_ep') return { service: order.servicePos, tip: order.tipBreakdown.pos };
  if (target === 'cash_dt' || target === 'cash_ep') return { service: order.serviceCash, tip: order.tipBreakdown.cash };
  return { service: 0, tip: order.tipAmount };
}

function getTargetLabel(target: DrilldownTarget): string {
  if (target === 'bank') return 'Bank Transfer — VCB 1024731897';
  if (target === 'pos_dt') return 'mPOS — Đề Thám (#6)';
  if (target === 'pos_ep') return 'mPOS — Estella Place (#16)';
  if (target === 'cash_dt') return 'Cash — Đề Thám (#6)';
  if (target === 'cash_ep') return 'Cash — Estella Place (#16)';
  return '♥ Tip Breakdown (Cash · mPOS · Bank)';
}

export function MismatchDrilldownDrawer({
  open,
  target,
  data,
  actualValue,
  statementRaw,
  excludedBankLineIds,
  checkedOrderIds,
  onToggleCheckedOrder,
  onOpenPaste,
  onClose,
}: MismatchDrilldownDrawerProps) {
  const [search, setSearch] = useState('');
  const [selectedStaff, setSelectedStaff] = useState<string | null>(null);
  const [selectedStore, setSelectedStore] = useState<'ALL' | 'DT' | 'EP'>('ALL');
  const [onlyMatchDelta, setOnlyMatchDelta] = useState(false);
  const [onlyWithTip, setOnlyWithTip] = useState(false);

  const baseOrders = useMemo(() => {
    return data.orders.filter((o) => {
      if (target === 'bank') return o.bankAmount > 0;
      if (target === 'pos_dt') return o.storeCode === 'DT' && o.posAmount > 0;
      if (target === 'pos_ep') return o.storeCode === 'EP' && o.posAmount > 0;
      if (target === 'cash_dt') return o.storeCode === 'DT' && o.cashAmount > 0;
      if (target === 'cash_ep') return o.storeCode === 'EP' && o.cashAmount > 0;
      return o.tipAmount > 0;
    });
  }, [data.orders, target]);

  const systemTotal = useMemo(
    () => baseOrders.reduce((sum, o) => sum + getChannelAmount(o, target), 0),
    [baseOrders, target]
  );

  const delta = actualValue !== null ? actualValue - systemTotal : null;
  const absDelta = delta !== null ? Math.abs(delta) : 0;

  const staffBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const o of baseOrders) {
      const staffName = o.collectorStaffName || 'Chưa rõ người thu';
      const cur = map.get(staffName) || { name: staffName, count: 0, total: 0 };
      cur.count += 1;
      cur.total += getChannelAmount(o, target);
      map.set(staffName, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [baseOrders, target]);

  const categoryBreakdown = useMemo(() => {
    let serviceVnd = 0;
    let tipVnd = 0;
    let debtCount = 0;
    for (const o of baseOrders) {
      const split = getChannelServiceAndTip(o, target);
      serviceVnd += split.service;
      tipVnd += split.tip;
      if (o.isDebtCollection) debtCount += 1;
    }
    return { serviceVnd, tipVnd, debtCount };
  }, [baseOrders, target]);

  const statementDiff = useMemo(() => {
    if (!statementRaw.trim() || (target !== 'bank' && target !== 'pos_dt' && target !== 'pos_ep')) {
      return null;
    }
    const excludedSet = new Set(excludedBankLineIds);
    const parsed =
      target === 'bank'
        ? parsePastedBankStatement(
            statementRaw,
            data.sweeps.map((s) => s.referenceCode)
          )
        : parsePastedPosStatement(statementRaw);
    const activeLines = parsed.filter((l) => !excludedSet.has(l.id));
    return matchStatementWithOrders(
      activeLines,
      baseOrders.map((o) => ({
        orderId: o.orderId,
        amount: getChannelAmount(o, target),
        storeCode: o.storeCode,
        customerPhone: o.customerPhone,
        orderNumber: o.orderNumber,
        transactionId: target === 'bank' ? o.bankTransactionId : o.posTransactionId,
      }))
    );
  }, [statementRaw, excludedBankLineIds, target, data.sweeps, baseOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseOrders.filter((o) => {
      if (selectedStore !== 'ALL' && o.storeCode !== selectedStore) return false;
      const collector = o.collectorStaffName || 'Chưa rõ người thu';
      if (selectedStaff && collector !== selectedStaff) return false;
      if (onlyWithTip && o.tipAmount <= 0) return false;
      if (onlyMatchDelta && absDelta > 0) {
        const chAmt = getChannelAmount(o, target);
        const split = getChannelServiceAndTip(o, target);
        const hitsDelta = chAmt === absDelta || split.tip === absDelta || split.service === absDelta;
        if (!hitsDelta) return false;
      }
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        collector.toLowerCase().includes(q) ||
        (o.cvName || '').toLowerCase().includes(q)
      );
    });
  }, [baseOrders, selectedStore, selectedStaff, onlyWithTip, onlyMatchDelta, absDelta, target, search]);

  const supportsPaste = target === 'bank' || target === 'pos_dt' || target === 'pos_ep';

  const columns: ColumnsType<DailyReconciliationOrderRowDto> = [
    {
      title: 'Rà',
      key: 'checked',
      width: 56,
      align: 'center',
      render: (_, r) => (
        <Checkbox checked={checkedOrderIds.has(r.orderId)} onChange={() => onToggleCheckedOrder(r.orderId)} />
      ),
    },
    {
      title: 'Đơn hàng & Giờ thu',
      key: 'order',
      width: 195,
      render: (_, r) => {
        const chAmt = getChannelAmount(r, target);
        const split = getChannelServiceAndTip(r, target);
        const matchesDelta =
          absDelta > 0 && (chAmt === absDelta || split.tip === absDelta || split.service === absDelta);
        const missingFromStmt = statementDiff ? !statementDiff.matchedOrderIds.has(r.orderId) : false;
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm tabular-nums">{r.orderNumber}</span>
              <StatusTag status={r.storeCode === 'DT' ? 'cyan' : 'purple'} label={r.storeCode} />
            </div>
            <div className="text-xs text-neutral-500 tabular-nums">{r.paidAt.slice(11, 16)}</div>
            <div className="flex flex-wrap gap-1">
              {matchesDelta ? <StatusTag status="warning" label="Khớp |Lệch|" /> : null}
              {missingFromStmt ? <StatusTag status="error" label="Chưa thấy trên sao kê" /> : null}
              {r.isDebtCollection ? <StatusTag status="processing" label="Thu nợ" /> : null}
              {r.isCrossDayBooking ? <StatusTag status="gold" label="Lịch khác ngày" /> : null}
              {r.tipBreakdown.isEstimatedMixed ? <StatusTag status="warning" label="♥ Hỗn hợp" /> : null}
            </div>
          </div>
        );
      },
    },
    {
      title: 'Khách hàng',
      key: 'customer',
      width: 190,
      render: (_, r) => (
        <div>
          <div className="font-medium text-sm text-neutral-800 dark:text-neutral-100">{r.customerName}</div>
          <div className="text-xs text-neutral-500 tabular-nums">{r.customerPhone || 'Không có SĐT'}</div>
        </div>
      ),
    },
    {
      title: 'Nhân viên phụ trách',
      key: 'staff',
      width: 210,
      render: (_, r) => (
        <div className="space-y-0.5 text-xs">
          <div>
            <span className="text-neutral-400">Thu:</span>{' '}
            <strong className="text-neutral-800 dark:text-neutral-200">{r.collectorStaffName || '-'}</strong>
          </div>
          <div className="text-neutral-500">
            CC: {r.ccInName || '-'} / {r.ccOutName || '-'}
          </div>
          {r.cvName ? <div className="text-neutral-500">CV: {r.cvName}</div> : null}
        </div>
      ),
    },
    {
      title: 'Tiền kênh & ♥ Tip',
      key: 'amount',
      width: 170,
      align: 'right',
      render: (_, r) => {
        const chAmt = getChannelAmount(r, target);
        const split = getChannelServiceAndTip(r, target);
        return (
          <div className="text-right tabular-nums">
            <div className="font-bold text-sm text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
              {fmt(chAmt)}đ
            </div>
            {target !== 'tip' ? (
              <div className="text-[11px] text-neutral-500 whitespace-nowrap">
                DV: {fmt(split.service)}đ
                {split.tip > 0 ? <span className="text-rose-500 ml-1">· ♥ {fmt(split.tip)}đ</span> : null}
              </div>
            ) : (
              <div className="text-[11px] text-neutral-500 whitespace-nowrap">
                {r.tipBreakdown.cash > 0 ? `Cash ${fmt(r.tipBreakdown.cash)} ` : ''}
                {r.tipBreakdown.pos > 0 ? `POS ${fmt(r.tipBreakdown.pos)} ` : ''}
                {r.tipBreakdown.bank > 0 ? `Bank ${fmt(r.tipBreakdown.bank)}` : ''}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Chứng từ / Mã GD',
      key: 'proof',
      width: 145,
      render: (_, r) => {
        const txId = target === 'bank' ? r.bankTransactionId : r.posTransactionId;
        const photo = r.proofPhotoUrl || r.tipProofPhotoUrl;
        return (
          <div className="space-y-1">
            {txId ? <div className="text-[11px] font-mono text-neutral-500 break-all">{txId}</div> : null}
            {photo ? (
              <Image src={photo} alt={r.orderNumber} width={44} height={44} className="rounded object-cover" />
            ) : (
              <span className="text-[11px] text-neutral-400">Không có ảnh</span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <AdaptiveDrawer title={`Đào sâu đối soát · ${getTargetLabel(target)}`} open={open} onClose={onClose} intent="data">
      <div className="space-y-4">
        {/* Tier 2: Khoanh vùng nguyên nhân */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-sm tabular-nums">
              <span>
                Hệ thống: <strong>{fmt(systemTotal)}đ</strong>
              </span>
              {actualValue !== null && target !== 'tip' ? (
                <span>
                  Thực tế: <strong>{fmt(actualValue)}đ</strong>
                </span>
              ) : null}
              {delta !== null && target !== 'tip' ? (
                delta === 0 ? (
                  <StatusTag status="success" label="Khớp 0đ" />
                ) : (
                  <StatusTag status="error" label={`Đang lệch ${delta > 0 ? '+' : ''}${fmt(delta)}đ`} />
                )
              ) : null}
            </div>
            {supportsPaste ? (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<AppIcon icon={ClipboardPaste} size="sm" />}
                onClick={() => onOpenPaste(target)}
              >
                Dán sao kê tìm đơn lệch
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <StatusTag status="default" label={`DV+SP: ${fmt(categoryBreakdown.serviceVnd)}đ`} />
            <StatusTag status="error" label={`♥ Tip: ${fmt(categoryBreakdown.tipVnd)}đ`} />
            {categoryBreakdown.debtCount > 0 ? (
              <StatusTag status="processing" label={`${categoryBreakdown.debtCount} đơn thu nợ`} />
            ) : null}
            {(target === 'bank' || target === 'tip') && (
              <div className="flex items-center gap-1 ml-1">
                <Button
                  size="small"
                  type={selectedStore === 'ALL' ? 'primary' : 'default'}
                  onClick={() => setSelectedStore('ALL')}
                >
                  Tất cả CN
                </Button>
                <Button
                  size="small"
                  type={selectedStore === 'DT' ? 'primary' : 'default'}
                  onClick={() => setSelectedStore('DT')}
                >
                  Đề Thám
                </Button>
                <Button
                  size="small"
                  type={selectedStore === 'EP' ? 'primary' : 'default'}
                  onClick={() => setSelectedStore('EP')}
                >
                  Estella
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-neutral-500 flex items-center gap-1 mr-1">
              <AppIcon icon={UserCheck} size="sm" />
              Nhân viên thu:
            </span>
            <Button
              size="small"
              type={selectedStaff === null ? 'primary' : 'default'}
              onClick={() => setSelectedStaff(null)}
            >
              Tất cả ({baseOrders.length})
            </Button>
            {staffBreakdown.map((st) => (
              <Button
                key={st.name}
                size="small"
                type={selectedStaff === st.name ? 'primary' : 'default'}
                onClick={() => setSelectedStaff(selectedStaff === st.name ? null : st.name)}
              >
                <span className="tabular-nums">
                  {st.name} ({st.count} · {fmt(st.total)}đ)
                </span>
              </Button>
            ))}
          </div>

          {statementDiff &&
          (statementDiff.unmatchedOrders.length > 0 || statementDiff.unmatchedStatementLines.length > 0) ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-2.5">
                <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                  <AppIcon icon={AlertTriangle} size="sm" />
                  Có trên mOS nhưng chưa thấy trên sao kê ({statementDiff.unmatchedOrders.length})
                </div>
                <div className="mt-1 space-y-1 text-xs tabular-nums">
                  {statementDiff.unmatchedOrders.slice(0, 5).map((u) => {
                    const ord = baseOrders.find((o) => o.orderId === u.orderId);
                    return (
                      <div key={u.orderId} className="text-neutral-700 dark:text-neutral-300">
                        • <strong>{ord?.orderNumber}</strong> · {ord?.customerName} · {fmt(u.amount)}đ (Thu:{' '}
                        {ord?.collectorStaffName || '-'})
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-2.5">
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                  <AppIcon icon={AlertTriangle} size="sm" />
                  Có tiền trên sao kê nhưng chưa có đơn mOS ({statementDiff.unmatchedStatementLines.length})
                </div>
                <div className="mt-1 space-y-1 text-xs tabular-nums">
                  {statementDiff.unmatchedStatementLines.slice(0, 5).map((line) => (
                    <div key={line.id} className="text-neutral-700 dark:text-neutral-300 truncate">
                      • <strong>{fmt(line.amount)}đ</strong> — {line.description}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Tier 3: Danh sách Khách hàng & Nhân viên */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input
            allowClear
            className="w-72"
            prefix={<AppIcon icon={Search} size="sm" className="text-neutral-400" />}
            placeholder="Tìm khách hàng, SĐT, mã đơn, nhân viên..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {absDelta > 0 ? (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <Switch size="small" checked={onlyMatchDelta} onChange={setOnlyMatchDelta} />
                <span>Chỉ đơn khớp số lệch ({fmt(absDelta)}đ)</span>
              </label>
            ) : null}
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <Switch size="small" checked={onlyWithTip} onChange={setOnlyWithTip} />
              <span>Chỉ đơn có ♥ Tip</span>
            </label>
          </div>
        </div>

        <DataTable<DailyReconciliationOrderRowDto>
          rowKey="orderId"
          columns={columns}
          dataSource={filteredOrders}
          pagination={{ pageSize: 20, showSizeChanger: true }}
          scroll={{ x: 'max-content' }}
        />
      </div>
    </AdaptiveDrawer>
  );
}
