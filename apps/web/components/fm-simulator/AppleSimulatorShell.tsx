'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRightLeft, ExternalLink, Monitor, Moon, RotateCcw, Smartphone, Sun } from 'lucide-react';
import { MosAppLauncher } from '../layout/MosAppLauncher';
import { useTheme } from '../../context/ThemeContext';
import '../../app/dashboard/career-path/career-theme.css';
import './fm-simulator.css';

export interface StudioTabItem<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly shortLabel: string;
  readonly icon: React.ReactNode;
}

interface AppleSimulatorShellProps<T extends string> {
  readonly title: string;
  readonly subtitle: string;
  readonly standaloneMobile: boolean;
  readonly embedded?: boolean;
  readonly mobileHref: string;
  readonly peerLink?: { readonly href: string; readonly label: string };
  readonly tabs: readonly StudioTabItem<T>[];
  readonly activeTab: T;
  readonly onTabChange: (tab: T) => void;
  readonly onReset: () => void;
  readonly renderPanel: (compact: boolean) => React.ReactNode;
}

export function AppleSimulatorShell<T extends string>({
  title,
  subtitle,
  standaloneMobile,
  embedded = false,
  mobileHref,
  peerLink,
  tabs,
  activeTab,
  onTabChange,
  onReset,
  renderPanel,
}: AppleSimulatorShellProps<T>) {
  const { themeMode, toggleTheme } = useTheme();
  const [previewPhone, setPreviewPhone] = useState(false);

  const isPhoneFrame = standaloneMobile || previewPhone;

  const tabBarContent = (
    <div role="tablist" aria-label={title} className="flex flex-nowrap items-center gap-1 overflow-x-auto">
      {tabs.map((tab) => {
        const selected = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={`sim-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={`sim-panel-${tab.id}`}
            onClick={() => onTabChange(tab.id)}
            className={`fm-apple-tab cp-tab inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium whitespace-nowrap ${
              isPhoneFrame ? 'flex-1' : ''
            }`}
          >
            {tab.icon}
            <span>{isPhoneFrame ? tab.shortLabel : tab.label}</span>
          </button>
        );
      })}
    </div>
  );

  if (standaloneMobile) {
    return (
      <div className="career-theme-scope fm-apple-sim fm-mobile-scroll cp-shell min-h-dvh pb-28">
        <header className="cp-header sticky top-0 z-30 px-4 py-3">
          <div className="mx-auto flex max-w-[430px] items-center justify-between gap-2">
            <MosAppLauncher currentApp="general" />
            <div className="min-w-0 flex-1">
              <h1 className="cp-text truncate text-base font-semibold tracking-tight">{title}</h1>
              <p className="cp-text-muted truncate text-[11px] font-normal">{subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-label="Đặt lại mặc định"
                onClick={onReset}
                className="cp-btn-secondary inline-flex h-11 w-11 items-center justify-center rounded-full"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Đổi giao diện Sáng / Tối"
                onClick={toggleTheme}
                className="cp-btn-secondary inline-flex h-11 w-11 items-center justify-center rounded-full"
              >
                {themeMode === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        <main
          id={`sim-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`sim-tab-${activeTab}`}
          className="mx-auto max-w-[430px] px-4 pt-4"
        >
          {renderPanel(true)}
        </main>

        <nav aria-label="Điều hướng dưới" className="fm-safe-bottom fixed inset-x-0 bottom-0 z-40 px-4 pt-2">
          <div className="cp-surface mx-auto max-w-[400px] rounded-2xl px-2 py-1 shadow-lg backdrop-blur-2xl">
            {tabBarContent}
          </div>
        </nav>
      </div>
    );
  }

  return (
    <div
      className={
        embedded
          ? 'career-theme-scope fm-apple-sim w-full space-y-4'
          : 'career-theme-scope fm-apple-sim cp-shell mx-auto max-w-7xl space-y-5 p-3 sm:p-6'
      }
    >
      <header className="cp-surface flex flex-col justify-between gap-3 rounded-2xl px-5 py-4 backdrop-blur-xl sm:flex-row sm:items-center">
        <div>
          <h1 className="cp-text text-lg font-semibold tracking-tight">{title}</h1>
          <p className="cp-text-muted text-xs font-normal">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tabBarContent}

          <div className="cp-segmented inline-flex items-center gap-1 rounded-xl p-1">
            <button
              type="button"
              aria-pressed={!previewPhone}
              aria-label="Chế độ Desktop"
              onClick={() => setPreviewPhone(false)}
              className="cp-tab inline-flex h-10 w-10 items-center justify-center rounded-lg"
            >
              <Monitor className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-pressed={previewPhone}
              aria-label="Xem trước iPhone 12 Pro"
              onClick={() => setPreviewPhone(true)}
              className="cp-tab inline-flex h-10 w-10 items-center justify-center rounded-lg"
            >
              <Smartphone className="h-4 w-4" />
            </button>
          </div>

          {!embedded && peerLink ? (
            <Link
              href={peerLink.href}
              className="cp-btn-secondary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>{peerLink.label}</span>
            </Link>
          ) : null}

          <Link
            href={mobileHref}
            target="_blank"
            className="cp-btn-secondary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">iPhone View</span>
          </Link>

          <button
            type="button"
            aria-label="Đặt lại mặc định"
            onClick={onReset}
            className="cp-btn-secondary inline-flex h-11 w-11 items-center justify-center rounded-xl"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </header>

      {previewPhone ? (
        <div className="flex justify-center py-2">
          <div className="cp-shell w-[390px] max-w-full rounded-[44px] border-8 border-slate-700 p-3 shadow-2xl dark:border-slate-600">
            <div className="mx-auto mb-3 h-5 w-32 rounded-full bg-slate-800 dark:bg-slate-600" />
            <div
              id={`sim-panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`sim-tab-${activeTab}`}
              className="fm-mobile-scroll max-h-[760px] space-y-4 overflow-y-auto px-1 pb-4"
            >
              {renderPanel(true)}
            </div>
          </div>
        </div>
      ) : (
        <div id={`sim-panel-${activeTab}`} role="tabpanel" aria-labelledby={`sim-tab-${activeTab}`}>
          {renderPanel(false)}
        </div>
      )}
    </div>
  );
}
