'use client';

import React, { useEffect, useState } from 'react';
import { Button, Form, Input, Select, message } from 'antd';
import { ASSET_HANDOVER_ACTIONS, type AssetHandoverAction, type CompanyAssetDto, type Staff } from '@mos-lab/shared';
import { AdaptiveModal, AdaptiveOverlayFooter } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { HANDOVER_ACTION_META } from './asset-labels';

interface AssetHandoverModalProps {
  open: boolean;
  asset: CompanyAssetDto | null;
  staffList: Staff[];
  onClose: () => void;
  onSaved: () => void;
}

export function AssetHandoverModal({ open, asset, staffList, onClose, onSaved }: AssetHandoverModalProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const selectedAction = Form.useWatch('action', form) as AssetHandoverAction | undefined;

  useEffect(() => {
    if (!open || !asset) return;
    form.setFieldsValue({
      action: asset.currentCustodianStaffId ? 'TRANSFER' : 'ASSIGN',
      toStaffId: undefined,
      toDepartment: asset.currentDepartment || undefined,
      conditionNote: '',
      notes: '',
    });
  }, [open, asset, form]);

  const handleFinish = async (values: Record<string, unknown>) => {
    if (!asset) return;
    setSubmitting(true);
    try {
      await apiClient.companyAssets.createHandover(asset.id, {
        action: values.action as AssetHandoverAction,
        toStaffId: values.toStaffId ? Number(values.toStaffId) : null,
        toDepartment: values.toDepartment ? String(values.toDepartment).trim() : null,
        conditionNote: values.conditionNote ? String(values.conditionNote).trim() : null,
        notes: values.notes ? String(values.notes).trim() : null,
      });
      message.success('Đã ghi nhận lịch sử bàn giao tài sản');
      onSaved();
      onClose();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể ghi nhận bàn giao');
    } finally {
      setSubmitting(false);
    }
  };

  const needsRecipient = selectedAction === 'ASSIGN' || selectedAction === 'TRANSFER';

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      title={asset ? `Bàn giao / Thu hồi · ${asset.assetCode}` : 'Bàn giao tài sản'}
      intent="confirm"
      footer={
        <AdaptiveOverlayFooter>
          <Button onClick={onClose}>Đóng</Button>
          <Button type="primary" loading={submitting} onClick={() => form.submit()}>
            Xác nhận lưu lịch sử
          </Button>
        </AdaptiveOverlayFooter>
      }
    >
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <Form.Item name="action" label="Nghiệp vụ" rules={[{ required: true }]}>
          <Select
            options={ASSET_HANDOVER_ACTIONS.map((act) => ({
              value: act,
              label: HANDOVER_ACTION_META[act].label,
            }))}
          />
        </Form.Item>

        {needsRecipient ? (
          <>
            <Form.Item
              name="toStaffId"
              label="Nhân sự tiếp nhận"
              rules={[{ required: true, message: 'Vui lòng chọn nhân sự tiếp nhận' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Chọn nhân viên..."
                options={staffList
                  .filter((s) => s.isActive !== false)
                  .map((s) => ({
                    value: s.id,
                    label: `${s.displayName} (${s.role})`,
                  }))}
              />
            </Form.Item>
            <Form.Item name="toDepartment" label="Bộ phận / Vị trí mới">
              <Input placeholder="VD: BK Telesales, CSKH, Quầy Lễ Tân" />
            </Form.Item>
          </>
        ) : null}

        <Form.Item name="conditionNote" label="Tình trạng thiết bị lúc giao/nhận">
          <Input placeholder="VD: Hoạt động tốt, đủ sạc + chuột không dây..." />
        </Form.Item>

        <Form.Item name="notes" label="Ghi chú biên bản">
          <Input.TextArea rows={2} placeholder="Ghi chú lý do bàn giao hoặc thu hồi..." />
        </Form.Item>
      </Form>
    </AdaptiveModal>
  );
}
