'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, DatePicker, Input, Switch, message } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import type {
  DailyReconciliationCalendarStatusDto,
  DailyReconciliationDaySummaryDto,
  DailyReconciliationStatus,
  ReconciliationChannelKey,
} from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';
import { AppIcon, PageHeader, SectionCard, StatusTag } from '../../../../components/ui';
import { ChecksumTableSection } from './components/ChecksumTableSection';
import { MismatchDrilldownDrawer, type DrilldownTarget } from './components/MismatchDrilldownDrawer';
import { StatementPasteDrawer } from './components/StatementPasteDrawer';
import { TipBreakdownStrip } from './components/TipBreakdownStrip';

const fmt = (v: number) => Math.round(v).toLocaleString('vi-VN');

function getStatusBadgeMeta(status: DailyReconciliationStatus): {
  label: string;
  tagStatus: 'default' | 'success' | 'error' | 'processing';
} {
  if (status === 'MATCHED') return { label: 'Đã khớp', tagStatus: 'success' };
  if (status === 'MISMATCH') return { label: 'Đang lệch', tagStatus: 'error' };
  if (status === 'RESOLVED') return { label: 'Đã giải trình', tagStatus: 'processing' };
  return { label: 'Chưa kiểm', tagStatus: 'default' };
}

function getCountLines(raw: string): number {
  return raw ? raw.split(/\r?\n/).filter((l) => l.trim().length > 0).length : 0;
}

