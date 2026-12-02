'use client';

import React from 'react';
import { Button, Table, Tag } from 'antd';
import { useResponsiveTier } from '../../../hooks/useResponsiveTier';
import { AdaptiveModal, ComboIcon } from '../../ui';
import { renderDesktopResizableModal } from './modalResizeRender';

import { ColumnsType } from 'antd/es/table';

interface ComboHistoryModalProps {
  open: boolean;
  onCancel: () => void;
  customer: SafeAny;
  comboBalances: SafeAny[];
  modalWidth: number;
  handleModalDragStart: (e: React.MouseEvent, direction: 'left' | 'right') => void;
}

export const ComboHistoryModal: React.FC<ComboHistoryModalProps> = ({
  open,
  onCancel,
  customer,
  comboBalances,
  modalWidth,
  handleModalDragStart,
}) => {
  const isMobile = useResponsiveTier() === 'mobile';
  const comboHistoryColumns: ColumnsType<SafeAny> = [
    {
      title: 'Tên Combo',
      key: 'serviceName',
      render: (_: SafeAny, record: SafeAny) => (
        <span style={{ fontWeight: 'bold' }}>
          {record.serviceName} {record.packageKey ? `(${record.packageKey})` : ''}
        </span>
      ),
    },
    {
      title: 'Ngày mua',
      dataIndex: 'dateCreated',
      key: 'dateCreated',
      render: (text: string) => (text ? new Date(text).toLocaleDateString('vi-VN') : 'N/A'),
      width: '110px',
    },
    {
      title: 'Người bán (CC)',
      dataIndex: 'creatorStaffName',
      key: 'creatorStaffName',
      render: (text: string) => text || 'Hệ thống',
      width: '130px',
    },
    {
      title: 'Giá tiền',
      dataIndex: 'packagePrice',
      key: 'packagePrice',
      align: 'right',
      render: (val: number | null | undefined) => {
        if (val === null || val === undefined) {
          return 'N/A';
        }
        if (val === 0) {
          return 'Miễn phí';
        }
        return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{val.toLocaleString('vi-VN')} đ</span>;
      },
      width: '120px',
    },
    {
      title: 'Số buổi',
      key: 'sessions',
      render: (_: SafeAny, record: SafeAny) => (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ color: '#d97706', fontWeight: 900 }}>✦</span> <strong>{record.normalCount}</strong> ·{' '}
          <span style={{ color: '#0284c7', fontWeight: 900 }}>↻</span> <strong>{record.retainCount}</strong>
        </span>
      ),
      width: '130px',
    },
    {
      title: 'Hạn dùng',
      dataIndex: 'dateExpired',
      key: 'dateExpired',
      render: (text: string) => (text ? new Date(text).toLocaleDateString('vi-VN') : 'Vô thời hạn'),
      width: '110px',
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_: SafeAny, record: SafeAny) => {
        const isActive = (record.normalCount || 0) + (record.retainCount || 0) > 0;
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <Tag color={isActive ? 'success' : 'default'}>{isActive ? 'Đang chạy' : 'Đã dùng hết'}</Tag>
            {record.hasManualAdjustment && (
              <Tag color="error" style={{ fontSize: '10px' }}>
                ⚠️ Có lượt cộng thủ công
              </Tag>
            )}
          </div>
        );
      },
      width: '140px',
    },
  ];

  return (
    <AdaptiveModal
      intent="data"
      className="customer-combo-history-overlay"
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '16px', fontWeight: 'bold' }}>
          <span className="inline-flex items-center gap-1.5">
            <ComboIcon className="w-4 h-4" />
            <span>Lịch sử mua Combo</span>
          </span>
          {customer && (
            <span style={{ fontSize: '13px', color: '#888', fontWeight: 'normal' }}>(Khách hàng: {customer.name})</span>
          )}
        </div>
      }
      open={open}
      onCancel={onCancel}
      zIndex={2100}
      maskClosable
      closable
      footer={[
        <Button key="close" type="primary" onClick={onCancel}>
          Đóng
        </Button>,
      ]}
      width={modalWidth}
      styles={{
        body: { padding: '12px 0 0 0' },
      }}
      modalRender={isMobile ? undefined : (modal) => renderDesktopResizableModal(modal, isMobile, handleModalDragStart)}
    >
      <Table
        dataSource={comboBalances}
        columns={comboHistoryColumns}
        rowKey="id"
        pagination={{ pageSize: 8, showSizeChanger: false }}
        size="small"
        locale={{ emptyText: 'Không có lịch sử mua combo nào.' }}
      />
    </AdaptiveModal>
  );
};
