'use client';

import React, { useMemo } from 'react';
import { Button, Form, Input, Popconfirm, Select, Space, Switch, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  OMICALL_SIP_POOL_GROUPS,
  type OmiCallSipPoolGroup,
  type OmiCallSipPoolSlotPayload,
  type OmiCallSipPoolStatusPayload,
} from '@mos-lab/shared';
import { Pencil, Plus, RefreshCw, Server, Trash2, Unlock } from 'lucide-react';
import { AdaptiveModal, AppIcon, DataTable, StatusTag } from '~/components/ui';
import type { OmicallSipPoolFormValues } from './useOmicallSipPoolAdmin';
import type { FormInstance } from 'antd';

const { Text } = Typography;

const GROUP_LABEL_MAP: Record<OmiCallSipPoolGroup, string> = {
  TELESALES_POOL: 'Pool Telesales (Chung)',
  CSKH: 'CSKH',
  ADMIN: 'Admin',
};

export interface OmicallSipPoolSectionProps {
  slots: OmiCallSipPoolSlotPayload[];
  summaryByGroup: Record<string, OmiCallSipPoolStatusPayload>;
  loadingPool: boolean;
  poolModalOpen: boolean;
  editingSlot: OmiCallSipPoolSlotPayload | null;
  poolForm: FormInstance<OmicallSipPoolFormValues>;
  submittingSlot: boolean;
  releasingSlotId: number | null;
  onRefresh: () => void;
  onOpenModal: (slot?: OmiCallSipPoolSlotPayload | null, defaultGroup?: OmiCallSipPoolGroup) => void;
  onCloseModal: () => void;
  onSaveModal: () => void | Promise<void>;
  onDeleteSlot: (slot: OmiCallSipPoolSlotPayload) => void | Promise<void>;
  onForceRelease: (slot: OmiCallSipPoolSlotPayload) => void | Promise<void>;
}

