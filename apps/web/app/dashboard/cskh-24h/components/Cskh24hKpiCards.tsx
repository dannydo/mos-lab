'use client';

import React from 'react';
import { AlertTriangle, CalendarCheck2, CheckCircle2, PhoneCall, Sparkles, Users } from 'lucide-react';
import type { Cskh24hDrilldownFilter, Cskh24hSummary } from '@mos-lab/shared';
import { AppIcon, MetricGrid, type MetricGridItem } from '~/components/ui';

interface Cskh24hKpiCardsProps {
  summary?: Cskh24hSummary;
  loading: boolean;
  onQuickDrilldown: (filter: Cskh24hDrilldownFilter) => void;
}

export function Cskh24hKpiCards({ summary, loading, onQuickDrilldown }: Cskh24hKpiCardsProps) {
  const s = summary;

  const items: MetricGridItem[] = [
    {
      key: 'total-visits',
      title: 'Lượt làm mi hoàn thành',
      value: s?.totalVisits ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={Sparkles} size="md" />,
      subValue: s ? (
        <span>
          Mới: <strong className="tabular-nums">{s.newLashVisits.toLocaleString('vi-VN')}</strong> · Dặm:{' '}
          <strong className="tabular-nums">{s.refillLashVisits.toLocaleString('vi-VN')}</strong>
        </span>
      ) : null,
    },
    {
      key: 'called-24h',
      title: 'Gọi đúng hạn 24h (D+1)',
      value: s ? `${s.calledD1Rate}%` : '0%',
      loading,
      icon: <AppIcon icon={PhoneCall} size="md" className="text-sky-500" />,
      subValue: s ? (
        <button
          type="button"
          onClick={() => onQuickDrilldown('CALLED_72H')}
          className="cursor-pointer text-left text-xs text-sky-600 hover:underline dark:text-sky-400"
        >
          D+1: <strong className="tabular-nums">{s.calledD1.toLocaleString('vi-VN')}</strong> · ≤72h:{' '}
          <strong className="tabular-nums">
            {s.calledWithin72h.toLocaleString('vi-VN')} ({s.calledWithin72hRate}%)
          </strong>
        </button>
      ) : null,
    },
    {
      key: 'answered-rate',
      title: 'Bốc máy trong ≤72h',
      value: s ? `${s.answerRateOfCalled}%` : '0%',
      loading,
      icon: <AppIcon icon={CheckCircle2} size="md" className="text-emerald-500" />,
      subValue: s ? (
        <button
          type="button"
          onClick={() => onQuickDrilldown('ANSWERED')}
          className="cursor-pointer text-left text-xs text-emerald-600 hover:underline dark:text-emerald-400"
        >
          Nghe máy: <strong className="tabular-nums">{s.answeredWithin72h.toLocaleString('vi-VN')}</strong> (OmiCall:{' '}
          <strong className="tabular-nums">{s.omicallVerifiedVisits.toLocaleString('vi-VN')}</strong>)
        </button>
      ) : null,
    },
    {
      key: 'rebook-rate',
      title: 'Book lại ngay ngày gọi',
      value: s ? `${s.rebookRateOfAnswered}%` : '0%',
      loading,
      icon: <AppIcon icon={CalendarCheck2} size="md" className="text-violet-500" />,
      subValue: s ? (
        <button
          type="button"
          onClick={() => onQuickDrilldown('REBOOKED_CALL_DAY')}
          className="cursor-pointer text-left text-xs text-violet-600 hover:underline dark:text-violet-400"
        >
          <strong className="tabular-nums">{s.rebookedSameDayAsCall.toLocaleString('vi-VN')}</strong> ca (
          {s.rebookRateOfTotal}% tổng) · Shop D+0:{' '}
          <strong className="tabular-nums">{s.rebookedAtShopD0.toLocaleString('vi-VN')}</strong>
        </button>
      ) : null,
    },
    {
      key: 'issues-count',
      title: 'Vấn đề phát hiện',
      value: s?.issuesTotal ?? 0,
      format: 'number',
      loading,
      icon: <AppIcon icon={AlertTriangle} size="md" className="text-rose-500" />,
      subValue: s ? (
        <button
          type="button"
          onClick={() => onQuickDrilldown('HAS_ISSUE')}
          className="cursor-pointer text-left text-xs text-rose-600 hover:underline dark:text-rose-400"
        >
          <strong className="tabular-nums">{s.issueRateOfTotal}%</strong> tổng · Qua gọi:{' '}
          <strong className="tabular-nums">{s.issuesFromCalls}</strong> · BH ≤6n:{' '}
          <strong className="tabular-nums">{s.issuesFromWarrantyTicket6d}</strong>
        </button>
      ) : null,
    },
    {
      key: 'team-split',
      title: 'Telesales vs CSKH (≤72h)',
      value: s
        ? `${s.teams.TELESALES.calledWithin72h.toLocaleString('vi-VN')} / ${s.teams.CSKH.calledWithin72h.toLocaleString('vi-VN')}`
        : '0 / 0',
      loading,
      icon: <AppIcon icon={Users} size="md" className="text-amber-500" />,
      subValue: s ? (
        <span>
          Chỉ nhắn tin: <strong className="tabular-nums">{s.messageOnlyWithin72h}</strong> · Chưa gọi:{' '}
          <button
            type="button"
            onClick={() => onQuickDrilldown('NOT_CALLED')}
            className="cursor-pointer font-semibold text-amber-600 hover:underline dark:text-amber-400 tabular-nums"
          >
            {s.notCalledCount.toLocaleString('vi-VN')}
          </button>
        </span>
      ) : null,
    },
  ];

  return <MetricGrid items={items} columns={3} />;
}
