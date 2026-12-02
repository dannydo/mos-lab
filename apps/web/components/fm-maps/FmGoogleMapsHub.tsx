'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CloudRain, Lock, MapPin, Plus, RefreshCw, Settings2, Star, Sun } from 'lucide-react';
import type {
  FmBranchCode,
  FmMapsFmScoreboard,
  FmMapsOverviewResponse,
  FmMapsReviewRecord,
  FmMapsRosterGroup,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { AppleKpiHero, AppleSegmented, AppleSurface } from '../fm-simulator/ApplePrimitives';
import { FmMapsActionModals, type FmMapsActiveModal } from './FmMapsActionModals';
import { FmMapsReviewQueues } from './FmMapsReviewQueues';
import { FmMapsRosterAndConfigModal } from './FmMapsRosterAndConfigModal';
import { FmMapsScoreboardCards } from './FmMapsScoreboardCards';

interface FmGoogleMapsHubProps {
  readonly branch: FmBranchCode;
  readonly compact: boolean;
  readonly onBranchChange?: (branch: FmBranchCode) => void;
  readonly onApplyFmToSimulator?: (scoreboard: FmMapsFmScoreboard, group?: FmMapsRosterGroup) => void;
}

export function FmGoogleMapsHub({
  branch: initialBranch,
  compact,
  onBranchChange,
  onApplyFmToSimulator,
}: FmGoogleMapsHubProps) {
  const defaultMonth = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 7);
  const [branch, setBranch] = useState<FmBranchCode>(initialBranch);
  const [monthKey, setMonthKey] = useState<string>(defaultMonth);
  const [overview, setOverview] = useState<FmMapsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [actionModal, setActionModal] = useState<FmMapsActiveModal>(null);

  useEffect(() => {
    setBranch(initialBranch);
  }, [initialBranch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const gbpParam = params.get('gbp');
    if (gbpParam === 'connected') {
      setNotice(
        'Đã kết nối Google Business Profile OAuth thành công! Mở Cấu hình & Nhóm FM → QR & GBP Sync để chọn chi nhánh.'
      );
      setIsConfigOpen(true);
    } else if (gbpParam === 'error') {
      setErrorText('Không hoàn tất kết nối Google Business Profile OAuth. Vui lòng thử lại.');
      setIsConfigOpen(true);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorText(null);
    try {
      const data = await apiClient.fmMaps.getOverview({ branch, monthKey });
      setOverview(data);
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Không thể tải dữ liệu Google Maps FM.');
    } finally {
      setLoading(false);
    }
  }, [branch, monthKey]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleBranchSwitch = (next: FmBranchCode) => {
    setBranch(next);
    onBranchChange?.(next);
  };

  const handleSyncGbp = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await apiClient.fmMaps.syncReviews({ branch, mode: 'GBP_API' });
      setNotice(res.message);
      await loadOverview();
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Lỗi đồng bộ Google Maps.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (
    review: FmMapsReviewRecord,
    target: 'REVIEW_CLAIM' | 'DARK_CLOUD_RESOLUTION',
    decision: 'APPROVE' | 'REJECT'
  ) => {
    setBusy(true);
    try {
      await apiClient.fmMaps.verifyReview(review.id, { target, decision });
      await loadOverview();
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Lỗi duyệt minh chứng.');
    } finally {
      setBusy(false);
    }
  };

  const handleRedeemRainbow = async (review: FmMapsReviewRecord) => {
    setBusy(true);
    try {
      await apiClient.fmMaps.redeemRainbow(review.id, {});
      setNotice(`Đã ghi nhận Cầu Vồng cho review của ${review.reviewerName}.`);
      await loadOverview();
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Không thể xác nhận Cầu Vồng.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AppleSurface className="flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <AppleSegmented<FmBranchCode>
            value={branch}
            onChange={handleBranchSwitch}
            ariaLabel="Chọn chi nhánh Google Maps"
            options={[
              { value: 'dt', label: 'Đề Thám (ĐT)' },
              { value: 'ep', label: 'Estella Place (EP)' },
            ]}
          />
          <input
            type="month"
            aria-label="Chọn tháng"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="cp-input min-h-10 rounded-xl px-3 text-xs font-semibold"
          />
          {overview?.periodLock.status === 'LOCKED' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <Lock className="h-3 w-3" />
              Đã khóa sổ
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {overview?.permissions.canClaimOrResolve ? (
            <button
              type="button"
              onClick={() => setActionModal({ type: 'claim' })}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ghi nhận 5★</span>
            </button>
          ) : null}

          {overview?.permissions.canVerifyAsCs ? (
            <>
              <button
                type="button"
                onClick={() => setActionModal({ type: 'dark_cloud' })}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-700"
              >
                <CloudRain className="h-3.5 w-3.5" />
                <span>Nhập Mây Đen (1–3★)</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSyncGbp}
                className="cp-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>Đồng bộ GBP</span>
              </button>
            </>
          ) : null}

          {overview?.permissions.canAdminConfigure ? (
            <button
              type="button"
              onClick={() => setIsConfigOpen(true)}
              className="cp-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Cấu hình &amp; Nhóm FM</span>
            </button>
          ) : null}
        </div>
      </AppleSurface>

      {notice ? (
        <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300">
          {notice}
        </div>
      ) : null}
      {errorText ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorText}
        </div>
      ) : null}

      {loading && !overview ? (
        <AppleSurface className="cp-text-muted p-8 text-center text-xs">Đang tải Module Google Maps FM...</AppleSurface>
      ) : overview ? (
        <>
          <div className={compact ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-4 gap-3'}>
            <AppleKpiHero
              icon={<Star className="h-4 w-4 text-emerald-500" />}
              label="Review 5★ đã xác nhận"
              value={String(overview.branchSummary.verified5StarCount)}
              hint={`Chờ duyệt: ${overview.branchSummary.pending5StarCount} · Organic: ${overview.branchSummary.unmatchedOrganicCount}`}
              tone="emerald"
            />
            <AppleKpiHero
              icon={<CloudRain className="h-4 w-4 text-rose-500" />}
              label="Mây Đen (1–3★)"
              value={String(overview.branchSummary.darkCloudCount)}
              hint={`Miễn trừ Spam: ${overview.branchSummary.spamExemptCount}`}
              tone={overview.branchSummary.darkCloudCount > 0 ? 'rose' : 'neutral'}
            />
            <AppleKpiHero
              icon={<Sun className="h-4 w-4 text-amber-500" />}
              label="Cầu Vồng (→ 5★)"
              value={`+${overview.branchSummary.rainbowCount}`}
              hint="Gỡ Mây Đen / +1★ Maps"
              tone="amber"
            />
            <AppleKpiHero
              icon={<MapPin className="h-4 w-4 text-blue-500" />}
              label="Đồng bộ GBP API"
              value={overview.gbpConfigured ? 'Kết nối' : 'Hybrid'}
              hint={overview.storeConfig.lastSyncMessage || 'Chế độ đối soát gắn đơn'}
              tone={overview.gbpConfigured ? 'blue' : 'neutral'}
            />
          </div>

          <FmMapsScoreboardCards
            scoreboards={overview.scoreboards}
            rosterGroups={overview.rosterGroups}
            actorFmStaffId={overview.permissions.actorFmStaffId}
            compact={compact}
            onApplyToSimulator={onApplyFmToSimulator}
          />

          <FmMapsReviewQueues
            overview={overview}
            onMatchOrganic={(review) => setActionModal({ type: 'match_organic', review })}
            onSubmitResolution={(review) => setActionModal({ type: 'resolve', review })}
            onVerify={handleVerify}
            onRedeemRainbow={handleRedeemRainbow}
            onSpamExempt={(review) => setActionModal({ type: 'spam', review })}
          />

          <FmMapsRosterAndConfigModal
            open={isConfigOpen}
            overview={overview}
            saving={busy}
            onClose={() => setIsConfigOpen(false)}
            onRefreshOverview={loadOverview}
            onSaveConfig={async (payload) => {
              setBusy(true);
              try {
                await apiClient.fmMaps.saveStoreConfig(payload);
                await loadOverview();
              } finally {
                setBusy(false);
              }
            }}
            onSaveRoster={async (payload) => {
              setBusy(true);
              try {
                await apiClient.fmMaps.saveRoster(payload);
                await loadOverview();
              } finally {
                setBusy(false);
              }
            }}
            onToggleLock={async (status) => {
              setBusy(true);
              try {
                await apiClient.fmMaps.togglePeriodLock({ branch, monthKey, status });
                await loadOverview();
              } finally {
                setBusy(false);
              }
            }}
          />

          <FmMapsActionModals
            modal={actionModal}
            branch={branch}
            rosterGroups={overview.rosterGroups}
            busy={busy}
            onClose={() => setActionModal(null)}
            onDone={loadOverview}
          />
        </>
      ) : null}
    </div>
  );
}
