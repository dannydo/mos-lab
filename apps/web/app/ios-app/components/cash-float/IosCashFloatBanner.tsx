'use client';

import React from 'react';
import type { ActorCashFloatSummaryDto } from '@mos-lab/shared';
import { AlertTriangle, CheckCircle2, ChevronRight, Wallet } from 'lucide-react';

interface IosCashFloatBannerProps {
  summary?: ActorCashFloatSummaryDto | null;
  isDark?: boolean;
  onOpenSheet: () => void;
}

export function IosCashFloatBanner({ summary, isDark = false, onOpenSheet }: IosCashFloatBannerProps) {
  if (!summary || !summary.hasWallet) {
    return null;
  }

  const isPendingAccept = summary.status === 'PENDING_ACCEPTANCE';
  const isOverdue = summary.overdueCount > 0 || summary.activeSweep?.status === 'OVERDUE';
  const isAiVerified = summary.activeSweep?.status === 'AI_VERIFIED';
  const needsSweep = summary.needsSweepSoon || Boolean(summary.activeSweep);

  const toneClass = isOverdue
    ? isDark
      ? 'bg-red-950/60 border-red-500/40 text-red-200'
      : 'bg-red-50 border-red-200 text-red-800'
    : isPendingAccept || (needsSweep && !isAiVerified)
      ? isDark
        ? 'bg-amber-950/50 border-amber-500/40 text-amber-200'
        : 'bg-amber-50 border-amber-200 text-amber-900'
      : isDark
        ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
        : 'bg-emerald-50 border-emerald-200 text-emerald-900';

  return (
    <button
      type="button"
      onClick={onOpenSheet}
      data-testid="ios-cash-float-banner"
      className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition active:scale-[0.99] cursor-pointer ${toneClass}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0">
          {isOverdue ? (
            <AlertTriangle className="w-4 h-4 text-red-500" />
          ) : isAiVerified ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          ) : (
            <Wallet className="w-4 h-4 text-amber-500" />
          )}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold truncate">
            {isPendingAccept
              ? `Nhận quỹ tiền mặt ${summary.baseFloatAmount.toLocaleString('vi-VN')}đ`
              : isOverdue
                ? `Quá hạn nộp quỹ ${(summary.activeSweep?.requiredAmount || summary.excessAmount).toLocaleString('vi-VN')}đ`
                : isAiVerified
                  ? `AI đã khớp bill ${(summary.activeSweep?.requiredAmount || summary.excessAmount).toLocaleString('vi-VN')}đ (Chờ kế toán duyệt)`
                  : summary.activeSweep
                    ? `Cần nộp quỹ ${(summary.activeSweep.requiredAmount || summary.excessAmount).toLocaleString('vi-VN')}đ trước 21:00`
                    : needsSweep
                      ? `Quỹ chạm ngưỡng ${summary.sweepThresholdAmount.toLocaleString('vi-VN')}đ — Nộp ${summary.excessAmount.toLocaleString('vi-VN')}đ`
                      : `Ví quỹ tiền mặt: ${summary.currentBalance.toLocaleString('vi-VN')}đ`}
          </div>
          <div className="text-[11px] opacity-80 tabular-nums truncate">
            {isPendingAccept
              ? 'Bấm để xác nhận đã nhận đủ tiền thối khách & bật chốt đơn nhanh'
              : `Quỹ gốc ${summary.baseFloatAmount.toLocaleString('vi-VN')}đ · Ngưỡng nộp ${summary.sweepThresholdAmount.toLocaleString('vi-VN')}đ`}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1 text-[11px] font-bold shrink-0">
        <span>{isPendingAccept ? 'Xác nhận' : needsSweep ? 'Nộp QR' : 'Chi tiết'}</span>
        <ChevronRight className="w-4 h-4" />
      </div>
    </button>
  );
}
