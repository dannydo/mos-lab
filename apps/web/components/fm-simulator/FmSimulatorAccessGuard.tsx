'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import { canAccessFmSimulator } from '@mos-lab/shared';
import { useDashboardAuthAndGuard } from '../layout/useDashboardAuthAndGuard';

export function FmSimulatorAccessGuard({
  guardPathname,
  children,
}: {
  readonly guardPathname: string;
  readonly children: React.ReactNode;
}) {
  const { user, loading } = useDashboardAuthAndGuard(guardPathname);

  if (loading) {
    return (
      <div className="career-theme-scope cp-shell flex min-h-dvh items-center justify-center">
        <div className="cp-text-muted text-xs font-medium">Đang kiểm tra quyền...</div>
      </div>
    );
  }

  if (!canAccessFmSimulator(user?.role, user?.teamCodes)) {
    return (
      <div className="career-theme-scope cp-shell flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="cp-surface inline-flex h-12 w-12 items-center justify-center rounded-2xl">
          <Lock className="cp-text-muted h-5 w-5" />
        </span>
        <h1 className="cp-text text-base font-semibold">Không có quyền truy cập</h1>
        <p className="cp-text-muted max-w-xs text-xs">Chỉ dành cho CC, CVL, CVLL, FM &amp; Admin.</p>
      </div>
    );
  }

  return <>{children}</>;
}
