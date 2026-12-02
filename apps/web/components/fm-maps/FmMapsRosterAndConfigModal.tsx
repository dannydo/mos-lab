'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Lock, Plus, QrCode, Settings2, Trash2, Unlock, Users, X } from 'lucide-react';
import type {
  FmBranchCode,
  FmMapsGbpLocationCandidate,
  FmMapsOverviewResponse,
  SaveFmMapsRosterRequest,
  SaveFmMapsStoreConfigRequest,
} from '@mos-lab/shared';
import { FmMapsGbpOAuthCard } from './FmMapsGbpOAuthCard';

interface FmMapsRosterAndConfigModalProps {
  readonly open: boolean;
  readonly overview: FmMapsOverviewResponse;
  readonly saving: boolean;
  readonly onClose: () => void;
  readonly onRefreshOverview?: () => Promise<void>;
  readonly onSaveConfig: (payload: SaveFmMapsStoreConfigRequest) => Promise<void>;
  readonly onSaveRoster: (payload: SaveFmMapsRosterRequest) => Promise<void>;
  readonly onToggleLock: (status: 'OPEN' | 'LOCKED') => Promise<void>;
}

interface EditableGroup {
  fmLegacyStaffId: number;
  fmName: string;
  groupName: string;
  memberLegacyStaffIds: number[];
}

