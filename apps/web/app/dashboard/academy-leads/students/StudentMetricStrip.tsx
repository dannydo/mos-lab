'use client';

import { BookOpenCheck, Clock, GraduationCap, Wallet } from 'lucide-react';
import type { AcademyStudentSummary } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';
import { formatVND } from '~/lib/format-utils';

export function StudentMetricStrip({ summary }: { summary: AcademyStudentSummary }) {
  const cards = [
    {
      key: 'total',
      icon: GraduationCap,
      boxClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
      label: 'Tổng Học viên',
      value: summary.total.toLocaleString('vi-VN'),
      sub: `${summary.graduatedCount} đã tốt nghiệp`,
      valueClass: 'text-slate-800 dark:text-slate-100',
      highlight: false,
    },
    {
      key: 'pending',
      icon: Clock,
      boxClass: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
      label: 'Chờ GV nhận lớp',
      value: summary.pendingTeacherCount.toLocaleString('vi-VN'),
      sub: 'Bàn giao 2 bước cần xác nhận',
      valueClass: 'text-amber-600 dark:text-amber-400',
      highlight: summary.pendingTeacherCount > 0,
    },
    {
      key: 'active',
      icon: BookOpenCheck,
      boxClass: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
      label: 'Đang học',
      value: summary.activeCount.toLocaleString('vi-VN'),
      sub: `${summary.enrolledWaitingCount} chờ nhập học`,
      valueClass: 'text-purple-600 dark:text-purple-400',
      highlight: false,
    },
    {
      key: 'debt',
      icon: Wallet,
      boxClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
      label: 'Còn công nợ học phí',
      value: formatVND(summary.totalDebtVnd),
      sub: `${summary.debtStudentCount} học viên còn nợ`,
      valueClass:
        summary.totalDebtVnd > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400',
      highlight: false,
    },
  ];

  return (
    <div className="academy-summary-metrics grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-3">
      {cards.map((card) => (
        <div
          key={card.key}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
            card.highlight
              ? 'border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30'
              : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60'
          }`}
        >
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.boxClass}`}>
            <AppIcon icon={card.icon} className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className={`text-sm font-bold tabular-nums truncate ${card.valueClass}`}>{card.value}</div>
            <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{card.sub}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
