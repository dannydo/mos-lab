'use client';

import React from 'react';
import { Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { StatePanel } from '../../ui/StatePanel';
import { DataTable } from '../../ui/DataTable';
import { EyeOutlined, UserOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { QaDailyAudit } from '@mos-lab/shared';
import { AuditRate, renderAuditStatusTag } from '../types/qa-shop.types';

interface QaAuditsTabProps {
  audits: QaDailyAudit[];
  loading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number, pageSize?: number) => void;
  onSelectAudit: (audit: QaDailyAudit) => void;
  onOpenReviewModal: () => void;
}

export const QaAuditsTab: React.FC<QaAuditsTabProps> = ({
  audits,
  loading,
  loadFailed,
  onRetry,
  page,
  pageSize,
  onPageChange,
  onSelectAudit,
  onOpenReviewModal,
}) => {
  if (loadFailed) {
    return (
      <StatePanel
        kind="error"
        title="Không thể tải biên bản"
        extra={
          <Button loading={loading} onClick={onRetry}>
            Thử lại
          </Button>
        }
      />
    );
  }
  const review = (record: QaDailyAudit) => {
    onSelectAudit(record);
    onOpenReviewModal();
  };
  const auditLabel = (record: QaDailyAudit) => record.id || `AUD-${record.auditDate}`;
  const columns: ColumnsType<QaDailyAudit> = [
    {
      title: 'Mã Biên Bản',
      dataIndex: 'id',
      key: 'id',
      width: 180,
      render: (_: string, record: QaDailyAudit) => (
        <div>
          <button
            type="button"
            className="font-medium text-mos-accent-text hover:underline"
            onClick={() => review(record)}
          >
            {auditLabel(record)}
          </button>
          <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {dayjs(record.auditDate).format('DD/MM/YYYY')}
          </div>
        </div>
      ),
    },
    {
      title: 'Chi Nhánh',
      dataIndex: 'branchName',
      key: 'branchName',
      width: 160,
      render: (text: string, record: QaDailyAudit) => (
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{text || record.branchCode}</span>
      ),
    },
    {
      title: 'Nhân Sự QA/QC',
      dataIndex: 'auditorName',
      key: 'auditorName',
      width: 160,
      render: (text: string) => (
        <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1">
          <UserOutlined className="text-purple-400" />
          {text || '—'}
        </span>
      ),
    },
    {
      title: 'Điểm Đánh Giá',
      dataIndex: 'complianceRate',
      key: 'complianceRate',
      width: 138,
      render: (_, record) => <AuditRate record={record} />,
    },
    {
      title: 'Kết Luận QA',
      dataIndex: 'status',
      key: 'status',
      width: 168,
      render: (status: string, record: QaDailyAudit) => renderAuditStatusTag(status, record),
    },
    {
      title: 'Thao Tác',
      key: 'actions',
      width: 95,
      render: (_: unknown, record: QaDailyAudit) => (
        <Button
          type="text"
          icon={<EyeOutlined className="text-slate-400 hover:text-purple-500" />}
          size="small"
          onClick={() => review(record)}
          aria-label="Xem chi tiết biên bản"
          className="focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none"
        />
      ),
    },
  ];

  return (
    <DataTable<QaDailyAudit>
      dataSource={audits}
      columns={columns}
      rowKey="id"
      loading={loading}
      scroll={{ x: 901 }}
      mobileEmptyDescription="Chưa có biên bản"
      mobileRenderer={(record) => (
        <button
          type="button"
          className="grid w-full gap-2 text-left text-sm wrap-anywhere"
          onClick={() => review(record)}
        >
          <span className="font-semibold text-mos-accent-text">
            {auditLabel(record)} · {record.branchName || record.branchCode}
          </span>
          <span className="tabular-nums text-[var(--mos-text-muted)]">
            {dayjs(record.auditDate).format('DD/MM/YYYY')} · {record.auditorName || '—'}
          </span>
          <span className="flex flex-wrap items-center justify-between gap-2">
            <AuditRate record={record} />
            {renderAuditStatusTag(record.status, record)}
          </span>
        </button>
      )}
      pagination={{
        current: page,
        pageSize: pageSize,
        showSizeChanger: true,
        pageSizeOptions: ['10', '20', '50', '100'],
        showTotal: (total, range) => (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Hiển thị {range[0]}-{range[1]} / tổng {total} biên bản
          </span>
        ),
        onChange: (p, s) => {
          onPageChange(p, s);
        },
      }}
    />
  );
};
