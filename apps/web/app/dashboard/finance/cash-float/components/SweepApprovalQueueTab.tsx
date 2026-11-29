'use client';

import React, { useState } from 'react';
import { Button, Select, Space, Input, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { StaffCashSweepRequestDto } from '@mos-lab/shared';
import { CheckCircle2, Download, Eye, Sparkles, XCircle } from 'lucide-react';
import { apiClient } from '../../../../../lib/api-client';
import { AdaptiveModal, AppIcon, DataTable, StatusTag, type StatusType } from '../../../../../components/ui';
import { ProofImagePreviewModal } from '../../../../../components/cash-float/ProofImagePreviewModal';

interface SweepApprovalQueueTabProps {
  sweeps: StaffCashSweepRequestDto[];
  loading: boolean;
  statusFilter: string;
  onStatusFilterChange: (status: string) => void;
  onRefresh: () => void;
}

const STATUS_BADGE_MAP: Record<string, { status: StatusType; label: string }> = {
  PENDING: { status: 'default', label: 'Chờ nộp' },
  AI_VERIFIED: { status: 'success', label: 'AI khớp 100%' },
  NEEDS_REVIEW: { status: 'warning', label: 'Cần đối soát' },
  APPROVED: { status: 'processing', label: 'Đã duyệt' },
  AUTO_MATCHED: { status: 'cyan', label: 'Webhook tự khớp' },
  REJECTED: { status: 'error', label: 'Từ chối' },
  OVERDUE: { status: 'orange', label: 'Quá hạn' },
  CANCELLED: { status: 'default', label: 'Đã hủy' },
};

export function SweepApprovalQueueTab({
  sweeps,
  loading,
  statusFilter,
  onStatusFilterChange,
  onRefresh,
}: SweepApprovalQueueTabProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMonth, setExportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [previewProof, setPreviewProof] = useState<{ title: string; url: string } | null>(null);
  const [rejectModal, setRejectModal] = useState<StaffCashSweepRequestDto | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const aiVerifiedCount = sweeps.filter((s) => s.status === 'AI_VERIFIED').length;

  const handleApprove = async (sweep: StaffCashSweepRequestDto) => {
    setBusyId(sweep.id);
    try {
      await apiClient.cashFloat.approveSweep(sweep.id);
      message.success(`Đã duyệt lệnh ${sweep.referenceCode} và gạch nợ ví quỹ.`);
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể duyệt lệnh nộp quỹ.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBatchApprove = async () => {
    setBatchBusy(true);
    try {
      const res = await apiClient.cashFloat.batchApproveSweeps();
      message.success(`Đã duyệt hàng loạt ${res.approvedCount} lệnh AI khớp 100%.`);
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể duyệt hàng loạt.');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleReject = async () => {
    if (!rejectModal || !rejectReason.trim()) {
      message.warning('Vui lòng nhập lý do từ chối.');
      return;
    }
    setBusyId(rejectModal.id);
    try {
      await apiClient.cashFloat.rejectSweep(rejectModal.id, rejectReason.trim());
      message.success(`Đã từ chối lệnh ${rejectModal.referenceCode} và nhắn nhắc nhân sự.`);
      setRejectModal(null);
      setRejectReason('');
      onRefresh();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Không thể từ chối lệnh.');
    } finally {
      setBusyId(null);
    }
  };

  const columns: ColumnsType<StaffCashSweepRequestDto> = [
    {
      title: 'Nhân sự / Mã lệnh',
      key: 'staff',
      render: (_, r) => (
        <div>
          <div className="font-semibold">{r.staffName}</div>
          <div className="text-xs opacity-70 tabular-nums">{r.referenceCode}</div>
        </div>
      ),
    },
    {
      title: 'Số tiền nộp',
      dataIndex: 'requiredAmount',
      key: 'requiredAmount',
      align: 'right',
      render: (val: number) => <span className="font-bold tabular-nums">{val.toLocaleString('vi-VN')}đ</span>,
    },
    {
      title: 'Chứng từ CK',
      key: 'proof',
      render: (_, r) =>
        r.proofImageUrl ? (
          <Button
            size="small"
            icon={<AppIcon icon={Eye} size="sm" />}
            onClick={() => setPreviewProof({ title: `Biên lai ${r.referenceCode}`, url: r.proofImageUrl! })}
          >
            Xem bill
          </Button>
        ) : (
          <span className="text-xs opacity-60">Chưa có ảnh</span>
        ),
    },
    {
      title: 'AI Gemini OCR',
      key: 'ai',
      render: (_, r) => {
        if (!r.aiVerification) return <span className="text-xs opacity-60">—</span>;
        const c = r.aiVerification.checks;
        return (
          <div className="text-xs space-y-0.5 tabular-nums">
            <div>
              STK: <strong>{c.accountMatched ? '✓' : '✕'}</strong> · Tiền:{' '}
              <strong>{c.amountMatched ? '✓' : '✕'}</strong>
            </div>
            <div>
              Nội dung: <strong>{c.referenceMatched ? '✓' : '✕'}</strong> · Mã GD:{' '}
              <strong>{r.aiVerification.transactionRef || '—'}</strong>
            </div>
          </div>
        );
      },
    },
    {
      title: 'Hạn nộp',
      dataIndex: 'dueAt',
      key: 'dueAt',
      render: (val: string) => (
        <span className="text-xs tabular-nums">
          {new Date(val).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        </span>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        const meta = STATUS_BADGE_MAP[status] || { status: 'default' as StatusType, label: status };
        return <StatusTag status={meta.status} label={meta.label} />;
      },
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_, r) => {
        const canAct = !['APPROVED', 'AUTO_MATCHED', 'CANCELLED'].includes(r.status);
        if (!canAct) return <span className="text-xs opacity-60">Đã hoàn tất</span>;
        return (
          <Space size="small">
            <Button
              type="primary"
              size="small"
              icon={<AppIcon icon={CheckCircle2} size="sm" />}
              loading={busyId === r.id}
              onClick={() => void handleApprove(r)}
            >
              Duyệt
            </Button>
            <Button
              danger
              size="small"
              icon={<AppIcon icon={XCircle} size="sm" />}
              disabled={busyId === r.id}
              onClick={() => {
                setRejectModal(r);
                setRejectReason('');
              }}
            >
              Từ chối
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Space>
          <span className="text-xs font-medium opacity-75">Lọc trạng thái:</span>
          <Select
            value={statusFilter}
            onChange={onStatusFilterChange}
            className="w-52"
            options={[
              { value: 'ALL', label: 'Tất cả lệnh' },
              { value: 'AI_VERIFIED', label: 'AI khớp 100% (Chờ duyệt)' },
              { value: 'NEEDS_REVIEW', label: 'Cần đối soát tay' },
              { value: 'PENDING', label: 'Chờ nhân sự chuyển' },
              { value: 'OVERDUE', label: 'Quá hạn 21:00' },
              { value: 'APPROVED', label: 'Đã duyệt' },
              { value: 'AUTO_MATCHED', label: 'Webhook tự khớp' },
            ]}
          />
        </Space>

        <Space wrap>
          <Input
            type="month"
            value={exportMonth}
            onChange={(e) => setExportMonth(e.target.value)}
            className="w-40"
            aria-label="Chọn tháng xuất CSV đối soát"
          />
          <Button
            icon={<AppIcon icon={Download} size="sm" />}
            loading={exportBusy}
            onClick={() => {
              setExportBusy(true);
              void apiClient.cashFloat
                .downloadAdminSweepsCsv(exportMonth)
                .catch(() => message.error('Không thể xuất CSV đối soát tháng.'))
                .finally(() => setExportBusy(false));
            }}
          >
            Xuất CSV đối soát tháng
          </Button>
          <Button
            type="primary"
            icon={<AppIcon icon={Sparkles} size="sm" />}
            disabled={aiVerifiedCount === 0}
            loading={batchBusy}
            onClick={() => void handleBatchApprove()}
          >
            Duyệt tất cả AI khớp 100% ({aiVerifiedCount})
          </Button>
        </Space>
      </div>

      <DataTable<StaffCashSweepRequestDto>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={sweeps}
        pagination={{ pageSize: 15 }}
        scroll={{ x: 960 }}
      />

      <AdaptiveModal
        title={rejectModal ? `Từ chối chứng từ ${rejectModal.referenceCode}` : 'Từ chối chứng từ'}
        open={Boolean(rejectModal)}
        onCancel={() => setRejectModal(null)}
        onOk={() => void handleReject()}
        okText="Xác nhận từ chối"
        okButtonProps={{ danger: true, loading: busyId !== null }}
      >
        <div className="space-y-2">
          <p className="text-xs opacity-75">
            Hệ thống sẽ nhắn tự động qua mOS Chat để nhân sự chụp lại biên lai hợp lệ.
          </p>
          <Input.TextArea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Ví dụ: Ảnh bị cắt mất mã giao dịch FT hoặc sai số tiền cần nộp..."
          />
        </div>
      </AdaptiveModal>
      <ProofImagePreviewModal
        open={Boolean(previewProof)}
        title={previewProof?.title}
        proofUrl={previewProof?.url || null}
        onClose={() => setPreviewProof(null)}
      />
    </div>
  );
}
