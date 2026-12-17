'use client';

import React, { useEffect, useState } from 'react';
import { Form, Input, message } from 'antd';
import type { CustomerPotentialBasketSummary, PotentialBasketColor } from '@mos-lab/shared';
import { AdaptiveModal } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { POTENTIAL_BASKET_COLOR_OPTIONS } from './potentialBasketColors';

export interface PotentialBasketManageModalProps {
  open: boolean;
  onClose: () => void;
  editingBasket: CustomerPotentialBasketSummary | null;
  onSuccess?: (basket: CustomerPotentialBasketSummary) => void | Promise<void>;
}

export const PotentialBasketManageModal: React.FC<PotentialBasketManageModalProps> = ({
  open,
  onClose,
  editingBasket,
  onSuccess,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState<PotentialBasketColor>('amber');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBasket) {
      setName(editingBasket.name);
      setColor((editingBasket.color as PotentialBasketColor) || 'amber');
      setDescription(editingBasket.description || '');
    } else {
      setName('');
      setColor('amber');
      setDescription('');
    }
  }, [open, editingBasket]);

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      message.warning('Vui lòng nhập tên phân loại giỏ');
      return;
    }
    setSaving(true);
    try {
      const res = editingBasket
        ? await apiClient.customers.updatePotentialBasket(editingBasket.id, {
            name: trimmed,
            color,
            description: description.trim() || null,
          })
        : await apiClient.customers.createPotentialBasket({
            name: trimmed,
            color,
            description: description.trim() || null,
          });
      message.success(editingBasket ? 'Đã cập nhật phân loại giỏ' : 'Đã tạo phân loại giỏ mới');
      await onSuccess?.(res.basket);
      onClose();
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể lưu phân loại giỏ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      confirmLoading={saving}
      okText={editingBasket ? 'Lưu thay đổi' : 'Tạo phân loại'}
      cancelText="Hủy"
      title={editingBasket ? `Chỉnh sửa phân loại: ${editingBasket.name}` : 'Tạo phân loại Giỏ Khách Hàng Tiềm Năng'}
      width={460}
    >
      <Form layout="vertical" className="mt-2">
        <Form.Item label="Tên phân loại" required>
          <Input
            autoFocus
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Chị khách VIP hay đi du lịch, Chờ đầu tháng..."
            onPressEnter={(e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          />
        </Form.Item>

        <Form.Item label="Màu nhận diện">
          <div className="flex flex-wrap items-center gap-2.5">
            {POTENTIAL_BASKET_COLOR_OPTIONS.map((option) => {
              const active = color === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setColor(option.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer transition-all ${
                    active
                      ? option.pillActiveClass
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${option.dotClass}`} />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </Form.Item>

        <Form.Item label="Mô tả tiêu chí chăm sóc (tùy chọn)" className="mb-0">
          <Input.TextArea
            rows={2}
            maxLength={255}
            showCount
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="VD: Các chị chi tiêu cao nhưng chưa ghé trên 30 ngày, ưu tiên hỏi thăm nhẹ nhàng..."
          />
        </Form.Item>
      </Form>
    </AdaptiveModal>
  );
};
