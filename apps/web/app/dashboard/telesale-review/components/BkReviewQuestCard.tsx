'use client';

import type { BkReviewAiSolutionItem } from '@mos-lab/shared';
import { Flame, Lightbulb, Target } from 'lucide-react';
import { StatusTag } from '../../../../components/ui';

interface BkReviewQuestCardProps {
  item: BkReviewAiSolutionItem;
  animateReveal?: boolean;
}

export function BkReviewQuestCard({ item, animateReveal = true }: BkReviewQuestCardProps) {
  const revealClass = animateReveal
    ? item.rank === 1
      ? 'bk-reveal-1'
      : item.rank === 2
        ? 'bk-reveal-2'
        : 'bk-reveal-3'
    : '';

  return (
    <div className={`bk-quest-card p-4 space-y-2.5 ${revealClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="bk-hero-badge px-2.5 py-0.5 rounded-full text-[11px] font-black tracking-wide">
            QUEST #{item.rank}
          </span>
          <span className="text-sm sm:text-base font-extrabold wings-num-ink">{item.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusTag status="gold" label={item.metricLink} />
          <StatusTag status="success" icon={<Flame className="w-3 h-3" />} label={item.expectedImpact} />
        </div>
      </div>

      <div className="bk-quest-action-box p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-purple-700 dark:text-purple-300">
          <Target className="w-3.5 h-3.5" />
          <span>Làm gì ngay hôm nay?</span>
        </div>
        <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 m-0 leading-relaxed">
          {item.actionDetail}
        </p>
      </div>

      <div className="wings-why-box p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] font-black wings-num-gold uppercase">
          <Lightbulb className="w-3.5 h-3.5" />
          <span>Vì sao bắt buộc làm vậy?</span>
        </div>
        <p className="text-xs text-slate-700 dark:text-slate-200 m-0 leading-relaxed">{item.whyMatters}</p>
      </div>
    </div>
  );
}
