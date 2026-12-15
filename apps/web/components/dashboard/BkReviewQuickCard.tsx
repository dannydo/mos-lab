'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from 'antd';
import type { BkReviewAdminSummaryDto } from '@mos-lab/shared';
import { ArrowRight, CheckCircle2, FileEdit, Sparkles } from 'lucide-react';
import { apiClient } from '../../lib/api-client';
import { ContentSurface, StatusTag } from '../ui';

export function BkReviewQuickCard() {
  const router = useRouter();
  const [summary, setSummary] = useState<BkReviewAdminSummaryDto | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      apiClient.bkReview
        .getAdminSummary({ isPolling: true })
        .then((res) => {
          if (active) setSummary(res);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener('bk-review-workflow-updated', load);
    return () => {
      active = false;
      window.removeEventListener('bk-review-workflow-updated', load);
    };
  }, []);

  if (!summary) return null;

  const hasDraft = summary.draftCount > 0 && summary.latestDraft;
  const hasApprovals = summary.pendingApprovalCount > 0;

  return (
    <ContentSurface elevated>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              <Sparkles className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold m-0 text-slate-900 dark:text-slate-100">
              BK Telesales Review &amp; AI Coaching
            </h3>
            {hasDraft && <StatusTag status="warning" label={`${summary.draftCount} Nháp chờ phát hành`} />}
            {hasApprovals && (
              <StatusTag status="processing" label={`${summary.pendingApprovalCount} bài chờ Sếp duyệt`} />
            )}
            {!hasDraft && !hasApprovals && summary.latestPublished && (
              <StatusTag status="success" label="Đã cập nhật" />
            )}
          </div>

          <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-0.5">
            {hasDraft && summary.latestDraft ? (
              <div>
                Nháp mới nhất: <span className="font-semibold">{summary.latestDraft.title}</span> — AI Zorin AG đang{' '}
                {summary.latestDraft.aiStatus === 'ANALYZING_WIN_AG' ? 'phân tích...' : 'sẵn sàng phát hành 1 chạm.'}
              </div>
            ) : summary.latestPublished ? (
              <div className="tabular-nums">
                Kỳ gần nhất: <span className="font-semibold">{summary.latestPublished.title}</span> •{' '}
                {summary.latestPublished.committedCount}/{summary.latestPublished.totalCount} NV đã cam kết •{' '}
                {summary.latestPublished.approvedCount} bài đã duyệt
                {summary.pendingStaffCount > 0 ? ` • ${summary.pendingStaffCount} NV chưa xong` : ''}
              </div>
            ) : (
              <div>Mở Báo Cáo BK → Review &amp; AI để chốt kỳ Review Ngày / Tuần / Tháng với AI Zorin AG.</div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDraft && summary.latestDraft && (
            <Button
              type="primary"
              icon={<FileEdit className="w-3.5 h-3.5" />}
              onClick={() => router.push(`/dashboard/bk?tab=review&snapshotId=${summary.latestDraft!.id}`)}
            >
              Mở duyệt Nháp
            </Button>
          )}
          <Button
            type={hasDraft ? 'default' : 'primary'}
            icon={hasApprovals ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
            onClick={() => router.push('/dashboard/bk?tab=review')}
          >
            {hasApprovals ? `Vào duyệt bài (${summary.pendingApprovalCount})` : 'Vào Review & AI'}
          </Button>
        </div>
      </div>
    </ContentSurface>
  );
}
