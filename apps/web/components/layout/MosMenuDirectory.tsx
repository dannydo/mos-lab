'use client';

import React from 'react';
import { ChevronRight } from 'lucide-react';
import { isCvRole } from '@mos-lab/shared';
import { AppIcon } from '../ui/AppIcon';
import { useSidebarMenu } from './sidebar-nav/useSidebarMenu';
import { buildSearchableSidebarEntries, filterSidebarEntries } from './sidebar-nav/sidebarSearchUtils';
import type { SidebarEcosystemModel, SidebarNavProps } from './sidebar-nav/sidebarNavTypes';
import type { LauncherNavigate } from './MosAppGrid';

interface DirectoryProps extends Pick<SidebarNavProps, 'userRole' | 'teamCodes' | 'userIdentity'> {
  pathname: string;
  model: SidebarEcosystemModel;
  query: string;
  onNavigate: LauncherNavigate;
}

export function MosMenuDirectory({
  userRole,
  teamCodes,
  userIdentity,
  pathname,
  model,
  query,
  onNavigate,
}: DirectoryProps) {
  const menu = useSidebarMenu({
    userRole,
    teamCodes,
    userIdentity,
    pathname,
    isCvAccount: isCvRole(userRole),
    directory: true,
  });
  const ready = menu.visibilityStatus === 'ready';
  const entries = buildSearchableSidebarEntries({
    sidebarGroups: ready ? menu.orderedGroups : [],
    activeCampaigns: menu.activeCampaigns,
    academySidebarCampaigns: menu.academySidebarCampaigns,
    showCustomCampaigns: menu.showCustomCampaigns,
    campaignVisibility: menu.campaignVisibility,
    ecosystemModel: model,
  });
  const results = query.trim() ? filterSidebarEntries(entries, query) : entries;

  return (
    <nav aria-label="Tất cả menu" className="py-2">
      {!ready && (
        <p role="status" className="p-3 text-xs text-[var(--mos-text-muted)]">
          {menu.visibilityStatus === 'loading' ? 'Đang tải menu…' : 'Chưa tải được menu. Vui lòng mở lại để thử lại.'}
        </p>
      )}
      {ready && results.length === 0 && (
        <p role="status" className="p-4 text-sm text-center text-[var(--mos-text-muted)]">
          Không tìm thấy mục phù hợp
        </p>
      )}
      {results.map((entry, index) => {
        const group = entry.breadcrumb.split(' · ')[0];
        const nextGroup = group !== results[index - 1]?.breadcrumb.split(' · ')[0];
        return (
          <React.Fragment key={entry.key}>
            {nextGroup && (
              <h3 className="px-3 pt-3 pb-1 text-[11px] font-semibold text-[var(--mos-text-muted)]">{group}</h3>
            )}
            <button
              type="button"
              data-menu-key={entry.key}
              title={entry.breadcrumb}
              onClick={() =>
                onNavigate(
                  entry.href,
                  entry.action === 'open-chat' ? 'chat' : entry.key,
                  entry.action === 'open-chat' ? undefined : entry.action
                )
              }
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] font-medium cursor-pointer hover:bg-[var(--mos-surface-muted)] focus-visible:outline-[var(--mos-accent)]"
            >
              <span className="inline-flex size-5 shrink-0 items-center justify-center text-[var(--mos-text-muted)]">
                {entry.icon || <AppIcon icon={ChevronRight} size="sm" />}
              </span>
              <span className="min-w-0 flex-1 break-words">{entry.label}</span>
              {Boolean(entry.badgeCount) && (
                <span className="text-xs font-semibold tabular-nums">{entry.badgeCount}</span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );
}
