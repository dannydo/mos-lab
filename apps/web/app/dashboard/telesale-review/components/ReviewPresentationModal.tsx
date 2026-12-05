'use client';

import { useEffect, useState } from 'react';
import { Button } from 'antd';
import type {
  BkReviewAiAnalysis,
  BkReviewPeriodType,
  BkReviewRankBadge,
  BkReviewStaffEntryDto,
  BkReviewStaffMetrics,
  BkReviewTeamMetrics,
} from '@mos-lab/shared';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { AdaptiveModal } from '../../../../components/ui';
import { StaffReviewCard } from './StaffReviewCard';
import { TeamReviewSlides } from './TeamReviewSlides';

interface PresentationStaffItem {
  metrics: BkReviewStaffMetrics;
  strengths: string[];
  improvements: string[];
  rankBadge?: BkReviewRankBadge;
  commitmentStreak?: number;
  snapshotEntry?: BkReviewStaffEntryDto;
}

interface ReviewPresentationModalProps {
  open: boolean;
  onClose: () => void;
  periodType: BkReviewPeriodType;
  periodStart: string;
  cutoffDate: string;
  month: string;
  title: string;
  teamMetrics: BkReviewTeamMetrics;
  teamAnalysis: BkReviewAiAnalysis | null;
  staffItems: PresentationStaffItem[];
  isAdmin: boolean;
}

export function ReviewPresentationModal({
  open,
  onClose,
  periodType,
  periodStart,
  cutoffDate,
  month,
  title,
  teamMetrics,
  teamAnalysis,
  staffItems,
  isAdmin,
}: ReviewPresentationModalProps) {
  // Slide 0 = Team (01 & 02), Slides 1..N = Individual staff
  const totalSlides = 1 + staffItems.length;
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    setSlideIdx(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setSlideIdx((prev) => Math.min(totalSlides - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setSlideIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, totalSlides]);

  const currentStaff = slideIdx > 0 ? staffItems[slideIdx - 1] : null;

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      width={1180}
      title={
        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
          <span className="font-bold">Chế độ Trình chiếu &amp; In PDF — {title}</span>
          <div className="flex items-center gap-2 wings-no-print">
            <Button
              size="small"
              icon={<ChevronLeft className="w-4 h-4" />}
              disabled={slideIdx <= 0}
              onClick={() => setSlideIdx((p) => Math.max(0, p - 1))}
            >
              Trước
            </Button>
            <span className="text-xs font-bold tabular-nums">
              {String(slideIdx + 1).padStart(2, '0')} / {String(totalSlides).padStart(2, '0')}
            </span>
            <Button
              size="small"
              icon={<ChevronRight className="w-4 h-4" />}
              disabled={slideIdx >= totalSlides - 1}
              onClick={() => setSlideIdx((p) => Math.min(totalSlides - 1, p + 1))}
            >
              Tiếp
            </Button>
            <Button
              size="small"
              type="primary"
              icon={<Printer className="w-3.5 h-3.5" />}
              onClick={() => window.print()}
            >
              In / Xuất PDF
            </Button>
          </div>
        </div>
      }
      footer={null}
    >
      <div className="space-y-4">
        {/* Slide Jump Pills */}
        <div className="flex flex-wrap gap-1.5 wings-no-print">
          <Button size="small" type={slideIdx === 0 ? 'primary' : 'default'} onClick={() => setSlideIdx(0)}>
            01–02. Toàn Team
          </Button>
          {staffItems.map((item, idx) => (
            <Button
              key={item.metrics.legacyStaffId}
              size="small"
              type={slideIdx === idx + 1 ? 'primary' : 'default'}
              onClick={() => setSlideIdx(idx + 1)}
            >
              {String(idx + 3).padStart(2, '0')}. {item.metrics.staffName}
            </Button>
          ))}
        </div>

        {slideIdx === 0 ? (
          <TeamReviewSlides
            periodType={periodType}
            periodStart={periodStart}
            cutoffDate={cutoffDate}
            month={month}
            teamMetrics={teamMetrics}
            teamAnalysis={teamAnalysis}
          />
        ) : currentStaff ? (
          <StaffReviewCard
            periodType={periodType}
            periodStart={periodStart}
            cutoffDate={cutoffDate}
            month={month}
            slideIndexLabel={`${String(slideIdx + 2).padStart(2, '0')} / ${String(totalSlides + 1).padStart(2, '0')}`}
            metrics={currentStaff.metrics}
            strengths={currentStaff.strengths}
            improvements={currentStaff.improvements}
            rankBadge={currentStaff.rankBadge}
            commitmentStreak={currentStaff.commitmentStreak}
            snapshotEntry={currentStaff.snapshotEntry}
            isAdmin={isAdmin}
          />
        ) : null}
      </div>
    </AdaptiveModal>
  );
}
