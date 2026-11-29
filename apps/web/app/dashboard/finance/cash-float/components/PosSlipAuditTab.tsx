'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DatePicker, Image, Select, Space, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import type { PosSlipAuditItemDto } from '@mos-lab/shared';
import { apiClient } from '../../../../../lib/api-client';
import { DataTable, StatusTag } from '../../../../../components/ui';

export function PosSlipAuditTab() {
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [storeId, setStoreId] = useState<number | undefined>(undefined);
  const [items, setItems] = useState<PosSlipAuditItemDto[]>([]);
  const [loading, setLoading] = useState(false);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.cashFloat.listPosAudit({
        date: date.format('YYYY-MM-DD'),
        storeId,
      });
      setItems(res.items || []);
    } catch {
      message.error('Không thể tải danh sách đối soát bill POS.');
    } finally {
      setLoading(false);
    }
  }, [date, storeId]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const totalPos = items.reduce((sum, i) => sum + i.posAmount, 0);

  const columns: ColumnsType<PosSlipAuditItemDto> = [
    {
      title: 'Đơn hàng',
      key: 'order',
      render: (_, r) => (
        <div>
          <div className="font-semibold tabular-nums">{r.orderNumber}</div>
          <div className="text-xs opacity-70">{r.customerName}</div>
        </div>
      ),
    },
    { title: 'Người thu', dataIndex: 'staffName', key: 'staffName' },
    {
      title: 'Tiền POS',
      dataIndex: 'posAmount',
      key: 'posAmount',
      align: 'right',
      render: (val: number) => <span className="font-bold tabular-nums">{val.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Ảnh biên lai POS',
      key: 'slip',
      render: (_, r) =>
        r.posProofPhotoUrl ? (
          <Image src={r.posProofPhotoUrl} alt={r.orderNumber} width={56} height={56} className="rounded object-cover" />
        ) : (
          <StatusTag status="error" label="Thiếu ảnh bill" />
        ),
    },
    {
      title: 'Trạng thái Legacy',
      dataIndex: 'orderState',
      key: 'orderState',
      render: (s: string) => <StatusTag status={s === 'Completed' ? 'success' : 'warning'} label={s} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Space>
          <DatePicker value={date} onChange={(d) => d && setDate(d)} format="DD/MM/YYYY" />
          <Select
            allowClear
            placeholder="Tất cả chi nhánh"
            className="w-52"
            value={storeId}
            onChange={(v) => setStoreId(v)}
            options={[
              { value: 6, label: 'Quận 1 (Đề Thám)' },
              { value: 5, label: 'Quận 3 (Lê Quý Đôn)' },
              { value: 16, label: 'Estella Place' },
            ]}
          />
        </Space>
        <div className="text-sm font-bold tabular-nums">
          Tổng quẹt thẻ POS ({items.length} đơn): {totalPos.toLocaleString('vi-VN')}đ
        </div>
      </div>

      <DataTable<PosSlipAuditItemDto>
        rowKey="orderId"
        loading={loading}
        columns={columns}
        dataSource={items}
        pagination={{ pageSize: 20 }}
      />
    </div>
  );
}
