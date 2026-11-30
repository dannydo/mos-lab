'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Info, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import {
  consumeImpersonationRedirectNotice,
  getImpersonationServerSnapshot,
  getImpersonationStateSnapshot,
  subscribeImpersonationState,
} from '../../lib/impersonation';

/**
 * Renders the global 1px red viewport indicator while impersonating another user,
 * plus any one-shot permission redirect notice captured across reloads.
 */
export const ImpersonationViewportFrame: React.FC = () => {
  const snapshot = useSyncExternalStore(
    subscribeImpersonationState,
    getImpersonationStateSnapshot,
    getImpersonationServerSnapshot
  );
  const { themeMode = 'dark' } = useTheme();
  const isDark = themeMode === 'dark';
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const pending = consumeImpersonationRedirectNotice();
    if (!pending) return;
    setNotice(pending);
    const timer = window.setTimeout(() => {
      setNotice(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      {snapshot.isImpersonating && (
        <div
          data-testid="impersonation-viewport-frame"
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-[9999] border border-red-500"
        />
      )}

      {notice && (
        <div
          role="status"
          data-testid="impersonation-redirect-notice"
          className={`fixed top-3 left-1/2 -translate-x-1/2 z-[10000] max-w-[calc(100vw-24px)] sm:max-w-md px-3.5 py-2.5 rounded-xl border shadow-xl flex items-center gap-2.5 text-xs font-semibold ${
            isDark
              ? 'bg-slate-900/95 border-amber-500/40 text-slate-100'
              : 'bg-white/95 border-amber-300 text-slate-800'
          }`}
        >
          <Info className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="leading-snug">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Đóng thông báo"
            className={`p-1 rounded-lg shrink-0 cursor-pointer transition-colors ${
              isDark ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};

export default ImpersonationViewportFrame;
