import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BkGame, BkGameDetailResponse } from '@mos-lab/shared';
import { BkIdolArenaView } from './BkIdolArenaView';

const apiMocks = vi.hoisted(() => ({
  cheerParticipant: vi.fn(),
  optInGame: vi.fn(),
  updateStagePenalty: vi.fn(),
  updateParticipantFee: vi.fn(),
}));

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    bk: {
      cheerParticipant: apiMocks.cheerParticipant,
      optInGame: apiMocks.optInGame,
      updateStagePenalty: apiMocks.updateStagePenalty,
      updateParticipantFee: apiMocks.updateParticipantFee,
    },
  },
}));

vi.mock('../BkAvatar', () => ({
  default: ({ name, src }: { name: string; src?: string | null }) => (
    <span data-testid="idol-avatar" data-src={src || ''}>
      {name}
    </span>
  ),
}));

function makeDecGame(): BkGame {
  return {
    id: 6,
    title: 'WINGS BOOKING RACE — Tháng 12/2026',
    description: '8 chặng đường đua tháng 12',
    gameType: 'INDIVIDUAL',
    metricType: 'DONE',
    cadenceType: 'MONTHLY',
    coverUrl: '/images/bk-games/cover-default.webp',
    stageMode: 'PERSONAL_CUMULATIVE',
    progressionMode: 'INDEPENDENT',
    payoutMode: 'FULL_PER_ACHIEVER',
    status: 'ACTIVE',
    startDate: '2026-12-01T00:00:00+07:00',
    endDate: '2026-12-31T23:59:59+07:00',
    targetScore: 400,
    entryFee: 0,
    rewardPool: 10500000,
    winnerCriteria: 'REACH_TARGET',
    entryRulesConfig: {
      summary: '4 chiến binh BK Telesales · Miễn phí 0đ · Mở khoá độc lập từng chặng.',
      requireOptIn: true,
      exemptPenaltyIfTargetReached: false,
    },
    createdByStaffId: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
  };
}

function makeDetail(game: BkGame): BkGameDetailResponse {
  return {
    game,
    leaderboard: [
      {
        id: 1,
        gameId: 6,
        staffId: 50670,
        staffName: 'Bích Phượng',
        betAmount: 0,
        score: 72,
        rank: 1,
        rewardAmount: 100000,
        status: 'ACTIVE',
        optedIn: true,
        cheersCount: 5,
      },
      {
        id: 2,
        gameId: 6,
        staffId: 52648,
        staffName: 'Thuý Kiều',
        betAmount: 0,
        score: 48,
        rank: 2,
        rewardAmount: 0,
        status: 'ACTIVE',
        optedIn: false,
        cheersCount: 2,
      },
    ],
    stageSummary: {
      totalMaxRewardPerPerson: 10500000,
      activeStageOrder: 1,
      stages: [
        {
          id: 101,
          gameId: 6,
          stageOrder: 1,
          name: 'Chặng 01 · Bờ Biển Thần Tiên',
          shortName: 'C1 Biển',
          badgeEmoji: '🏝️',
          themeKey: 'stage-1',
          posterUrl: '/images/bk-games/stage-1.webp',
          targetScore: 50,
          rewardAmount: 100000,
          deadlineAt: '2026-12-06T23:59:59+07:00',
          penaltyType: 'FUN',
          penaltyDescription: 'Làm DJ',
          penaltyAmount: 0,
          penaltyCompleted: false,
          status: 'OPEN',
          isDeadlinePassed: false,
          isCurrentFocus: true,
          achievers: [
            {
              staffId: 50670,
              staffName: 'Bích Phượng',
              scoreAtDeadline: 72,
              isUnlocked: true,
              rewardEarned: 100000,
              isLastPlace: false,
              isEligible: true,
            },
          ],
          lastPlaceParticipants: [
            {
              staffId: 52648,
              staffName: 'Thuý Kiều',
              scoreAtDeadline: 48,
              isUnlocked: false,
              rewardEarned: 0,
              isLastPlace: true,
              isEligible: true,
            },
          ],
          snapshots: [
            {
              staffId: 50670,
              staffName: 'Bích Phượng',
              scoreAtDeadline: 72,
              isUnlocked: true,
              rewardEarned: 100000,
              isLastPlace: false,
              isEligible: true,
            },
            {
              staffId: 52648,
              staffName: 'Thuý Kiều',
              scoreAtDeadline: 48,
              isUnlocked: false,
              rewardEarned: 0,
              isLastPlace: true,
              isEligible: true,
            },
          ],
        },
        {
          id: 102,
          gameId: 6,
          stageOrder: 2,
          name: 'Chặng 02 · Học Viện Đua Xe',
          shortName: 'C2 Học Viện',
          badgeEmoji: '🏎️',
          themeKey: 'stage-2',
          posterUrl: '/images/bk-games/stage-2.webp',
          targetScore: 100,
          rewardAmount: 400000,
          deadlineAt: '2026-12-13T23:59:59+07:00',
          penaltyType: 'FUN',
          penaltyDescription: 'Làm bình luận viên',
          penaltyAmount: 0,
          penaltyCompleted: false,
          status: 'OPEN',
          isDeadlinePassed: false,
          isCurrentFocus: false,
          achievers: [],
          lastPlaceParticipants: [],
          snapshots: [],
        },
      ],
      participantSummaries: [
        {
          staffId: 50670,
          stagesUnlocked: 1,
          totalEarnedReward: 100000,
          nextStageOrder: 2,
          nextStageName: 'Chặng 02 · Học Viện Đua Xe',
          nextStageTarget: 100,
          nextStageReward: 400000,
          nextStageDeadlineAt: '2026-12-13T23:59:59+07:00',
          gapToNextStage: 28,
          isPenaltyRiskNow: false,
          isEligible: true,
        },
        {
          staffId: 52648,
          stagesUnlocked: 0,
          totalEarnedReward: 0,
          nextStageOrder: 1,
          nextStageName: 'Chặng 01 · Bờ Biển Thần Tiên',
          nextStageTarget: 50,
          nextStageReward: 100000,
          nextStageDeadlineAt: '2026-12-06T23:59:59+07:00',
          gapToNextStage: 2,
          isPenaltyRiskNow: true,
          isEligible: true,
        },
      ],
    },
    stats: {
      totalParticipants: 2,
      totalTeams: 0,
      totalScore: 120,
      leaderScore: 72,
      timeRemainingSeconds: 864000,
      isExpired: false,
    },
  };
}

