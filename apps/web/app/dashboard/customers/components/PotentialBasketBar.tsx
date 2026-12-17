'use client';

import React, { useState } from 'react';
import { Button, Popconfirm, Space, Tooltip, message } from 'antd';
import { Bookmark, Filter, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { CustomerPotentialBasketSummary } from '@mos-lab/shared';
import { AppIcon, ContentSurface } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import { getPotentialBasketColorMeta } from '~/components/customers/potential-basket/potentialBasketColors';
import { PotentialBasketManageModal } from '~/components/customers/potential-basket/PotentialBasketManageModal';

export interface PotentialBasketBarProps {
  baskets: CustomerPotentialBasketSummary[];
  totalUniqueCustomers: number;
  selectedBasketId: number | undefined;
  onSelectBasket: (basketId: number | undefined) => void;
  onRefreshBaskets: () => Promise<void> | void;
  onOpenFilterDrawer: () => void;
  loading?: boolean;
}

export const PotentialBasketBar: React.FC<PotentialBasketBarProps> = ({
  baskets,
  totalUniqueCustomers,
  selectedBasketId,
  onSelectBasket,
  onRefreshBaskets,
  onOpenFilterDrawer,
}) => {
  const [manageModalOpen, setManageModalOpen] = useState(false);
  const [editingBasket, setEditingBasket] = useState<CustomerPotentialBasketSummary | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const selectedBasket = baskets.find((b) => b.id === selectedBasketId) || null;

  const handleDeleteBasket = async (basket: CustomerPotentialBasketSummary) => {
    setDeletingId(basket.id);
    try {
      await apiClient.customers.deletePotentialBasket(basket.id);
      message.success(`Đã xóa phân loại "${basket.name}"`);
      if (selectedBasketId === basket.id) {
        onSelectBasket(undefined);
      }
      await onRefreshBaskets();
    } catch (error: SafeAny) {
      message.error(error?.response?.data?.message || 'Không thể xóa phân loại giỏ');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <ContentSurface className="mb-4" padding="14px 16px">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-400">
                <AppIcon icon={Bookmark} size={16} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Giỏ Khách Hàng Tiềm Năng Của Tôi
                  </span>
                  <span className="inline-flex items-center justify-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold leading-none text-amber-800 tabular-nums dark:bg-amber-500/20 dark:text-amber-300">
                    {totalUniqueCustomers} KH đã ghim
                  </span>
                </div>
                <p className="m-0 text-xs text-slate-500 dark:text-slate-400">
                  {selectedBasket?.description
                    ? selectedBasket.description
                    : 'Tự ghim, phân loại theo nhóm riêng và kết hợp bộ lọc nâng cao để chăm sóc đặc biệt các chị từ từ.'}
                </p>
              </div>
            </div>

            <Space wrap size="small">
              <Button
                size="small"
                icon={<AppIcon icon={Filter} size={13} />}
                onClick={onOpenFilterDrawer}
              >
                Lọc thêm tiêu chí
              </Button>
              <Button
                type="primary"
                size="small"
                icon={<AppIcon icon={Plus} size={13} />}
                onClick={() => {
                  setEditingBasket(null);
                  setManageModalOpen(true);
                }}
              >
                Tạo phân loại
              </Button>
            </Space>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectBasket(undefined)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold leading-none transition-all cursor-pointer ${
                selectedBasketId === undefined
                  ? 'border-amber-500 bg-amber-500 text-white shadow-xs dark:border-amber-400 dark:bg-amber-500 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-amber-500'
              }`}
            >
              <span>Tất cả trong giỏ</span>
              <span className="tabular-nums opacity-85">({totalUniqueCustomers})</span>
            </button>

            {baskets.map((basket) => {
              const isSelected = selectedBasketId === basket.id;
              const meta = getPotentialBasketColorMeta(basket.color);
              return (
                <div
                  key={basket.id}
                  className={`inline-flex items-center rounded-full border transition-all ${
                    isSelected
                      ? meta.pillActiveClass
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectBasket(isSelected ? undefined : basket.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold leading-none cursor-pointer"
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    <span>{basket.name}</span>
                    <span className="tabular-nums opacity-75">({basket.itemCount})</span>
                  </button>

                  {isSelected && (
                    <div className="flex items-center gap-0.5 pr-2">
                      <Tooltip title="Đổi tên / màu phân loại">
                        <button
                          type="button"
                          aria-label={`Sửa phân loại ${basket.name}`}
                          onClick={() => {
                            setEditingBasket(basket);
                            setManageModalOpen(true);
                          }}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full opacity-75 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10 cursor-pointer"
                        >
                          <AppIcon icon={Pencil} size={11} />
                        </button>
                      </Tooltip>
                      <Popconfirm
                        title={`Xóa phân loại "${basket.name}"?`}
                        description="Khách hàng chỉ bị gỡ khỏi phân loại này, dữ liệu khách hàng vẫn giữ nguyên."
                        onConfirm={() => void handleDeleteBasket(basket)}
                        okText="Xóa"
                        cancelText="Hủy"
                        okButtonProps={{ danger: true, loading: deletingId === basket.id }}
                      >
                        <Tooltip title="Xóa phân loại">
                          <button
                            type="button"
                            aria-label={`Xóa phân loại ${basket.name}`}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full text-rose-500 opacity-80 hover:bg-rose-500/15 hover:opacity-100 cursor-pointer"
                          >
                            <AppIcon icon={Trash2} size={11} />
                          </button>
                        </Tooltip>
                      </Popconfirm>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {totalUniqueCustomers === 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-amber-300/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AppIcon icon={Sparkles} size={14} className="shrink-0 text-amber-500" />
              <span>
                Giỏ tiềm năng của bạn chưa có khách hàng nào. Hãy sang tab <strong>Tất cả</strong> hoặc{' '}
                <strong>Bộ lọc nâng cao</strong> để tự lọc khách, sau đó tick chọn nhiều khách hoặc bấm nút{' '}
                <strong>Ghim</strong> ở cột Thao tác / Hồ sơ khách hàng để đưa vào giỏ!
              </span>
            </div>
          )}
        </div>
      </ContentSurface>

      <PotentialBasketManageModal
        open={manageModalOpen}
        onClose={() => setManageModalOpen(false)}
        editingBasket={editingBasket}
        onSuccess={async () => {
          await onRefreshBaskets();
        }}
      />
    </>
  );
};
