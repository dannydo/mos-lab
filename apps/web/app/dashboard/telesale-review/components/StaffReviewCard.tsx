'use client';

import { useEffect, useState } from 'react';
import { Button, Input, message } from 'antd';
import type {
  BkReviewAiSolutionItem,
  BkReviewPeriodType,
  BkReviewPublishStatus,
  BkReviewRankBadge,
  BkReviewStaffEntryDto,
  BkReviewStaffMetrics,
} from '@mos-lab/shared';
import { MessageSquareHeart, Save, Sparkles } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { StatusTag } from '../../../../components/ui';
import BkAvatar from '../../bk/components/BkAvatar';
import { RankBadgePill, StreakPill, useAnimatedCount } from './BkReviewCelebrationOverlay';
import { resolveBkIdolPortrait } from './BkReviewPortraitChip';
import { BkReviewQuestCard } from './BkReviewQuestCard';
import { BlindCoachingPanel } from './BlindCoachingPanel';
import { PrevCommitmentCheckCard } from './PrevCommitmentCheckCard';

interface StaffReviewCardProps {
  periodType: BkReviewPeriodType;
  periodStart: string;
  cutoffDate: string;
  month: string;
  slideIndexLabel?: string;
  metrics: BkReviewStaffMetrics;
  strengths: string[];
  improvements: string[];
  rankBadge?: BkReviewRankBadge;
  commitmentStreak?: number;
  liveFallbackSolutions?: BkReviewAiSolutionItem[];
  snapshotEntry?: BkReviewStaffEntryDto;
  snapshotPublishStatus?: BkReviewPublishStatus;
  isAdmin: boolean;
  onEntryUpdated?: (updated: BkReviewStaffEntryDto) => void;
  hideFooter?: boolean;
}

