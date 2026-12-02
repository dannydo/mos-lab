'use client';

import React from 'react';
import { Minus, Plus } from 'lucide-react';

export function AppleSurface({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`cp-surface rounded-2xl backdrop-blur-xl ${className}`}>{children}</section>;
}

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: React.ReactNode;
}

export function AppleSegmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className = '',
}: {
  value: T;
  onChange: (next: T) => void;
  options: readonly SegmentedOption<T>[];
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`cp-segmented inline-flex items-center gap-1 rounded-xl p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className="cp-tab inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AppleKpiHero({
  icon,
  label,
  value,
  hint,
  tone = 'neutral',
  infoSlot,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: 'neutral' | 'emerald' | 'blue' | 'amber' | 'rose';
  infoSlot?: React.ReactNode;
}) {
  const toneClass =
    tone === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : tone === 'blue'
        ? 'text-blue-700 dark:text-blue-400'
        : tone === 'amber'
          ? 'text-amber-700 dark:text-amber-400'
          : tone === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : 'cp-text';

  return (
    <AppleSurface className="p-4">
      <div className="cp-text-muted flex items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <span className="truncate font-normal">{label}</span>
        </div>
        {infoSlot ? <div className="shrink-0">{infoSlot}</div> : null}
      </div>
      <div className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums ${toneClass}`}>{value}</div>
      {hint ? <p className="cp-text-muted mt-1 truncate text-[11px] font-normal">{hint}</p> : null}
    </AppleSurface>
  );
}

export function AppleSliderRow({
  id,
  icon,
  label,
  valueText,
  value,
  min,
  max,
  step = 1,
  hint,
  onChange,
  infoSlot,
}: {
  id: string;
  icon: React.ReactNode;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  onChange: (next: number) => void;
  infoSlot?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex min-w-0 items-center gap-1.5">
          <label htmlFor={id} className="cp-text inline-flex items-center gap-1.5 text-xs font-medium">
            {icon}
            <span>{label}</span>
          </label>
          {infoSlot}
        </div>
        <span className="cp-text text-sm font-semibold tabular-nums">{valueText}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="fm-apple-range"
      />
      {hint ? <p className="cp-text-muted text-[11px] font-normal">{hint}</p> : null}
    </div>
  );
}

export function AppleStepperRow({
  icon,
  label,
  hint,
  value,
  min,
  max,
  suffix = '',
  onChange,
  infoSlot,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (next: number) => void;
  infoSlot?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="cp-text inline-flex items-center gap-1.5 text-xs font-medium">
          {icon}
          <span>{label}</span>
          {infoSlot}
        </div>
        {hint ? <p className="cp-text-muted mt-0.5 text-[11px] leading-snug font-normal">{hint}</p> : null}
      </div>
      <div className="cp-segmented inline-flex min-w-[128px] shrink-0 items-center justify-between rounded-xl p-1">
        <button
          type="button"
          aria-label={`Giảm ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="cp-btn-ghost inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="cp-text min-w-11 text-center text-xs font-semibold tabular-nums">
          {value}
          {suffix}
        </span>
        <button
          type="button"
          aria-label={`Tăng ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="cp-btn-ghost inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-30"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function AppleToggleRow({
  icon,
  label,
  hint,
  checked,
  onChange,
  infoSlot,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  infoSlot?: React.ReactNode;
}) {
  return (
    <div className="cp-btn-ghost flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-1.5 py-1.5">
      <div className="min-w-0 flex-1">
        <div className="cp-text inline-flex max-w-full items-center gap-1.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => onChange(!checked)}
            className="inline-flex min-w-0 items-center gap-1.5 text-left"
          >
            {icon}
            <span className="truncate">{label}</span>
          </button>
          {infoSlot}
        </div>
        {hint ? <p className="cp-text-muted truncate text-[11px] font-normal">{hint}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
          checked ? 'border-emerald-600 bg-emerald-500' : 'cp-border border bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function AppleProgressRow({
  icon,
  label,
  amountText,
  pctOfRev,
  tone = 'blue',
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  amountText: string;
  pctOfRev: number;
  tone?: 'blue' | 'emerald' | 'amber' | 'violet' | 'rose';
  hint?: string;
}) {
  const safePct = Math.max(0, Math.min(100, pctOfRev));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="cp-text-muted inline-flex min-w-0 items-center gap-1.5 font-medium">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        <span className="cp-text shrink-0 font-semibold tabular-nums">
          {amountText} <span className="cp-text-muted font-normal">({safePct.toFixed(1)}%)</span>
        </span>
      </div>
      <progress className={`fm-apple-progress tone-${tone}`} value={safePct} max={100} />
      {hint ? <p className="cp-text-muted text-[11px] font-normal">{hint}</p> : null}
    </div>
  );
}
