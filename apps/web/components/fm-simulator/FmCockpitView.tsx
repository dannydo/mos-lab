'use client';

import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CloudRain,
  Lock,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { AppleKpiHero, AppleSegmented, AppleSliderRow, AppleStepperRow, AppleSurface } from './ApplePrimitives';
import { FmGrowthControlsSection } from './FmGrowthControlsSection';
import { FmHubModePanel } from './FmHubModePanel';
import { FmInfoTrigger } from './FmInfoGuideModal';
import { FmPillarCard, METRIC_SLIDER_SPECS } from './FmPillarCard';
import { FmRevPerCvLockRow } from './FmRevPerCvLockRow';
import {
  AUTONOMY_HARD_MAX_PCT,
  BRANCH_SPECS,
  BranchKey,
  DEFAULT_PILLAR_METRICS,
  FM_BONDING_STAR_THRESHOLDS,
  FM_MIN_CEO_HR_MEETINGS_PER_WEEK,
  FmLevel,
  FmSimulationResult,
  MetricPillarKey,
  PILLAR_SPECS,
  PillarKey,
  SimulatorInput,
  computeLockedRevVnd,
  formatK,
  formatM,
  resolveAutonomyBoundsForStar,
  resolveAutonomyStar,
  resolveDefaultMetricForStar,
  resolveStarFromPillarMetric,
} from './fm-simulator.engine';

export type FmPresetKey = 'dt-2star' | 'dt-3star' | 'ep-1fm' | 'below-gate';

const PILLAR_DISPLAY_ORDER: readonly PillarKey[] = [
  'maps',
  'fal',
  'inventory',
  'room',
  'turn',
  'grooming',
  'autonomy',
  'bonding',
];

interface FmCockpitViewProps {
  readonly input: SimulatorInput;
  readonly fm: FmSimulationResult;
  readonly compact: boolean;
  readonly onChange: (patch: Partial<SimulatorInput>) => void;
  readonly onApplyPreset: (preset: FmPresetKey) => void;
}