export default function DailyReconciliationPage() {
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dayData, setDayData] = useState<DailyReconciliationDaySummaryDto | null>(null);
  const [calendar, setCalendar] = useState<DailyReconciliationCalendarStatusDto[]>([]);

  const [actuals, setActuals] = useState<{
    bank: number | null;
    posDt: number | null;
    posEp: number | null;
    cashDt: number | null;
    cashEp: number | null;
    tipCash: number | null;
  }>({
    bank: null,
    posDt: null,
    posEp: null,
    cashDt: null,
    cashEp: null,
    tipCash: null,
  });

  const [statements, setStatements] = useState<{
    bank: string;
    posDt: string;
    posEp: string;
    excludedBankIds: string[];
  }>({
    bank: '',
    posDt: '',
    posEp: '',
    excludedBankIds: [],
  });

  const [checkedOrderIds, setCheckedOrderIds] = useState<Set<number>>(new Set());
  const [markResolved, setMarkResolved] = useState(false);
  const [note, setNote] = useState('');

  const [pasteTarget, setPasteTarget] = useState<'bank' | 'pos_dt' | 'pos_ep' | null>(null);
  const [drilldownTarget, setDrilldownTarget] = useState<DrilldownTarget | null>(null);

  const dateYmd = date.format('YYYY-MM-DD');

  const hydrateFromDay = useCallback((d: DailyReconciliationDaySummaryDto) => {
    setDayData(d);
    const s = d.saved;
    setActuals({
      bank: s?.bankActualVnd ?? null,
      posDt: s?.posDtActualVnd ?? null,
      posEp: s?.posEpActualVnd ?? null,
      cashDt: s?.cashDtActualVnd ?? null,
      cashEp: s?.cashEpActualVnd ?? null,
      tipCash: s?.tipCashActualVnd ?? null,
    });
    setStatements({
      bank: s?.bankStatementRaw || '',
      posDt: s?.posDtStatementRaw || '',
      posEp: s?.posEpStatementRaw || '',
      excludedBankIds: s?.excludedBankLineIds || [],
    });
    setCheckedOrderIds(new Set(s?.checkedOrderIds || []));
    setMarkResolved(s?.status === 'RESOLVED');
    setNote(s?.note || '');
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dayRes, calRes] = await Promise.all([
        apiClient.dailyReconciliation.getDay(dateYmd),
        apiClient.dailyReconciliation.getCalendar({ days: 14 }),
      ]);
      hydrateFromDay(dayRes.data);
      setCalendar(calRes.data || []);
    } catch {
      message.error('Không thể tải dữ liệu đối soát tiền vào.');
    } finally {
      setLoading(false);
    }
  }, [dateYmd, hydrateFromDay]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async (overrideCheckedIds?: Set<number>) => {
    if (markResolved && !note.trim()) {
      message.warning('Vui lòng nhập ghi chú giải trình trước khi đánh dấu Đã giải trình.');
      return;
    }
    setSaving(true);
    try {
      const activeChecked = overrideCheckedIds ?? checkedOrderIds;
      const res = await apiClient.dailyReconciliation.saveDay(dateYmd, {
        bankActualVnd: actuals.bank,
        posDtActualVnd: actuals.posDt,
        posEpActualVnd: actuals.posEp,
        cashDtActualVnd: actuals.cashDt,
        cashEpActualVnd: actuals.cashEp,
        tipCashActualVnd: actuals.tipCash,
        bankStatementRaw: statements.bank || null,
        posDtStatementRaw: statements.posDt || null,
        posEpStatementRaw: statements.posEp || null,
        excludedBankLineIds: statements.excludedBankIds,
        checkedOrderIds: Array.from(activeChecked),
        markResolved,
        note: note || null,
      });
      hydrateFromDay(res.data);
      const calRes = await apiClient.dailyReconciliation.getCalendar({ days: 14 });
      setCalendar(calRes.data || []);
      message.success('Đã lưu kết quả đối soát ngày ' + date.format('DD/MM/YYYY'));
    } catch {
      message.error('Lưu đối soát thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeActual = (key: ReconciliationChannelKey, val: number | null) => {
    setActuals((prev) => {
      if (key === 'bank') return { ...prev, bank: val };
      if (key === 'pos_dt') return { ...prev, posDt: val };
      if (key === 'pos_ep') return { ...prev, posEp: val };
      if (key === 'cash_dt') return { ...prev, cashDt: val };
      return { ...prev, cashEp: val };
    });
  };

  const handleApplyPaste = (payload: {
    channel: 'bank' | 'pos_dt' | 'pos_ep';
    rawText: string;
    excludedLineIds: string[];
    computedTotal: number;
  }) => {
    if (payload.channel === 'bank') {
      setStatements((prev) => ({ ...prev, bank: payload.rawText, excludedBankIds: payload.excludedLineIds }));
      setActuals((prev) => ({ ...prev, bank: payload.computedTotal }));
    } else if (payload.channel === 'pos_dt') {
      setStatements((prev) => ({ ...prev, posDt: payload.rawText }));
      setActuals((prev) => ({ ...prev, posDt: payload.computedTotal }));
    } else {
      setStatements((prev) => ({ ...prev, posEp: payload.rawText }));
      setActuals((prev) => ({ ...prev, posEp: payload.computedTotal }));
    }
    setPasteTarget(null);
    message.success('Đã áp dụng tổng từ sao kê vào bảng Checksum!');
  };

  const handleToggleCheckedOrder = (orderId: number) => {
    setCheckedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const currentStatusMeta = getStatusBadgeMeta(dayData?.saved?.status || 'PENDING');

  const getActualForDrilldown = (target: DrilldownTarget): number | null => {
    if (target === 'bank') return actuals.bank;
    if (target === 'pos_dt') return actuals.posDt;
    if (target === 'pos_ep') return actuals.posEp;
    if (target === 'cash_dt') return actuals.cashDt;
    if (target === 'cash_ep') return actuals.cashEp;
    return actuals.tipCash;
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <PageHeader
        title="Đối Soát Tiền Vào Hằng Ngày"
        subtitle="Checksum nhanh Bank VCB · mPOS · Cash · ♥ Tip theo từng shop; chỉ đào sâu tới khách hàng & nhân viên khi lệch"
        icon={<AppIcon icon={ShieldCheck} size="md" className="text-emerald-500" />}
        extra={
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag status={currentStatusMeta.tagStatus} label={currentStatusMeta.label} />
            <div className="inline-flex items-center gap-1">
              <Button
                size="small"
                icon={<AppIcon icon={ChevronLeft} size="sm" />}
                onClick={() => setDate((d) => d.subtract(1, 'day'))}
              />
              <DatePicker value={date} onChange={(d) => d && setDate(d)} format="DD/MM/YYYY" allowClear={false} />
              <Button
                size="small"
                icon={<AppIcon icon={ChevronRight} size="sm" />}
                onClick={() => setDate((d) => d.add(1, 'day'))}
              />
            </div>
            <Button icon={<AppIcon icon={RefreshCw} size="sm" />} loading={loading} onClick={() => void loadData()}>
              Làm mới
            </Button>
            <Button
              type="primary"
              icon={<AppIcon icon={Save} size="sm" />}
              loading={saving}
              onClick={() => void handleSave()}
            >
              Lưu & Chốt sổ ngày
            </Button>
          </div>
        }
      />

      {/* 14-day Status Strip */}
      <SectionCard
        title={
          <div>
            <div>Trạng thái chốt sổ 14 ngày gần nhất</div>
            <div className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
              Bấm vào ngày bất kỳ để kiểm tra hoặc xử lý ngày đang lệch
            </div>
          </div>
        }
      >
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {calendar.map((item) => {
            const isActive = item.date === dateYmd;
            const meta = getStatusBadgeMeta(item.status);
            return (
              <button
                key={item.date}
                type="button"
                onClick={() => setDate(dayjs(item.date))}
                className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                }`}
              >
                <div className="text-xs font-bold tabular-nums text-neutral-800 dark:text-neutral-100">
                  {dayjs(item.date).format('DD/MM')}
                </div>
                <div className="mt-1">
                  <StatusTag status={meta.tagStatus} label={meta.label} />
                </div>
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Conditional Operational Alerts */}
      {dayData && dayData.pendingCheckouts.length > 0 ? (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AppIcon icon={AlertTriangle} size="sm" className="text-amber-500" />
            <span>
              <strong>Lưu ý:</strong> Có <strong>{dayData.pendingCheckouts.length}</strong> đơn đang ở trạng thái{' '}
              <code>CheckOut</code> chưa chốt hoàn tất (nếu khách đã chuyển khoản/quẹt thẻ thì tiền đã vào sao kê nhưng
              chưa ghi vào <code>order_payment</code>):
            </span>
          </div>
          <div className="flex flex-wrap gap-2 tabular-nums">
            {dayData.pendingCheckouts.slice(0, 4).map((p) => (
              <StatusTag
                key={p.orderId}
                status="warning"
                label={`${p.orderNumber} (${p.storeCode}) · ${p.customerName} · ${fmt(p.estimatedTotal)}đ`}
              />
            ))}
          </div>
        </div>
      ) : null}

      {dayData ? (
        <>
          <ChecksumTableSection
            data={dayData}
            actuals={actuals}
            pasteCounts={{
              bank: getCountLines(statements.bank),
              posDt: getCountLines(statements.posDt),
              posEp: getCountLines(statements.posEp),
            }}
            onChangeActual={handleChangeActual}
            onOpenPaste={(ch) => setPasteTarget(ch)}
            onOpenDrilldown={(ch) => setDrilldownTarget(ch)}
          />

          <TipBreakdownStrip
            tipTotals={dayData.tipTotals}
            tipCashActualVnd={actuals.tipCash}
            onChangeTipCashActual={(v) => setActuals((prev) => ({ ...prev, tipCash: v }))}
            onOpenTipDrilldown={() => setDrilldownTarget('tip')}
          />

          <SectionCard
            title={
              <div>
                <div>3. Ghi chú &amp; Xác nhận chốt sổ</div>
                <div className="text-xs font-normal text-neutral-500 dark:text-neutral-400">
                  Nếu có chênh lệch đã rõ nguyên nhân (làm tròn lẻ, chuyển nhầm ngày...), ghi rõ giải trình để đóng sổ
                </div>
              </div>
            }
          >
            <div className="space-y-3">
              <Input.TextArea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú nguyên nhân lệch hoặc xác nhận đối soát (nếu có)..."
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <Switch checked={markResolved} onChange={setMarkResolved} />
                  <span>Đánh dấu &quot;Đã giải trình&quot; (chốt ngày dù còn chênh lệch đã biết lý do)</span>
                </label>
                <div className="flex items-center gap-3">
                  {dayData.saved?.reconciledByName ? (
                    <span className="text-xs text-neutral-500 tabular-nums">
                      <AppIcon icon={CheckCircle2} size="sm" className="text-emerald-500 inline mr-1" />
                      Chốt bởi <strong>{dayData.saved.reconciledByName}</strong>
                      {dayData.saved.reconciledAt
                        ? ` lúc ${dayjs(dayData.saved.reconciledAt).format('HH:mm DD/MM/YYYY')}`
                        : ''}
                    </span>
                  ) : null}
                  <Button
                    type="primary"
                    icon={<AppIcon icon={Save} size="sm" />}
                    loading={saving}
                    onClick={() => void handleSave()}
                  >
                    Lưu & Chốt sổ ngày
                  </Button>
                </div>
              </div>
            </div>
          </SectionCard>
        </>
      ) : null}

      {dayData && pasteTarget ? (
        <StatementPasteDrawer
          open={Boolean(pasteTarget)}
          channel={pasteTarget}
          data={dayData}
          initialRawText={
            pasteTarget === 'bank' ? statements.bank : pasteTarget === 'pos_dt' ? statements.posDt : statements.posEp
          }
          initialExcludedIds={pasteTarget === 'bank' ? statements.excludedBankIds : []}
          onClose={() => setPasteTarget(null)}
          onApply={handleApplyPaste}
        />
      ) : null}

      {dayData && drilldownTarget ? (
        <MismatchDrilldownDrawer
          open={Boolean(drilldownTarget)}
          target={drilldownTarget}
          data={dayData}
          actualValue={getActualForDrilldown(drilldownTarget)}
          statementRaw={
            drilldownTarget === 'bank'
              ? statements.bank
              : drilldownTarget === 'pos_dt'
                ? statements.posDt
                : drilldownTarget === 'pos_ep'
                  ? statements.posEp
                  : ''
          }
          excludedBankLineIds={statements.excludedBankIds}
          checkedOrderIds={checkedOrderIds}
          onToggleCheckedOrder={handleToggleCheckedOrder}
          onOpenPaste={(ch) => setPasteTarget(ch)}
          onClose={() => setDrilldownTarget(null)}
        />
      ) : null}
    </div>
  );
}
