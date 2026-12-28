'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, List, UserCheck } from 'lucide-react';
import { getEcosystemApps, type EcosystemDestination, type EcosystemTone } from '../../config/ecosystem-nav';
import { AppIcon } from '../ui/AppIcon';
import type { SidebarEcosystemModel } from './sidebar-nav/sidebarNavTypes';

const iconColors: Record<EcosystemTone, string> = {
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300',
  cyan: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300',
};

export type LauncherNavigate = (href: string, key?: string, action?: 'open-bible' | 'open-feedback') => void;

interface MosAppGridProps {
  model: SidebarEcosystemModel;
  activeKey: EcosystemDestination['key'];
  onNavigate: LauncherNavigate;
  onClose: () => void;
  onShowDirectory: () => void;
  onImpersonate?: () => void;
}

function Count({ value = 0 }: { value?: number }) {
  if (value <= 0) return null;
  return (
    <span className="inline-flex items-center justify-center rounded-full bg-rose-600 px-1.5 min-w-5 h-5 text-white text-[11px] font-bold leading-none tabular-nums">
      {value > 99 ? '99+' : value}
      <span className="sr-only"> thông báo</span>
    </span>
  );
}

const utilityClass =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-xs font-semibold transition-colors hover:bg-[var(--mos-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--mos-accent)]';

export function MosAppGrid({ model, activeKey, onNavigate, onClose, onShowDirectory, onImpersonate }: MosAppGridProps) {
  const ios = model.coreApps.find((app) => app.key === 'ios');
  const onFollow = (event: React.MouseEvent, href: string, key: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      onClose();
      return;
    }
    event.preventDefault();
    onNavigate(href, key);
  };

  return (
    <>
      <nav aria-label="Ứng dụng mOS" className="grid grid-cols-3 gap-1 py-2">
        {getEcosystemApps(model).map((item) => {
          const active = activeKey === item.key;
          const isCore = model.coreApps.some((app) => app.key === item.key);
          const props = {
            'data-launcher-app': isCore ? item.key : undefined,
            'data-launcher-suite': isCore ? undefined : item.key,
            'aria-current': active ? ('page' as const) : undefined,
            title: item.label + ' · ' + item.subtitle,
            className: `flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center text-xs leading-tight cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--mos-accent)] ${
              active
                ? 'bg-[var(--mos-accent-soft)] font-bold ring-1 ring-inset ring-[var(--mos-accent)]'
                : 'font-medium hover:bg-[var(--mos-surface-muted)]'
            }`,
          };
          const content = (
            <>
              <span
                className={`relative inline-flex size-10 items-center justify-center rounded-2xl ${iconColors[item.tone]}`}
              >
                <AppIcon icon={item.icon} size="lg" />
                <span className="absolute -top-1 -right-2">
                  <Count value={item.badgeCount} />
                </span>
              </span>
              <span className="max-w-full text-balance">{item.label}</span>
            </>
          );
          if ('action' in item && item.action) {
            return (
              <button
                type="button"
                key={item.key}
                {...props}
                onClick={() => onNavigate(item.href, item.key, item.action)}
              >
                {content}
              </button>
            );
          }
          return (
            <Link
              key={item.key}
              {...props}
              href={item.href}
              prefetch={false}
              onClick={(event) => onFollow(event, item.href, item.key)}
            >
              {content}
            </Link>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={onShowDirectory}
        className="flex w-full min-h-11 items-center justify-center gap-2 rounded-full border border-[var(--mos-surface-border)] font-semibold text-sm cursor-pointer hover:bg-[var(--mos-surface-muted)] focus-visible:outline-[var(--mos-accent)]"
      >
        <AppIcon icon={List} size="sm" />
        Tất cả menu
      </button>

      <div className="mt-2">
        {model.suiteApps.map(
          ({ key, secondaryAction }) =>
            secondaryAction && (
              <Link
                key={secondaryAction.key}
                data-launcher-suite-secondary={key}
                className={utilityClass}
                href={secondaryAction.href}
                prefetch={false}
                onClick={(event) => onFollow(event, secondaryAction.href, secondaryAction.key)}
              >
                <AppIcon icon={secondaryAction.icon} size="sm" />
                {secondaryAction.label}
              </Link>
            )
        )}
        {ios && (
          <a
            href={ios.href}
            target="_blank"
            rel="noopener noreferrer"
            data-launcher-app-newtab="ios"
            className={utilityClass}
            aria-label="Mở Tư vấn tại sảnh ở tab độc lập"
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
                event.preventDefault();
                window.open(ios.href, '_blank', 'noopener,noreferrer');
              }
              onClose();
            }}
          >
            <AppIcon icon={ExternalLink} size="sm" />
            Mở Tư vấn tại sảnh ở tab mới
          </a>
        )}
        {model.footerActions?.map((item) => (
          <button
            key={item.key}
            type="button"
            data-launcher-suite={item.key}
            data-launcher-footer={item.key}
            className={utilityClass}
            onClick={() => onNavigate(item.href, item.key, item.action)}
          >
            <AppIcon icon={item.icon} size="sm" />
            {item.label}
            <Count value={item.badgeCount} />
          </button>
        ))}
        {onImpersonate && (
          <button
            type="button"
            data-testid="mos-launcher-impersonate-btn"
            onClick={onImpersonate}
            className={utilityClass}
          >
            <AppIcon icon={UserCheck} size="sm" />
            Đăng nhập với tư cách...
          </button>
        )}
      </div>
    </>
  );
}
