import React from 'react';
import { AppIcon } from '../../ui/AppIcon';
import { removeVietnameseTones, type SafeAny } from '@mos-lab/shared';
import { getEcosystemApps } from '../../../config/ecosystem-nav';
import type { SidebarGroupConfig, SidebarItemConfig } from '../../../config/sidebar.config';
import type { SidebarEcosystemModel } from './sidebarNavTypes';

export interface SearchableSidebarEntry {
  key: string;
  label: string;
  breadcrumb: string;
  href: string;
  icon?: React.ReactNode;
  badgeCount?: number;
  action?: 'open-bible' | 'open-feedback' | 'open-chat';
  isExternal?: boolean;
  searchText: string;
}

export function buildSearchableSidebarEntries(params: {
  sidebarGroups: SidebarGroupConfig[];
  activeCampaigns?: SafeAny[];
  academySidebarCampaigns?: SafeAny[];
  showCustomCampaigns?: boolean;
  campaignVisibility?: Record<string, boolean>;
  ecosystemModel?: SidebarEcosystemModel;
}): SearchableSidebarEntry[] {
  const {
    sidebarGroups,
    activeCampaigns = [],
    academySidebarCampaigns = [],
    showCustomCampaigns = true,
    campaignVisibility = {},
    ecosystemModel,
  } = params;

  const entries: SearchableSidebarEntry[] = [];
  const seenKeys = new Set<string>();
  const byHref = new Map<string, SearchableSidebarEntry>();

  let hasNycParent = false;
  let hasAcademyCampaigns = false;
  let nycIcon: React.ReactNode;
  let academyIcon: React.ReactNode;

  const pushEntry = (entry: Omit<SearchableSidebarEntry, 'searchText'>, extraKeywords: string[] = []) => {
    if (seenKeys.has(entry.key)) return;
    seenKeys.add(entry.key);
    const searchText = removeVietnameseTones([entry.label, entry.breadcrumb, ...extraKeywords].join(' '));
    const existing = byHref.get(entry.href);
    if (existing) {
      // Keep the dashboard label and its search aliases when a service opens the same page.
      existing.searchText += ' ' + searchText;
      existing.badgeCount ??= entry.badgeCount;
      return;
    }
    const result = { ...entry, searchText };
    byHref.set(entry.href, result);
    entries.push(result);
  };

  const walkItems = (items: SidebarItemConfig[], parents: string[]) => {
    for (const item of items) {
      if (item.key === 'nyc-parent') {
        hasNycParent = true;
        nycIcon = item.icon;
      }
      if (item.key === 'academy-campaigns-parent' || item.key === 'academy-campaigns') {
        hasAcademyCampaigns = true;
        academyIcon = item.icon;
      }
      if (item.children?.length) {
        walkItems(item.children, [...parents, item.label]);
        continue;
      }
      if (!item.path) continue;
      pushEntry(
        {
          key: item.key,
          label: item.label,
          breadcrumb: parents.join(' · '),
          href: item.path,
          icon: item.icon,
          badgeCount: item.badgeCount,
        },
        item.keywords || []
      );
    }
  };

  for (const group of sidebarGroups) {
    walkItems(group.items, [group.groupTitle]);
  }

  // Include remaining non-deleted NYC campaigns so users can jump to campaign #6+ or paused campaigns via search
  if (hasNycParent && showCustomCampaigns && Array.isArray(activeCampaigns)) {
    for (const campaign of activeCampaigns) {
      const slug = String(campaign?.slug || '').trim();
      const name = String(campaign?.name || '').trim();
      if (!slug || !name || campaign?.status === 'DELETED') continue;
      if (campaignVisibility[slug] === false) continue;
      if (campaign?.id !== undefined && campaignVisibility[String(campaign.id)] === false) continue;
      pushEntry(
        {
          key: `nyc-campaign-${slug}`,
          label: name,
          breadcrumb: 'KHÁCH HÀNG & CHIẾN DỊCH · Chiến dịch NYC',
          href: `/dashboard/nyc/campaigns/${slug}`,
          icon: nycIcon,
        },
        ['nyc', 'chien dich', slug]
      );
    }
  }

  // Include remaining non-deleted Academy campaigns in instant search
  if (hasAcademyCampaigns && Array.isArray(academySidebarCampaigns)) {
    for (const campaign of academySidebarCampaigns) {
      const slug = String(campaign?.slug || '').trim();
      const name = String(campaign?.name || '').trim();
      if (!slug || !name || campaign?.status === 'DELETED') continue;
      pushEntry(
        {
          key: `academy-campaign-${slug}`,
          label: name,
          breadcrumb: 'ACADEMY · Chiến dịch',
          href: `/dashboard/academy-leads/campaigns/${slug}`,
          icon: academyIcon,
        },
        ['academy', 'chien dich', slug]
      );
    }
  }

  // Include authorized Ecosystem destinations & utility apps
  if (ecosystemModel) {
    const aliases: Record<string, string> = {
      ios: 'tu van thanh toan checkout',
      chat: 'tin nhan noi bo mai ai',
      general: 'trang chu crm tong quan',
      calendar: 'lich hen noi bo lich hop',
      reports: 'mos reports bao cao',
      bible: 'kinh thanh quy tac quiz',
      mission: 'nhiem vu ticket',
      inventory: 'kho vat tu',
    };
    for (const app of getEcosystemApps(ecosystemModel)) {
      pushEntry(
        {
          key: `eco-${app.key}`,
          label: app.label,
          breadcrumb: `Ứng dụng mOS · ${app.subtitle}`,
          href: app.href,
          icon: React.createElement(AppIcon, { icon: app.icon, size: 'sm' }),
          badgeCount: app.badgeCount,
          action: app.key === 'chat' ? 'open-chat' : 'action' in app ? app.action : undefined,
        },
        [aliases[app.key] || '']
      );
      if ('secondaryAction' in app && app.secondaryAction) {
        pushEntry(
          {
            key: `eco-${app.secondaryAction.key}`,
            label: app.secondaryAction.label,
            breadcrumb: `Ứng dụng mOS · ${app.label}`,
            href: app.secondaryAction.href,
            icon: React.createElement(AppIcon, { icon: app.secondaryAction.icon, size: 'sm' }),
          },
          ['quet ma qr kho vat tu']
        );
      }
    }

    for (const footer of ecosystemModel.footerActions || []) {
      pushEntry(
        {
          key: `eco-${footer.key}`,
          label: footer.label,
          breadcrumb: `Tiện ích · ${footer.subtitle}`,
          href: footer.href,
          icon: React.createElement(AppIcon, { icon: footer.icon, size: 'sm' }),
          badgeCount: footer.badgeCount,
          action: footer.action === 'open-feedback' ? 'open-feedback' : undefined,
        },
        ['bao loi gop y phan hoi ticket']
      );
    }
  }

  return entries;
}

export function filterSidebarEntries(entries: SearchableSidebarEntry[], query: string): SearchableSidebarEntry[] {
  const normalized = removeVietnameseTones(query);
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return entries.filter((entry) => tokens.every((token) => entry.searchText.includes(token)));
}
