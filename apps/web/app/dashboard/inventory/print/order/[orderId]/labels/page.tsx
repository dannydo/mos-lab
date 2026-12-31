'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Button, Select } from 'antd';
import { ArrowLeft, Printer } from 'lucide-react';
import {
  groupInventoryLabelsByItem,
  INVENTORY_LABEL_PRINT_MODES,
  type InventoryLabelPrintMode,
  type InventoryPrintLabelItemDto,
} from '@mos-lab/shared';
import { AppIcon, StatePanel } from '../../../../../../../components/ui';
import { apiClient } from '../../../../../../../lib/api-client';
import { InventoryLabelSheets } from '../../../InventoryLabelSheets';
import { useInventoryAdminContext } from '../../../../_components/useInventoryAdminContext';
import printStyles from '../../../print.module.css';

export default function InventoryOrderLabelsPrintPage() {
  const params = useParams<{ orderId: string }>();
  const searchParams = useSearchParams();
  const orderId = Number(params?.orderId || 0);
  const itemId = searchParams?.get('itemId') ? Number(searchParams.get('itemId')) : undefined;
  const ctx = useInventoryAdminContext();

  const [showMode, setShowMode] = useState<InventoryLabelPrintMode>('102x28');
  const [items, setItems] = useState<InventoryPrintLabelItemDto[]>([]);
  const [whName, setWhName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadLabels() {
      if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        setLoading(false);
        setError('Mã phiếu không hợp lệ');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.inventory.getOrderPrintLabels(orderId, {
          itemId,
          previewRole: ctx.previewRole,
          previewStoreId: ctx.previewStoreId,
        });
        if (!active) return;
        setItems(res.items || []);
        setWhName(res.order?.to_inventory_warehouse.inventory_warehouse_name || '');
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không tải được tem QR theo phiếu');
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadLabels();
    return () => {
      active = false;
    };
  }, [orderId, itemId, ctx.previewRole, ctx.previewStoreId]);

  const itemPages = useMemo(() => groupInventoryLabelsByItem(items, showMode), [items, showMode]);

  return (
    <div className={printStyles.preview} data-paper={showMode}>
      <div
        className={`${printStyles.noPrint} mb-4 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface)] p-3`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/dashboard/inventory/orders">
            <Button icon={<AppIcon icon={ArrowLeft} size={14} />}>Quay lại</Button>
          </Link>
          <div>
            <div className="font-semibold text-[var(--mos-text)]">
              In Tem QR Theo Phiếu #{orderId} {whName ? `· ${whName}` : ''}
            </div>
            <div className="text-xs text-slate-500">
              Tổng: {items.length} tem · {itemPages.length} hàng in
            </div>
          </div>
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
            disabled={loading || Boolean(error) || !items.length}
            onClick={() => window.print()}
          >
            In Tem QR
          </Button>
        </div>
      </div>

      {loading ? (
        <StatePanel kind="loading" title="Đang tải tem QR..." />
      ) : error ? (
        <StatePanel kind="error" title="Không tải được tem QR" description={error} />
      ) : itemPages.length === 0 ? (
        <StatePanel kind="empty" title="Phiếu chưa có mã QR để in" />
      ) : (
        <InventoryLabelSheets pages={itemPages} mode={showMode} source="order" />
      )}
    </div>
  );
}