export function FmMapsRosterAndConfigModal({
  open,
  overview,
  saving,
  onClose,
  onRefreshOverview,
  onSaveConfig,
  onSaveRoster,
  onToggleLock,
}: FmMapsRosterAndConfigModalProps) {
  const [tab, setTab] = useState<'roster' | 'config'>('roster');
  const [reviewUrl, setReviewUrl] = useState(overview.storeConfig.googleReviewUrl);
  const [placeId, setPlaceId] = useState(overview.storeConfig.googlePlaceId || '');
  const [gbpAccountId, setGbpAccountId] = useState(overview.storeConfig.gbpAccountId || '');
  const [gbpLocationId, setGbpLocationId] = useState(overview.storeConfig.gbpLocationId || '');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(overview.storeConfig.autoSyncEnabled);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const [groups, setGroups] = useState<EditableGroup[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReviewUrl(overview.storeConfig.googleReviewUrl);
    setPlaceId(overview.storeConfig.googlePlaceId || '');
    setGbpAccountId(overview.storeConfig.gbpAccountId || '');
    setGbpLocationId(overview.storeConfig.gbpLocationId || '');
    setAutoSyncEnabled(overview.storeConfig.autoSyncEnabled);
    setGroups(
      overview.rosterGroups.map((g) => ({
        fmLegacyStaffId: g.fmLegacyStaffId,
        fmName: g.fmName,
        groupName: g.groupName,
        memberLegacyStaffIds: g.members.map((m) => m.legacyStaffId),
      }))
    );
    setErrorText(null);
  }, [open, overview]);

  useEffect(() => {
    if (!open || !reviewUrl.trim()) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(reviewUrl.trim(), { width: 160, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [open, reviewUrl]);

  if (!open) return null;

  const branch: FmBranchCode = overview.branch;

  const handleAddGroup = () => {
    const firstCandidate = overview.staffCandidates.find(
      (c) => !groups.some((g) => g.fmLegacyStaffId === c.legacyStaffId)
    );
    const id = firstCandidate?.legacyStaffId || 0;
    const name = firstCandidate?.displayName || '';
    setGroups((prev) => [
      ...prev,
      {
        fmLegacyStaffId: id,
        fmName: name,
        groupName: name ? `Đội ${name}` : `Nhóm FM #${prev.length + 1}`,
        memberLegacyStaffIds: [],
      },
    ]);
  };

  const toggleMember = (groupIndex: number, staffId: number) => {
    setGroups((prev) =>
      prev.map((g, idx) => {
        if (idx === groupIndex) {
          const exists = g.memberLegacyStaffIds.includes(staffId);
          return {
            ...g,
            memberLegacyStaffIds: exists
              ? g.memberLegacyStaffIds.filter((id) => id !== staffId)
              : [...g.memberLegacyStaffIds, staffId],
          };
        }
        // Remove from other FM groups so 1 CV belongs to at most 1 FM group
        return {
          ...g,
          memberLegacyStaffIds: g.memberLegacyStaffIds.filter((id) => id !== staffId),
        };
      })
    );
  };

  const handleSubmitRoster = async () => {
    setErrorText(null);
    const valid = groups.filter((g) => g.fmLegacyStaffId > 0);
    if (valid.length === 0) {
      setErrorText('Cần chọn ít nhất 1 FM trưởng nhóm.');
      return;
    }
    try {
      await onSaveRoster({
        branch,
        groups: valid.map((g, idx) => ({ ...g, sortOrder: idx + 1 })),
      });
      onClose();
    } catch (err) {
      setErrorText((err as Error)?.message || 'Không thể lưu FM Roster.');
    }
  };

  const handleSubmitConfig = async () => {
    setErrorText(null);
    if (!reviewUrl.trim()) {
      setErrorText('Vui lòng nhập link Google Review chi nhánh.');
      return;
    }
    try {
      await onSaveConfig({
        branch,
        googleReviewUrl: reviewUrl.trim(),
        googlePlaceId: placeId.trim() || null,
        gbpAccountId: gbpAccountId.trim() || null,
        gbpLocationId: gbpLocationId.trim() || null,
        autoSyncEnabled,
      });
      onClose();
    } catch (err) {
      setErrorText((err as Error)?.message || 'Không thể lưu cấu hình Google Maps.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cấu hình Google Maps & Nhóm FM"
      className="career-modal-scope fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="cp-modal flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        <div className="cp-divider flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-amber-500" />
            <h3 className="cp-text text-sm font-bold">Cấu hình Pilot Google Maps · {overview.storeConfig.storeName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="cp-btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-full"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="cp-divider flex items-center justify-between border-b px-5 py-2.5">
          <div
            role="tablist"
            aria-label="Cấu hình Pilot Google Maps"
            className="cp-segmented inline-flex gap-1 rounded-xl p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'roster'}
              onClick={() => setTab('roster')}
              className="cp-tab inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Phân Nhóm FM ({groups.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'config'}
              onClick={() => setTab('config')}
              className="cp-tab inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>QR &amp; GBP Sync</span>
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => onToggleLock(overview.periodLock.status === 'LOCKED' ? 'OPEN' : 'LOCKED')}
            className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition ${
              overview.periodLock.status === 'LOCKED'
                ? 'border border-amber-500/40 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300'
                : 'cp-btn-secondary'
            }`}
          >
            {overview.periodLock.status === 'LOCKED' ? (
              <Unlock className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            <span>
              {overview.periodLock.status === 'LOCKED'
                ? `Mở khóa ${overview.monthKey}`
                : `Khóa sổ ${overview.monthKey}`}
            </span>
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {errorText ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-medium text-rose-700 dark:text-rose-300">
              {errorText}
            </div>
          ) : null}

          {tab === 'roster' ? (
            <div className="space-y-4">
              {groups.map((g, idx) => (
                <div key={idx} className="cp-surface-flat space-y-2.5 rounded-2xl p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        value={g.fmLegacyStaffId || ''}
                        onChange={(e) => {
                          const lid = Number(e.target.value);
                          const c = overview.staffCandidates.find((x) => x.legacyStaffId === lid);
                          setGroups((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? (() => {
                                    const isAutoGroupName =
                                      !row.groupName ||
                                      row.groupName === `Đội ${row.fmName}` ||
                                      row.groupName.startsWith('Nhóm FM #');
                                    return {
                                      ...row,
                                      fmLegacyStaffId: lid,
                                      fmName: c?.displayName || `FM #${lid}`,
                                      groupName: isAutoGroupName ? `Đội ${c?.displayName || lid}` : row.groupName,
                                    };
                                  })()
                                : row
                            )
                          );
                        }}
                        className="cp-input min-h-9 rounded-xl px-2.5 text-xs font-semibold"
                      >
                        <option value="">-- Chọn FM --</option>
                        {overview.staffCandidates.map((c) => (
                          <option key={c.legacyStaffId} value={c.legacyStaffId}>
                            {c.displayName} ({c.role})
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={g.groupName}
                        onChange={(e) =>
                          setGroups((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, groupName: e.target.value } : row))
                          )
                        }
                        placeholder="Tên nhóm (VD: Đội FM 1)"
                        className="cp-input min-h-9 rounded-xl px-2.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Xóa ${g.groupName}`}
                      onClick={() => setGroups((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div>
                    <div className="cp-text-muted mb-1.5 text-[11px] font-medium">
                      Chọn CV thuộc nhóm ({g.memberLegacyStaffIds.length} CV):
                    </div>
                    <div className="cp-well flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl p-2">
                      {overview.staffCandidates.map((c) => {
                        const checked = g.memberLegacyStaffIds.includes(c.legacyStaffId);
                        return (
                          <button
                            key={c.legacyStaffId}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => toggleMember(idx, c.legacyStaffId)}
                            className="cp-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium"
                          >
                            {checked ? <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                            <span>
                              {c.displayName}
                              {c.isRookie45Days ? ' · Tân binh ≤45N' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddGroup}
                className="cp-btn-secondary inline-flex min-h-9 items-center gap-1.5 rounded-xl border-dashed px-3 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm FM / Nhóm CV</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <FmMapsGbpOAuthCard
                status={overview.gbpOAuthStatus}
                storeName={overview.storeConfig.storeName}
                onRefreshOverview={onRefreshOverview}
                onApplyLocation={(loc: FmMapsGbpLocationCandidate) => {
                  setGbpAccountId(loc.accountId);
                  setGbpLocationId(loc.locationId);
                  if (loc.placeId) setPlaceId(loc.placeId);
                  if (loc.newReviewUri) setReviewUrl(loc.newReviewUri);
                  setAutoSyncEnabled(true);
                }}
              />

              <div>
                <label className="cp-text mb-1 block font-semibold">Link viết Review Google Maps chi nhánh</label>
                <input
                  type="url"
                  value={reviewUrl}
                  onChange={(e) => setReviewUrl(e.target.value)}
                  className="cp-input min-h-10 w-full rounded-xl px-3 text-xs"
                />
              </div>

              {qrDataUrl ? (
                <div className="cp-well flex items-center gap-3 rounded-2xl p-3">
                  <img src={qrDataUrl} alt="QR Google Maps" className="h-24 w-24 rounded-xl bg-white p-1" />
                  <div className="cp-text-muted text-[11px]">
                    Mã QR này hiển thị tự động trên màn hình Khảo sát 5★ của <code>/ios-app</code> cho chi nhánh{' '}
                    <strong className="cp-text">{overview.storeConfig.storeName}</strong>.
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="cp-text-muted mb-1 block text-[11px] font-medium">Google Place ID</label>
                  <input
                    type="text"
                    value={placeId}
                    onChange={(e) => setPlaceId(e.target.value)}
                    placeholder="ChIJ..."
                    className="cp-input min-h-9 w-full rounded-xl px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="cp-text-muted mb-1 block text-[11px] font-medium">GBP Account ID</label>
                  <input
                    type="text"
                    value={gbpAccountId}
                    onChange={(e) => setGbpAccountId(e.target.value)}
                    placeholder="VD: 109283746512345678901"
                    className="cp-input min-h-9 w-full rounded-xl px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="cp-text-muted mb-1 block text-[11px] font-medium">GBP Location ID</label>
                  <input
                    type="text"
                    value={gbpLocationId}
                    onChange={(e) => setGbpLocationId(e.target.value)}
                    placeholder="VD: 9876543210987654321"
                    className="cp-input min-h-9 w-full rounded-xl px-2.5 text-xs"
                  />
                </div>
              </div>

              <label className="cp-text flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={autoSyncEnabled}
                  onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                />
                <span>Bật tự động đồng bộ qua Google Business Profile API (OAuth tự gia hạn)</span>
              </label>
            </div>
          )}
        </div>

        <div className="cp-divider flex items-center justify-end gap-2 border-t px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="cp-btn-secondary min-h-9 rounded-xl px-4 text-xs font-semibold"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={tab === 'roster' ? handleSubmitRoster : handleSubmitConfig}
            className="cp-btn-primary min-h-9 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : tab === 'roster' ? 'Lưu Nhóm FM' : 'Lưu Cấu Hình'}
          </button>
        </div>
      </div>
    </div>
  );
}
