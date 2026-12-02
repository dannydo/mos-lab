'use client';

import React from 'react';
import { AlertTriangle, ArrowUpRight, CloudRain, ShieldAlert, Sparkles, Star, Sun, Users } from 'lucide-react';
import type { FmMapsFmScoreboard, FmMapsRosterGroup } from '@mos-lab/shared';
import { AppleSurface } from '../fm-simulator/ApplePrimitives';
import { formatK, formatM } from '../fm-simulator/fm-simulator.engine';

interface FmMapsScoreboardCardsProps {
  readonly scoreboards: readonly FmMapsFmScoreboard[];
  readonly rosterGroups: readonly FmMapsRosterGroup[];
  readonly actorFmStaffId: number | null;
  readonly compact: boolean;
  readonly onApplyToSimulator?: (scoreboard: FmMapsFmScoreboard, group?: FmMapsRosterGroup) => void;
}

export function FmMapsScoreboardCards({
  scoreboards,
  rosterGroups,
  actorFmStaffId,
  compact,
  onApplyToSimulator,
}: FmMapsScoreboardCardsProps) {
  if (scoreboards.length === 0) {
    return (
      <AppleSurface className="p-6 text-center">
        <Users className="mx-auto h-7 w-7 text-neutral-400" />
        <h3 className="mt-2 text-sm font-semibold text-neutral-800 dark:text-neutral-100">
          Chưa thiết lập FM Roster (Nhóm CV) cho chi nhánh này
        </h3>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
          Admin bấm <strong>Cấu hình &amp; Nhóm FM</strong> để gán 2 FM pilot và phân nhóm CV phụ trách (hệ thống tự
          miễn tân binh ≤ 45 ngày khỏi mẫu số).
        </p>
      </AppleSurface>
    );
  }

  return (
    <div className={compact ? 'space-y-3' : 'grid grid-cols-1 gap-4 lg:grid-cols-2'}>
      {scoreboards.map((board) => {
        const group = rosterGroups.find((g) => g.id === board.groupId);
        const [, t1, t2, t3] = board.targets;
        const progressPct = t3 > 0 ? Math.min(100, Math.round((board.verified5StarCount / t3) * 100)) : 0;
        const isCurrentActor = actorFmStaffId === board.fmStaffId;

        return (
          <AppleSurface
            key={board.fmStaffId}
            className={`space-y-3 p-4 ${isCurrentActor ? 'ring-2 ring-amber-400/70 dark:ring-amber-400/60' : ''}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">{board.fmName}</h3>
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                    {board.groupName}
                  </span>
                  {isCurrentActor ? (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      Của bạn
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                  {board.matureCvs} CV chính thức ({board.totalCvs} tổng · miễn {board.rookieCvs} tân binh ≤45N)
                </p>
              </div>

              <div className="text-right tabular-nums">
                <div className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  <span>
                    {board.effectiveStar}/3★ · +{formatM(board.estimatedBonusVnd, 2)}
                  </span>
                </div>
                {board.effectiveStar < board.rawStarFromReviews ? (
                  <div className="mt-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                    Trần bị khóa {board.maxStarCap}★ (gốc {board.rawStarFromReviews}★)
                  </div>
                ) : null}
              </div>
            </div>

            {/* Progress bar towards 1★ / 2★ / 3★ */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-medium text-neutral-700 dark:text-neutral-200">
                  Review 5★ đã xác nhận:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">{board.verified5StarCount}</strong> / {t3}
                  {board.pending5StarCount > 0 ? (
                    <span className="ml-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                      (+{board.pending5StarCount} chờ duyệt)
                    </span>
                  ) : null}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  1★: {t1} · 2★: {t2} · 3★: {t3}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-200/80 dark:bg-neutral-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Bầu Trời Wings metrics: Mây Đen · Cầu Vồng · SLA */}
            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="rounded-xl border border-black/5 bg-neutral-50/90 px-2.5 py-2 dark:border-white/10 dark:bg-neutral-800/60">
                <div className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <CloudRain className="h-3.5 w-3.5 text-rose-500" />
                  <span>Mây Đen (1–3★)</span>
                </div>
                <div className="mt-0.5 font-bold text-neutral-900 dark:text-white">
                  {board.darkCloudCount} · ròng {board.netDarkClouds}
                </div>
              </div>

              <div className="rounded-xl border border-black/5 bg-neutral-50/90 px-2.5 py-2 dark:border-white/10 dark:bg-neutral-800/60">
                <div className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <Sun className="h-3.5 w-3.5 text-amber-500" />
                  <span>Cầu Vồng (→5★)</span>
                </div>
                <div className="mt-0.5 font-bold text-amber-600 dark:text-amber-400">+{board.rainbowCount}</div>
              </div>

              <div className="rounded-xl border border-black/5 bg-neutral-50/90 px-2.5 py-2 dark:border-white/10 dark:bg-neutral-800/60">
                <div className="flex items-center gap-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <ShieldAlert className="h-3.5 w-3.5 text-violet-500" />
                  <span>Phạt SLA / Khiên</span>
                </div>
                <div
                  className={`mt-0.5 font-bold ${
                    board.latePenaltyVnd > 0 || board.shieldsLostFromMaps > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {board.latePenaltyVnd > 0 ? `-${formatK(board.latePenaltyVnd)}` : '0đ'}
                  {board.shieldsLostFromMaps > 0 ? ` · -${board.shieldsLostFromMaps} Khiên` : ''}
                </div>
              </div>
            </div>

            {board.openDarkCloudCount > 0 || board.wheelLocked ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {board.openDarkCloudCount > 0
                    ? `Đang có ${board.openDarkCloudCount} Mây Đen chạy đồng hồ SLA`
                    : 'Đang bị khóa Vòng Quay'}
                  {board.wheelLocked ? ' · Khóa Vòng Quay' : ''}
                </span>
              </div>
            ) : null}

            {/* Group members & push to 8-pillar simulator */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2.5 dark:border-white/10">
              <div className="flex flex-wrap items-center gap-1">
                {group?.members.slice(0, 6).map((m) => (
                  <span
                    key={m.legacyStaffId}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                      m.isRookie45Days
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                    }`}
                  >
                    {m.staffName}
                    {m.isRookie45Days ? ' (≤45N)' : ''}
                  </span>
                ))}
                {(group?.members.length || 0) > 6 ? (
                  <span className="text-[10px] text-neutral-400">+{(group?.members.length || 0) - 6} CV</span>
                ) : null}
              </div>

              {onApplyToSimulator ? (
                <button
                  type="button"
                  onClick={() => onApplyToSimulator(board, group)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400 dark:text-amber-600" />
                  <span>Đẩy vào Mô Phỏng 8 Trụ</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </AppleSurface>
        );
      })}
    </div>
  );
}
