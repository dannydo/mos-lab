'use client';

import { useMemo, useState } from 'react';
import { Button, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type {
  BkReviewAdminReviewStatus,
  BkReviewCoachingStatus,
  BkReviewSnapshotDto,
  BkReviewStaffEntryDto,
  BkReviewViewerRoleTier,
} from '@mos-lab/shared';
import { Award, BellRing, Eye, MessageSquareWarning, RotateCcw } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { DataTable, StatusTag } from '../../../../components/ui';
import { AdminReviewActionModal } from './AdminReviewActionModal';

interface AdminOversightTabProps {
  snapshot: BkReviewSnapshotDto;
  viewerRoleTier?: BkReviewViewerRoleTier;
  onSelectStaffEntry: (legacyStaffId: number) => void;
  onEntryUpdated: (updated: BkReviewStaffEntryDto) => void;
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
  COMMITTED: { label: 'Đã cam kết', status: 'success' },
};

const ADMIN_REVIEW_META: Record<
  BkReviewAdminReviewStatus,
  { label: string; status: 'default' | 'warning' | 'success' }
> = {
  PENDING: { label: 'Chờ Sếp duyệt', status: 'warning' },
  APPROVED: { label: 'Đã duyệt', status: 'success' },
  REVISION_REQUESTED: { label: 'Cần làm lại', status: 'default' },
};

type FilterKey = 'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REVISION_REQUESTED' | 'NOT_COMMITTED';

export function AdminOversightTab({
  snapshot,
  viewerRoleTier = 'ADMIN',
  onSelectStaffEntry,
  onEntryUpdated,
  onRefreshSnapshot,
}: AdminOversightTabProps) {
  const [remindingId, setRemindingId] = useState<number | 'ALL' | null>(null);
  const [filterKey, setFilterKey] = useState<FilterKey>('ALL');
  const [reviewModal, setReviewModal] = useState<{
    entry: BkReviewStaffEntryDto | null;
    mode: 'APPROVE' | 'REQUEST_REVISION';
  }>({ entry: null, mode: 'APPROVE' });

  const isAdmin = viewerRoleTier === 'ADMIN';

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

  const filteredEntries = useMemo(() => {
    return snapshot.staffEntries.filter((row) => {
      if (filterKey === 'PENDING_APPROVAL') {
        return row.coachingStatus === 'COMMITTED' && row.adminReviewStatus === 'PENDING';
      }
      if (filterKey === 'APPROVED') return row.adminReviewStatus === 'APPROVED';
      if (filterKey === 'REVISION_REQUESTED') return row.adminReviewStatus === 'REVISION_REQUESTED';
      if (filterKey === 'NOT_COMMITTED') return row.coachingStatus !== 'COMMITTED';
      return true;
    });
  }, [snapshot.staffEntries, filterKey]);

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
      title: 'Tiến độ Coaching',
      dataIndex: 'coachingStatus',
      key: 'coachingStatus',
      width: 175,
      render: (st: BkReviewCoachingStatus) => {
        const meta = STATUS_META[st] || STATUS_META.NOT_OPENED;
        return <StatusTag status={meta.status} label={meta.label} />;
      },
    },
    {
      title: 'Duyệt Closed-Loop',
      key: 'adminReviewStatus',
      width: 170,
      render: (_, row) => {
        if (row.coachingStatus !== 'COMMITTED' && row.adminReviewStatus === 'PENDING') {
          return <span className="text-xs text-slate-400">Đợi NV cam kết</span>;
        }
        const meta = ADMIN_REVIEW_META[row.adminReviewStatus || 'PENDING'];
        return (
          <div className="space-y-0.5">
            <StatusTag status={meta.status} label={meta.label} />
            {row.adminCheerSticker && (
              <div>
                <StatusTag status="warning" label={row.adminCheerSticker} />
              </div>
            )}
          </div>
        );
      },
    },
    ...(isAdmin
      ? ([
          {
            title: 'Khớp AI',
            key: 'alignmentScore',
            width: 90,
            align: 'center' as const,
            render: (_: unknown, row: BkReviewStaffEntryDto) =>
              row.aiGuessComparison ? (
                <span className="font-extrabold tabular-nums">{row.aiGuessComparison.alignmentScore}/100</span>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              ),
          },
          {
            title: 'Cam kết hành động',
            key: 'committed',
            width: 240,
            render: (_: unknown, row: BkReviewStaffEntryDto) =>
              row.committedActions?.length ? (
                <div className="text-xs text-emerald-700 dark:text-emerald-300 line-clamp-2">
                  {row.committedActions.join(' • ')}
                </div>
              ) : (
                <span className="text-xs text-slate-400">Chưa xác nhận cam kết</span>
              ),
          },
        ] as ColumnsType<BkReviewStaffEntryDto>)
      : []),
    {
      title: 'Thao tác',
      key: 'actions',
      width: isAdmin ? 290 : 120,
      render: (_, row) => (
        <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
          {isAdmin && (
            <Button
              size="small"
              icon={<Eye className="w-3.5 h-3.5" />}
              onClick={() => onSelectStaffEntry(row.legacyStaffId)}
            >
              Xem bài
            </Button>
          )}
          {isAdmin && row.coachingStatus === 'COMMITTED' && (
            <>
              <Button
                size="small"
                type="primary"
                icon={<Award className="w-3.5 h-3.5" />}
                onClick={() => setReviewModal({ entry: row, mode: 'APPROVE' })}
              >
                {row.adminReviewStatus === 'APPROVED' ? 'Khen thêm' : 'Duyệt & Khen'}
              </Button>
              <Button
                size="small"
                icon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={() => setReviewModal({ entry: row, mode: 'REQUEST_REVISION' })}
              >
                Làm lại
              </Button>
            </>
          )}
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

  const filterPills: Array<{ key: FilterKey; label: string }> = [
    { key: 'ALL', label: `Tất cả (${o.total})` },
    { key: 'PENDING_APPROVAL', label: `Chờ Sếp duyệt (${o.pendingApproval})` },
    { key: 'APPROVED', label: `Đã duyệt (${o.approved})` },
    { key: 'REVISION_REQUESTED', label: `Cần làm lại (${o.revisionRequested})` },
    { key: 'NOT_COMMITTED', label: `Chưa xong (${pendingCount})` },
  ];

  return (
    <div className="space-y-4">
      <div className="wings-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((pill) => (
            <Button
              key={pill.key}
              size="small"
              type={filterKey === pill.key ? 'primary' : 'default'}
              onClick={() => setFilterKey(pill.key)}
            >
              {pill.label}
            </Button>
          ))}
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
        dataSource={filteredEntries}
      />

      <AdminReviewActionModal
        open={Boolean(reviewModal.entry)}
        entry={reviewModal.entry}
        mode={reviewModal.mode}
        onClose={() => setReviewModal((prev) => ({ ...prev, entry: null }))}
        onUpdated={onEntryUpdated}
      />
    </div>
  );
}
