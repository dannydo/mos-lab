'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button, Input, Select } from 'antd';
import { ArrowLeft, Printer } from 'lucide-react';
import {
  groupInventoryLabelsByItem,
  INVENTORY_LABEL_PRINT_MODES,
  type InventoryLabelPrintMode,
  type InventoryPrintLabelItemDto,
} from '@mos-lab/shared';
import { AppIcon, StatePanel } from '../../../../../components/ui';
import { apiClient } from '../../../../../lib/api-client';
import { InventoryLabelSheets } from '../InventoryLabelSheets';
import { useInventoryAdminContext } from '../../_components/useInventoryAdminContext';
import printStyles from '../print.module.css';

export default function InventoryItemsLabelsPrintPage() {
  const searchParams = useSearchParams();
  const initialIds = searchParams?.get('ids') || '';
  const ctx = useInventoryAdminContext();

  const [idsInput, setIdsInput] = useState(initialIds);
  const [appliedIds, setAppliedIds] = useState(initialIds);
  const [showMode, setShowMode] = useState<InventoryLabelPrintMode>('102x28');
  const [items, setItems] = useState<InventoryPrintLabelItemDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadLabels() {
      const parsedIds = appliedIds
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (parsedIds.length === 0) {
        setLoading(false);
        setError(null);
        setItems([]);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.inventory.getItemPrintLabels(parsedIds, {
          previewRole: ctx.previewRole,
          previewStoreId: ctx.previewStoreId,
        });
        if (!active) return;
        setItems(res.items || []);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không tải được tem vật tư');
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadLabels();
    return () => {
      active = false;
    };
  }, [appliedIds, ctx.previewRole, ctx.previewStoreId]);

  const itemPages = useMemo(() => groupInventoryLabelsByItem(items, showMode), [items, showMode]);

  return (
    <div className={printStyles.preview} data-paper={showMode}>
      <div
        className={`${printStyles.noPrint} mb-4 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] p-3`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/inventory/items">
            <Button icon={<AppIcon icon={ArrowLeft} size={14} />}>Quay lại</Button>
          </Link>
          <span className="font-semibold text-[var(--mos-text)]">In Tem QR Mã Vật Lý</span>
          <Input
            className="w-60 max-w-full"
            aria-label="Danh sách ID vật tư"
            value={idsInput}
            onChange={(e) => setIdsInput(e.target.value)}
            onPressEnter={() => setAppliedIds(idsInput)}
            placeholder="Nhập danh sách ID cách nhau dấu phẩy..."
          />
          <Button onClick={() => setAppliedIds(idsInput)}>Tải Tem</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-32"
            aria-label="Khổ tem"
            value={showMode}
            options={INVENTORY_LABEL_PRINT_MODES.map((m) => ({ value: m, label: m }))}
            onChange={(v) => setShowMode(v as InventoryLabelPrintMode)}
          />
          <Button
            type="primary"
            icon={<AppIcon icon={Printer} size={14} />}
            disabled={loading || Boolean(error) || !items.length || idsInput !== appliedIds}
            onClick={() => window.print()}
          >
            In Tem QR
          </Button>
        </div>
      </div>

      {loading ? (
        <StatePanel kind="loading" title="Đang tải tem QR vật tư..." />
      ) : error ? (
        <StatePanel kind="error" title="Không tải được tem" description={error} />
      ) : itemPages.length === 0 ? (
        <StatePanel
          kind="empty"
          title="Chưa có mã vật tư để in"
          description="Truyền ?ids=1,2 hoặc nhập ID ở thanh công cụ phía trên."
        />
      ) : (
        <InventoryLabelSheets pages={itemPages} mode={showMode} source="item" />
      )}
    </div>
  );
}
