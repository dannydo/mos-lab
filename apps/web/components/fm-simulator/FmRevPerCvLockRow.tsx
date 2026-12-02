'use client';

import React from 'react';
import { Lock, Minus, Plus, Unlock } from 'lucide-react';
import { FM_ROOKIE_ESTIMATED_REV_VND, formatM } from './fm-simulator.engine';
import { FmInfoTrigger } from './FmInfoGuideModal';

interface FmRevPerCvLockRowProps {
  readonly revPerCvM: number;
  readonly locked: boolean;
  readonly matureCvs: number;
  readonly rookieCvs: number;
  readonly revVnd: number;
  readonly onToggleLock: () => void;
  readonly onChangeRevPerCvM: (nextM: number) => void;
}

const REV_PER_CV_QUICK_PRESETS = [45, 48, 50, 52] as const;

export function FmRevPerCvLockRow({
  revPerCvM,
  locked,
  matureCvs,
  rookieCvs,
  revVnd,
  onToggleLock,
  onChangeRevPerCvM,
}: FmRevPerCvLockRowProps) {
  const clamp = (val: number) => Math.max(20, Math.min(80, Math.round(val)));
  const rookieUnitM = Math.round(FM_ROOKIE_ESTIMATED_REV_VND / 1_000_000);
  const totalRevM = Math.round(revVnd / 1_000_000);

  return (
    <div
      className={`space-y-2.5 rounded-2xl border px-3.5 py-3 transition-colors ${
        locked ? 'border-emerald-500/35 bg-emerald-500/10' : 'cp-well'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="cp-text text-xs font-medium">REV / CV mục tiêu</span>
            <FmInfoTrigger guideId="ctrl-rev-per-cv" label="REV / CV mục tiêu" />
            <button
              type="button"
              aria-pressed={locked}
              onClick={onToggleLock}
              className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition ${
                locked ? 'bg-emerald-600 text-white shadow-2xs hover:bg-emerald-700' : 'cp-btn-secondary shadow-2xs'
              }`}
            >
              {locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              <span>{locked ? 'Đã khóa' : 'Khóa'}</span>
            </button>
          </div>
          <p className="cp-text-muted mt-1 text-[11px] leading-snug tabular-nums">
            {locked
              ? rookieCvs > 0
                ? `${matureCvs} CV chính × ${revPerCvM}M + ${rookieCvs} CV mới × ${rookieUnitM}M = ${totalRevM}M`
                : `${matureCvs} CV × ${revPerCvM}M = ${totalRevM}M (tự nhân khi đổi CV)`
              : `Đang mở khóa · Hiện ${formatM(revVnd / Math.max(1, matureCvs + rookieCvs), 1)}/CV (bấm Khóa để cố định)`}
          </p>
        </div>

        <div className="cp-segmented inline-flex min-w-[128px] shrink-0 items-center justify-between rounded-xl p-1 shadow-2xs">
          <button
            type="button"
            aria-label="Giảm REV/CV mục tiêu"
            disabled={revPerCvM <= 20}
            onClick={() => onChangeRevPerCvM(clamp(revPerCvM - 1))}
            className="cp-btn-ghost inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <div className="inline-flex items-center px-0.5">
            <input
              type="number"
              aria-label="Giá trị REV/CV (triệu đồng)"
              min={20}
              max={80}
              step={1}
              value={revPerCvM}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (Number.isFinite(raw) && raw > 0) {
                  onChangeRevPerCvM(clamp(raw));
                }
              }}
              className="cp-text w-8 bg-transparent text-center text-xs font-semibold tabular-nums outline-none"
            />
            <span className="cp-text-muted text-xs font-semibold">M</span>
          </div>

          <button
            type="button"
            aria-label="Tăng REV/CV mục tiêu"
            disabled={revPerCvM >= 80}
            onClick={() => onChangeRevPerCvM(clamp(revPerCvM + 1))}
            className="cp-btn-ghost inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="cp-text-muted text-[11px]">Mốc nhanh:</span>
        {REV_PER_CV_QUICK_PRESETS.map((preset) => {
          const active = locked && revPerCvM === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeRevPerCvM(preset)}
              className="cp-pill min-h-7 rounded-lg px-2.5 text-[11px] font-medium tabular-nums"
            >
              {preset}M
            </button>
          );
        })}
      </div>
    </div>
  );
}
