'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CloudRain,
  ExternalLink,
  Link2,
  ShieldOff,
  Star,
  Sun,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { FmMapsOverviewResponse, FmMapsReviewRecord } from '@mos-lab/shared';
import { AppleSurface } from '../fm-simulator/ApplePrimitives';
import { formatK } from '../fm-simulator/fm-simulator.engine';

type QueueTab = 'five_star' | 'organic' | 'dark_cloud';

interface FmMapsReviewQueuesProps {
  readonly overview: FmMapsOverviewResponse;
  readonly onMatchOrganic: (review: FmMapsReviewRecord) => void;
  readonly onSubmitResolution: (review: FmMapsReviewRecord) => void;
  readonly onVerify: (
    review: FmMapsReviewRecord,
    target: 'REVIEW_CLAIM' | 'DARK_CLOUD_RESOLUTION',
    decision: 'APPROVE' | 'REJECT'
  ) => void;
  readonly onRedeemRainbow: (review: FmMapsReviewRecord) => void;
  readonly onSpamExempt: (review: FmMapsReviewRecord) => void;
}

function formatAttributionLabel(reason: FmMapsReviewRecord['attributionReason']): string {
  switch (reason) {
    case 'FM_CONSULTATION':
      return 'FM trực tiếp tư vấn';
    case 'CV_GROUP_OWNER':
      return 'Nhóm CV phụ trách';
    case 'ROOT_CAUSE_CONSULT':
      return 'Lỗi tư vấn';
    case 'ROOT_CAUSE_TECH':
      return 'Lỗi kỹ thuật CV';
    case 'MANUAL_OVERRIDE':
      return 'CS/Admin gán';
    default:
      return 'Chưa gán FM';
  }
}

