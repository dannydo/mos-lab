'use client';

import React from 'react';
import { AppIcon } from '../../ui/AppIcon';
import type { EcosystemNavigateHandler, SidebarEcosystemModel } from './sidebarNavTypes';

interface SidebarFooterDockProps {
  ecosystemModel: SidebarEcosystemModel;
  themeMode: string;
  onEcosystemNavigate: EcosystemNavigateHandler;
}

export const SidebarFooterDock: React.FC<SidebarFooterDockProps> = ({
  ecosystemModel,
  themeMode,
  onEcosystemNavigate,
}) => {
  const isDark = themeMode === 'dark';
  const bibleItem = ecosystemModel.suiteApps.find((item) => item.key === 'bible');
  const feedbackItem = ecosystemModel.footerActions?.find((item) => item.key === 'feedback');
  const actions = [
    bibleItem ? { ...bibleItem, shortDisplay: 'Kinh Thánh' } : null,
    feedbackItem ? { ...feedbackItem, shortDisplay: 'Báo lỗi & Góp ý' } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  if (actions.length === 0) return null;

  return (
    <div
      data-testid="sidebar-footer-dock"
      className={`sticky bottom-0 z-10 mt-auto px-2.5 py-2 border-t ${
        isDark ? 'border-white/[0.08] bg-[#0b0f19]/95' : 'border-slate-900/[0.08] bg-white/95'
      } backdrop-blur-sm`}
    >
      <div className={`grid gap-1.5 ${actions.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {actions.map((item) => {
          const Icon = item.icon;
          const hasBadge = (item.badgeCount ?? 0) > 0;
          return (
            <button
              key={item.key}
              type="button"
              data-sidebar-footer-action={item.key}
              title={item.label}
              onClick={() => onEcosystemNavigate(item.key, item.href, item.action)}
              className={`px-2 py-1.5 rounded-lg border flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-colors cursor-pointer min-w-0 active:scale-[0.98] ${
                isDark
                  ? 'bg-white/[0.03] border-white/[0.08] text-slate-200 hover:bg-white/[0.08] hover:border-amber-400/40'
                  : 'bg-slate-50 border-slate-200/90 text-slate-700 hover:bg-slate-100 hover:border-amber-400/50'
              }`}
            >
              <AppIcon icon={Icon} size={13} className="shrink-0 text-amber-500" />
              <span className="truncate">{item.shortDisplay}</span>
              {hasBadge ? (
                <span className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9.5px] font-extrabold tabular-nums shrink-0">
                  {item.badgeCount! > 99 ? '99+' : item.badgeCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
};
