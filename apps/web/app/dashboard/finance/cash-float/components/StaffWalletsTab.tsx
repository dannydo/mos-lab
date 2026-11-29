'use client';

import React, { useState } from 'react';
import { Button, Form, Input, InputNumber, Select, Space, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { resolveDefaultCashFloatAmounts, type StaffCashLedgerItemDto, type StaffCashWalletDto } from '@mos-lab/shared';
import { History, Plus, SlidersHorizontal, UserX } from 'lucide-react';
import { apiClient, type CashFloatEligibleStaffDto } from '../../../../../lib/api-client';
import {
  AdaptiveDrawer,
  AdaptiveModal,
  AppIcon,
  DataTable,
  StatusTag,
  type StatusType,
} from '../../../../../components/ui';

interface StaffWalletsTabProps {
  wallets: StaffCashWalletDto[];
  eligibleStaff: CashFloatEligibleStaffDto[];
  loading: boolean;
  onRefresh: () => void;
}

const WALLET_STATUS_META: Record<string, { status: StatusType; label: string }> = {
  PENDING_ACCEPTANCE: { status: 'warning', label: 'Chờ NV xác nhận' },
  ACTIVE: { status: 'success', label: 'Đang hoạt động' },
  SUSPENDED: { status: 'orange', label: 'Tạm khóa' },
  CLOSED: { status: 'default', label: 'Đã thu hồi' },
};

export function StaffWalletsTab({ wallets, eligibleStaff, loading, onRefresh }: StaffWalletsTabProps) {
  const [issueOpen, setIssueOpen] = useState(false);
  const [auditWallet, setAuditWallet] = useState<StaffCashWalletDto | null>(null);
  const [closeWallet, setCloseWallet] = useState<StaffCashWalletDto | null>(null);
  const [ledgerWallet, setLedgerWallet] = useState<StaffCashWalletDto | null>(null);
  const [ledgers, setLedgers] = useState<StaffCashLedgerItemDto[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [issueForm] = Form.useForm();
  const [auditForm] = Form.useForm();
  const [closeForm] = Form.useForm();

  const existingActiveStaffIds = new Set(
    wallets.filter((w) => w.status === 'ACTIVE' || w.status === 'PENDING_ACCEPTANCE').map((w) => w.staffId)
  );
  const availableToIssue = eligibleStaff.filter((s) => !existingActiveStaffIds.has(s.id));

  const openLedgerDrawer = async (wallet: StaffCashWalletDto) => {
    setLedgerWallet(wallet);
    setLedgerLoading(true);
    try {
      const res = await apiClient.cashFloat.getWalletLedger(wallet.id);
      setLedgers(res.ledgers || []);
    } catch {
      message.error('Không thể tải sổ cái ví quỹ.');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleIssue = async (values: {
    staffId: number;
    storeId?: number;
    baseFloatAmount: number;
    notes?: string;
  }) => {
    setSubmitting(true);
    try {
      await apiClient.cashFloat.issueWallet(values);
      message.success('Đã cấp ví quỹ! Nhân sự chỉ cần bấm xác nhận trên /ios-app để kích hoạt.');
      setIssueOpen(false);
      issueForm.resetFields();
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể cấp ví quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAudit = async (values: { deltaAmount: number; note: string }) => {
    if (!auditWallet) return;
    setSubmitting(true);
    try {
      await apiClient.cashFloat.auditAdjustWallet(auditWallet.id, values);
      message.success('Đã ghi bút toán kiểm kê quỹ.');
      setAuditWallet(null);
      auditForm.resetFields();
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể điều chỉnh kiểm kê.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = async (values: { returnedAmount: number; note?: string }) => {
    if (!closeWallet) return;
    setSubmitting(true);
    try {
      await apiClient.cashFloat.closeWallet(closeWallet.id, values);
      message.success(`Đã thu hồi và đóng ví quỹ của ${closeWallet.staffName}.`);
      setCloseWallet(null);
      closeForm.resetFields();
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể thu hồi ví quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  const columns: ColumnsType<StaffCashWalletDto> = [
    {
      title: 'Nhân sự',
      key: 'staff',
      render: (_, w) => (
        <div>
          <div className="font-semibold">{w.staffName}</div>
          <div className="text-xs opacity-70">
            {w.staffRole.toUpperCase()} {w.staffCode ? `· ${w.staffCode}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Quỹ gốc',
      dataIndex: 'baseFloatAmount',
      key: 'baseFloatAmount',
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Ngưỡng nộp',
      dataIndex: 'sweepThresholdAmount',
      key: 'sweepThresholdAmount',
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Số dư đang cầm',
      dataIndex: 'currentBalance',
      key: 'currentBalance',
      align: 'right',
      render: (val: number, w) => (
        <span
          className={`font-bold tabular-nums ${val >= w.sweepThresholdAmount ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}`}
        >
          {val.toLocaleString('vi-VN')}đ
        </span>
      ),
    },
    {
      title: 'Phần dư cần nộp',
      dataIndex: 'excessAmount',
      key: 'excessAmount',
      align: 'right',
      render: (val: number) => (
        <span className={`font-bold tabular-nums ${val > 0 ? 'text-amber-500' : 'opacity-60'}`}>
          {val.toLocaleString('vi-VN')}đ
        </span>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (st: string) => {
        const meta = WALLET_STATUS_META[st] || { status: 'default' as StatusType, label: st };
        return <StatusTag status={meta.status} label={meta.label} />;
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_, w) => (
        <Space size="small">
          <Button size="small" icon={<AppIcon icon={History} size="sm" />} onClick={() => void openLedgerDrawer(w)}>
            Sổ cái
          </Button>
          {w.status === 'ACTIVE' && (
            <>
              <Button
                size="small"
                icon={<AppIcon icon={SlidersHorizontal} size="sm" />}
                onClick={() => {
                  setAuditWallet(w);
                  auditForm.resetFields();
                }}
              >
                Kiểm kê
              </Button>
              <Button
                size="small"
                danger
                icon={<AppIcon icon={UserX} size="sm" />}
                onClick={() => {
                  setCloseWallet(w);
                  closeForm.setFieldsValue({ returnedAmount: w.currentBalance });
                }}
              >
                Thu hồi
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const ledgerColumns: ColumnsType<StaffCashLedgerItemDto> = [
    {
      title: 'Thời gian',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v: string) => (
        <span className="text-xs tabular-nums">
          {new Date(v).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </span>
      ),
    },
    {
      title: 'Loại',
      dataIndex: 'entryType',
      key: 'entryType',
      render: (t: string) => <StatusTag status="default" label={t} />,
    },
    {
      title: 'Khách hàng / Nguồn DV + Tip',
      key: 'source',
      render: (_, r) => (
        <div className="text-xs">
          <div className="font-semibold">
            {r.orderId ? `Đơn #${r.orderId}` : 'Quỹ'}
            {r.customerName ? ` · ${r.customerName}` : ''}
          </div>
          {r.entryType === 'ORDER_CASH_IN' && (
            <div className="opacity-75 tabular-nums">
              DV {(r.serviceCashAmount ?? r.amount).toLocaleString('vi-VN')}đ + Tip{' '}
              {(r.tipCashAmount ?? 0).toLocaleString('vi-VN')}đ
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Biến động',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (a: number) => (
        <span className={`font-bold tabular-nums ${a >= 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
          {a >= 0 ? `+${a.toLocaleString('vi-VN')}` : a.toLocaleString('vi-VN')}đ
        </span>
      ),
    },
    {
      title: 'Số dư sau',
      dataIndex: 'balanceAfter',
      key: 'balanceAfter',
      align: 'right',
      render: (b: number) => <span className="tabular-nums">{b.toLocaleString('vi-VN')}đ</span>,
    },
    { title: 'Ghi chú', dataIndex: 'note', key: 'note' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="primary" icon={<AppIcon icon={Plus} size="sm" />} onClick={() => setIssueOpen(true)}>
          Cấp quỹ tiền mặt (500K CC / 1M CVL·CVLL)
        </Button>
      </div>

      <DataTable<StaffCashWalletDto>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={wallets}
        pagination={{ pageSize: 20 }}
        scroll={{ x: 960 }}
      />

      <AdaptiveModal
        title="Cấp quỹ tiền mặt cá nhân"
        open={issueOpen}
        onCancel={() => setIssueOpen(false)}
        onOk={() => issueForm.submit()}
        confirmLoading={submitting}
        okText="Cấp quỹ"
      >
        <Form form={issueForm} layout="vertical" onFinish={(v) => void handleIssue(v)}>
          <Form.Item name="staffId" label="Chọn nhân sự (CC / CVL / CVLL)" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              onChange={(staffId) => {
                const target = availableToIssue.find((s) => s.id === staffId);
                const defaults = resolveDefaultCashFloatAmounts(target?.role);
                issueForm.setFieldValue('baseFloatAmount', defaults.baseFloatAmount);
              }}
              options={availableToIssue.map((s) => ({
                value: s.id,
                label: `${s.displayName} (${s.role.toUpperCase()})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="storeId" label="Chi nhánh">
            <Select
              allowClear
              options={[
                { value: 6, label: 'Quận 1 (Đề Thám)' },
                { value: 5, label: 'Quận 3 (Lê Quý Đôn)' },
                { value: 16, label: 'Estella Place' },
              ]}
            />
          </Form.Item>
          <Form.Item name="baseFloatAmount" label="Định mức quỹ gốc (VNĐ)" rules={[{ required: true }]}>
            <InputNumber className="w-full" step={100000} min={100000} />
          </Form.Item>
          <Form.Item name="notes" label="Ghi chú">
            <Input placeholder="Ví dụ: Bàn giao tiền lẻ 10K/20K/50K đầu kỳ" />
          </Form.Item>
        </Form>
      </AdaptiveModal>

      <AdaptiveModal
        title={auditWallet ? `Kiểm kê quỹ — ${auditWallet.staffName}` : 'Kiểm kê quỹ'}
        open={Boolean(auditWallet)}
        onCancel={() => setAuditWallet(null)}
        onOk={() => auditForm.submit()}
        confirmLoading={submitting}
      >
        <Form form={auditForm} layout="vertical" onFinish={(v) => void handleAudit(v)}>
          <Form.Item name="deltaAmount" label="Số tiền chênh lệch (+/- VNĐ)" rules={[{ required: true }]}>
            <InputNumber className="w-full" step={10000} />
          </Form.Item>
          <Form.Item name="note" label="Lý do kiểm kê" rules={[{ required: true }]}>
            <Input.TextArea rows={2} placeholder="Ghi rõ kết quả đếm két thực tế" />
          </Form.Item>
        </Form>
      </AdaptiveModal>

      <AdaptiveModal
        title={closeWallet ? `Thu hồi & đóng ví quỹ — ${closeWallet.staffName}` : 'Thu hồi quỹ'}
        open={Boolean(closeWallet)}
        onCancel={() => setCloseWallet(null)}
        onOk={() => closeForm.submit()}
        confirmLoading={submitting}
        okButtonProps={{ danger: true }}
        okText="Xác nhận thu hồi"
      >
        <Form form={closeForm} layout="vertical" onFinish={(v) => void handleClose(v)}>
          <Form.Item name="returnedAmount" label="Số tiền thực thu hồi về công ty" rules={[{ required: true }]}>
            <InputNumber className="w-full" min={0} step={50000} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú bàn giao">
            <Input placeholder="Ví dụ: Nghỉ việc / chuyển bộ phận" />
          </Form.Item>
        </Form>
      </AdaptiveModal>

      <AdaptiveDrawer
        title={ledgerWallet ? `Sổ cái tiền mặt — ${ledgerWallet.staffName}` : 'Sổ cái'}
        open={Boolean(ledgerWallet)}
        onClose={() => setLedgerWallet(null)}
        width={720}
      >
        <DataTable<StaffCashLedgerItemDto>
          rowKey="id"
          loading={ledgerLoading}
          columns={ledgerColumns}
          dataSource={ledgers}
          pagination={{ pageSize: 20 }}
          size="small"
        />
      </AdaptiveDrawer>
    </div>
  );
}