function formatDm(ymd: string): string {
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

function formatRange(start: string, end: string): string {
  const fmt = (s: string) => {
    const [y, m, d] = s.split('-');
    return `${d}.${m}.${y}`;
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

export function StaffReviewCard({
  periodStart,
  cutoffDate,
  month,
  slideIndexLabel = 'CÁ NHÂN',
  metrics: m,
  strengths,
  improvements,
  rankBadge,
  commitmentStreak,
  liveFallbackSolutions,
  snapshotEntry,
  snapshotPublishStatus = 'PUBLISHED',
  isAdmin,
  onEntryUpdated,
  hideFooter = false,
}: StaffReviewCardProps) {
  const [personalNote, setPersonalNote] = useState(snapshotEntry?.adminNote || '');
  const [savingPersonalNote, setSavingPersonalNote] = useState(false);

  useEffect(() => {
    setPersonalNote(snapshotEntry?.adminNote || '');
  }, [snapshotEntry?.id, snapshotEntry?.adminNote]);

  const monthNum = month.split('-')[1] || '';
  const tagLabel =
    m.staffTag === 'LEADER'
      ? `👑 LEADER • KPI ${m.kpiDoneTarget}`
      : m.staffTag === 'NEW_HIRE'
        ? `🌱 MỚI NHẬN VIỆC${m.onboardingDate ? ` • ${formatDm(m.onboardingDate)}` : ''}`
        : '✨ IDOL ACTIVE';

  const effectiveRank = snapshotEntry?.rankBadge || rankBadge;
  const effectiveStreak = snapshotEntry?.commitmentStreak ?? commitmentStreak ?? 0;
  const portraitSrc = resolveBkIdolPortrait(m.legacyStaffId, m.avatarUrl);
  const animatedDone = useAnimatedCount(m.doneActual, 500);
  const animatedIncoming = useAnimatedCount(m.incomingCount, 550);
  const animatedBooksNeeded = useAnimatedCount(m.bookingsNeeded, 600);
  const kpiProgressPct = m.kpiDoneTarget > 0 ? Math.min(100, Math.round((m.projectedDone / m.kpiDoneTarget) * 100)) : 0;

  return (
    <section className="wings-review-slide">
      {/* Idol Hero Header */}
      <div className="wings-slide-header flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <span className={effectiveRank === 'S+' ? 'bk-avatar-ring bk-avatar-ring-top1' : 'bk-avatar-ring'}>
            <BkAvatar name={m.staffName} src={portraitSrc} size={54} />
          </span>
          <div>
            <div className="wings-slide-kicker flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>BK IDOL PROFILE • KẾT QUẢ &amp; QUEST HÀNH ĐỘNG</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white m-0">{m.staffName}</h2>
              {effectiveRank && <RankBadgePill rank={effectiveRank} />}
            </div>
          </div>
        </div>
        <div className="text-right space-y-1">
          <div className="wings-slide-meta">
            {formatRange(periodStart, cutoffDate)} • CHỐT {formatDm(cutoffDate)}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span className="wings-slide-tag">{tagLabel}</span>
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StreakPill streak={effectiveStreak} />
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusTag
              status={
                m.statusBadges.calls === 'GOOD' ? 'success' : m.statusBadges.calls === 'WARNING' ? 'warning' : 'error'
              }
              label={`Call ${m.callCompliancePct}%`}
            />
            <StatusTag
              status={
                m.statusBadges.conversion === 'GOOD'
                  ? 'success'
                  : m.statusBadges.conversion === 'WARNING'
                    ? 'warning'
                    : 'error'
              }
              label={`${m.bookingPer100Pickup} BK/100 Pickup`}
            />
            <StatusTag
              status={
                m.statusBadges.happyCall === 'GOOD'
                  ? 'success'
                  : m.statusBadges.happyCall === 'WARNING'
                    ? 'warning'
                    : 'error'
              }
              label={`Happy Call ${m.happyCallCompliancePct}%`}
            />
          </div>
        </div>

        {/* 4 Top KPI Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bk-kpi-tile p-4">
            <div className="wings-card-label">🏆 KPI THÁNG</div>
            <div className="text-2xl sm:text-3xl font-black tabular-nums wings-num-gold mt-1">
              {m.kpiDoneTarget.toLocaleString('vi-VN')} Done
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Mục tiêu cá nhân</div>
          </div>

          <div className="bk-kpi-tile p-4">
            <div className="wings-card-label">✅ ĐÃ DONE</div>
            <div className="text-2xl sm:text-3xl font-black tabular-nums wings-num-green mt-1">
              {animatedDone.toLocaleString('vi-VN')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">{m.donePct}% KPI</div>
          </div>

          <div className="bk-kpi-tile p-4">
            <div className="wings-card-label">⏳ INCOMING</div>
            <div className="text-2xl sm:text-3xl font-black tabular-nums wings-num-ink mt-1">
              {animatedIncoming.toLocaleString('vi-VN')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Lịch chưa đến; dự kiến {100 - m.missedRatePct}%
            </div>
          </div>

          <div className="bk-kpi-tile p-4">
            <div className="wings-card-label">🎯 CÒN PHẢI BOOK</div>
            <div className="text-2xl sm:text-3xl font-black tabular-nums wings-num-red mt-1">
              {animatedBooksNeeded.toLocaleString('vi-VN')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Lịch bổ sung đến cuối T{monthNum}</div>
          </div>
        </div>

        {/* Personal KPI Progress Strip */}
        <div className="bk-kpi-tile p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold tabular-nums">
            <span className="wings-num-ink">TIẾN ĐỘ DỰ PHÓNG KPI CÁ NHÂN</span>
            <span className="wings-num-gold">
              Dự phóng {m.projectedDone}/{m.kpiDoneTarget} Done ({kpiProgressPct}%)
            </span>
          </div>
          <progress className="bk-stage-progress" value={kpiProgressPct} max={100} />
        </div>

        {/* 4 Daily Pace Targets */}
        <div className="bk-kpi-tile p-4 space-y-3">
          <div className="text-xs font-black uppercase tracking-wide wings-num-ink">⚡ MỖI NGÀY CÒN LẠI CẦN ĐẠT</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <div className="wings-card-label">01 / CALL TỐI THIỂU</div>
              <div className="text-xl font-black wings-num-green tabular-nums mt-1">
                {m.dailyCallTarget} cuộc / ngày công
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Đã đạt {m.callCompliancePct}% định mức ({m.actualCalls} Call • {m.actualPickups} Pickup)
              </div>
            </div>

            <div>
              <div className="wings-card-label">02 / BOOKING TẠO MỚI</div>
              <div
                className={`text-xl font-black tabular-nums mt-1 ${
                  m.bookingPerDayActual >= m.dailyBookingNeededWorkday ? 'wings-num-green' : 'wings-num-red'
                }`}
              >
                {m.dailyBookingNeededWorkday.toFixed(2)} lịch / ngày công
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Hiện tại: {m.bookingPerDayActual.toFixed(2)} lịch/ngày • Cần +{m.bookingsNeeded} lịch
              </div>
            </div>

            <div>
              <div className="wings-card-label">03 / DONE PHẢI ĐẠT</div>
              <div className="text-xl font-black wings-num-gold tabular-nums mt-1">
                {m.dailyDoneNeededWorkday.toFixed(2)} Done / ngày công
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Còn {Math.max(0, m.kpiDoneTarget - m.doneActual)} Done / {m.workDaysRemaining} ngày công
              </div>
            </div>

            <div>
              <div className="wings-card-label">04 / HAPPY CALL TỐI THIỂU</div>
              <div
                className={`text-xl font-black tabular-nums mt-1 ${
                  m.happyCallCompliancePct >= 100 ? 'wings-num-green' : 'wings-num-gold'
                }`}
              >
                {m.dailyHappyCallTarget} cuộc / ngày công
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Đã đạt {m.actualHappyCalls}/{m.requiredHappyCallsSoFar} ({m.happyCallRateOfPickupPct}%/Pickup)
              </div>
            </div>
          </div>
        </div>

        {/* Strengths & Improvements */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="wings-strength-box p-4 space-y-1.5">
            <div className="text-xs font-black uppercase tracking-wide wings-num-green">✨ ĐIỂM MẠNH ✓</div>
            <ul className="list-disc pl-4 m-0 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
              {strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>

          <div className="wings-improve-box p-4 space-y-1.5">
            <div className="text-xs font-black uppercase tracking-wide wings-num-red">🔥 ĐIỂM CẦN BỨT PHÁ !</div>
            <ul className="list-disc pl-4 m-0 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
              {improvements.map((imp, i) => (
                <li key={i}>{imp}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* Previous Period Commitment Check */}
        {snapshotEntry?.prevCommitmentCheck && onEntryUpdated && (
          <PrevCommitmentCheckCard
            entryId={snapshotEntry.id}
            check={snapshotEntry.prevCommitmentCheck}
            isAdmin={isAdmin}
            onUpdated={onEntryUpdated}
          />
        )}

        {/* Boss Personal Note (Draft edit or Published banner) */}
        {snapshotEntry && (snapshotEntry.adminNote || (isAdmin && snapshotPublishStatus === 'DRAFT')) && (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 dark:border-amber-700/50 dark:bg-amber-950/25 p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-200">
              <MessageSquareHeart className="w-4 h-4" />
              <span>💬 LỜI NHẮN RIÊNG CỦA SẾP DÀNH CHO {m.staffName.toUpperCase()}</span>
            </div>
            {isAdmin && snapshotPublishStatus === 'DRAFT' ? (
              <div className="flex flex-wrap gap-2">
                <Input
                  size="small"
                  className="flex-1 min-w-[240px]"
                  value={personalNote}
                  onChange={(e) => setPersonalNote(e.target.value)}
                  placeholder="Nhắn riêng cho nhân viên này trước khi phát hành..."
                />
                <Button
                  size="small"
                  icon={<Save className="w-3.5 h-3.5" />}
                  loading={savingPersonalNote}
                  onClick={async () => {
                    setSavingPersonalNote(true);
                    try {
                      await apiClient.bkReview.updateDraftNotes(snapshotEntry.snapshotId, {
                        staffNotes: { [String(m.legacyStaffId)]: personalNote },
                      });
                      onEntryUpdated?.({ ...snapshotEntry, adminNote: personalNote.trim() || null });
                      message.success('Đã lưu ghi chú riêng của Sếp.');
                    } catch {
                      message.error('Không thể lưu ghi chú riêng');
                    } finally {
                      setSavingPersonalNote(false);
                    }
                  }}
                >
                  Lưu ghi chú
                </Button>
              </div>
            ) : (
              <div className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{snapshotEntry.adminNote}</div>
            )}
          </div>
        )}

        {/* Closed-Loop Admin Review Result Banner */}
        {snapshotEntry && snapshotEntry.adminReviewStatus === 'APPROVED' && (
          <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/50 bg-emerald-50/75 dark:bg-emerald-950/30 px-4 py-3 text-xs space-y-1">
            <div className="font-black text-emerald-800 dark:text-emerald-200">
              ✅ Sếp {snapshotEntry.adminReviewedByName || 'Admin'} đã duyệt &amp; khen:{' '}
              {snapshotEntry.adminCheerSticker || '🔥 Xuất sắc'}
            </div>
            {snapshotEntry.adminFeedback && (
              <div className="text-slate-700 dark:text-slate-200">&ldquo;{snapshotEntry.adminFeedback}&rdquo;</div>
            )}
          </div>
        )}

        {snapshotEntry && snapshotEntry.adminReviewStatus === 'REVISION_REQUESTED' && (
          <div className="rounded-xl border border-amber-400 dark:border-amber-600/60 bg-amber-50/85 dark:bg-amber-950/35 px-4 py-3 text-xs space-y-1">
            <div className="font-black text-amber-900 dark:text-amber-200">
              🔁 Sếp {snapshotEntry.adminReviewedByName || 'Admin'} yêu cầu bổ sung cam kết:
            </div>
            <div className="text-slate-800 dark:text-slate-100 font-medium">
              &ldquo;{snapshotEntry.adminFeedback}&rdquo;
            </div>
          </div>
        )}

        {/* Snapshot Blind Coaching OR Live Preview Quest Cards */}
        {snapshotEntry && onEntryUpdated ? (
          <BlindCoachingPanel entry={snapshotEntry} isAdmin={isAdmin} onEntryUpdated={onEntryUpdated} />
        ) : liveFallbackSolutions && liveFallbackSolutions.length > 0 ? (
          <div className="space-y-3">
            <div className="text-xs font-black uppercase tracking-wide wings-num-ink">
              🎯 3 QUEST GỢI Ý TỪ SỐ LIỆU LIVE (Chốt kỳ Review để mở Rương Bí Kíp AI Zorin AG)
            </div>
            <div className="space-y-3">
              {liveFallbackSolutions.map((sol) => (
                <BkReviewQuestCard key={sol.rank} item={sol} animateReveal={false} />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {!hideFooter && (
        <div className="wings-slide-footer px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums font-semibold">
          <span>
            CHUẨN REVIEW: CALL ≥ {m.dailyCallTarget}/ngày công • HAPPY CALL ≥ {m.dailyHappyCallTarget}/ngày công •
            MISSED {m.missedRatePct}% • KẾ HOẠCH {m.plannedWorkDays} NGÀY CÔNG
          </span>
          <span className="font-black">{slideIndexLabel}</span>
        </div>
      )}
    </section>
  );
}