export function OmicallSipPoolSection({
  slots,
  summaryByGroup,
  loadingPool,
  poolModalOpen,
  editingSlot,
  poolForm,
  submittingSlot,
  releasingSlotId,
  onRefresh,
  onOpenModal,
  onCloseModal,
  onSaveModal,
  onDeleteSlot,
  onForceRelease,
}: OmicallSipPoolSectionProps) {
  const columns = useMemo<ColumnsType<OmiCallSipPoolSlotPayload>>(
    () => [
      {
        title: 'Máy lẻ SIP',
        dataIndex: 'extension',
        key: 'extension',
        width: 130,
        render: (ext: string, record) => (
          <div className="flex items-center gap-1.5">
            <StatusTag
              status={record.isActive ? 'success' : 'default'}
              label={ext}
              className="font-mono font-bold tabular-nums"
            />
            {!record.isActive && <StatusTag status="default" label="Tắt" />}
          </div>
        ),
      },
      {
        title: 'Nhóm sử dụng',
        dataIndex: 'poolGroup',
        key: 'poolGroup',
        width: 185,
        render: (group: OmiCallSipPoolGroup) => (
          <StatusTag
            status={group === 'TELESALES_POOL' ? 'warning' : group === 'CSKH' ? 'processing' : 'error'}
            label={GROUP_LABEL_MAP[group] || group}
          />
        ),
      },
      {
        title: 'Cơ chế',
        dataIndex: 'allocationMode',
        key: 'allocationMode',
        width: 145,
        render: (mode: string) =>
          mode === 'SHARED_POOL' ? (
            <StatusTag status="processing" label="Xoay vòng (Pool)" />
          ) : (
            <StatusTag status="default" label="Cố định 1-1" />
          ),
      },
      {
        title: 'Trạng thái Realtime',
        key: 'liveState',
        width: 240,
        render: (_: unknown, record) => {
          if (!record.isActive) {
            return <StatusTag status="default" label="Đang tắt" />;
          }
          if (record.isCurrentlyLeased && record.leasedByStaffName) {
            return (
              <div className="flex flex-col gap-0.5">
                <StatusTag status="warning" label={`Đang gọi: ${record.leasedByStaffName}`} />
                {record.leaseExpiresAt && (
                  <span className="text-[11px] tabular-nums text-[var(--mos-text-secondary)]">
                    Hết hạn TTL: {new Date(record.leaseExpiresAt).toLocaleTimeString('vi-VN')}
                  </span>
                )}
              </div>
            );
          }
          return <StatusTag status="success" label="Đang rảnh" />;
        },
      },
      {
        title: 'Lượt dùng gần nhất',
        dataIndex: 'lastUsedAt',
        key: 'lastUsedAt',
        width: 165,
        render: (val: string | null) =>
          val ? (
            <span className="text-xs tabular-nums">{new Date(val).toLocaleString('vi-VN')}</span>
          ) : (
            <span className="text-xs text-[var(--mos-text-secondary)]">Chưa dùng</span>
          ),
      },
      {
        title: 'MK SIP',
        dataIndex: 'hasSipPassword',
        key: 'hasSipPassword',
        width: 110,
        render: (hasPwd: boolean) =>
          hasPwd ? <StatusTag status="processing" label="● Đã lưu" /> : <StatusTag status="warning" label="Thiếu MK" />,
      },
      {
        title: 'Thao tác',
        key: 'actions',
        width: 230,
        render: (_: unknown, record) => (
          <Space size="small">
            {record.isCurrentlyLeased && (
              <Tooltip title="Thu hồi khẩn cấp máy lẻ về Pool">
                <Button
                  size="small"
                  icon={<AppIcon icon={Unlock} size={13} />}
                  loading={releasingSlotId === record.id}
                  onClick={() => onForceRelease(record)}
                >
                  Thu hồi
                </Button>
              </Tooltip>
            )}
            <Button size="small" icon={<AppIcon icon={Pencil} size={13} />} onClick={() => onOpenModal(record)}>
              Sửa
            </Button>
            <Popconfirm
              title={`Xóa máy lẻ ${record.extension} khỏi Kho SIP Pool?`}
              onConfirm={() => onDeleteSlot(record)}
              okText="Đồng ý"
              cancelText="Hủy"
            >
              <Button size="small" danger icon={<AppIcon icon={Trash2} size={13} />} />
            </Popconfirm>
          </Space>
        ),
      },
    ],
    [onDeleteSlot, onForceRelease, onOpenModal, releasingSlotId]
  );

  return (
    <div className="space-y-4 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold text-sm text-[var(--mos-text-primary)]">
            <AppIcon icon={Server} size={16} className="text-[var(--color-primary)]" />
            <span>Kho 5 SIP OmiCall (3 SIP Chung Telesales · 1 SIP CSKH · 1 SIP Admin)</span>
          </div>
          <Text className="text-xs text-[var(--mos-text-secondary)]">
            Nhân viên bật OmiCall ở chế độ Pool sẽ tự động mượn SIP rảnh khi bấm Gọi và trả lại ngay khi cúp máy. Khi
            hết slot rảnh, hệ thống bắt buộc chờ đường dây trống.
          </Text>
        </div>

        <Space size="small">
          <Button size="small" icon={<AppIcon icon={RefreshCw} size={13} />} onClick={onRefresh} loading={loadingPool}>
            Làm mới
          </Button>
          <Button
            type="primary"
            size="small"
            icon={<AppIcon icon={Plus} size={14} />}
            onClick={() => onOpenModal(null, 'TELESALES_POOL')}
          >
            Thêm SIP vào Pool
          </Button>
        </Space>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {OMICALL_SIP_POOL_GROUPS.map((group) => {
          const stat = summaryByGroup[group.key];
          const total = stat?.totalSlots ?? 0;
          const avail = stat?.availableSlots ?? 0;
          const busy = stat?.busySlots ?? 0;
          return (
            <div
              key={group.key}
              className="flex items-center justify-between rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface-raised,var(--mos-surface))] px-3.5 py-2.5"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--mos-text-primary)]">{group.label}</div>
                <div className="text-[11px] tabular-nums text-[var(--mos-text-secondary)]">
                  Mục tiêu: {group.targetSlots} SIP · Đang bận: {busy}
                </div>
              </div>
              <div className="text-right">
                <span className="font-mono text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {avail}/{total}
                </span>
                <div className="text-[10px] text-[var(--mos-text-secondary)]">Rảnh / Tổng</div>
              </div>
            </div>
          );
        })}
      </div>

      <DataTable<OmiCallSipPoolSlotPayload>
        columns={columns}
        dataSource={slots}
        loading={loadingPool}
        rowKey="id"
        pagination={false}
      />

      <AdaptiveModal
        intent="form"
        width={480}
        title={editingSlot ? `Cập nhật máy lẻ Pool: ${editingSlot.extension}` : 'Thêm máy lẻ SIP vào Pool'}
        open={poolModalOpen}
        onCancel={onCloseModal}
        onOk={onSaveModal}
        confirmLoading={submittingSlot}
        okText="Lưu SIP"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={poolForm} layout="vertical" className="mt-4">
          <Form.Item
            name="extension"
            label="Mã máy lẻ (SIP Extension):"
            rules={[
              { required: true, message: 'Vui lòng nhập mã máy lẻ' },
              { pattern: /^[0-9]{2,20}$/, message: 'Mã máy lẻ phải là 2-20 chữ số' },
            ]}
          >
            <Input placeholder="Ví dụ: 101, 102, 103, 108, 110" maxLength={20} />
          </Form.Item>

          <Form.Item
            name="sipPassword"
            label="Mật khẩu SIP WebRTC:"
            rules={editingSlot ? [] : [{ required: true, message: 'Vui lòng nhập mật khẩu SIP' }]}
            help={editingSlot ? 'Để trống nếu giữ nguyên mật khẩu SIP hiện tại' : undefined}
          >
            <Input.Password placeholder="Nhập mật khẩu máy nhánh WebRTC trên OmiCall" />
          </Form.Item>

          <Form.Item name="poolGroup" label="Nhóm Pool:" initialValue="TELESALES_POOL">
            <Select
              options={[
                { value: 'TELESALES_POOL', label: 'Pool Telesales (3 SIP chung)' },
                { value: 'CSKH', label: 'Pool CSKH (1 SIP)' },
                { value: 'ADMIN', label: 'Pool Admin (1 SIP)' },
              ]}
            />
          </Form.Item>

          <Form.Item name="allocationMode" label="Cơ chế sử dụng:" initialValue="SHARED_POOL">
            <Select
              options={[
                { value: 'SHARED_POOL', label: 'SHARED_POOL — Dùng chung & xoay vòng theo lượt gọi' },
                { value: 'DEDICATED', label: 'DEDICATED — Giữ cố định 1-1' },
              ]}
            />
          </Form.Item>

          <Form.Item
            name="phoneNumber"
            label="Đầu số mặc định (tuỳ chọn):"
            rules={[{ pattern: /^[0-9]*$/, message: 'Số điện thoại chỉ gồm chữ số' }]}
          >
            <Input placeholder="Mặc định xoay vòng 0967525290 / 0968900390" maxLength={20} />
          </Form.Item>

          <Form.Item name="isActive" label="Trạng thái hoạt động:" valuePropName="checked" initialValue={true}>
            <Switch checkedChildren="Hoạt động" unCheckedChildren="Tạm tắt" />
          </Form.Item>
        </Form>
      </AdaptiveModal>
    </div>
  );
}
