'use client';

import React, { useEffect, useState } from 'react';
import { Button, Card, Form, Input, InputNumber, Select, Space, Switch, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { CashAccount, StaffCashFloatSettingsDto } from '@mos-lab/shared';
import { Play, Save, ShieldCheck } from 'lucide-react';
import { apiClient } from '../../../../../lib/api-client';
import { AdaptiveModal, AppIcon, DataTable, StatusTag } from '../../../../../components/ui';

interface StoreSafeAndSettingsTabProps {
  settings: StaffCashFloatSettingsDto | null;
  bankAccounts: CashAccount[];
  safes: CashAccount[];
  chatSpaces?: Array<{ id: string; name: string }>;
  canEditSystemSettings?: boolean;
  onRefresh: () => void;
}

export function StoreSafeAndSettingsTab({
  settings,
  bankAccounts,
  safes,
  chatSpaces = [],
  canEditSystemSettings = true,
  onRefresh,
}: StoreSafeAndSettingsTabProps) {
  const [form] = Form.useForm<StaffCashFloatSettingsDto>();
  const [safeForm] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [editingSafe, setEditingSafe] = useState<CashAccount | null>(null);
  const [runningJob, setRunningJob] = useState(false);

  useEffect(() => {
    if (settings) {
      form.setFieldsValue(settings);
    }
  }, [settings, form]);

  const handleSaveSettings = async (values: StaffCashFloatSettingsDto) => {
    setSaving(true);
    try {
      await apiClient.cashFloat.updateSettings(values);
      message.success('Đã lưu cấu hình Tài khoản nhận nộp quỹ & định mức.');
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể lưu cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSafe = async (values: { currentBalance: number; notes?: string }) => {
    if (!editingSafe) return;
    setSaving(true);
    try {
      await apiClient.cashFloat.updateStoreSafe(editingSafe.id, values);
      message.success('Đã cập nhật số dư Két tổng đổi tiền lẻ.');
      setEditingSafe(null);
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể cập nhật két tổng.');
    } finally {
      setSaving(false);
    }
  };

  const handleRunScheduler = async (job: 'cutoff' | 'reminders' | 'overdue') => {
    setRunningJob(true);
    try {
      const res = await apiClient.cashFloat.runScheduler(job);
      message.success(`Đã chạy tác vụ ${job}: ${JSON.stringify(res.result)}`);
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể chạy tác vụ.');
    } finally {
      setRunningJob(false);
    }
  };

  const safeColumns: ColumnsType<CashAccount> = [
    {
      title: 'Chi nhánh / Két đổi tiền',
      key: 'name',
      render: (_, s) => (
        <div>
          <div className="font-semibold">{s.name}</div>
          <div className="text-xs opacity-65">{s.code}</div>
        </div>
      ),
    },
    {
      title: 'Định mức chuẩn',
      dataIndex: 'minSafetyThreshold',
      key: 'target',
      align: 'right',
      render: (val: number) => <span className="tabular-nums">{val.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Số dư kiểm kê',
      dataIndex: 'currentBalance',
      key: 'currentBalance',
      align: 'right',
      render: (val: number, s) => (
        <StatusTag
          status={val === s.minSafetyThreshold ? 'success' : 'warning'}
          className="tabular-nums font-bold"
          label={`${val.toLocaleString('vi-VN')}đ`}
        />
      ),
    },
    { title: 'Ghi chú', dataIndex: 'notes', key: 'notes' },
    {
      title: 'Thao tác',
      key: 'act',
      render: (_, s) => (
        <Button
          size="small"
          onClick={() => {
            setEditingSafe(s);
            safeForm.setFieldsValue({ currentBalance: s.currentBalance, notes: s.notes });
          }}
        >
          Kiểm kê
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card title="1. Két tổng đổi tiền lẻ theo chi nhánh (Định mức cố định 1.000.000đ)">
        <DataTable<CashAccount> rowKey="id" columns={safeColumns} dataSource={safes} pagination={false} size="small" />
      </Card>

      {canEditSystemSettings && (
        <>
          <Card title="2. Tài khoản nhận nộp quỹ & Quy chuẩn định mức (CrmCashAccount)">
            <Form form={form} layout="vertical" onFinish={(v) => void handleSaveSettings(v)}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Form.Item name="targetBankAccountId" label="Chọn tài khoản nhận nộp quỹ từ Sổ Dòng Tiền">
                  <Select
                    allowClear
                    placeholder="Chọn TK ngân hàng chuyên nhận nộp quỹ"
                    onChange={(id) => {
                      const found = bankAccounts.find((b) => b.id === id);
                      if (found) {
                        form.setFieldsValue({
                          targetBankCode: found.bankName || 'VCB',
                          targetAccountNumber: found.accountNumber || '',
                          targetAccountName: found.name,
                        });
                      }
                    }}
                    options={bankAccounts.map((b) => ({
                      value: b.id,
                      label: `${b.name} (${b.bankName || 'BANK'} · ${b.accountNumber || 'N/A'})`,
                    }))}
                  />
                </Form.Item>
                <Form.Item
                  name="targetBankCode"
                  label="Mã ngân hàng VietQR (VCB, ACB, MB...)"
                  rules={[{ required: true }]}
                >
                  <Input />
                </Form.Item>
                <Form.Item name="targetAccountNumber" label="Số tài khoản nhận nộp quỹ" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
                <Form.Item name="targetAccountName" label="Tên chủ tài khoản" rules={[{ required: true }]}>
                  <Input />
                </Form.Item>
                <Form.Item name="ccBaseFloatAmount" label="Quỹ gốc CC (VNĐ)">
                  <InputNumber className="w-full" step={50000} />
                </Form.Item>
                <Form.Item name="cvlBaseFloatAmount" label="Quỹ gốc CVL / CVLL (VNĐ)">
                  <InputNumber className="w-full" step={100000} />
                </Form.Item>
                <Form.Item name="excessTriggerAmount" label="Ngưỡng tiền thu thêm kích hoạt nộp (VNĐ)">
                  <InputNumber className="w-full" step={100000} />
                </Form.Item>
                <Form.Item name="proofChatSpaceId" label="Nhóm mOS Chat lưu bản sao biên lai (# Nộp Quỹ Tiền Mặt)">
                  <Select
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    placeholder="Chọn nhóm mOS Chat nhận bản sao chứng từ"
                    options={chatSpaces.map((sp) => ({
                      value: sp.id,
                      label: `${sp.name} (${sp.id})`,
                    }))}
                  />
                </Form.Item>
                <Form.Item
                  name="webhookEnabled"
                  label="Kích hoạt Webhook ngân hàng tự khớp (SePay/Casso)"
                  valuePropName="checked"
                >
                  <Switch />
                </Form.Item>
              </div>
              <Button type="primary" htmlType="submit" loading={saving} icon={<AppIcon icon={Save} size="sm" />}>
                Lưu cấu hình
              </Button>
            </Form>
          </Card>

          <Card title="3. Cổng Webhook & Chạy kiểm thử Lịch tự động">
            <div className="space-y-3">
              <div className="text-xs flex items-center gap-2">
                <AppIcon icon={ShieldCheck} size="sm" className="text-emerald-500" />
                <span>
                  Endpoint Webhook SePay/Casso: <code>POST /api/cash-float/webhooks/bank-transfer</code> (Header:{' '}
                  <code>x-webhook-secret</code>)
                </span>
              </div>
              <Space wrap>
                <Button
                  icon={<AppIcon icon={Play} size="sm" />}
                  loading={runningJob}
                  onClick={() => void handleRunScheduler('cutoff')}
                >
                  Chạy chốt ngưỡng cuối ngày (23:59)
                </Button>
                <Button
                  icon={<AppIcon icon={Play} size="sm" />}
                  loading={runningJob}
                  onClick={() => void handleRunScheduler('reminders')}
                >
                  Gửi nhắc mOS Chat DM (09:00 / 18:00)
                </Button>
                <Button
                  icon={<AppIcon icon={Play} size="sm" />}
                  loading={runningJob}
                  onClick={() => void handleRunScheduler('overdue')}
                >
                  Kiểm tra quá hạn (21:05)
                </Button>
              </Space>
            </div>
          </Card>
        </>
      )}

      <AdaptiveModal
        title={editingSafe ? `Kiểm kê ${editingSafe.name}` : 'Kiểm kê két tổng'}
        open={Boolean(editingSafe)}
        onCancel={() => setEditingSafe(null)}
        onOk={() => safeForm.submit()}
        confirmLoading={saving}
      >
        <Form form={safeForm} layout="vertical" onFinish={(v) => void handleSaveSafe(v)}>
          <Form.Item name="currentBalance" label="Số tiền thực tế trong két đổi tiền" rules={[{ required: true }]}>
            <InputNumber className="w-full" step={10000} min={0} />
          </Form.Item>
          <Form.Item name="notes" label="Ghi chú">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </AdaptiveModal>
    </div>
  );
}