function formatDateTimeVn(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FmMapsReviewQueues({
  overview,
  onMatchOrganic,
  onSubmitResolution,
  onVerify,
  onRedeemRainbow,
  onSpamExempt,
}: FmMapsReviewQueuesProps) {
  const [tab, setTab] = useState<QueueTab>('five_star');
  const [fmFilter, setFmFilter] = useState<'all' | number>('all');

  const filtered = useMemo(() => {
    const byFm =
      fmFilter === 'all' ? overview.reviews : overview.reviews.filter((r) => r.attributedFmStaffId === fmFilter);
    return {
      fiveStar: byFm.filter((r) => r.kind === 'FIVE_STAR' && r.status !== 'UNMATCHED_ORGANIC'),
      organic: overview.reviews.filter((r) => r.status === 'UNMATCHED_ORGANIC'),
      darkCloud: byFm.filter((r) => r.kind === 'DARK_CLOUD'),
    };
  }, [overview.reviews, fmFilter]);

  const activeItems =
    tab === 'five_star' ? filtered.fiveStar : tab === 'organic' ? filtered.organic : filtered.darkCloud;
  const { permissions } = overview;

  return (
    <AppleSurface className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'five_star'}
            onClick={() => setTab('five_star')}
            className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              tab === 'five_star'
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            Review 5★ ({filtered.fiveStar.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'organic'}
            onClick={() => setTab('organic')}
            className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              tab === 'organic'
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            Chờ ghép đơn 7N ({filtered.organic.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dark_cloud'}
            onClick={() => setTab('dark_cloud')}
            className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition ${
              tab === 'dark_cloud'
                ? 'bg-white text-neutral-900 shadow-xs dark:bg-neutral-700 dark:text-white'
                : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            Mây Đen &amp; Cầu Vồng ({filtered.darkCloud.length})
          </button>
        </div>

        {overview.rosterGroups.length > 0 ? (
          <select
            aria-label="Lọc theo FM"
            value={fmFilter === 'all' ? 'all' : String(fmFilter)}
            onChange={(e) => setFmFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="min-h-9 rounded-xl border border-black/10 bg-white px-3 text-xs font-medium text-neutral-700 dark:border-white/10 dark:bg-neutral-800 dark:text-neutral-200"
          >
            <option value="all">Tất cả FM ({overview.rosterGroups.length})</option>
            {overview.rosterGroups.map((g) => (
              <option key={g.fmLegacyStaffId} value={String(g.fmLegacyStaffId)}>
                {g.fmName} · {g.groupName}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {activeItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-black/10 p-6 text-center text-xs text-neutral-500 dark:border-white/10 dark:text-neutral-400">
          Chưa có bản ghi nào trong mục này cho tháng {overview.monthKey}.
        </div>
      ) : (
        <div className="divide-y divide-black/5 dark:divide-white/10">
          {activeItems.map((item) => {
            const isExpiredOrganic =
              item.status === 'UNMATCHED_ORGANIC' &&
              item.organicExpiresAt &&
              Date.now() > Date.parse(item.organicExpiresAt);

            return (
              <div key={item.id} className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.kind === 'DARK_CLOUD' && !item.isRainbowRedeemed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        <CloudRain className="h-3 w-3" />
                        Mây Đen {item.rating}★
                      </span>
                    ) : item.isRainbowRedeemed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        <Sun className="h-3 w-3" />
                        Cầu Vồng (→ 5★ · {item.rainbowAppliedMonthKey || item.monthKey})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <Star className="h-3 w-3 fill-emerald-500 text-emerald-500" />
                        {item.rating}★
                      </span>
                    )}

                    <span className="text-xs font-bold text-neutral-900 dark:text-white">{item.reviewerName}</span>

                    {item.orderId ? (
                      <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        Đơn #{item.orderId}
                        {item.customerName ? ` · ${item.customerName}` : ''}
                      </span>
                    ) : null}

                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.status === 'VERIFIED'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : item.status === 'PENDING_VERIFY'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : item.status === 'SPAM_EXEMPT'
                              ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                              : item.status === 'REJECTED'
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      {item.status === 'VERIFIED'
                        ? 'Đã xác nhận'
                        : item.status === 'PENDING_VERIFY'
                          ? 'Chờ CS duyệt'
                          : item.status === 'SPAM_EXEMPT'
                            ? 'Miễn trừ Spam'
                            : item.status === 'REJECTED'
                              ? 'Từ chối'
                              : isExpiredOrganic
                                ? 'Organic quá 7N'
                                : 'Chờ ghép đơn'}
                    </span>

                    {item.attributedFmName ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                        <UserCheck className="h-3 w-3 text-blue-500" />
                        {item.attributedFmName} · {formatAttributionLabel(item.attributionReason)}
                      </span>
                    ) : null}
                  </div>

                  {item.reviewText ? (
                    <p className="text-xs text-neutral-600 dark:text-neutral-300">&ldquo;{item.reviewText}&rdquo;</p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span>Đăng: {formatDateTimeVn(item.reviewedAt)}</span>
                    <span>Nguồn: {item.source}</span>
                    {item.reviewExternalUrl ? (
                      <a
                        href={item.reviewExternalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>Xem trên Maps</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                    {item.publicReplyUrl ? (
                      <a
                        href={item.publicReplyUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        <span>Link reply FM</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>

                  {/* Dark cloud SLA & resolution banner */}
                  {item.kind === 'DARK_CLOUD' && item.status !== 'SPAM_EXEMPT' ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold ${
                          item.slaTier === 'LATE_OVER_48'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : item.slaTier === 'LATE_24_48'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        SLA {item.slaElapsedHours ?? 0}h
                        {item.resolutionStatus === 'PENDING_CS_REVIEW'
                          ? ' (Đã tạm dừng · Chờ CS duyệt)'
                          : item.resolutionStatus === 'RESOLVED'
                            ? ' (Đã chốt)'
                            : ''}
                        {item.slaPenaltyVnd > 0 ? ` · -${formatK(item.slaPenaltyVnd)}` : ''}
                        {item.slaShieldLost ? ' · -1 Khiên tuần' : ''}
                      </span>
                      {item.resolutionNote ? (
                        <span className="text-neutral-600 dark:text-neutral-300">Xử lý: {item.resolutionNote}</span>
                      ) : null}
                    </div>
                  ) : null}

                  {item.spamExemptReason ? (
                    <div className="text-[11px] text-violet-600 dark:text-violet-300">
                      Lý do miễn trừ ({item.spamExemptBy}): {item.spamExemptReason}
                    </div>
                  ) : null}
                </div>

                {/* Action buttons */}
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {item.status === 'PENDING_VERIFY' && permissions.canVerifyAsCs ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onVerify(item, 'REVIEW_CLAIM', 'APPROVE')}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Duyệt 5★</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerify(item, 'REVIEW_CLAIM', 'REJECT')}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                    </>
                  ) : null}

                  {item.status === 'UNMATCHED_ORGANIC' && !isExpiredOrganic && permissions.canClaimOrResolve ? (
                    <button
                      type="button"
                      onClick={() => onMatchOrganic(item)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Ghép đơn</span>
                    </button>
                  ) : null}

                  {item.kind === 'DARK_CLOUD' &&
                  item.status !== 'SPAM_EXEMPT' &&
                  !item.isRainbowRedeemed &&
                  (item.resolutionStatus === 'OPEN' || item.resolutionStatus === 'REJECTED') &&
                  permissions.canClaimOrResolve ? (
                    <button
                      type="button"
                      onClick={() => onSubmitResolution(item)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Nộp xử lý (Dừng SLA)</span>
                    </button>
                  ) : null}

                  {item.kind === 'DARK_CLOUD' &&
                  item.resolutionStatus === 'PENDING_CS_REVIEW' &&
                  permissions.canVerifyAsCs ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onVerify(item, 'DARK_CLOUD_RESOLUTION', 'APPROVE')}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Duyệt SLA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onVerify(item, 'DARK_CLOUD_RESOLUTION', 'REJECT')}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                      >
                        <span>Mở lại SLA</span>
                      </button>
                    </>
                  ) : null}

                  {item.kind === 'DARK_CLOUD' &&
                  item.status !== 'SPAM_EXEMPT' &&
                  !item.isRainbowRedeemed &&
                  permissions.canVerifyAsCs ? (
                    <button
                      type="button"
                      onClick={() => onRedeemRainbow(item)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400"
                    >
                      <Sun className="h-3.5 w-3.5" />
                      <span>Cầu Vồng</span>
                    </button>
                  ) : null}

                  {item.kind === 'DARK_CLOUD' && item.status !== 'SPAM_EXEMPT' && permissions.canSpamExempt ? (
                    <button
                      type="button"
                      onClick={() => onSpamExempt(item)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-violet-500/30 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/40"
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      <span>Miễn Spam</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppleSurface>
  );
}
