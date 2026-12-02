'use client';

import React from 'react';
import { HardHat, MapPin, Search, X } from 'lucide-react';
import { normalizeCareerBranchFilter } from '@mos-lab/shared';
import type { CareerBranchOption } from '../../career-path.constants';
import { LashIcon, WingRoleLabel } from '../IslandGameIcon';
import { MOBILE_ROLE_TABS } from './mobileStaffSheetTypesAndHelpers';

interface MobileStaffSheetControlsProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeRoleFilter: string;
  onRoleFilterChange: (role: string) => void;
  roleCounts: Record<string, number>;
  branchOptions: CareerBranchOption[];
  currentBranchFilter: string;
  onBranchFilterChange: (branch: string) => void;
}

export const MobileStaffSheetControls: React.FC<MobileStaffSheetControlsProps> = ({
  searchQuery,
  onSearchChange,
  activeRoleFilter,
  onRoleFilterChange,
  roleCounts,
  branchOptions,
  currentBranchFilter,
  onBranchFilterChange,
}) => (
  <div className="cp-header px-4 pt-3 pb-2.5 sticky top-0 z-20">
    {/* Search Bar */}
    <div className="relative mb-2.5">
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="Tìm tên, @username hoặc chi nhánh..."
        className="cp-input w-full rounded-xl px-3 py-2 pl-9 pr-8 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent-border)] focus:border-[var(--cp-accent)] transition-all"
      />
      <Search className="w-4 h-4 cp-text-muted absolute left-3 top-2.5 pointer-events-none" />
      {searchQuery && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          className="cp-btn-secondary absolute right-2.5 top-2.5 w-4 h-4 rounded-full flex items-center justify-center"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>

    {/* Role Filter Tabs (Horizontal Pill Rail) */}
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs font-bold py-0.5">
      {MOBILE_ROLE_TABS.map((tab) => {
        const isActive = activeRoleFilter === tab.key;
        const count = roleCounts[tab.key] ?? 0;
        return (
          <button
            key={tab.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onRoleFilterChange(tab.key)}
            className={`cp-pill px-3 py-1 rounded-xl text-[11px] font-bold transition-all shrink-0 cursor-pointer flex items-center gap-1 tabular-nums ${
              isActive ? 'shadow-xs font-black' : ''
            }`}
          >
            {tab.key === 'KTV' && (
              <span className="inline-flex items-center gap-1">
                <HardHat className="w-3 h-3 text-amber-500 shrink-0" />
                <span>KTV</span>
              </span>
            )}
            {tab.key === 'CV' && (
              <span className="inline-flex items-center gap-1">
                <LashIcon size={12} className="text-pink-400 shrink-0" />
                <span>CV</span>
              </span>
            )}
            {tab.key === 'CV_PLUS' && <WingRoleLabel text="CVL" iconSize={11} />}
            {tab.key === 'CV_PLUS_PLUS' && <WingRoleLabel text="CVLL" iconSize={11} />}
            {tab.key === 'ALL' && <span>Tất cả</span>}
            <span
              className={`text-[9px] px-1.5 py-0.2 rounded-full font-mono ${
                isActive ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-contrast)]' : 'cp-well cp-text-muted'
              }`}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>

    {/* Branch Filter Pills */}
    {branchOptions.length > 1 && (
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 mt-1.5 border-t cp-divider"
        role="group"
        aria-label="Lọc theo chi nhánh"
      >
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold cp-text-muted shrink-0">
          <MapPin className="w-3 h-3 cp-accent-text" />
        </span>
        {branchOptions.map((branch) => {
          const isActive =
            currentBranchFilter === branch.key ||
            (branch.key !== 'ALL' &&
              normalizeCareerBranchFilter(currentBranchFilter) !== 'ALL' &&
              normalizeCareerBranchFilter(currentBranchFilter) === normalizeCareerBranchFilter(branch.key));
          const label = branch.key === 'ALL' ? 'Tất cả chi nhánh' : branch.label;
          return (
            <button
              key={branch.key}
              type="button"
              data-testid={`mobile-branch-filter-${branch.key}`}
              aria-pressed={isActive}
              onClick={() => onBranchFilterChange(branch.key)}
              className={`cp-pill inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all shrink-0 cursor-pointer tabular-nums leading-none ${
                isActive ? 'shadow-xs font-black' : ''
              }`}
            >
              <span>{label}</span>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded-full font-mono leading-none ${
                  isActive ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-contrast)]' : 'cp-well cp-text-muted'
                }`}
              >
                {branch.count}
              </span>
            </button>
          );
        })}
      </div>
    )}
  </div>
);
