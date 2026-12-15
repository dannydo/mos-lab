'use client';

import React, { useEffect, useState } from 'react';
import { Button, Checkbox, Form, Input, InputNumber, Select, message } from 'antd';
import { COMPANY_ASSET_CATEGORIES, COMPANY_ASSET_STATUSES, type CompanyAssetDto } from '@mos-lab/shared';
import { AdaptiveModal, AdaptiveOverlayFooter } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { ASSET_CATEGORY_LABELS, ASSET_STATUS_META } from './asset-labels';

interface AssetFormModalProps {
  open: boolean;
  editingAsset: CompanyAssetDto | null;
  onClose: () => void;
  onSaved: () => void;
}

export function AssetFormModal({ open, editingAsset, onClose, onSaved }: AssetFormModalProps) {
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingAsset) {
      form.setFieldsValue({
        ...editingAsset,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        category: 'PC_WORKSTATION',
        status: 'AVAILABLE',
        isFleetManaged: false,
      });
    }
  }, [open, editingAsset, form]);

  const handleFinish = async (values: Record<string, unknown>) => {
    setSubmitting(true);
    try {
      const payload = {
        assetCode: values.assetCode ? String(values.assetCode).trim() : undefined,
        name: String(values.name || '').trim(),
        category: values.category as CompanyAssetDto['category'],
        brand: values.brand ? String(values.brand).trim() : null,
        model: values.model ? String(values.model).trim() : null,
        serialNumber: values.serialNumber ? String(values.serialNumber).trim() : null,
        status: values.status as CompanyAssetDto['status'],
        location: values.location ? String(values.location).trim() : null,
        purchaseDate: values.purchaseDate ? String(values.purchaseDate).trim() : null,
        purchasePrice: typeof values.purchasePrice === 'number' ? values.purchasePrice : null,
        warrantyUntil: values.warrantyUntil ? String(values.warrantyUntil).trim() : null,
        notes: values.notes ? String(values.notes).trim() : null,
        isFleetManaged: Boolean(values.isFleetManaged),
        fleetHostname: values.fleetHostname ? String(values.fleetHostname).trim() : null,
      };
      if (editingAsset) {
        await apiClient.companyAssets.update(editingAsset.id, payload);
        message.success('Đã cập nhật thông tin tài sản');
      } else {
        await apiClient.companyAssets.create(payload);
        message.success('Đã thêm tài sản mới');
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể lưu tài sản');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      title={editingAsset ? `Cập nhật tài sản ${editingAsset.assetCode}` : 'Thêm tài sản công ty mới'}
      intent="form"
      footer={
        <AdaptiveOverlayFooter>
          <Button onClick={onClose}>Đóng</Button>
          <Button type="primary" loading={submitting} onClick={() => form.submit()}>
            {editingAsset ? 'Lưu thay đổi' : 'Tạo tài sản'}
          </Button>
        </AdaptiveOverlayFooter>
      }
    >
      <Form form={form} layout="vertical" onFinish={handleFinish}>
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item name="name" label="Tên tài sản" rules={[{ required: true, message: 'Vui lòng nhập tên tài sản' }]}>
            <Input placeholder="VD: PC Telesales 02 / iPhone 15 CSKH" />
          </Form.Item>
          <Form.Item name="assetCode" label="Mã tài sản (để trống để tự sinh)">
            <Input placeholder="VD: WL-PC-002" />
          </Form.Item>
          <Form.Item name="category" label="Loại tài sản" rules={[{ required: true }]}>
            <Select
              options={COMPANY_ASSET_CATEGORIES.map((c) => ({
                value: c,
                label: ASSET_CATEGORY_LABELS[c],
              }))}
            />
          </Form.Item>
          <Form.Item name="status" label="Trạng thái" rules={[{ required: true }]}>
            <Select
              options={COMPANY_ASSET_STATUSES.map((st) => ({
                value: st,
                label: ASSET_STATUS_META[st].label,
              }))}
            />
          </Form.Item>
          <Form.Item name="brand" label="Hãng / Thương hiệu">
            <Input placeholder="Dell, Apple, Samsung..." />
          </Form.Item>
          <Form.Item name="model" label="Model / Cấu hình">
            <Input placeholder="OptiPlex 7090, i7 / 16GB..." />
          </Form.Item>
          <Form.Item name="serialNumber" label="Số Serial / IMEI">
            <Input placeholder="Serial / Service Tag..." />
          </Form.Item>
          <Form.Item name="location" label="Vị trí / Chi nhánh">
            <Input placeholder="Đề Thám / VP Văn Phòng / Chi nhánh 2" />
          </Form.Item>
          <Form.Item name="purchaseDate" label="Ngày mua (YYYY-MM-DD)">
            <Input placeholder="2026-12-15" />
          </Form.Item>
          <Form.Item name="warrantyUntil" label="Hết hạn bảo hành (YYYY-MM-DD)">
            <Input placeholder="2028-12-15" />
          </Form.Item>
          <Form.Item name="purchasePrice" label="Giá trị mua (VNĐ)">
            <InputNumber className="w-full" min={0} step={100000} placeholder="12500000" />
          </Form.Item>
          <Form.Item name="fleetHostname" label="Hostname Office Fleet (nếu có)">
            <Input placeholder="office-zorin-xxxx" />
          </Form.Item>
        </div>

        <Form.Item name="isFleetManaged" valuePropName="checked">
          <Checkbox>Quản lý từ xa qua Office Fleet (Zorin / macOS)</Checkbox>
        </Form.Item>

        <Form.Item name="notes" label="Ghi chú">
          <Input.TextArea rows={2} placeholder="Ghi chú thêm về cấu hình, phụ kiện đi kèm..." />
        </Form.Item>
      </Form>
    </AdaptiveModal>
  );
}
