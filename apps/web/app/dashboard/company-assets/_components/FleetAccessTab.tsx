'use client';

import React, { useMemo, useState } from 'react';
import { Alert, Button, Form, Popconfirm, Select, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import type { CompanyAssetDto, FleetAccessRuleDto, FleetAccessTargetType, Staff, Team } from '@mos-lab/shared';
import { AdaptiveModal, AdaptiveOverlayFooter, AppIcon, DataTable, SectionCard, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface FleetAccessTabProps {
  rules: FleetAccessRuleDto[];
  fleetAssets: CompanyAssetDto[];
  staffList: Staff[];
  teams: Team[];
  loading: boolean;
  onRefresh: () => void;
}

export function FleetAccessTab({ rules, fleetAssets, staffList, teams, loading, onRefresh }: FleetAccessTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [form] = Form.useForm();
  const targetType = Form.useWatch('targetType', form) as FleetAccessTargetType | undefined;

  const flatTeams = useMemo(() => {
    const out: Team[] = [];
    const seen = new Set<number>();
    const walk = (nodes: Team[]) => {
      for (const t of nodes) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          if (t.isActive) out.push(t);
        }
        if (Array.isArray(t.children) && t.children.length > 0) {
          walk(t.children);
        }
      }
    };
    walk(teams);
    return out;
  }, [teams]);

  const handleAddRule = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      await apiClient.companyAssets.createAccessRule({
        assetId: values.assetId ? Number(values.assetId) : null,
        targetType: values.targetType as FleetAccessTargetType,
        staffId: values.staffId ? Number(values.staffId) : null,
        teamCode: values.teamCode ? String(values.teamCode) : null,
      });
      message.success('Đã thêm quy tắc đăng nhập máy văn phòng');
      setModalOpen(false);
      form.resetFields();
      onRefresh();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể thêm quy tắc');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRule = async (ruleId: number) => {
    try {
      await apiClient.companyAssets.deleteAccessRule(ruleId);
      message.success('Đã xoá quy tắc phân quyền');
      onRefresh();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể xoá quy tắc');
    }
  };

  const handleTriggerSync = async () => {
    setSyncing(true);
    try {
      await apiClient.companyAssets.createJob({ jobType: 'SYNC_STAFF' });
      message.success('Đã đưa lệnh đồng bộ tài khoản nhân viên vào hàng đợi Zorin AG Bridge');
      onRefresh();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể gửi lệnh đồng bộ');
    } finally {
      setSyncing(false);
    }
  };

  const columns: ColumnsType<FleetAccessRuleDto> = [
    {
      title: 'Phạm vi máy áp dụng',
      key: 'scope',
      width: 210,
      render: (_, r) =>
        r.fleetHostname ? (
          <span className="font-medium">{r.fleetHostname}</span>
        ) : (
          <StatusTag status="processing" label="Tất cả máy văn phòng" />
        ),
    },
    {
      title: 'Đối tượng được đăng nhập',
      key: 'target',
      render: (_, r) => {
        if (r.targetType === 'ALL_ACTIVE') {
          return <span className="font-medium">Toàn bộ nhân sự đang làm việc</span>;
        }
        if (r.targetType === 'TEAM') {
          return (
            <span>
              <StatusTag status="cyan" label="Đội nhóm" /> <strong className="ml-1">{r.teamCode}</strong>
            </span>
          );
        }
        return (
          <span>
            <StatusTag status="purple" label="Cá nhân" />{' '}
            <strong className="ml-1">{r.staff?.displayName || `Staff #${r.staffId}`}</strong>
          </span>
        );
      },
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 155,
      render: (val: string) => <span className="tabular-nums text-xs">{new Date(val).toLocaleString('vi-VN')}</span>,
    },
    {
      title: '',
      key: 'actions',
      width: 80,
      align: 'right',
      render: (_, r) => (
        <Popconfirm title="Xoá quy tắc này?" onConfirm={() => void handleDeleteRule(r.id)}>
          <Button type="text" danger size="small" icon={<AppIcon icon={Trash2} size="sm" />} />
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="mOS là nguồn sự thật duy nhất cho tài khoản máy tính"
        description="Nhân sự thuộc quy tắc bên dưới sẽ dùng Email đăng nhập và SĐT làm mật khẩu lần đầu. Khi HR đánh dấu nhân sự nghỉ việc hoặc khoá tài khoản trên mOS, Zorin AG Bridge tự động khoá OS login trên toàn bộ máy văn phòng."
      />

      <SectionCard
        title="Quy tắc phân quyền đăng nhập máy (Office Fleet)"
        extra={
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<AppIcon icon={RefreshCw} size="sm" />}
              loading={syncing}
              onClick={() => void handleTriggerSync()}
            >
              Đồng bộ xuống máy ngay
            </Button>
            <Button
              type="primary"
              icon={<AppIcon icon={Plus} size="sm" />}
              onClick={() => {
                form.setFieldsValue({ targetType: 'TEAM' });
                setModalOpen(true);
              }}
            >
              Thêm phân quyền
            </Button>
          </div>
        }
      >
        <DataTable
          rowKey="id"
          columns={columns}
          dataSource={rules}
          loading={loading}
          pagination={false}
          locale={{ emptyText: 'Chưa có quy tắc nào. Hãy thêm Đội nhóm hoặc Cá nhân được đăng nhập máy.' }}
        />
      </SectionCard>

      <AdaptiveModal
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        title="Thêm phân quyền đăng nhập máy"
        intent="confirm"
        footer={
          <AdaptiveOverlayFooter>
            <Button onClick={() => setModalOpen(false)}>Đóng</Button>
            <Button
              type="primary"
              loading={submitting}
              icon={<AppIcon icon={Users} size="sm" />}
              onClick={() => form.submit()}
            >
              Lưu phân quyền
            </Button>
          </AdaptiveOverlayFooter>
        }
      >
        <Form form={form} layout="vertical" onFinish={handleAddRule}>
          <Form.Item name="assetId" label="Máy áp dụng (để trống = toàn bộ máy văn phòng)">
            <Select
              allowClear
              placeholder="Tất cả máy văn phòng"
              options={fleetAssets.map((a) => ({
                value: a.id,
                label: `${a.assetCode} · ${a.fleetHostname || a.name}`,
              }))}
            />
          </Form.Item>

          <Form.Item name="targetType" label="Phân quyền theo" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'TEAM', label: 'Đội nhóm (Team)' },
                { value: 'STAFF', label: 'Nhân sự cụ thể' },
                { value: 'ALL_ACTIVE', label: 'Toàn bộ nhân sự đang làm việc' },
              ]}
            />
          </Form.Item>

          {targetType === 'TEAM' ? (
            <Form.Item
              name="teamCode"
              label="Chọn Đội nhóm"
              rules={[{ required: true, message: 'Vui lòng chọn team' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Chọn team..."
                options={flatTeams.map((t) => ({
                  value: t.code,
                  label: `${t.name} (${t.code})`,
                }))}
              />
            </Form.Item>
          ) : null}

          {targetType === 'STAFF' ? (
            <Form.Item
              name="staffId"
              label="Chọn Nhân sự"
              rules={[{ required: true, message: 'Vui lòng chọn nhân sự' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Chọn nhân viên..."
                options={staffList
                  .filter((s) => s.isActive !== false)
                  .map((s) => ({
                    value: s.id,
                    label: `${s.displayName} (${s.username})`,
                  }))}
              />
            </Form.Item>
          ) : null}
        </Form>
      </AdaptiveModal>
    </div>
  );
}
