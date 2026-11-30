'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { normalizeCvFeatherRole, removeVietnameseTones, type ImpersonationTargetItem } from '@mos-lab/shared';
import { resolveMediaUrl } from '../../lib/api-client';
import { getRecentImpersonatedIds } from '../../lib/impersonation';
import { CvFeather1Badge, CvFeather2Badge } from '../../app/ios-app/components/ui-kit/CvFeatherLabels';

export type ImpersonateRoleFilter = 'all' | 'cv' | 'cc' | 'sales' | 'other';

export interface MosAppLauncherImpersonateViewProps {
  isDark: boolean;
  targets: ImpersonationTargetItem[];
  loading: boolean;
  error: string | null;
  switchingTargetId: number | null;
  onBack: () => void;
  onClose: () => void;
  onRetry: () => void;
  onSelectTarget: (target: ImpersonationTargetItem) => void;
}

function resolveRoleCategory(role: string): Exclude<ImpersonateRoleFilter, 'all'> {
  const normalized = String(role || '')
    .trim()
    .toLowerCase();
  const feather = normalizeCvFeatherRole(normalized);
  if (feather === 'CVL' || feather === 'CVLL' || normalized === 'cv') {
    return 'cv';
  }
  if (normalized === 'cc') {
    return 'cc';
  }
  if (normalized === 'telesales' || normalized === 'booker' || normalized === 'bk') {
    return 'sales';
  }
  return 'other';
}

function resolveTargetAvatar(avatarUrl?: string | null): string | undefined {
  if (!avatarUrl) return undefined;
  const normalized = String(avatarUrl).replace(
    /^https?:\/\/(s|api|www)?\.?wingslashes\.com/,
    'https://cdn.wingslashes.com'
  );
  return typeof resolveMediaUrl === 'function' ? resolveMediaUrl(normalized) : normalized;
}

const FILTER_OPTIONS: Array<{ key: ImpersonateRoleFilter; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'cv', label: 'CVL / CVLL' },
  { key: 'cc', label: 'CC' },
  { key: 'sales', label: 'Telesales / Booker' },
  { key: 'other', label: 'Quản lý / Khác' },
];

