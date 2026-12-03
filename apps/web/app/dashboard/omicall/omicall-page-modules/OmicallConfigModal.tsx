'use client';

import React from 'react';
import { Form, Input, Select, Switch, type FormInstance } from 'antd';
import { OMICALL_TEAM_CALL_HOTLINES } from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui';
import type { OmicallConfigRow, OmicallExtensionFormValues } from './omicallPageTypes';

export interface OmicallConfigModalProps {
  open: boolean;
  selectedStaff: OmicallConfigRow | null;
  form: FormInstance<OmicallExtensionFormValues>;
  submitting: boolean;
  onCancel: () => void;
  onOk: () => void | Promise<void>;
}

const MODAL_HOTLINE_OPTIONS = [
  { value: 'ROTATE', label: 'Tự động xoay vòng Team Call 1 & 2 (Khuyên dùng)' },
  ...OMICALL_TEAM_CALL_HOTLINES.map((h) => ({
    value: h.number,
    label: `${h.label} (${h.number}) — Cố định`,
  })),
  { value: 'AUTO', label: 'Để tổng đài OmiCall tự chọn (chỉ dùng cho Admin)' },
];

export function OmicallConfigModal({ open, selectedStaff, form, submitting, onCancel, onOk }: OmicallConfigModalProps) {
  const accessMode = Form.useWatch('accessMode', form) || 'SHARED_POOL';

  return (
    <AdaptiveModal
      intent="form"
      width={540}
      title={selectedStaff ? `Cấu hình OmiCall cho: ${selectedStaff.displayName}` : ''}
      open={open}
      onCancel={onCancel}
      onOk={onOk}
      confirmLoading={submitting}
      okText="Ghi nhận"
      cancelText="Hủy"
      destroyOnHidden
    >
      <Form form={form} layout="vertical" className="mt-5">
        <Form.Item
          name="isEnabled"
          label="Bật quyền gọi OmiCall cho nhân sự này:"
          valuePropName="checked"
          help="Khi tắt, nhân sự sẽ dùng chế độ Mô phỏng (ĐT ngoài) và bị chặn kết nối SIP ở backend."
        >
          <Switch checkedChildren="Đang bật" unCheckedChildren="Đang tắt" />
        </Form.Item>

        <Form.Item name="accessMode" label="Chế độ cấp SIP:" initialValue="SHARED_POOL">
          <Select
            options={[
              { value: 'SHARED_POOL', label: 'Dùng Pool SIP chung (mượn theo lượt gọi, xoay vòng)' },
              { value: 'DEDICATED', label: 'Máy lẻ cố định 1-1 (gán số extension riêng)' },
            ]}
          />
        </Form.Item>

        <Form.Item name="poolGroup" label="Nhóm Pool áp dụng:" initialValue="TELESALES_POOL">
          <Select
            options={[
              { value: 'TELESALES_POOL', label: 'Pool Telesales (3 SIP chung)' },
              { value: 'CSKH', label: 'Pool CSKH (1 SIP)' },
              { value: 'ADMIN', label: 'Pool Admin (1 SIP)' },
            ]}
          />
        </Form.Item>

        {accessMode === 'DEDICATED' && (
          <>
            <Form.Item
              name="extension"
              label="Mã máy lẻ riêng (OmiCall Extension ID 1-1):"
              rules={[
                { required: true, message: 'Vui lòng nhập mã máy lẻ extension' },
                { pattern: /^[0-9]+$/, message: 'Mã máy lẻ phải là các chữ số' },
              ]}
            >
              <Input placeholder="Ví dụ: 101, 102, 103..." maxLength={10} />
            </Form.Item>

            <Form.Item
              name="sipPassword"
              label="Mật khẩu SIP WebRTC (SIP Password):"
              help="Bắt buộc khi cấu hình lần đầu hoặc muốn đổi mật khẩu SIP thiết bị"
            >
              <Input.Password placeholder="Nhập mật khẩu máy nhánh WebRTC" />
            </Form.Item>
          </>
        )}

        <Form.Item name="outboundHotlineMode" label="Chế độ đầu số gọi đi (Team Call 1 & 2):" initialValue="ROTATE">
          <Select options={MODAL_HOTLINE_OPTIONS} />
        </Form.Item>

        <Form.Item
          name="phoneNumber"
          label="Số Hotline dự phòng (tuỳ chọn):"
          rules={[{ pattern: /^[0-9]*$/, message: 'Số điện thoại không hợp lệ' }]}
        >
          <Input placeholder="Ví dụ: 0967525290" maxLength={20} />
        </Form.Item>
      </Form>
    </AdaptiveModal>
  );
}
