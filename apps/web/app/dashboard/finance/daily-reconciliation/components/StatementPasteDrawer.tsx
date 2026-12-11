'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Input } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CheckCircle2, ClipboardPaste, Trash2 } from 'lucide-react';
import {
  matchStatementWithOrders,
  parsePastedBankStatement,
  parsePastedPosStatement,
  type DailyReconciliationDaySummaryDto,
  type ParsedStatementLine,
  type StatementLineCategory,
} from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, DataTable, StatusTag } from '../../../../../components/ui';

interface StatementPasteDrawerProps {
  open: boolean;
  channel: 'bank' | 'pos_dt' | 'pos_ep';
  data: DailyReconciliationDaySummaryDto;
  initialRawText: string;
  initialExcludedIds: string[];
  onClose: () => void;
  onApply: (payload: {
    channel: 'bank' | 'pos_dt' | 'pos_ep';
    rawText: string;
    excludedLineIds: string[];
    computedTotal: number;
  }) => void;
}

const fmt = (v: number) => Math.round(v).toLocaleString('vi-VN');

function getCategoryMeta(cat: StatementLineCategory): {
  label: string;
  status: 'success' | 'warning' | 'purple' | 'default';
} {
  if (cat === 'SWEEP') return { label: 'Nộp quỹ Cash-Float', status: 'warning' };
  if (cat === 'MPOS_SETTLEMENT') return { label: 'Tiền mPOS về TK', status: 'purple' };
  if (cat === 'OTHER') return { label: 'Ngoài Shop / Khác', status: 'default' };
  return { label: 'Khách Shop', status: 'success' };
}

