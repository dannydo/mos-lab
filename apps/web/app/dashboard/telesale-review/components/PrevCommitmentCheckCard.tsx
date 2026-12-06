'use client';

import { useState } from 'react';
import { Button, message } from 'antd';
import type { BkReviewPrevCommitmentCheck, BkReviewPrevCommitmentResult, BkReviewStaffEntryDto } from '@mos-lab/shared';
import { CheckCircle2, ClipboardCheck, MinusCircle, XCircle } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { StatusTag } from '../../../../components/ui';

interface PrevCommitmentCheckCardProps {
  entryId: number;
  check: BkReviewPrevCommitmentCheck;
  isAdmin: boolean;
  onUpdated: (updated: BkReviewStaffEntryDto) => void;
}

const RESULT_META: Record<BkReviewPrevCommitmentResult, { label: string; status: 'success' | 'warning' | 'error' }> = {
  ACHIEVED: { label: 'Đạt', status: 'success' },
  PARTIAL: { label: 'Làm 1 phần', status: 'warning' },
  MISSED: { label: 'Chưa đạt', status: 'error' },
};

export function PrevCommitmentCheckCard({ entryId, check, isAdmin, onUpdated }: PrevCommitmentCheckCardProps) {
  const [savingIdx, setSavingIdx] = useState<number | null>(null);

  const handleToggleStatus = async (idx: number, nextStatus: BkReviewPrevCommitmentResult) => {
    const nextItems = check.items.map((item, i) =>
      i === idx ? { ...item, status: item.status === nextStatus ? null : nextStatus } : item
    );
    setSavingIdx(idx);
    try {
      const res = await apiClient.bkReview.updatePrevCommitmentCheck(entryId, nextItems);
      onUpdated(res.entry);
      message.success('Đã cập nhật đối chiếu cam kết kỳ trước.');
    } catch {
      message.error('Không thể lưu đối chiếu cam kết kỳ trước');
    } finally {
      setSavingIdx(null);
    }
  };

  return (
    <div className="rounded-xl border border-indigo-200 dark:border-indigo-700/50 bg-indigo-50/50 dark:bg-indigo-950/25 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
          <ClipboardCheck className="w-4 h-4" />
          <span>ĐỐI CHIẾU CAM KẾT KỲ TRƯỚC ({check.previousSnapshotTitle})</span>
        </div>
        {check.checkedByName && (
          <span className="text-xs text-slate-500 dark:text-slate-400">Đã tick bởi {check.checkedByName}</span>
        )}
      </div>

      <div className="space-y-2">
        {check.items.map((item, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/70 dark:border-indigo-800/40 bg-white/80 dark:bg-slate-900/50 px-3 py-2 text-xs"
          >
            <div className="font-medium text-slate-800 dark:text-slate-100 flex-1 min-w-[200px]">
              {idx + 1}. {item.action}
            </div>

            {isAdmin ? (
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  size="small"
                  type={item.status === 'ACHIEVED' ? 'primary' : 'default'}
                  icon={<CheckCircle2 className="w-3 h-3" />}
                  loading={savingIdx === idx}
                  onClick={() => handleToggleStatus(idx, 'ACHIEVED')}
                >
                  Đạt
                </Button>
                <Button
                  size="small"
                  type={item.status === 'PARTIAL' ? 'primary' : 'default'}
                  icon={<MinusCircle className="w-3 h-3" />}
                  loading={savingIdx === idx}
                  onClick={() => handleToggleStatus(idx, 'PARTIAL')}
                >
                  1 phần
                </Button>
                <Button
                  size="small"
                  danger={item.status === 'MISSED'}
                  type={item.status === 'MISSED' ? 'primary' : 'default'}
                  icon={<XCircle className="w-3 h-3" />}
                  loading={savingIdx === idx}
                  onClick={() => handleToggleStatus(idx, 'MISSED')}
                >
                  Chưa đạt
                </Button>
              </div>
            ) : item.status ? (
              <StatusTag status={RESULT_META[item.status].status} label={RESULT_META[item.status].label} />
            ) : (
              <StatusTag status="default" label="Chờ Sếp đối chiếu" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
