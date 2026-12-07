import type React from 'react';
import { removeVietnameseTones, type SafeAny } from '@mos-lab/shared';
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
  const seenHrefs = new Set<string>();

  let hasNycParent = false;
  let hasAcademyCampaigns = false;
  let nycIcon: React.ReactNode;
  let academyIcon: React.ReactNode;

  const pushEntry = (entry: Omit<SearchableSidebarEntry, 'searchText'>, extraKeywords: string[] = []) => {
    const cleanHref = entry.href ? entry.href.split('#')[0] || entry.href : '';
    if (seenKeys.has(entry.key)) return;
    if (cleanHref && !cleanHref.startsWith('#') && seenHrefs.has(entry.href)) return;
    seenKeys.add(entry.key);
    if (entry.href && !entry.href.startsWith('#')) {
      seenHrefs.add(entry.href);
    }
    const rawText = [entry.label, entry.breadcrumb, ...extraKeywords].filter(Boolean).join(' ');
    entries.push({
      ...entry,
      searchText: removeVietnameseTones(rawText),
    });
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
    for (const app of ecosystemModel.coreApps) {
      if (app.key === 'general') continue;
      pushEntry(
        {
          key: `eco-${app.key}`,
          label: app.label,
          breadcrumb: `Ứng dụng liên kết · ${app.subtitle}`,
          href: app.href,
          badgeCount: app.badgeCount,
          action: app.key === 'chat' ? 'open-chat' : undefined,
        },
        [app.subtitle, app.key === 'ios' ? 'tu van thanh toan qr' : 'tin nhan noi bo mai ai']
      );
    }

    for (const suite of ecosystemModel.suiteApps) {
      if (suite.comingSoon) continue;
      if (suite.key === 'wings-garden' || suite.key === 'bible') {
        pushEntry(
          {
            key: `eco-${suite.key}`,
            label: suite.label,
            breadcrumb: `Hệ sinh thái · ${suite.subtitle}`,
            href: suite.href,
            badgeCount: suite.badgeCount,
            action: suite.action === 'open-bible' ? 'open-bible' : undefined,
          },
          [suite.subtitle, suite.key === 'bible' ? 'kinh thanh quy tac quiz' : 'thien duong noi long']
        );
      }
      if (suite.secondaryAction) {
        pushEntry(
          {
            key: `eco-${suite.secondaryAction.key}`,
            label: suite.secondaryAction.label,
            breadcrumb: 'Hệ sinh thái · mOS Kho',
            href: suite.secondaryAction.href,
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