export function StatementPasteDrawer({
  open,
  channel,
  data,
  initialRawText,
  initialExcludedIds,
  onClose,
  onApply,
}: StatementPasteDrawerProps) {
  const [rawText, setRawText] = useState(initialRawText);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set(initialExcludedIds));
  const [touchedExclusions, setTouchedExclusions] = useState(false);

  useEffect(() => {
    if (open) {
      setRawText(initialRawText);
      setExcludedIds(new Set(initialExcludedIds));
      setTouchedExclusions(initialExcludedIds.length > 0);
    }
  }, [open, initialRawText, initialExcludedIds]);

  const sweepRefs = useMemo(() => data.sweeps.map((s) => s.referenceCode), [data.sweeps]);

  const parsedLines = useMemo(() => {
    if (channel === 'bank') {
      return parsePastedBankStatement(rawText, sweepRefs);
    }
    return parsePastedPosStatement(rawText);
  }, [channel, rawText, sweepRefs]);

  useEffect(() => {
    if (!touchedExclusions && channel === 'bank') {
      setExcludedIds(new Set(parsedLines.filter((l) => l.excludedByDefault).map((l) => l.id)));
    }
  }, [parsedLines, touchedExclusions, channel]);

  const activeLines = useMemo(() => parsedLines.filter((l) => !excludedIds.has(l.id)), [parsedLines, excludedIds]);

  const targetOrders = useMemo(() => {
    return data.orders
      .filter((o) => {
        if (channel === 'bank') return o.bankAmount > 0;
        if (channel === 'pos_dt') return o.storeCode === 'DT' && o.posAmount > 0;
        return o.storeCode === 'EP' && o.posAmount > 0;
      })
      .map((o) => ({
        orderId: o.orderId,
        amount: channel === 'bank' ? o.bankAmount : o.posAmount,
        storeCode: o.storeCode,
        customerPhone: o.customerPhone,
        orderNumber: o.orderNumber,
        transactionId: channel === 'bank' ? o.bankTransactionId : o.posTransactionId,
      }));
  }, [data.orders, channel]);

  const matchResult = useMemo(() => matchStatementWithOrders(activeLines, targetOrders), [activeLines, targetOrders]);

  const toggleLineExcluded = (lineId: string) => {
    setTouchedExclusions(true);
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  };

  const title =
    channel === 'bank'
      ? 'Dán sao kê VCB 1024731897 (Tự tách nộp quỹ & khớp đơn)'
      : channel === 'pos_dt'
        ? 'Dán bảng giao dịch mPOS — Đề Thám (#6)'
        : 'Dán bảng giao dịch mPOS — Estella Place (#16)';

  const columns: ColumnsType<ParsedStatementLine> = [
    {
      title: 'Tính vào Shop',
      key: 'include',
      width: 105,
      align: 'center',
      render: (_, r) => <Checkbox checked={!excludedIds.has(r.id)} onChange={() => toggleLineExcluded(r.id)} />,
    },
    {
      title: 'Số tiền',
      dataIndex: 'amount',
      key: 'amount',
      width: 135,
      align: 'right',
      render: (val: number, r) => (
        <span
          className={`font-bold tabular-nums whitespace-nowrap ${
            excludedIds.has(r.id) ? 'line-through opacity-50' : 'text-neutral-800 dark:text-neutral-100'
          }`}
        >
          {fmt(val)}đ
        </span>
      ),
    },
    {
      title: 'Phân loại & Khớp đơn',
      key: 'match',
      width: 190,
      render: (_, r) => {
        const meta = getCategoryMeta(r.category);
        const isMatched = !excludedIds.has(r.id) && matchResult.matchedLineIds.has(r.id);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <StatusTag status={meta.status} label={meta.label} />
            {!excludedIds.has(r.id) ? (
              isMatched ? (
                <StatusTag status="success" label="Khớp mOS" />
              ) : (
                <StatusTag status="error" label="Chưa thấy trên mOS" />
              )
            ) : null}
          </div>
        );
      },
    },
    {
      title: 'Nội dung sao kê',
      dataIndex: 'description',
      key: 'description',
      width: 340,
      render: (desc: string, r) => (
        <div className="text-xs text-neutral-700 dark:text-neutral-300 break-words">
          {desc}
          {r.branchHint || r.phoneHint ? (
            <div className="text-[11px] text-neutral-400 mt-0.5 tabular-nums">
              {r.branchHint ? `CN: ${r.branchHint} ` : ''}
              {r.phoneHint ? `· ĐT: *${r.phoneHint}` : ''}
            </div>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <AdaptiveDrawer
      title={title}
      open={open}
      onClose={onClose}
      intent="data"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            Tổng sau loại trừ:{' '}
            <strong className="text-sm text-neutral-900 dark:text-neutral-100">
              {fmt(matchResult.activeStatementTotal)}đ
            </strong>
            {' · '}
            mOS: <strong>{fmt(matchResult.systemTotal)}đ</strong>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={onClose}>Đóng</Button>
            <Button
              type="primary"
              icon={<AppIcon icon={CheckCircle2} size="sm" />}
              onClick={() =>
                onApply({
                  channel,
                  rawText,
                  excludedLineIds: Array.from(excludedIds),
                  computedTotal: matchResult.activeStatementTotal,
                })
              }
            >
              Áp dụng vào Checksum ({fmt(matchResult.activeStatementTotal)}đ)
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200 flex items-center gap-1.5">
              <AppIcon icon={ClipboardPaste} size="sm" className="text-blue-500" />
              Copy các dòng từ Excel sao kê VCB / cổng mPOS rồi bấm Ctrl+V vào ô bên dưới:
            </span>
            {rawText ? (
              <Button
                size="small"
                icon={<AppIcon icon={Trash2} size="sm" />}
                onClick={() => {
                  setRawText('');
                  setExcludedIds(new Set());
                  setTouchedExclusions(false);
                }}
              >
                Xóa nội dung
              </Button>
            ) : null}
          </div>
          <Input.TextArea
            rows={5}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setTouchedExclusions(false);
            }}
            placeholder="Ví dụ (copy từ Excel VCB):&#10;09/12/2026	+475.200	DT 123456 DV TIP 50K	50.000.000&#10;09/12/2026	1.500.000	WINGS NOPQUY CC31 0912	51.500.000"
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5">
            <div className="text-xs text-neutral-500">Số dòng hợp lệ</div>
            <div className="text-base font-bold tabular-nums mt-0.5">
              {activeLines.length} / {parsedLines.length} dòng
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5">
            <div className="text-xs text-neutral-500">Tổng tiền sao kê</div>
            <div className="text-base font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
              {fmt(matchResult.activeStatementTotal)}đ
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5">
            <div className="text-xs text-neutral-500">Khớp với đơn mOS</div>
            <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {matchResult.matchedPairs.length} / {targetOrders.length} đơn
            </div>
          </div>
          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 p-2.5">
            <div className="text-xs text-neutral-500">Chênh lệch tạm tính</div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                matchResult.deltaVnd === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {matchResult.deltaVnd > 0 ? '+' : ''}
              {fmt(matchResult.deltaVnd)}đ
            </div>
          </div>
        </div>

        <DataTable<ParsedStatementLine>
          rowKey="id"
          columns={columns}
          dataSource={parsedLines}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          scroll={{ x: 'max-content' }}
        />
      </div>
    </AdaptiveDrawer>
  );
}
