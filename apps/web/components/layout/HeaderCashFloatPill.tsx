'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Wallet } from 'lucide-react';
import {
  canAccessIosConsultationApp,
  canManageBranchCashFloat,
  type ActorCashFloatSummaryDto,
  type SafeAny,
  type StaffCashFloatOverviewDto,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';
import { AppIcon } from '../ui/AppIcon';

interface HeaderCashFloatPillProps {
  user: SafeAny;
}

export const HeaderCashFloatPill: React.FC<HeaderCashFloatPillProps> = ({ user }) => {
  const role = String(user?.role || '').trim();
  const teamCodes = Array.isArray(user?.teamCodes) ? user.teamCodes : undefined;
  const isTrainingMentee = Boolean(user?.isTrainingMentee);
  const canManage = canManageBranchCashFloat(role);
  const canSelfFloat = !canManage && canAccessIosConsultationApp(role, teamCodes, isTrainingMentee);

  const [overview, setOverview] = useState<StaffCashFloatOverviewDto | null>(null);
  const [mySummary, setMySummary] = useState<ActorCashFloatSummaryDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id || (!canManage && !canSelfFloat)) return;

    if (canManage) {
      void apiClient.cashFloat
        .getAdminOverview()
        .then((res) => {
          if (!cancelled) setOverview(res.overview);
        })
        .catch(() => {});
    } else if (canSelfFloat) {
      void apiClient.cashFloat
        .getMyWallet('since_sweep')
        .then((res) => {
          if (!cancelled) setMySummary(res.summary);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [user?.id, canManage, canSelfFloat]);

  if (canManage) {
    const overdue = overview?.overdueSweepCount || 0;
    const open = overview?.openSweepCount || 0;
    const cls =
      overdue > 0
        ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
        : open > 0
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
          : 'border-slate-300/60 dark:border-neutral-700 bg-black/5 dark:bg-white/5 text-slate-700 dark:text-neutral-200';
    const label = overdue > 0 ? `Quỹ CN · ${overdue} quá hạn` : open > 0 ? `Quỹ CN · ${open} chờ duyệt` : 'Quỹ CN';

    return (
      <Link
        href="/dashboard/finance/cash-float"
        data-testid="header-cash-float-pill"
        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold tabular-nums transition hover:opacity-85 ${cls}`}
      >
        <AppIcon icon={Wallet} size="action" />
        <span>{label}</span>
      </Link>
    );
  }

  if (canSelfFloat && mySummary?.hasWallet) {
    const isPending = mySummary.status === 'PENDING_ACCEPTANCE';
    const needsSweep = mySummary.needsSweepSoon;
    const cls =
      isPending || needsSweep
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    const label = isPending
      ? `Nhận quỹ ${Math.round(mySummary.baseFloatAmount / 1000)}K`
      : needsSweep
        ? `Nộp QR ${Math.round(mySummary.excessAmount / 1000)}K`
        : `Ví: ${Math.round(mySummary.currentBalance / 1000)}K`;

    return (
      <Link
        href="/dashboard/my-cash-float"
        data-testid="header-cash-float-pill"
        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold tabular-nums transition hover:opacity-85 ${cls}`}
      >
        <AppIcon icon={Wallet} size="action" />
        <span>{label}</span>
      </Link>
    );
  }

  return null;
};
