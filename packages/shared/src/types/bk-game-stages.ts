export type BkGameCadenceType = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

export type BkGameStageMode = 'SINGLE' | 'PERSONAL_CUMULATIVE' | 'TEAM_CUMULATIVE';

export type BkGameProgressionMode = 'INDEPENDENT' | 'SEQUENTIAL_LOCK';

export type BkGamePayoutMode = 'FULL_PER_ACHIEVER' | 'SPLIT_POOL' | 'FIRST_TO_REACH';

export type BkGamePenaltyType = 'FUN' | 'MONETARY' | 'BOTH';

export type BkGameStageStatus = 'OPEN' | 'CLOSED';

export interface BkGameEntryRulesConfig {
  /** Mandatory plain-language condition for entering and qualifying in the game */
  summary: string;
  checklist?: string[];
  requireOptIn?: boolean;
  minCalls?: number | null;
  minDoneRate?: number | null;
  minScore?: number | null;
  exemptPenaltyIfTargetReached?: boolean;
}

export interface BkGameStage {
  id: number;
  gameId: number;
  stageOrder: number;
  name: string;
  shortName?: string | null;
  badgeEmoji?: string | null;
  themeKey: string;
  posterUrl?: string | null;
  targetScore: number;
  rewardAmount: number;
  deadlineAt: string;
  penaltyType: BkGamePenaltyType;
  penaltyDescription?: string | null;
  penaltyAmount: number;
  penaltyCompleted: boolean;
  penaltyCompletedAt?: string | null;
  penaltyCompletedNote?: string | null;
  penaltyAssigneeStaffId?: number | null;
  status: BkGameStageStatus;
}

export interface BkGameStageInput {
  id?: number;
  stageOrder: number;
  name: string;
  shortName?: string | null;
  badgeEmoji?: string | null;
  themeKey?: string;
  posterUrl?: string | null;
  targetScore: number;
  rewardAmount: number;
  deadlineAt: string;
  penaltyType?: BkGamePenaltyType;
  penaltyDescription?: string | null;
  penaltyAmount?: number;
}

export interface BkGameStageParticipantSnapshot {
  staffId: number;
  staffName: string;
  avatar?: string | null;
  scoreAtDeadline: number;
  isUnlocked: boolean;
  rewardEarned: number;
  isLastPlace: boolean;
  isEligible: boolean;
  ineligibleReason?: string | null;
}

export interface BkGameStageProgress extends BkGameStage {
  isDeadlinePassed: boolean;
  isCurrentFocus: boolean;
  achievers: BkGameStageParticipantSnapshot[];
  lastPlaceParticipants: BkGameStageParticipantSnapshot[];
  snapshots: BkGameStageParticipantSnapshot[];
}

export interface BkGameParticipantStageSummary {
  staffId: number;
  stagesUnlocked: number;
  totalEarnedReward: number;
  nextStageOrder: number | null;
  nextStageName: string | null;
  nextStageTarget: number | null;
  nextStageReward: number | null;
  nextStageDeadlineAt: string | null;
  gapToNextStage: number;
  isPenaltyRiskNow: boolean;
  isEligible: boolean;
  ineligibleReason?: string | null;
}

export interface BkGameStageSummary {
  totalMaxRewardPerPerson: number;
  stages: BkGameStageProgress[];
  activeStageOrder: number | null;
  participantSummaries: BkGameParticipantStageSummary[];
}

export interface BkGameCloneInput {
  title?: string;
  startDate?: string;
  endDate?: string;
  shiftPeriod?: boolean;
  resetStatusToActive?: boolean;
  copyParticipants?: boolean;
}

export interface BkGameCheerInput {
  staffId: number;
  emoji?: 'heart' | 'fuel' | 'clap';
}

export interface BkGameCheerResponse {
  staffId: number;
  cheersCount: number;
}

export interface BkGameOptInResponse {
  staffId: number;
  optedIn: boolean;
  optedInAt: string;
}

export interface BkGameStagePenaltyUpdateInput {
  penaltyCompleted: boolean;
  penaltyCompletedNote?: string | null;
  penaltyAssigneeStaffId?: number | null;
}

export interface BkGameWorldThemeMeta {
  key: string;
  label: string;
  shortLabel: string;
  emoji: string;
  imagePath: string;
}

export const DEFAULT_BK_GAME_WORLD_THEMES: BkGameWorldThemeMeta[] = [
  {
    key: 'cover',
    label: 'Cover Tổng · Vinh Quang',
    shortLabel: 'Cover Tổng',
    emoji: '🏆',
    imagePath: '/images/bk-games/cover-default.webp',
  },
  {
    key: 'stage-1',
    label: 'Chặng 01 · Bờ Biển Thần Tiên',
    shortLabel: 'C1 Biển',
    emoji: '🏝️',
    imagePath: '/images/bk-games/stage-1.webp',
  },
  {
    key: 'stage-2',
    label: 'Chặng 02 · Học Viện Đua Xe',
    shortLabel: 'C2 Học Viện',
    emoji: '🏎️',
    imagePath: '/images/bk-games/stage-2.webp',
  },
  {
    key: 'stage-3',
    label: 'Chặng 03 · Đại Lộ Ánh Trăng',
    shortLabel: 'C3 Ánh Trăng',
    emoji: '🌙',
    imagePath: '/images/bk-games/stage-3.webp',
  },
  {
    key: 'stage-4',
    label: 'Chặng 04 · Đấu Trường La Mã',
    shortLabel: 'C4 La Mã',
    emoji: '🏛️',
    imagePath: '/images/bk-games/stage-4.webp',
  },
  {
    key: 'stage-5',
    label: 'Chặng 05 · Công Viên Khủng Long',
    shortLabel: 'C5 Khủng Long',
    emoji: '🦖',
    imagePath: '/images/bk-games/stage-5.webp',
  },
  {
    key: 'stage-6',
    label: 'Chặng 06 · Thành Phố Tương Lai',
    shortLabel: 'C6 Tương Lai',
    emoji: '🤖',
    imagePath: '/images/bk-games/stage-6.webp',
  },
  {
    key: 'stage-7',
    label: 'Chặng 07 · Đường Đua Sao Băng',
    shortLabel: 'C7 Sao Băng',
    emoji: '☄️',
    imagePath: '/images/bk-games/stage-7.webp',
  },
  {
    key: 'stage-8',
    label: 'Chặng 08 · Đỉnh Cao Tốc Độ',
    shortLabel: 'C8 Đỉnh Cao',
    emoji: '👑',
    imagePath: '/images/bk-games/stage-8.webp',
  },
];
