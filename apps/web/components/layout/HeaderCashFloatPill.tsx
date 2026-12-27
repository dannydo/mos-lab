'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { theme } from 'antd';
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

interface HeaderCashFloatAction {
  href: string;
  label: string;
  status: 'default' | 'warning' | 'error' | 'success';
}

export function useHeaderCashFloatAction(user: SafeAny): HeaderCashFloatAction | null {
  const role = String(user?.role || '').trim();
  const teamCodes = Array.isArray(user?.teamCodes) ? user.teamCodes : undefined;
  const isTrainingMentee = Boolean(user?.isTrainingMentee);
  const canManage = canManageBranchCashFloat(role);
  const canSelfFloat = !canManage && canAccessIosConsultationApp(role, teamCodes, isTrainingMentee);

  const userId = user?.id;
  const [overview, setOverview] = useState<{ userId: unknown; data: StaffCashFloatOverviewDto }>();
  const [wallet, setWallet] = useState<{ userId: unknown; data: ActorCashFloatSummaryDto }>();

  useEffect(() => {
    let cancelled = false;
    if (!userId || (!canManage && !canSelfFloat)) return;

    if (canManage) {
      void apiClient.cashFloat
        .getAdminOverview()
        .then((res) => {
          if (!cancelled) setOverview({ userId, data: res.overview });
        })
        .catch(() => {});
    } else if (canSelfFloat) {
      void apiClient.cashFloat
        .getMyWallet('since_sweep')
        .then((res) => {
          if (!cancelled) setWallet({ userId, data: res.summary });
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [userId, canManage, canSelfFloat]);

  if (canManage) {
    const summary = overview?.userId === userId ? overview?.data : undefined;
    const overdue = summary?.overdueSweepCount || 0;
    const open = summary?.openSweepCount || 0;
    return {
      href: '/dashboard/finance/cash-float',
      label: overdue > 0 ? `Quỹ CN · ${overdue} quá hạn` : open > 0 ? `Quỹ CN · ${open} chờ duyệt` : 'Quỹ CN',
      status: overdue > 0 ? 'error' : open > 0 ? 'warning' : 'default',
    };
  }

  const mySummary = wallet?.userId === userId ? wallet?.data : undefined;
  if (canSelfFloat && mySummary?.hasWallet) {
    const isPending = mySummary.status === 'PENDING_ACCEPTANCE';
    const needsSweep = mySummary.needsSweepSoon;
    const label = isPending
      ? `Nhận quỹ ${Math.round(mySummary.baseFloatAmount / 1000)}K`
      : needsSweep
        ? `Nộp QR ${Math.round(mySummary.excessAmount / 1000)}K`
        : `Ví: ${Math.round(mySummary.currentBalance / 1000)}K`;
    return { href: '/dashboard/my-cash-float', label, status: isPending || needsSweep ? 'warning' : 'success' };
  }

  return null;
}

export const HeaderCashFloatPill: React.FC<{ action: HeaderCashFloatAction }> = ({ action }) => {
  const { token } = theme.useToken();
  const { href, label, status } = action;
  const palette = {
    default: [token.colorBgContainer, token.colorBorder, token.colorTextSecondary],
    warning: [token.colorWarningBg, token.colorWarningBorder, token.colorWarningText],
    error: [token.colorErrorBg, token.colorErrorBorder, token.colorErrorText],
    success: [token.colorSuccessBg, token.colorSuccessBorder, token.colorSuccessText],
  };
  const [background, borderColor, color] = palette[status];

  return (
    <Link
      href={href}
      data-testid="header-cash-float-pill"
      className="dashboard-header-pill inline-flex items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold tabular-nums whitespace-nowrap transition hover:opacity-85"
      style={{ background, borderColor, color }}
    >
      <AppIcon icon={Wallet} size="action" />
      <span>{label}</span>
    </Link>
  );
};
