'use client';

import React, { useEffect, useState } from 'react';
import { Button, Checkbox, Form, Input, Space, message } from 'antd';
import { Bookmark, BookmarkCheck, Plus } from 'lucide-react';
import type {
  CustomerPotentialBasketSummary,
  CustomerPotentialBasketTag,
  PotentialBasketColor,
} from '@mos-lab/shared';
import { AdaptiveModal, AppIcon } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { POTENTIAL_BASKET_COLOR_OPTIONS, getPotentialBasketColorMeta } from './potentialBasketColors';

export interface PotentialBasketAssignModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'single' | 'bulk';
  customer?: {
    id: number;
    name: string;
    potentialBaskets?: CustomerPotentialBasketTag[];
  } | null;
  customerIds?: number[];
  baskets: CustomerPotentialBasketSummary[];
  onBasketsChange?: (baskets: CustomerPotentialBasketSummary[]) => void;
  onSuccess?: () => void | Promise<void>;
  zIndex?: number;
}

export const PotentialBasketAssignModal: React.FC<PotentialBasketAssignModalProps> = ({
  open,
  onClose,
  mode,
  customer,
  customerIds = [],
  baskets,
  onBasketsChange,
  onSuccess,
  zIndex = 2100,
}) => {
  const [selectedBasketIds, setSelectedBasketIds] = useState<number[]>([]);
  const [note, setNote] = useState<string>('');
  const [newBasketName, setNewBasketName] = useState<string>('');
  const [newBasketColor, setNewBasketColor] = useState<PotentialBasketColor>('amber');
  const [creatingBasket, setCreatingBasket] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNewBasketName('');
    setNewBasketColor('amber');
    if (mode === 'single' && customer) {
      const existingTags = customer.potentialBaskets || [];
      setSelectedBasketIds(existingTags.map((t) => t.basketId));
      const existingNote = existingTags.find((t) => t.note && t.note.trim())?.note || '';
      setNote(existingNote);
    } else {
      setSelectedBasketIds(baskets.length === 1 ? [baskets[0].id] : []);
      setNote('');
    }
  }, [open, mode, customer, baskets]);

  const toggleBasket = (basketId: number) => {
    setSelectedBasketIds((prev) =>
      prev.includes(basketId) ? prev.filter((id) => id !== basketId) : [...prev, basketId]
    );
  };

  const handleQuickCreateBasket = async () => {
    const trimmed = newBasketName.trim();
    if (!trimmed) {
      message.warning('Vui lòng nhập tên phân loại mới');
      return;
    }
    setCreatingBasket(true);
    try {
      const res = await apiClient.customers.createPotentialBasket({
        name: trimmed,
        color: newBasketColor,
      });
      if (res.basket) {
        const nextBaskets = [...baskets, res.basket];
        onBasketsChange?.(nextBaskets);
        setSelectedBasketIds((prev) => (prev.includes(res.basket.id) ? prev : [...prev, res.basket.id]));
        setNewBasketName('');
        message.success(`Đã tạo phân loại "${res.basket.name}"`);
      }
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể tạo phân loại giỏ mới');
    } finally {
      setCreatingBasket(false);
    }
  };

  const handleConfirm = async () => {
    if (mode === 'bulk') {
      if (customerIds.length === 0) {
        message.warning('Chưa có khách hàng nào được chọn');
        return;
      }
      if (selectedBasketIds.length === 0 && !newBasketName.trim()) {
        message.warning('Vui lòng chọn ít nhất 1 phân loại giỏ hoặc nhập tên phân loại mới');
        return;
      }
      setSaving(true);
      try {
        const res = await apiClient.customers.pinToPotentialBaskets({
          customerIds,
          basketIds: selectedBasketIds,
          newBasketName: newBasketName.trim() || undefined,
          newBasketColor: newBasketName.trim() ? newBasketColor : undefined,
          note: note.trim() || undefined,
        });
        message.success(res.message);
        await onSuccess?.();
        onClose();
      } catch (error: SafeAny) {
        message.error(error?.response?.data?.message || 'Không thể ghim khách hàng vào giỏ');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!customer?.id) return;
    setSaving(true);
    try {
      let finalBasketIds = [...selectedBasketIds];
      if (newBasketName.trim()) {
        const createdRes = await apiClient.customers.createPotentialBasket({
          name: newBasketName.trim(),
          color: newBasketColor,
        });
        if (createdRes.basket) {
          finalBasketIds = Array.from(new Set([...finalBasketIds, createdRes.basket.id]));
          onBasketsChange?.([...baskets, createdRes.basket]);
        }
      }
      const res = await apiClient.customers.setCustomerPotentialBaskets(customer.id, {
        basketIds: finalBasketIds,
        note: note.trim() || null,
      });
      message.success(res.message);
      await onSuccess?.();
      onClose();
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể cập nhật giỏ khách hàng tiềm năng');
    } finally {
      setSaving(false);
    }
  };

  const handleUnpinAll = async () => {
    if (!customer?.id) return;
    setSaving(true);
    try {
      const res = await apiClient.customers.setCustomerPotentialBaskets(customer.id, {
        basketIds: [],
      });
      message.success(res.message);
      await onSuccess?.();
      onClose();
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể gỡ khách hàng khỏi giỏ');
    } finally {
      setSaving(false);
    }
  };

  const isPinned = mode === 'single' && (customer?.potentialBaskets?.length || 0) > 0;

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      zIndex={zIndex}
      width={540}
      title={
        <div className="flex items-center gap-2">
          <AppIcon icon={isPinned ? BookmarkCheck : Bookmark} size={18} className="text-amber-500" />
          <span>
            {mode === 'bulk'
              ? `Đưa ${customerIds.length} khách hàng vào Giỏ Tiềm Năng`
              : `Phân loại Giỏ Tiềm Năng: ${customer?.name || ''}`}
          </span>
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <div>
            {mode === 'single' && isPinned && (
              <Button danger type="text" loading={saving} onClick={handleUnpinAll}>
                Gỡ khỏi tất cả giỏ
              </Button>
            )}
          </div>
          <Space>
            <Button onClick={onClose} disabled={saving}>
              Hủy
            </Button>
            <Button type="primary" loading={saving} onClick={handleConfirm}>
              {mode === 'bulk' ? `Ghim vào giỏ (${customerIds.length})` : 'Lưu phân loại'}
            </Button>
          </Space>
        </div>
      }
    >
      <div className="flex flex-col gap-4 py-1">
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Chọn phân loại giỏ của riêng bạn
          </div>
          {baskets.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {baskets.map((basket) => {
                const checked = selectedBasketIds.includes(basket.id);
                const meta = getPotentialBasketColorMeta(basket.color);
                return (
                  <button
                    key={basket.id}
                    type="button"
                    onClick={() => toggleBasket(basket.id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-all cursor-pointer ${
                      checked
                        ? meta.pillActiveClass
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Checkbox checked={checked} />
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`} />
                      <span className="truncate text-sm font-medium">{basket.name}</span>
                    </div>
                    <span className="ml-2 shrink-0 text-xs opacity-75 tabular-nums">{basket.itemCount}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">
              Bạn chưa tạo phân loại riêng nào. Hãy tạo nhanh một phân loại bên dưới (hoặc nhập tên để tạo kèm khi lưu).
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            Tạo nhanh phân loại mới
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              placeholder="VD: VIP chăm sóc đầu tháng, Thích uốn mi..."
              maxLength={80}
              value={newBasketName}
              onChange={(e) => setNewBasketName(e.target.value)}
              onPressEnter={(e) => {
                e.preventDefault();
                void handleQuickCreateBasket();
              }}
            />
            <Button
              icon={<AppIcon icon={Plus} size={14} />}
              loading={creatingBasket}
              onClick={handleQuickCreateBasket}
              disabled={!newBasketName.trim()}
            >
              Thêm phân loại
            </Button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Màu nhãn:</span>
            {POTENTIAL_BASKET_COLOR_OPTIONS.map((option) => {
              const active = newBasketColor === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  title={option.label}
                  aria-label={`Chọn màu ${option.label}`}
                  onClick={() => setNewBasketColor(option.key)}
                  className={`h-5 w-5 rounded-full cursor-pointer transition-transform ${option.dotClass} ${
                    active ? 'ring-2 ring-offset-2 ring-amber-500 scale-110 dark:ring-offset-slate-900' : 'opacity-70 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
        </div>

        <Form layout="vertical" className="mb-0">
          <Form.Item
            label="Ghi chú chăm sóc cá nhân hóa (tùy chọn)"
            className="mb-0"
          >
            <Input.TextArea
              rows={2}
              maxLength={500}
              showCount
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Chị thích nối tự nhiên, lương về mùng 5 hàng tháng, ưu tiên nhắn Zalo nhẹ nhàng..."
            />
          </Form.Item>
        </Form>
      </div>
    </AdaptiveModal>
  );
};