export function FmCockpitView({ input, fm, compact, onChange, onApplyPreset }: FmCockpitViewProps) {
  const spec = BRANCH_SPECS[input.branch];
  const revM = Math.round(input.revVnd / 1_000_000);
  const currentRevPerCvM = Math.max(20, Math.min(80, Math.round(fm.revPerMatureCvVnd / 1_000_000)));
  const [revPerCvLocked, setRevPerCvLocked] = useState(false);
  const [lockedRevPerCvM, setLockedRevPerCvM] = useState(currentRevPerCvM);
  const displayedRevPerCvM = revPerCvLocked ? lockedRevPerCvM : currentRevPerCvM;
  const metrics = input.pillarMetrics ?? DEFAULT_PILLAR_METRICS;

  const handleToggleRevLock = () => {
    if (revPerCvLocked) {
      setRevPerCvLocked(false);
      return;
    }
    setLockedRevPerCvM(currentRevPerCvM);
    setRevPerCvLocked(true);
    onChange({
      revVnd: computeLockedRevVnd(input.cvs, input.rookieCvs, currentRevPerCvM),
    });
  };

  const handleRevPerCvChange = (nextM: number) => {
    setLockedRevPerCvM(nextM);
    setRevPerCvLocked(true);
    onChange({
      revVnd: computeLockedRevVnd(input.cvs, input.rookieCvs, nextM),
    });
  };

  const handleAutonomyChange = (nextPct: number, nextKeyholders = input.cvllKeyholders) => {
    const capped = Math.min(AUTONOMY_HARD_MAX_PCT, Math.max(0, nextPct));
    const star = resolveAutonomyStar(capped, nextKeyholders);
    onChange({
      autonomyPct: capped,
      cvllKeyholders: nextKeyholders,
      stars: { ...input.stars, autonomy: star },
    });
  };

  const handleMetricChange = (key: MetricPillarKey, rawVal: number) => {
    const cleaned = METRIC_SLIDER_SPECS[key].step < 1 ? Math.round(rawVal * 10) / 10 : Math.round(rawVal);
    const nextStar = resolveStarFromPillarMetric(key, cleaned, fm.matureCvs);
    onChange({
      pillarMetrics: {
        ...metrics,
        [METRIC_SLIDER_SPECS[key].metricField]: cleaned,
      },
      stars: { ...input.stars, [key]: nextStar },
    });
  };

  const handleCvsChange = (nextCvs: number) => {
    const nextRookies = Math.min(input.rookieCvs, Math.max(0, nextCvs - 1));
    const nextMatureCvs = Math.max(1, nextCvs - nextRookies);
    const nextMapsStar = resolveStarFromPillarMetric('maps', metrics.mapsReviews5Star, nextMatureCvs);
    onChange({
      cvs: nextCvs,
      rookieCvs: nextRookies,
      ...(revPerCvLocked ? { revVnd: computeLockedRevVnd(nextCvs, nextRookies, lockedRevPerCvM) } : {}),
      stars: { ...input.stars, maps: nextMapsStar },
    });
  };

  const handleGrowthChange = (patch: Partial<SimulatorInput>) => {
    if (revPerCvLocked && patch.rookieCvs !== undefined) {
      onChange({
        ...patch,
        revVnd: computeLockedRevVnd(input.cvs, patch.rookieCvs, lockedRevPerCvM),
      });
      return;
    }
    onChange(patch);
  };

  const handleSelectStar = (key: PillarKey, star: 0 | 1 | 2 | 3) => {
    if (key === 'autonomy') {
      const bounds = resolveAutonomyBoundsForStar(star);
      onChange({
        autonomyPct: bounds.autonomyPct,
        cvllKeyholders: bounds.cvllKeyholders,
        ceoHrMeetingsPerWeek:
          star > 0 ? Math.max(FM_MIN_CEO_HR_MEETINGS_PER_WEEK, input.ceoHrMeetingsPerWeek) : input.ceoHrMeetingsPerWeek,
        stars: { ...input.stars, autonomy: star },
      });
      return;
    }
    if (key === 'grooming') {
      onChange({
        stars: { ...input.stars, grooming: star },
      });
      return;
    }
    if (key === 'bonding') {
      const snappedPct = star === 0 ? 60 : FM_BONDING_STAR_THRESHOLDS[star - 1];
      onChange({
        bondingDinnerOrganized: true,
        bondingHasSocialCheckin: true,
        bondingParticipationPct: snappedPct,
        stars: { ...input.stars, bonding: star },
      });
      return;
    }
    const snappedMetric = resolveDefaultMetricForStar(key, star, input.cvs);
    onChange({
      pillarMetrics: {
        ...metrics,
        [METRIC_SLIDER_SPECS[key].metricField]: snappedMetric,
      },
      stars: { ...input.stars, [key]: star },
    });
  };

  return (
    <div className="space-y-4">
      {/* Independent FM Presets */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'dt-2star' as const, label: 'ĐT Chuẩn 2★', icon: <Sparkles className="h-3.5 w-3.5 text-amber-500" /> },
          {
            id: 'dt-3star' as const,
            label: 'ĐT Đỉnh 3★',
            icon: <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />,
          },
          { id: 'ep-1fm' as const, label: 'EP 1 FM', icon: <Building2 className="h-3.5 w-3.5 text-blue-500" /> },
          {
            id: 'below-gate' as const,
            label: 'Dưới Cổng 8 CV',
            icon: <Activity className="h-3.5 w-3.5 text-rose-500" />,
          },
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onApplyPreset(p.id)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-black/5 bg-white/80 px-3.5 text-xs font-medium text-neutral-700 shadow-xs backdrop-blur transition hover:bg-white dark:border-white/10 dark:bg-neutral-900/80 dark:text-neutral-200 dark:hover:bg-neutral-800"
          >
            {p.icon}
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {/* Top 4 KPIs */}
      <div className={compact ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-4 gap-3'}>
        <AppleKpiHero
          icon={<Award className="h-3.5 w-3.5 text-blue-500" />}
          label="Thu nhập 1 FM"
          infoSlot={<FmInfoTrigger guideId="kpi-income" label="Thu nhập 1 FM" />}
          value={formatM(fm.fmIncomeOneVnd, 2)}
          hint={`Cứng ${formatM(fm.fmBaseOneVnd, 1)} · ${input.workDays}/26 công`}
          tone="blue"
        />
        <AppleKpiHero
          icon={<Users className="h-3.5 w-3.5 text-emerald-500" />}
          label="Thưởng % DT"
          infoSlot={<FmInfoTrigger guideId="kpi-revshare" label="Thưởng % DT" />}
          value={formatM(fm.revShareOneFmVnd + fm.coverBonusOneFmVnd + fm.graduationBountyOneFmVnd, 2)}
          hint={`${(fm.revPoolRate * 100).toFixed(2)}% / FM · ${fm.fmCount} FM${fm.graduationBountyOneFmVnd > 0 ? ` · +${formatK(fm.graduationBountyOneFmVnd)} đẻ quân` : ''}`}
          tone="emerald"
        />
        <AppleKpiHero
          icon={<Star className="h-3.5 w-3.5 text-amber-500" />}
          label="Quỹ 8 Sao (Net)"
          infoSlot={<FmInfoTrigger guideId="kpi-starpool" label="Quỹ 8 Sao (Net)" />}
          value={formatM(fm.netStarPoolOneFmVnd, 2)}
          hint={`${fm.totalEffectiveStars}/24★ · Trừ phạt ${formatK(fm.latePenaltyVnd + fm.shieldLossVnd)}`}
          tone="amber"
        />
        <AppleKpiHero
          icon={<Wallet className="h-3.5 w-3.5 text-violet-500" />}
          label="Quỹ Shop · Quest"
          infoSlot={<FmInfoTrigger guideId="kpi-shopfund" label="Quỹ Shop · Quest" />}
          value={formatM(fm.shopFundMonthlyVnd, 2)}
          hint={`Fun ${formatK(fm.funFundVnd * fm.fmCount)} + Quest ${formatM(fm.weeklyQuestFundVnd, 2)}`}
          tone="neutral"
        />
      </div>

      {/* 3 Gates + Team Dinner Status Row */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
            fm.gate1Passed
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {fm.gate1Passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          <span>
            Cổng Giường: {input.cvs}/{fm.minCvsGate} CV
          </span>
        </span>

        <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-neutral-100 px-3 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
          <Sparkles className="h-3.5 w-3.5 text-blue-500" />
          <span>
            REV/CV chuẩn: {formatM(fm.revPerMatureCvVnd, 1)}
            {fm.rookieCvs > 0 ? ` (miễn ${fm.rookieCvs} mới)` : ''}
          </span>
        </span>

        <span
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
            fm.ceoHrGatePassed
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {fm.ceoHrGatePassed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          <span>
            CEO &amp; HR: {input.ceoHrMeetingsPerWeek}/{FM_MIN_CEO_HR_MEETINGS_PER_WEEK} buổi/tuần
          </span>
        </span>

        <span
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
            fm.bondingShieldPenaltyCount === 0
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {fm.bondingShieldPenaltyCount === 0 ? (
            <UtensilsCrossed className="h-3.5 w-3.5" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5" />
          )}
          <span>
            {fm.bondingShieldPenaltyCount === 0
              ? `Tiệc Tháng: ${input.bondingParticipationPct}% · Check-in MXH`
              : 'Thiếu Tiệc Tháng / MXH (-1 Khiên)'}
          </span>
        </span>

        <span
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${
            fm.holidayAutopilotUnlocked
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
              : 'bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500'
          }`}
        >
          {fm.holidayAutopilotUnlocked ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          <span>Tự lái Lễ Tết (≥2★)</span>
        </span>
      </div>

      <div className={compact ? 'space-y-4' : 'grid grid-cols-12 gap-4'}>
        {/* Standalone FM Controls */}
        <AppleSurface className={compact ? 'space-y-3 p-4' : 'col-span-5 space-y-3 p-5'}>
          <AppleSegmented<BranchKey>
            ariaLabel="Chọn chi nhánh FM"
            value={input.branch}
            onChange={(branch) => {
              const target = BRANCH_SPECS[branch];
              const nextMapsStar = resolveStarFromPillarMetric(
                'maps',
                metrics.mapsReviews5Star,
                target.presetDefaultCvs
              );
              onChange({
                branch,
                revVnd: revPerCvLocked
                  ? computeLockedRevVnd(target.presetDefaultCvs, 0, lockedRevPerCvM)
                  : target.presetDefaultRev,
                cvs: target.presetDefaultCvs,
                rookieCvs: 0,
                stars: { ...input.stars, maps: nextMapsStar },
              });
            }}
            options={[
              { value: 'dt', label: 'Đề Thám · 18G', icon: <Building2 className="h-3.5 w-3.5" /> },
              { value: 'ep', label: 'Estella · 12G', icon: <Building2 className="h-3.5 w-3.5" /> },
            ]}
            className="w-full"
          />

          <AppleSliderRow
            id="fm-rev-slider"
            icon={<TrendingUp className="h-3.5 w-3.5 text-blue-500" />}
            label="Doanh thu sàn"
            infoSlot={<FmInfoTrigger guideId="ctrl-revenue" label="Doanh thu sàn" />}
            valueText={`${revM}M`}
            value={revM}
            min={250}
            max={1100}
            step={10}
            hint={`Min cổng giường: ${spec.minCvsGate} CV · REV/CV quyết định % DT`}
            onChange={(nextM) => {
              if (revPerCvLocked) setRevPerCvLocked(false);
              onChange({ revVnd: nextM * 1_000_000 });
            }}
          />

          <FmRevPerCvLockRow
            revPerCvM={displayedRevPerCvM}
            locked={revPerCvLocked}
            matureCvs={fm.matureCvs}
            rookieCvs={input.rookieCvs}
            revVnd={input.revVnd}
            onToggleLock={handleToggleRevLock}
            onChangeRevPerCvM={handleRevPerCvChange}
          />

          <AppleStepperRow
            icon={<Users className="h-3.5 w-3.5 text-neutral-500" />}
            label="Quân số sàn"
            infoSlot={<FmInfoTrigger guideId="ctrl-cvs" label="Quân số sàn" />}
            hint="Tách 2 FM khi ≥13 CV chính thức & ≥650M"
            value={input.cvs}
            min={6}
            max={18}
            suffix=" CV"
            onChange={handleCvsChange}
          />

          <FmGrowthControlsSection input={input} fm={fm} onChange={handleGrowthChange} />

          <FmHubModePanel input={input} fm={fm} onChange={onChange} />

          <div className="space-y-1.5 border-t border-black/5 pt-2 dark:border-white/10">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300">
              <span>Cấp bậc FM &amp; Lương cứng nền</span>
              <FmInfoTrigger guideId="ctrl-fm-level" label="Cấp bậc FM" />
            </div>
            <AppleSegmented<string>
              ariaLabel="Chọn bậc FM"
              value={String(input.fmLevel)}
              onChange={(next) => onChange({ fmLevel: Number(next) as FmLevel })}
              options={[
                { value: '1', label: 'FM 1 · 8M' },
                { value: '2', label: 'FM 2 · 9M' },
                { value: '3', label: 'FM 3 · 10M' },
              ]}
              className="w-full"
            />
          </div>

          <AppleSliderRow
            id="fm-work-days"
            icon={<CalendarCheck className="h-3.5 w-3.5 text-blue-500" />}
            label="Ngày công thực tế"
            infoSlot={<FmInfoTrigger guideId="ctrl-workdays" label="Ngày công thực tế" />}
            valueText={`${input.workDays}/26`}
            value={input.workDays}
            min={16}
            max={26}
            step={1}
            onChange={(workDays) => onChange({ workDays })}
          />

          {fm.fmCount === 2 ? (
            <AppleStepperRow
              icon={<UserCheck className="h-3.5 w-3.5 text-emerald-500" />}
              label="Cover ca đồng đội"
              infoSlot={<FmInfoTrigger guideId="ctrl-cover" label="Cover ca đồng đội" />}
              hint="+400K / ca khi sàn có 2 FM"
              value={input.coverShifts}
              min={0}
              max={6}
              onChange={(coverShifts) => onChange({ coverShifts })}
            />
          ) : null}

          <AppleStepperRow
            icon={<CloudRain className="h-3.5 w-3.5 text-rose-500" />}
            label="Mây Đen Google Maps"
            infoSlot={<FmInfoTrigger guideId="ctrl-worms" label="Mây Đen Google Maps" />}
            hint={`Cầu Vồng: ${input.butterflies} · Mây Đen ròng: ${fm.netWorms}`}
            value={input.worms}
            min={0}
            max={5}
            onChange={(worms) => onChange({ worms })}
          />

          <AppleStepperRow
            icon={<Sun className="h-3.5 w-3.5 text-amber-500" />}
            label="Cầu Vồng (Sửa 5★)"
            infoSlot={<FmInfoTrigger guideId="ctrl-butterflies" label="Cầu Vồng (Sửa 5★)" />}
            hint="Gỡ 1 Mây Đen hoặc cộng 1★ Maps"
            value={input.butterflies}
            min={0}
            max={3}
            onChange={(butterflies) => onChange({ butterflies })}
          />

          <AppleStepperRow
            icon={<Clock className="h-3.5 w-3.5 text-amber-500" />}
            label="Trễ xử lý 24–48h"
            infoSlot={<FmInfoTrigger guideId="ctrl-late" label="Trễ xử lý 24–48h" />}
            hint="-200K vào Quỹ Sao"
            value={input.late24To48Count}
            min={0}
            max={4}
            onChange={(late24To48Count) => onChange({ late24To48Count })}
          />

          <AppleStepperRow
            icon={<ShieldAlert className="h-3.5 w-3.5 text-rose-500" />}
            label="Mất Khiên Tuần"
            infoSlot={<FmInfoTrigger guideId="ctrl-shields" label="Mất Khiên Tuần" />}
            hint={`Hiệu lực: ${fm.effectiveShieldsLost}/4 khiên (-25%/khiên)${fm.bondingShieldPenaltyCount > 0 ? ' · +1 thiếu Tiệc MXH' : ''}`}
            value={input.shieldsLost}
            min={0}
            max={4}
            onChange={(shieldsLost) => onChange({ shieldsLost })}
          />

          <AppleStepperRow
            icon={<Wallet className="h-3.5 w-3.5 text-violet-500" />}
            label="Ca tư vấn (Fun Fund)"
            infoSlot={<FmInfoTrigger guideId="ctrl-funfund" label="Ca tư vấn (Fun Fund)" />}
            hint="80K / ca · Nạp Quỹ Shop (Rollover)"
            value={input.consultShifts}
            min={0}
            max={12}
            onChange={(consultShifts) => onChange({ consultShifts })}
          />

          <AppleStepperRow
            icon={<Trophy className="h-3.5 w-3.5 text-amber-500" />}
            label="Weekly Quest đạt (tháng)"
            infoSlot={<FmInfoTrigger guideId="ctrl-weekly-quest" label="Weekly Quest đạt" />}
            hint={`${formatK(input.weeklyQuestRewardVnd)} / quest → +${formatM(fm.weeklyQuestFundVnd, 1)} vào Quỹ Shop`}
            value={input.weeklyQuestsCompletedInMonth}
            min={0}
            max={16}
            onChange={(weeklyQuestsCompletedInMonth) => onChange({ weeklyQuestsCompletedInMonth })}
          />
        </AppleSurface>

        {/* 8 Star Pillars */}
        <div className={compact ? 'space-y-2.5' : 'col-span-7 grid grid-cols-2 content-start gap-3'}>
          {PILLAR_DISPLAY_ORDER.map((pillarKey) => {
            const pillar = PILLAR_SPECS.find((p) => p.key === pillarKey);
            if (!pillar) return null;
            return (
              <FmPillarCard
                key={pillar.key}
                pillar={pillar}
                breakdown={fm.pillarBreakdowns.find((b) => b.key === pillar.key)}
                cvs={fm.matureCvs}
                metrics={metrics}
                autonomyPct={input.autonomyPct}
                cvllKeyholders={input.cvllKeyholders}
                ceoHrMeetingsPerWeek={input.ceoHrMeetingsPerWeek}
                ceoHrGatePassed={fm.ceoHrGatePassed}
                bondingDinnerOrganized={input.bondingDinnerOrganized}
                bondingHasSocialCheckin={input.bondingHasSocialCheckin}
                bondingParticipationPct={input.bondingParticipationPct}
                onAutonomyChange={handleAutonomyChange}
                onCeoHrChange={(ceoHrMeetingsPerWeek) => onChange({ ceoHrMeetingsPerWeek })}
                onBondingChange={(patch) => onChange(patch)}
                onMetricChange={handleMetricChange}
                onSelectStar={handleSelectStar}
              />
            );
          })}
          <AppleSurface
            className={compact ? 'space-y-2 p-4' : 'col-span-2 flex flex-wrap items-center justify-between gap-3 p-4'}
          >
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
              </span>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-white">
                  <span>Tổng Quỹ 8 Trụ Sao ({fm.totalEffectiveStars}/24★)</span>
                  <FmInfoTrigger guideId="summary-total-stars" label="Tổng Quỹ 8 Trụ Sao" />
                </div>
                <div className="text-[11px] font-normal text-neutral-400 dark:text-neutral-500 tabular-nums">
                  1★ {formatM(fm.sum1StarBudgetVnd, 2)} · 2★ {formatM(fm.sum2StarBudgetVnd, 2)} · 3★{' '}
                  {formatM(fm.sum3StarBudgetVnd, 2)}
                </div>
              </div>
            </div>

            <div className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-neutral-100/90 px-3 text-xs dark:bg-neutral-800/80">
              <span className="text-neutral-500 dark:text-neutral-400">Tự lái Lễ Tết:</span>
              <span
                className={`font-semibold ${
                  fm.holidayAutopilotUnlocked
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-neutral-400 dark:text-neutral-500'
                }`}
              >
                {fm.holidayAutopilotUnlocked ? 'Đã mở khóa' : 'Cần ≥2★ Tự lái'}
              </span>
            </div>
          </AppleSurface>
        </div>
      </div>
    </div>
  );
}
