'use client';

import { useState } from 'react';
import { Button, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { BkReviewCoachingStatus, BkReviewSnapshotDto, BkReviewStaffEntryDto } from '@mos-lab/shared';
import { BellRing, Eye, MessageSquareWarning } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { DataTable, StatusTag } from '../../../../components/ui';

interface AdminOversightTabProps {
  snapshot: BkReviewSnapshotDto;
  onSelectStaffEntry: (legacyStaffId: number) => void;
  onRefreshSnapshot: () => Promise<void>;
}

const STATUS_META: Record<
  BkReviewCoachingStatus,
  { label: string; status: 'default' | 'warning' | 'processing' | 'success' }
> = {
  NOT_OPENED: { label: 'Chưa mở', status: 'default' },
  PENDING_GUESS: { label: 'Đã mở • Chưa đoán', status: 'warning' },
  COMPARING: { label: 'AI đang đối chiếu', status: 'processing' },
  UNLOCKED: { label: 'Đã mở khóa • Chưa cam kết', status: 'processing' },
  COMMITTED: { label: 'Đã hiểu & Cam kết', status: 'success' },
};

export function AdminOversightTab({ snapshot, onSelectStaffEntry, onRefreshSnapshot }: AdminOversightTabProps) {
  const [remindingId, setRemindingId] = useState<number | 'ALL' | null>(null);

  const handleRemind = async (entryId?: number) => {
    setRemindingId(entryId ?? 'ALL');
    try {
      const res = await apiClient.bkReview.remindSnapshot(snapshot.id, entryId);
      message.success(`Đã gửi nhắc nhở mOS Chat tới ${res.sentCount} nhân viên.`);
      await onRefreshSnapshot();
    } catch {
      message.error('Không thể gửi nhắc nhở qua mOS Chat');
    } finally {
      setRemindingId(null);
    }
  };

  const columns: ColumnsType<BkReviewStaffEntryDto> = [
    {
      title: 'Nhân viên',
      dataIndex: 'staffName',
      key: 'staffName',
      width: 170,
      render: (name: string, row) => (
        <div className="whitespace-nowrap">
          <div className="font-bold text-xs sm:text-sm">{name}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {row.metrics.doneActual}/{row.metrics.kpiDoneTarget} Done • {row.metrics.actualHappyCalls} Happy Call
          </div>
        </div>
      ),
    },
    {
      title: 'Trạng thái Coaching',
      dataIndex: 'coachingStatus',
      key: 'coachingStatus',
      width: 190,
      render: (st: BkReviewCoachingStatus) => {
        const meta = STATUS_META[st] || STATUS_META.NOT_OPENED;
        return <StatusTag status={meta.status} label={meta.label} />;
      },
    },
    {
      title: 'Độ khớp bài đoán',
      key: 'alignmentScore',
      width: 135,
      align: 'center',
      render: (_, row) =>
        row.aiGuessComparison ? (
          <span className="font-extrabold tabular-nums">{row.aiGuessComparison.alignmentScore}/100</span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      title: 'Giải pháp NV tự đề xuất',
      key: 'guess',
      width: 260,
      render: (_, row) =>
        row.staffGuessSolutions?.length ? (
          <div className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
            {row.staffGuessSolutions.join(' • ')}
          </div>
        ) : (
          <span className="text-xs text-slate-400">Chưa nộp bài đoán</span>
        ),
    },
    {
      title: 'Cam kết hành động',
      key: 'committed',
      width: 240,
      render: (_, row) =>
        row.committedActions?.length ? (
          <div className="text-xs text-emerald-700 dark:text-emerald-300 line-clamp-2">
            {row.committedActions.join(' • ')}
          </div>
        ) : (
          <span className="text-xs text-slate-400">Chưa xác nhận cam kết</span>
        ),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 195,
      render: (_, row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Button
            size="small"
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => onSelectStaffEntry(row.legacyStaffId)}
          >
            Xem bài
          </Button>
          {row.coachingStatus !== 'COMMITTED' && (
            <Button
              size="small"
              icon={<BellRing className="w-3.5 h-3.5" />}
              loading={remindingId === row.id}
              onClick={() => handleRemind(row.id)}
            >
              Nhắc
            </Button>
          )}
        </div>
      ),
    },
  ];

  const o = snapshot.oversightSummary;
  const pendingCount = o.total - o.committed;

  return (
    <div className="space-y-4">
      <div className="wings-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
          <StatusTag status="default" label={`Tổng: ${o.total} NV`} />
          <StatusTag status="default" label={`Chưa mở: ${o.notOpened}`} />
          <StatusTag status="warning" label={`Chưa đoán: ${o.pendingGuess}`} />
          <StatusTag status="processing" label={`Đã mở khóa: ${o.unlocked}`} />
          <StatusTag status="success" label={`Đã cam kết: ${o.committed}`} />
        </div>

        {pendingCount > 0 && (
          <Button
            type="primary"
            icon={<MessageSquareWarning className="w-4 h-4" />}
            loading={remindingId === 'ALL'}
            onClick={() => handleRemind(undefined)}
          >
            Nhắc tất cả chưa hoàn thành ({pendingCount})
          </Button>
        )}
      </div>

      <DataTable
        rowKey="id"
        size="middle"
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={columns}
        dataSource={snapshot.staffEntries}
      />
    </div>
  );
}
