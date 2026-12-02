'use client';

import React from 'react';
import { ArrowRight, Award, Zap } from 'lucide-react';
import { IslandGameIcon } from './IslandGameIcon';

export interface CareerIslandData {
  id: string;
  name: string;
  sub: string;
  badge: string;
  icon: string;
  title: string;
  desc: string;
  focus: string;
  gateText: string;
  skills: Array<{ name: string; desc: string }>;
  perks: string[];
}

interface CareerRealmEncyclopediaProps {
  currentIslandData: CareerIslandData;
  onOpenFmSimulator?: () => void;
}

export const CareerRealmEncyclopedia: React.FC<CareerRealmEncyclopediaProps> = ({
  currentIslandData,
  onOpenFmSimulator,
}) => {
  return (
    <div className="cp-surface-flat rounded-3xl p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-pink-500/15 text-pink-700 dark:text-pink-300">
            {currentIslandData.badge}: {currentIslandData.name}
          </span>
          <h2 className="cp-text text-base font-black mt-1">{currentIslandData.title}</h2>
          <p className="cp-text-muted text-xs italic">&ldquo;{currentIslandData.desc}&rdquo;</p>
        </div>
        <div className="shrink-0 self-start sm:self-auto flex items-center gap-2.5">
          {currentIslandData.id === 'fm' && onOpenFmSimulator ? (
            <button
              type="button"
              onClick={onOpenFmSimulator}
              className="cp-btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold shadow-xs active:scale-95"
            >
              <Award className="h-3.5 w-3.5" />
              <span>Mở Mô Phỏng Lương FM 8★</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <IslandGameIcon islandId={currentIslandData.id} size="lg" isActive={true} />
        </div>
      </div>

      <div className="cp-divider grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t">
        {/* Sứ mệnh */}
        <div className="space-y-2">
          <div className="cp-text text-xs font-bold">🎯 Trọng tâm sứ mệnh</div>
          <div className="cp-text-muted text-[11px] leading-relaxed">{currentIslandData.focus}</div>
          <div className="pt-1">
            <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/25 text-[11px] text-purple-800 dark:text-purple-300">
              🎯 <strong>Cổng thăng cấp:</strong> {currentIslandData.gateText}
            </div>
          </div>
        </div>

        {/* Skills */}
        <div className="space-y-2">
          <div className="cp-text text-xs font-bold flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>Bộ kỹ năng cần luyện</span>
          </div>
          <div className="space-y-1.5">
            {currentIslandData.skills.map((skill, idx) => (
              <div key={idx} className="cp-well p-2 rounded-xl flex items-center justify-between">
                <div className="min-w-0 pr-2">
                  <div className="cp-text text-xs font-bold truncate">{skill.name}</div>
                  <div className="cp-text-muted text-[10px] truncate">{skill.desc}</div>
                </div>
                <span className="text-[9px] font-black text-pink-700 dark:text-pink-400 bg-pink-500/12 px-1.5 py-0.5 rounded-md font-mono border border-pink-500/30 shrink-0">
                  Lv.Max
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Perks */}
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
          <div className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-amber-500" />
            <span>Quyền lợi & Thu nhập mở khóa</span>
          </div>
          <ul className="text-[11px] text-amber-800 dark:text-amber-200 space-y-1.5 pl-4 list-disc">
            {currentIslandData.perks.map((perk, idx) => (
              <li key={idx}>{perk}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