describe('BkIdolArenaView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.cheerParticipant.mockResolvedValue({ success: true, staffId: 50670, cheersCount: 6 });
    apiMocks.optInGame.mockResolvedValue({
      success: true,
      staffId: 52648,
      optedIn: true,
      optedInAt: new Date().toISOString(),
    });
  });

  it('renders Mockup 3 Idol Arena, 3 mandatory pillars, stages gallery, world switcher, and cheer interaction', async () => {
    const game = makeDecGame();
    const detail = makeDetail(game);
    const onRefresh = vi.fn();

    render(
      <BkIdolArenaView
        game={game}
        gameDetail={detail}
        unit="Đơn Done"
        secondsRemaining={864000}
        canManageGames={false}
        currentStaffId={52648}
        onRefreshGame={onRefresh}
        onOpenEditModal={vi.fn()}
        onOpenCloneModal={vi.fn()}
        onOpenFinalizeModal={vi.fn()}
      />
    );

    expect(screen.getByText('WINGS BOOKING RACE — Tháng 12/2026')).toBeInTheDocument();
    expect(screen.getByText('10.500.000đ')).toBeInTheDocument();
    expect(screen.getByTestId('bk-idol-three-pillars')).toHaveTextContent('ĐIỀU KIỆN THAM GIA');
    expect(screen.getByTestId('bk-idol-three-pillars')).toHaveTextContent('PHẦN THƯỞNG CHẶNG');
    expect(screen.getByTestId('bk-idol-three-pillars')).toHaveTextContent('HÌNH PHẠT VỀ CUỐI');

    // Opt-in button appears for participant 52648 because requireOptIn=true & optedIn=false
    const optInBtn = screen.getByTestId('bk-idol-opt-in-btn');
    fireEvent.click(optInBtn);
    await waitFor(() => expect(apiMocks.optInGame).toHaveBeenCalledWith(6));

    // Cheer button increments counter & calls API
    fireEvent.click(screen.getByTestId('cheer-heart-50670'));
    await waitFor(() => expect(apiMocks.cheerParticipant).toHaveBeenCalledWith(6, { staffId: 50670, emoji: 'heart' }));
    expect(screen.getByTestId('cheer-count-50670')).toHaveTextContent('6');

    // World switcher changes backdrop data-world
    fireEvent.click(screen.getByTestId('world-chip-stage-6'));
    expect(screen.getByTestId('bk-idol-backdrop')).toHaveAttribute('data-world', 'stage-6');

    // TV Mode toggle updates data-tv attribute
    fireEvent.click(screen.getByTestId('bk-idol-tv-toggle'));
    expect(screen.getByTestId('bk-idol-arena')).toHaveAttribute('data-tv', 'true');

    // Clicking a stage card opens the Stage Detail Modal
    fireEvent.click(screen.getByTestId('stage-card-1'));
    expect(await screen.findByText(/Thử thách về cuối: Làm DJ/)).toBeInTheDocument();
  });
});
