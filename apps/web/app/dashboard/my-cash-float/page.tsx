'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Segmented, Space, Tabs, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  ActorCashFloatSummaryDto,
  StaffCashLedgerItemDto,
  StaffCashLedgerPeriod,
  StaffCashShiftSummaryDto,
  StaffCashSweepRequestDto,
} from '@mos-lab/shared';
import { Download, Eye, QrCode, RefreshCw, ShieldCheck, WalletCards } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { AppIcon, DataTable, PageHeader, StatusTag, type StatusType } from '../../../components/ui';
import { ProofImagePreviewModal } from '../../../components/cash-float/ProofImagePreviewModal';
import { IosCashFloatSheet } from '../../ios-app/components/cash-float/IosCashFloatSheet';

const ENTRY_TYPE_META: Record<string, { status: StatusType; label: string }> = {
  FLOAT_ISSUE: { status: 'processing', label: 'Nhận quỹ gốc' },
  ORDER_CASH_IN: { status: 'success', label: 'Thu tiền mặt đơn' },
  ORDER_ADJUSTMENT: { status: 'warning', label: 'Điều chỉnh đơn' },
  SWEEP_REMITTANCE: { status: 'cyan', label: 'Nộp quỹ về Cty' },
  AUDIT_ADJUSTMENT: { status: 'orange', label: 'Kiểm kê quỹ' },
  FLOAT_RETURN: { status: 'default', label: 'Thu hồi quỹ' },
};

const SWEEP_STATUS_META: Record<string, { status: StatusType; label: string }> = {
  PENDING: { status: 'default', label: 'Chờ nộp' },
  AI_VERIFIED: { status: 'success', label: 'AI khớp 100%' },
  NEEDS_REVIEW: { status: 'warning', label: 'Cần đối soát' },
  APPROVED: { status: 'processing', label: 'Đã duyệt' },
  AUTO_MATCHED: { status: 'cyan', label: 'Webhook tự khớp' },
  REJECTED: { status: 'error', label: 'Từ chối' },
  OVERDUE: { status: 'orange', label: 'Quá hạn' },
  CANCELLED: { status: 'default', label: 'Đã hủy' },
};

