'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, MapPin, Trophy } from 'lucide-react';
import {
  isAdminOrSuperAdminRole,
  type FmBranchCode,
  type FmMapsFmScoreboard,
  type FmMapsRosterGroup,
} from '@mos-lab/shared';
import { AppleSimulatorShell, type StudioTabItem } from './AppleSimulatorShell';
import { FmGuideProvider } from './FmInfoGuideModal';
import { FmCockpitView, type FmPresetKey } from './FmCockpitView';
import { FmQuestsAndDinnerHub } from './FmQuestsAndDinnerHub';
import { FmGoogleMapsHub } from '../fm-maps/FmGoogleMapsHub';
import { RulesBlueprintView } from './RulesBlueprintView';
import {
  BRANCH_SPECS,
  DEFAULT_PILLAR_METRICS,
  DEFAULT_SIMULATOR_INPUT,
  SimulatorInput,
  createMetricsForUniformStar,
  createUniformStars,
  simulateFm,
} from './fm-simulator.engine';

type FmTab = 'maps' | 'cockpit' | 'quests' | 'rules';

const FM_TABS: readonly StudioTabItem<FmTab>[] = [
  {
    id: 'maps',
    label: 'Google Maps Live',
    shortLabel: 'Maps Live',
    icon: <MapPin className="h-4 w-4" />,
  },
  {
    id: 'cockpit',
    label: 'Mô Phỏng FM',
    shortLabel: 'Mô phỏng',
    icon: <Award className="h-4 w-4" />,
  },
  {
    id: 'quests',
    label: 'Quest & Tiệc Tháng',
    shortLabel: 'Quest',
    icon: <Trophy className="h-4 w-4" />,
  },
  {
    id: 'rules',
    label: 'Quy Chế FM',
    shortLabel: 'Quy chế',
    icon: <BookOpen className="h-4 w-4" />,
  },
];

export function FmSimulatorStudio({
  standaloneMobile = false,
  embedded = false,
}: {
  readonly standaloneMobile?: boolean;
  readonly embedded?: boolean;
}) {
  const [input, setInput] = useState<SimulatorInput>(DEFAULT_SIMULATOR_INPUT);
  const [activeTab, setActiveTab] = useState<FmTab>('cockpit');
  const [canViewPnl, setCanViewPnl] = useState(false);

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem('mos_user');
      if (!rawUser) return;
      const parsed = JSON.parse(rawUser) as { role?: string | null };
      setCanViewPnl(isAdminOrSuperAdminRole(parsed?.role));
    } catch {
      setCanViewPnl(false);
    }
  }, []);

  const fmResult = useMemo(() => simulateFm(input), [input]);
  const spec = BRANCH_SPECS[input.branch];

  const handleChange = (patch: Partial<SimulatorInput>) => {
    setInput((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyPreset = (preset: FmPresetKey) => {
    setInput((prev) => {
      if (preset === 'dt-2star') {
        return {
          ...DEFAULT_SIMULATOR_INPUT,
          pillarMetrics: createMetricsForUniformStar(2, DEFAULT_SIMULATOR_INPUT.cvs),
          pillarMaxRewards: prev.pillarMaxRewards,
        };
      }
      if (preset === 'dt-3star') {
        return {
          ...DEFAULT_SIMULATOR_INPUT,
          branch: 'dt',
          revVnd: 800_000_000,
          cvs: 16,
          autonomyPct: 60,
          cvllKeyholders: 2,
          bondingDinnerOrganized: true,
          bondingHasSocialCheckin: true,
          bondingParticipationPct: 90,
          weeklyQuestsCompletedInMonth: 12,
          stars: createUniformStars(3),
          pillarMetrics: createMetricsForUniformStar(3, 16),
          pillarMaxRewards: prev.pillarMaxRewards,
        };
      }
      if (preset === 'ep-1fm') {
        return {
          ...DEFAULT_SIMULATOR_INPUT,
          branch: 'ep',
          revVnd: BRANCH_SPECS.ep.presetDefaultRev,
          cvs: BRANCH_SPECS.ep.presetDefaultCvs,
          autonomyPct: 50,
          cvllKeyholders: 1,
          bondingDinnerOrganized: true,
          bondingHasSocialCheckin: true,
          bondingParticipationPct: 80,
          stars: createUniformStars(2),
          pillarMetrics: createMetricsForUniformStar(2, BRANCH_SPECS.ep.presetDefaultCvs),
          pillarMaxRewards: prev.pillarMaxRewards,
        };
      }
      return {
        ...DEFAULT_SIMULATOR_INPUT,
        branch: 'dt',
        revVnd: 340_000_000,
        cvs: 8,
        autonomyPct: 25,
        cvllKeyholders: 0,
        bondingDinnerOrganized: false,
        bondingHasSocialCheckin: false,
        bondingParticipationPct: 0,
        weeklyQuestsCompletedInMonth: 4,
        stars: { ...createUniformStars(1), autonomy: 0, bonding: 0 },
        pillarMetrics: createMetricsForUniformStar(1, 8),
        pillarMaxRewards: prev.pillarMaxRewards,
      };
    });
  };

  return (
    <FmGuideProvider>
      <AppleSimulatorShell<FmTab>
        title="Mô Phỏng Lương FM 8★"
        subtitle={`${spec.name} · ${input.cvs} CV · ${fmResult.fmCount} FM`}
        standaloneMobile={standaloneMobile}
        embedded={embedded}
        mobileHref="/fm-simulator"
        peerLink={!embedded && canViewPnl ? { href: '/dashboard/pnl-simulator', label: 'P&L Studio' } : undefined}
        tabs={FM_TABS}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onReset={() => setInput(DEFAULT_SIMULATOR_INPUT)}
        renderPanel={(compact) =>
          activeTab === 'maps' ? (
            <FmGoogleMapsHub
              branch={input.branch}
              compact={compact}
              onBranchChange={(nextBranch: FmBranchCode) => handleChange({ branch: nextBranch })}
              onApplyFmToSimulator={(scoreboard: FmMapsFmScoreboard, group?: FmMapsRosterGroup) => {
                setInput((prev) => {
                  const nextCvs = Math.max(1, scoreboard.totalCvs || group?.totalCvs || prev.cvs);
                  const nextRookies = Math.max(0, Math.min(nextCvs - 1, scoreboard.rookieCvs));
                  return {
                    ...prev,
                    branch: group?.branchCode || prev.branch,
                    cvs: nextCvs,
                    rookieCvs: nextRookies,
                    worms: scoreboard.darkCloudCount,
                    butterflies: scoreboard.rainbowCount,
                    late24To48Count: scoreboard.late24To48Count,
                    lateOver48Count: scoreboard.lateOver48Count,
                    shieldsLost: scoreboard.shieldsLostFromMaps,
                    stars: {
                      ...prev.stars,
                      maps: scoreboard.rawStarFromReviews,
                    },
                    pillarMetrics: {
                      ...(prev.pillarMetrics ?? DEFAULT_PILLAR_METRICS),
                      mapsReviews5Star: scoreboard.verified5StarCount,
                    },
                  };
                });
                setActiveTab('cockpit');
              }}
            />
          ) : activeTab === 'cockpit' ? (
            <FmCockpitView
              input={input}
              fm={fmResult}
              compact={compact}
              onChange={handleChange}
              onApplyPreset={handleApplyPreset}
            />
          ) : activeTab === 'quests' ? (
            <FmQuestsAndDinnerHub branch={input.branch} compact={compact} />
          ) : (
            <RulesBlueprintView compact={compact} mode="fm" />
          )
        }
      />
    </FmGuideProvider>
  );
}