export const MosAppLauncherImpersonateView: React.FC<MosAppLauncherImpersonateViewProps> = ({
  isDark,
  targets,
  loading,
  error,
  switchingTargetId,
  onBack,
  onClose,
  onRetry,
  onSelectTarget,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<ImpersonateRoleFilter>('all');

  const recentIds = useMemo(() => getRecentImpersonatedIds(), [targets]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ImpersonateRoleFilter, number> = {
      all: targets.length,
      cv: 0,
      cc: 0,
      sales: 0,
      other: 0,
    };
    for (const item of targets) {
      counts[resolveRoleCategory(item.role)] += 1;
    }
    return counts;
  }, [targets]);

  const visibleFilters = useMemo(
    () => FILTER_OPTIONS.filter((opt) => opt.key === 'all' || categoryCounts[opt.key] > 0),
    [categoryCounts]
  );

  const normalizedQuery = useMemo(() => removeVietnameseTones(searchQuery).trim(), [searchQuery]);

  const filteredTargets = useMemo(() => {
    return targets.filter((item) => {
      if (roleFilter !== 'all' && resolveRoleCategory(item.role) !== roleFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = removeVietnameseTones(
        [item.displayName, item.username, item.email, item.staffCode, item.role, item.storeCode, item.storeName]
          .filter(Boolean)
          .join(' ')
      );
      return haystack.includes(normalizedQuery);
    });
  }, [targets, roleFilter, normalizedQuery]);

  const recentTargets = useMemo(() => {
    if (normalizedQuery || roleFilter !== 'all' || recentIds.length === 0) return [];
    const mapById = new Map(targets.map((t) => [t.id, t]));
    return recentIds.map((id) => mapById.get(id)).filter((t): t is ImpersonationTargetItem => Boolean(t));
  }, [targets, recentIds, normalizedQuery, roleFilter]);

  const recentIdSet = useMemo(() => new Set(recentTargets.map((t) => t.id)), [recentTargets]);
  const mainTargets = useMemo(
    () => (recentTargets.length > 0 ? filteredTargets.filter((t) => !recentIdSet.has(t.id)) : filteredTargets),
    [filteredTargets, recentTargets.length, recentIdSet]
  );

  const renderTargetRow = (item: ImpersonationTargetItem) => {
    const avatarSrc = resolveTargetAvatar(item.avatarUrl);
    const initial = (item.displayName || item.username || 'W').trim().charAt(0).toUpperCase();
    const featherTier = normalizeCvFeatherRole(item.role);
    const isSwitchingThis = switchingTargetId === item.id;
    const isBusy = switchingTargetId !== null;

    return (
      <button
        key={item.id}
        type="button"
        disabled={isBusy}
        data-testid={`impersonate-target-${item.id}`}
        onClick={() => onSelectTarget(item)}
        className={`w-full px-2.5 py-2 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
          isDark
            ? 'bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.07] hover:border-amber-400/50'
            : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100 hover:border-amber-400/60'
        }`}
      >
        <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-400/50 bg-amber-400 text-black font-black text-xs flex items-center justify-center shrink-0">
          {avatarSrc ? (
            <img src={avatarSrc} alt={item.displayName} className="w-full h-full object-cover" />
          ) : (
            <span>{initial}</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold leading-tight truncate">{item.displayName}</div>
          <div className="text-[10.5px] opacity-65 leading-tight truncate mt-0.5">
            @{item.username}
            {item.storeCode || item.storeName ? ` · ${item.storeCode || item.storeName}` : ''}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isSwitchingThis ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
          ) : (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold border leading-none ${
                isDark
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {featherTier === 'CVLL' ? (
                <CvFeather2Badge />
              ) : featherTier === 'CVL' ? (
                <CvFeather1Badge />
              ) : (
                String(item.role || 'STAFF').toUpperCase()
              )}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div data-testid="mos-launcher-impersonate-view" className="flex flex-col gap-2.5">
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 pb-2 border-b"
        style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)' }}
      >
        <button
          type="button"
          data-testid="mos-launcher-impersonate-back-btn"
          onClick={onBack}
          disabled={switchingTargetId !== null}
          className={`inline-flex items-center gap-1 px-2 py-1 -ml-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
            isDark ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại</span>
        </button>

        <span className="text-xs font-extrabold truncate">Đăng nhập với tư cách</span>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bộ chuyển phân hệ"
          className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer md:hidden ${
            isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
          }`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Search input */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 opacity-55 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          autoFocus
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Tìm tên, @username, mã NV, chi nhánh..."
          data-testid="mos-launcher-impersonate-search"
          className={`w-full pl-8 pr-7 py-1.5 rounded-xl border text-xs outline-none transition-colors ${
            isDark
              ? 'bg-white/[0.04] border-white/12 text-slate-100 placeholder:text-slate-400 focus:border-amber-400/70'
              : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-amber-500'
          }`}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Xóa từ khóa"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Role filter chips */}
      {!loading && targets.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {visibleFilters.map((opt) => {
            const active = roleFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRoleFilter(opt.key)}
                className={`px-2 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400 border-amber-400 text-black'
                    : isDark
                      ? 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Body: Loading / Error / List */}
      <div className="max-h-[52vh] overflow-y-auto flex flex-col gap-1.5 pr-0.5">
        {loading ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs opacity-70">
            <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
            <span>Đang tải danh sách nhân viên...</span>
          </div>
        ) : error ? (
          <div className="py-6 px-3 text-center flex flex-col items-center gap-2">
            <div className="text-xs text-rose-400 font-semibold">{error}</div>
            <button
              type="button"
              onClick={onRetry}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                isDark
                  ? 'bg-white/[0.05] border-white/15 text-slate-200 hover:bg-white/[0.1]'
                  : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        ) : filteredTargets.length === 0 ? (
          <div className="py-8 text-center text-xs opacity-65">Không tìm thấy nhân viên phù hợp.</div>
        ) : (
          <>
            {recentTargets.length > 0 && (
              <div className="flex flex-col gap-1.5 mb-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-55 px-0.5">Gần đây</div>
                {recentTargets.map(renderTargetRow)}
              </div>
            )}
            {mainTargets.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {recentTargets.length > 0 && (
                  <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-55 px-0.5">
                    Tất cả ({mainTargets.length})
                  </div>
                )}
                {mainTargets.map(renderTargetRow)}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