export default function MyCashFloatPage() {
  const [period, setPeriod] = useState<StaffCashLedgerPeriod>('since_sweep');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ActorCashFloatSummaryDto | null>(null);
  const [ledgers, setLedgers] = useState<StaffCashLedgerItemDto[]>([]);
  const [sweeps, setSweeps] = useState<StaffCashSweepRequestDto[]>([]);
  const [shiftSummary, setShiftSummary] = useState<StaffCashShiftSummaryDto | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [previewProof, setPreviewProof] = useState<{ title: string; url: string } | null>(null);

  const loadMyWallet = useCallback(async (targetPeriod: StaffCashLedgerPeriod) => {
    setLoading(true);
    try {
      const res = await apiClient.cashFloat.getMyWallet(targetPeriod);
      setSummary(res.summary);
      setLedgers(res.ledgers || []);
      setSweeps(res.sweeps || []);
      setShiftSummary(res.shiftSummary || null);
    } catch {
      message.error('Không thể tải Ví Quỹ Tiền Mặt Cá Nhân.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyWallet(period);
  }, [period, loadMyWallet]);

  const handleDownloadCsv = async () => {
    try {
      await apiClient.cashFloat.downloadMyCsv(period);
    } catch {
      message.error('Không thể tải file CSV sao kê.');
    }
  };

  const ledgerColumns: ColumnsType<StaffCashLedgerItemDto> = [
    {
      title: 'Mã đơn / Loại',
      key: 'orderId',
      render: (_, r) => {
        const meta = ENTRY_TYPE_META[r.entryType] || { status: 'default' as StatusType, label: r.entryType };
        return (
          <div className="space-y-0.5">
            <div className="font-bold tabular-nums">{r.orderId ? `Đơn #${r.orderId}` : 'Giao dịch quỹ'}</div>
            <StatusTag status={meta.status} label={meta.label} />
          </div>
        );
      },
    },
    {
      title: 'Khách hàng / Nguồn',
      key: 'customerName',
      render: (_, r) => (
        <div>
          <div className="font-semibold">{r.customerName || '—'}</div>
          {r.note && <div className="text-xs opacity-70">{r.note}</div>}
        </div>
      ),
    },
    {
      title: 'Giờ checkout',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v: string) => (
        <span className="text-xs tabular-nums">
          {new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </span>
      ),
    },
    {
      title: 'Tiền DV (TM)',
      key: 'serviceCash',
      align: 'right',
      render: (_, r) =>
        r.entryType === 'ORDER_CASH_IN' ? (
          <span className="tabular-nums">{(r.serviceCashAmount ?? r.amount).toLocaleString('vi-VN')}đ</span>
        ) : (
          <span className="opacity-50">—</span>
        ),
    },
    {
      title: 'Tiền Tip (TM)',
      key: 'tipCash',
      align: 'right',
      render: (_, r) =>
        r.entryType === 'ORDER_CASH_IN' ? (
          <span className="tabular-nums">{(r.tipCashAmount ?? 0).toLocaleString('vi-VN')}đ</span>
        ) : (
          <span className="opacity-50">—</span>
        ),
    },
    {
      title: 'Biến động ví',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (a: number) => (
        <span
          className={`font-bold tabular-nums ${a >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}
        >
          {a >= 0 ? `+${a.toLocaleString('vi-VN')}` : a.toLocaleString('vi-VN')}đ
        </span>
      ),
    },
    {
      title: 'Số dư sau đơn',
      dataIndex: 'balanceAfter',
      key: 'balanceAfter',
      align: 'right',
      render: (b: number) => <span className="font-semibold tabular-nums">{b.toLocaleString('vi-VN')}đ</span>,
    },
  ];

  const sweepColumns: ColumnsType<StaffCashSweepRequestDto> = [
    {
      title: 'Mã chuyển khoản',
      dataIndex: 'referenceCode',
      key: 'referenceCode',
      render: (code: string) => <code className="font-bold text-xs">{code}</code>,
    },
    {
      title: 'Số tiền nộp',
      dataIndex: 'requiredAmount',
      key: 'requiredAmount',
      align: 'right',
      render: (v: number) => <span className="font-bold tabular-nums">{v.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (s: string) => {
        const meta = SWEEP_STATUS_META[s] || { status: 'default' as StatusType, label: s };
        return <StatusTag status={meta.status} label={meta.label} />;
      },
    },
    {
      title: 'Người duyệt / Giờ duyệt',
      key: 'verified',
      render: (_, r) =>
        r.verifiedByStaffName ? (
          <div className="text-xs tabular-nums">
            <div className="font-semibold text-emerald-600 dark:text-emerald-400">{r.verifiedByStaffName}</div>
            {r.verifiedAt && (
              <div className="opacity-70">
                {new Date(r.verifiedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
              </div>
            )}
          </div>
        ) : (
          <span className="text-xs opacity-60">Đang chờ kế toán duyệt</span>
        ),
    },
    {
      title: 'Biên lai',
      key: 'proof',
      render: (_, r) =>
        r.proofImageUrl ? (
          <Button
            size="small"
            icon={<AppIcon icon={Eye} size="sm" />}
            onClick={() => setPreviewProof({ title: `Biên lai ${r.referenceCode}`, url: r.proofImageUrl! })}
          >
            Xem bill
          </Button>
        ) : (
          <span className="text-xs opacity-50">Chưa có</span>
        ),
    },
  ];

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PageHeader
        title="Ví Quỹ Tiền Mặt Cá Nhân"
        subtitle="Zero-Trust: chỉ hiển thị ví cá nhân của bạn — đối chiếu từng đơn Dịch Vụ & Tip tiền mặt cuối ca"
        icon={<AppIcon icon={WalletCards} size="md" className="text-amber-500" />}
        extra={
          <Space wrap>
            <Button icon={<AppIcon icon={Download} size="sm" />} onClick={() => void handleDownloadCsv()}>
              Xuất sao kê CSV
            </Button>
            {summary?.hasWallet && (
              <Button type="primary" icon={<AppIcon icon={QrCode} size="sm" />} onClick={() => setSheetOpen(true)}>
                Mở Ví / Tạo QR Nộp Quỹ
              </Button>
            )}
            <Button
              icon={<AppIcon icon={RefreshCw} size="sm" />}
              loading={loading}
              onClick={() => void loadMyWallet(period)}
            >
              Làm mới
            </Button>
          </Space>
        }
      />

      {!loading && summary && !summary.hasWallet && (
        <Card>
          <div className="py-6 text-center space-y-2">
            <AppIcon icon={ShieldCheck} size="lg" className="text-amber-500 mx-auto" />
            <div className="font-bold text-sm">Bạn chưa được cấp Ví Quỹ Tiền Mặt cá nhân</div>
            <p className="text-xs opacity-75">
              Vui lòng liên hệ Quản lý / Kế toán để được cấp quỹ gốc (500.000đ cho CC hoặc 1.000.000đ cho CVL·CVLL).
            </p>
          </div>
        </Card>
      )}

      {summary?.hasWallet && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card size="small">
              <div className="text-xs opacity-70">Quỹ gốc được cấp</div>
              <div className="text-lg font-bold tabular-nums mt-1">
                {summary.baseFloatAmount.toLocaleString('vi-VN')}đ
              </div>
            </Card>
            <Card size="small">
              <div className="text-xs opacity-70">Tổng tiền mặt đang cầm</div>
              <div className="text-lg font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                {summary.currentBalance.toLocaleString('vi-VN')}đ
              </div>
            </Card>
            <Card size="small">
              <div className="text-xs opacity-70">
                Phần dư cần nộp (Ngưỡng {summary.sweepThresholdAmount.toLocaleString('vi-VN')}đ)
              </div>
              <div className="text-lg font-bold tabular-nums mt-1 text-amber-500">
                {summary.excessAmount.toLocaleString('vi-VN')}đ
              </div>
            </Card>
            <Card size="small">
              <div className="text-xs opacity-70">Thu trong kỳ ({shiftSummary?.cashOrderCount || 0} đơn TM)</div>
              <div className="text-sm font-bold tabular-nums mt-1">
                DV {(shiftSummary?.serviceCashTotal || 0).toLocaleString('vi-VN')}đ · Tip{' '}
                {(shiftSummary?.tipCashTotal || 0).toLocaleString('vi-VN')}đ
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <Segmented
                value={period}
                onChange={(val) => setPeriod(val as StaffCashLedgerPeriod)}
                options={[
                  { label: 'Từ lần nộp gần nhất', value: 'since_sweep' },
                  { label: 'Hôm nay', value: 'today' },
                  { label: 'Tháng này', value: 'month' },
                ]}
              />
              <StatusTag
                status={summary.status === 'ACTIVE' ? 'success' : 'warning'}
                label={summary.status === 'ACTIVE' ? 'Ví đang hoạt động' : 'Chờ bạn bấm Xác nhận nhận quỹ'}
              />
            </div>

            <Tabs
              defaultActiveKey="ledger"
              items={[
                {
                  key: 'ledger',
                  label: `Sao kê nguồn tiền (${ledgers.length})`,
                  children: (
                    <DataTable<StaffCashLedgerItemDto>
                      rowKey="id"
                      loading={loading}
                      columns={ledgerColumns}
                      dataSource={ledgers}
                      pagination={{ pageSize: 20 }}
                      scroll={{ x: 900 }}
                    />
                  ),
                },
                {
                  key: 'history',
                  label: `Lịch sử đã nộp quỹ (${sweeps.length})`,
                  children: (
                    <DataTable<StaffCashSweepRequestDto>
                      rowKey="id"
                      loading={loading}
                      columns={sweepColumns}
                      dataSource={sweeps}
                      pagination={{ pageSize: 15 }}
                      scroll={{ x: 760 }}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      <IosCashFloatSheet
        isOpen={sheetOpen}
        initialSummary={summary}
        onClose={() => setSheetOpen(false)}
        onUpdated={() => void loadMyWallet(period)}
      />

      <ProofImagePreviewModal
        open={Boolean(previewProof)}
        title={previewProof?.title}
        proofUrl={previewProof?.url || null}
        onClose={() => setPreviewProof(null)}
      />
    </div>
  );
}
