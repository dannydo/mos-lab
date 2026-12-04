import { FastifyInstance } from 'fastify';
import {
  BkGameCheerResponse,
  BkGameCloneInput,
  BkGameCreateInput,
  BkGameEntryRulesConfig,
  BkGameOptInResponse,
  BkGameParticipant,
  BkGameParticipantStageSummary,
  BkGameStage,
  BkGameStageParticipantSnapshot,
  BkGameStagePenaltyUpdateInput,
  BkGameStageProgress,
  BkGameStageSummary,
  SafeAny,
} from '@mos-lab/shared';
import { BaseBkGameRow, BaseBkGameStageRow, mapBkGameStageDto, parseEntryRulesConfig } from './bk-game-helpers.js';
import { fetchLiveScoresForWindow, fetchParticipantKpiGates } from './bk-game-live-scores.js';

/**
 * Validates that every game created through the Studio satisfies the 3 mandatory pillars:
 * (1) Điều Kiện Tham Gia, (2) Thưởng, (3) Hình Phạt.
 */
export function validateThreePillars(input: BkGameCreateInput): void {
  if (!input.enforceThreePillars) {
    return;
  }

  const hasEntryRule = Boolean(input.entryRulesConfig?.summary?.trim() || input.description?.trim());
  if (!hasEntryRule) {
    throw new Error('Mọi Game bắt buộc phải có Điều Kiện Tham Gia rõ ràng.');
  }

  const hasStageReward = Boolean(input.stages?.some((s) => Number(s.rewardAmount) > 0));
  const hasReward =
    hasStageReward ||
    Number(input.rewardPool || 0) > 0 ||
    Boolean(input.rewardDescription?.trim()) ||
    Boolean(input.doneBonusConfig?.length) ||
    Boolean(input.teamBookingDoneBonusConfig?.enabled && input.teamBookingDoneBonusConfig.tiers?.length) ||
    Boolean(input.teamKpiConfig && input.teamKpiConfig.rewardPerDay > 0);
  if (!hasReward) {
    throw new Error('Mọi Game bắt buộc phải có cơ cấu Phần Thưởng.');
  }

  const hasStagePenalty = Boolean(
    input.stages?.some((s) => Boolean(s.penaltyDescription?.trim()) || Number(s.penaltyAmount || 0) > 0)
  );
  const hasPenalty =
    hasStagePenalty ||
    Boolean(input.penaltyDescription?.trim()) ||
    Boolean(input.teamKpiConfig && input.teamKpiConfig.penaltyPerDay > 0);
  if (!hasPenalty) {
    throw new Error('Mọi Game bắt buộc phải có Hình Phạt (về cuối hoặc không đạt KPI).');
  }
}

/**
 * Pure date-shifter for cloning a game & stages to the next period.
 * - DAILY: +1 day
 * - WEEKLY: +7 days
 * - MONTHLY: +1 calendar month (safely clamped to target month end)
 * - CUSTOM: shifts by (endDate - startDate + 1 day) rounded to days
 */
export function shiftDateByCadence(date: Date, cadenceType: string, customSpanMs: number): Date {
  const shifted = new Date(date.getTime());
  if (cadenceType === 'DAILY') {
    shifted.setUTCDate(shifted.getUTCDate() + 1);
    return shifted;
  }
  if (cadenceType === 'WEEKLY') {
    shifted.setUTCDate(shifted.getUTCDate() + 7);
    return shifted;
  }
  if (cadenceType === 'MONTHLY') {
    const day = shifted.getUTCDate();
    shifted.setUTCDate(1);
    shifted.setUTCMonth(shifted.getUTCMonth() + 1);
    const maxDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
    shifted.setUTCDate(Math.min(day, maxDay));
    return shifted;
  }
  return new Date(date.getTime() + Math.max(86_400_000, customSpanMs));
}

/**
 * Pure evaluation engine for multi-stage progress, cumulative rewards, and last-place penalty zone.
 */
export function computeStageSummaryPure(params: {
  stages: BkGameStage[];
  participants: BkGameParticipant[];
  scoresByCutoffKey: Map<string, Map<number, number>>;
  kpiGatesByStaffId?: Map<number, { callCount: number; doneRate: number }>;
  entryRules?: BkGameEntryRulesConfig | null;
  entryFee: number;
  stageMode: string;
  progressionMode: string;
  payoutMode: string;
  now: Date;
}): BkGameStageSummary {
  const {
    stages,
    participants,
    scoresByCutoffKey,
    kpiGatesByStaffId,
    entryRules,
    entryFee,
    progressionMode,
    payoutMode,
    now,
  } = params;

  const sortedStages = [...stages].sort((a, b) => a.stageOrder - b.stageOrder);
  const previousUnlockedByStaff = new Map<number, boolean>(participants.map((p) => [p.staffId, true]));
  const stagesUnlockedCountByStaff = new Map<number, number>(participants.map((p) => [p.staffId, 0]));
  const totalEarnedByStaff = new Map<number, number>(participants.map((p) => [p.staffId, 0]));

  // Find current focus stage: first stage whose deadline hasn't passed yet, else the final stage
  let activeStageOrder: number | null = null;
  for (const s of sortedStages) {
    if (now.getTime() <= new Date(s.deadlineAt).getTime()) {
      activeStageOrder = s.stageOrder;
      break;
    }
  }
  if (activeStageOrder === null && sortedStages.length > 0) {
    activeStageOrder = sortedStages[sortedStages.length - 1].stageOrder;
  }

  // Check participant eligibility against entry rules
  const eligibilityByStaff = new Map<number, { isEligible: boolean; reason: string | null }>();
  for (const p of participants) {
    const reasons: string[] = [];
    if (entryRules?.requireOptIn && p.optedIn === false) {
      reasons.push('Chưa bấm tham gia');
    }
    if (entryFee > 0 && p.feePaid === false) {
      reasons.push('Chưa đóng phí vào sới');
    }
    const kpi = kpiGatesByStaffId?.get(p.staffId);
    if (entryRules?.minCalls && kpi && kpi.callCount < entryRules.minCalls) {
      reasons.push(`Gọi ${kpi.callCount}/${entryRules.minCalls}`);
    }
    if (entryRules?.minDoneRate && kpi && kpi.doneRate < entryRules.minDoneRate) {
      reasons.push(`Done ${kpi.doneRate}%/${entryRules.minDoneRate}%`);
    }
    if (entryRules?.minScore && p.score < entryRules.minScore) {
      reasons.push(`Điểm ${p.score}/${entryRules.minScore}`);
    }
    eligibilityByStaff.set(p.staffId, {
      isEligible: reasons.length === 0,
      reason: reasons.length > 0 ? reasons.join(' · ') : null,
    });
  }

  const stageProgressList: BkGameStageProgress[] = [];

  for (const stage of sortedStages) {
    const deadlineMs = new Date(stage.deadlineAt).getTime();
    const isDeadlinePassed = now.getTime() > deadlineMs;
    const cutoffKey = isDeadlinePassed ? `deadline:${stage.id}` : 'now';
    const cutoffScores = scoresByCutoffKey.get(cutoffKey) || new Map<number, number>();

    const eligibleList = participants.filter((p) => eligibilityByStaff.get(p.staffId)?.isEligible !== false);
    const poolForLastPlace = eligibleList.length > 0 ? eligibleList : participants;
    const minScoreInStage =
      poolForLastPlace.length > 0
        ? Math.min(...poolForLastPlace.map((p) => cutoffScores.get(p.staffId) ?? p.score ?? 0))
        : 0;

    // Raw unlock qualification before payout mode
    const rawQualifiedIds = new Set<number>();
    for (const p of participants) {
      const scoreAtDeadline = cutoffScores.get(p.staffId) ?? p.score ?? 0;
      const elig = eligibilityByStaff.get(p.staffId) ?? { isEligible: true, reason: null };
      const prevOk = progressionMode === 'SEQUENTIAL_LOCK' ? previousUnlockedByStaff.get(p.staffId) === true : true;
      const unlocked = elig.isEligible && prevOk && scoreAtDeadline >= stage.targetScore;
      if (unlocked) {
        rawQualifiedIds.add(p.staffId);
      }
      if (progressionMode === 'SEQUENTIAL_LOCK') {
        previousUnlockedByStaff.set(p.staffId, unlocked);
      }
    }

    // Determine payout allocation among qualified racers
    const qualifiedCount = rawQualifiedIds.size;
    let firstWinnerStaffId: number | null = null;
    if (payoutMode === 'FIRST_TO_REACH' && qualifiedCount > 0) {
      const topQualified = participants
        .filter((p) => rawQualifiedIds.has(p.staffId))
        .sort(
          (a, b) =>
            (cutoffScores.get(b.staffId) ?? b.score) - (cutoffScores.get(a.staffId) ?? a.score) ||
            a.staffName.localeCompare(b.staffName)
        )[0];
      firstWinnerStaffId = topQualified ? topQualified.staffId : null;
    }

    const snapshots: BkGameStageParticipantSnapshot[] = participants.map((p) => {
      const scoreAtDeadline = cutoffScores.get(p.staffId) ?? p.score ?? 0;
      const elig = eligibilityByStaff.get(p.staffId) ?? { isEligible: true, reason: null };
      const isUnlocked = rawQualifiedIds.has(p.staffId);

      let rewardEarned = 0;
      if (isUnlocked && stage.rewardAmount > 0) {
        if (payoutMode === 'SPLIT_POOL') {
          rewardEarned = Math.round(stage.rewardAmount / Math.max(1, qualifiedCount));
        } else if (payoutMode === 'FIRST_TO_REACH') {
          rewardEarned = firstWinnerStaffId === p.staffId ? stage.rewardAmount : 0;
        } else {
          rewardEarned = stage.rewardAmount;
        }
      }

      if (isUnlocked) {
        stagesUnlockedCountByStaff.set(p.staffId, (stagesUnlockedCountByStaff.get(p.staffId) || 0) + 1);
      }
      if (rewardEarned > 0) {
        totalEarnedByStaff.set(p.staffId, (totalEarnedByStaff.get(p.staffId) || 0) + rewardEarned);
      }

      const exemptIfReached = Boolean(entryRules?.exemptPenaltyIfTargetReached) && scoreAtDeadline >= stage.targetScore;
      const isLastPlace = participants.length > 1 && scoreAtDeadline === minScoreInStage && !exemptIfReached;

      return {
        staffId: p.staffId,
        staffName: p.staffName,
        avatar: p.avatar ?? null,
        scoreAtDeadline,
        isUnlocked,
        rewardEarned,
        isLastPlace,
        isEligible: elig.isEligible,
        ineligibleReason: elig.reason,
      };
    });

    snapshots.sort((a, b) => b.scoreAtDeadline - a.scoreAtDeadline || a.staffName.localeCompare(b.staffName));

    stageProgressList.push({
      ...stage,
      isDeadlinePassed,
      isCurrentFocus: stage.stageOrder === activeStageOrder,
      achievers: snapshots.filter((s) => s.isUnlocked),
      lastPlaceParticipants: snapshots.filter((s) => s.isLastPlace),
      snapshots,
    });
  }

  const currentFocusStage = stageProgressList.find((s) => s.stageOrder === activeStageOrder) || null;
  const focusLastPlaceIds = new Set(currentFocusStage?.lastPlaceParticipants.map((l) => l.staffId) || []);

  const participantSummaries: BkGameParticipantStageSummary[] = participants.map((p) => {
    const elig = eligibilityByStaff.get(p.staffId) ?? { isEligible: true, reason: null };
    const nextStage =
      stageProgressList.find(
        (s) => !s.achievers.some((a) => a.staffId === p.staffId) && new Date(s.deadlineAt).getTime() >= now.getTime()
      ) ||
      stageProgressList.find((s) => !s.achievers.some((a) => a.staffId === p.staffId)) ||
      null;

    return {
      staffId: p.staffId,
      stagesUnlocked: stagesUnlockedCountByStaff.get(p.staffId) || 0,
      totalEarnedReward: totalEarnedByStaff.get(p.staffId) || 0,
      nextStageOrder: nextStage ? nextStage.stageOrder : null,
      nextStageName: nextStage ? nextStage.name : null,
      nextStageTarget: nextStage ? nextStage.targetScore : null,
      nextStageReward: nextStage ? nextStage.rewardAmount : null,
      nextStageDeadlineAt: nextStage ? nextStage.deadlineAt : null,
      gapToNextStage: nextStage ? Math.max(0, nextStage.targetScore - p.score) : 0,
      isPenaltyRiskNow: focusLastPlaceIds.has(p.staffId),
      isEligible: elig.isEligible,
      ineligibleReason: elig.reason,
    };
  });

  const totalMaxRewardPerPerson = sortedStages.reduce((sum, s) => sum + s.rewardAmount, 0);

  return {
    totalMaxRewardPerPerson,
    stages: stageProgressList,
    activeStageOrder,
    participantSummaries,
  };
}

/**
 * Fetches live or deadline-frozen cutoff scores from legacy DB and evaluates all stages.
 */
export async function evaluateGameStages(
  fastify: FastifyInstance,
  game: BaseBkGameRow,
  stageRows: BaseBkGameStageRow[],
  participants: BkGameParticipant[],
  channelFilter: string,
  now = new Date()
): Promise<BkGameStageSummary | null> {
  if (stageRows.length === 0) {
    return null;
  }

  const stages = stageRows.map(mapBkGameStageDto);
  const staffIds = participants.map((p) => p.staffId);
  const entryRules = parseEntryRulesConfig(game.entryRulesConfig);
  const scoresByCutoffKey = new Map<string, Map<number, number>>();

  // Current scores map ("now") uses participant live scores directly
  scoresByCutoffKey.set('now', new Map(participants.map((p) => [p.staffId, p.score])));

  // For stages whose deadline has already passed (before min(now, game.endDate)), evaluate score as of stage.deadlineAt
  const pastStages = stages.filter((s) => now.getTime() > new Date(s.deadlineAt).getTime());
  if (game.status === 'ACTIVE' && pastStages.length > 0 && staffIds.length > 0) {
    const cutoffResults = await Promise.all(
      pastStages.map(async (stage) => {
        const scores = await fetchLiveScoresForWindow(
          fastify,
          game.metricType,
          game.startDate,
          new Date(stage.deadlineAt),
          staffIds,
          channelFilter
        );
        return { key: `deadline:${stage.id}`, scores };
      })
    );
    for (const item of cutoffResults) {
      scoresByCutoffKey.set(item.key, item.scores);
    }
  } else {
    for (const stage of pastStages) {
      scoresByCutoffKey.set(`deadline:${stage.id}`, new Map(participants.map((p) => [p.staffId, p.score])));
    }
  }

  let kpiGatesByStaffId: Map<number, { callCount: number; doneRate: number }> | undefined;
  if (game.status === 'ACTIVE' && staffIds.length > 0 && (entryRules?.minCalls || entryRules?.minDoneRate)) {
    const rawGates = await fetchParticipantKpiGates(
      fastify,
      game.startDate,
      now < game.endDate ? now : game.endDate,
      staffIds,
      channelFilter
    );
    kpiGatesByStaffId = new Map();
    for (const [sid, m] of rawGates.entries()) {
      kpiGatesByStaffId.set(sid, { callCount: m.callCount, doneRate: m.doneRate });
    }
  }

  return computeStageSummaryPure({
    stages,
    participants,
    scoresByCutoffKey,
    kpiGatesByStaffId,
    entryRules,
    entryFee: game.entryFee,
    stageMode: game.stageMode || 'PERSONAL_CUMULATIVE',
    progressionMode: game.progressionMode || 'INDEPENDENT',
    payoutMode: game.payoutMode || 'FULL_PER_ACHIEVER',
    now,
  });
}

/**
 * Clones an existing game (and all its stages + optional participants) to the next Daily/Weekly/Monthly period.
 */
export async function cloneGameToNextPeriod(
  fastify: FastifyInstance,
  sourceGameId: number,
  input: BkGameCloneInput,
  creatorStaffId: number
): Promise<number> {
  const source = await fastify.prisma.crm.crmBkGame.findUnique({
    where: { id: sourceGameId },
    include: {
      stages: { orderBy: { stageOrder: 'asc' } },
      participants: true,
    },
  });

  if (!source) {
    throw new Error(`Không tìm thấy Game với ID ${sourceGameId}`);
  }

  const cadence = source.cadenceType || 'CUSTOM';
  const customSpanMs = source.endDate.getTime() - source.startDate.getTime() + 1000;
  const shiftPeriod = input.shiftPeriod !== false;

  const newStartDate = input.startDate
    ? new Date(input.startDate)
    : shiftPeriod
      ? shiftDateByCadence(source.startDate, cadence, customSpanMs)
      : new Date(source.startDate);
  const newEndDate = input.endDate
    ? new Date(input.endDate)
    : shiftPeriod
      ? shiftDateByCadence(source.endDate, cadence, customSpanMs)
      : new Date(source.endDate);

  const deltaMs = newStartDate.getTime() - source.startDate.getTime();
  const entryRules = parseEntryRulesConfig(source.entryRulesConfig);
  const copyParticipants = input.copyParticipants !== false;

  const cloned = await fastify.prisma.crm.$transaction(async (tx) => {
    const g = await tx.crmBkGame.create({
      data: {
        title: input.title?.trim() || `${source.title} (Kỳ mới)`,
        description: source.description,
        gameType: source.gameType,
        metricType: source.metricType,
        allowedBookingChannels: source.allowedBookingChannels,
        targetScore: source.targetScore,
        startDate: newStartDate,
        endDate: newEndDate,
        status: input.resetStatusToActive === false ? 'DRAFT' : 'ACTIVE',
        entryFee: source.entryFee,
        rewardPool: source.rewardPool,
        rewardDescription: source.rewardDescription,
        penaltyDescription: source.penaltyDescription,
        winnerCriteria: source.winnerCriteria,
        doneBonusConfig: source.doneBonusConfig,
        teamKpiConfig: source.teamKpiConfig,
        teamBookingDoneBonusConfig: source.teamBookingDoneBonusConfig,
        cadenceType: source.cadenceType,
        coverUrl: source.coverUrl,
        entryRulesConfig: source.entryRulesConfig,
        stageMode: source.stageMode,
        progressionMode: source.progressionMode,
        payoutMode: source.payoutMode,
        isTemplate: false,
        createdByStaffId: creatorStaffId,
      },
    });

    for (const s of source.stages) {
      const newDeadline = shiftPeriod
        ? cadence === 'MONTHLY'
          ? shiftDateByCadence(s.deadlineAt, 'MONTHLY', customSpanMs)
          : new Date(s.deadlineAt.getTime() + deltaMs)
        : new Date(s.deadlineAt);
      await tx.crmBkGameStage.create({
        data: {
          gameId: g.id,
          stageOrder: s.stageOrder,
          name: s.name,
          shortName: s.shortName,
          badgeEmoji: s.badgeEmoji,
          themeKey: s.themeKey,
          posterUrl: s.posterUrl,
          targetScore: s.targetScore,
          rewardAmount: s.rewardAmount,
          deadlineAt: newDeadline,
          penaltyType: s.penaltyType,
          penaltyDescription: s.penaltyDescription,
          penaltyAmount: s.penaltyAmount,
          penaltyCompleted: false,
          status: 'OPEN',
        },
      });
    }

    if (copyParticipants) {
      for (const p of source.participants) {
        await tx.crmBkGameParticipant.create({
          data: {
            gameId: g.id,
            staffId: p.staffId,
            staffName: p.staffName,
            avatar: p.avatar,
            betAmount: source.entryFee,
            score: 0,
            rewardAmount: 0,
            status: 'ACTIVE',
            optedIn: !entryRules?.requireOptIn,
            optedInAt: entryRules?.requireOptIn ? null : new Date(),
            feePaid: false,
            cheersCount: 0,
          },
        });
      }
    }

    return g;
  });

  return cloned.id;
}

/**
 * Self opt-in for authenticated BK Telesales staff.
 */
export async function optInSelf(
  fastify: FastifyInstance,
  gameId: number,
  staffId: number
): Promise<BkGameOptInResponse> {
  const existing = await fastify.prisma.crm.crmBkGameParticipant.findUnique({
    where: { gameId_staffId: { gameId, staffId } },
  });

  if (!existing) {
    throw new Error('Bạn chưa nằm trong danh sách tham gia Game này. Liên hệ Admin để được thêm vào đường đua.');
  }

  const now = new Date();
  await fastify.prisma.crm.crmBkGameParticipant.update({
    where: { id: existing.id },
    data: { optedIn: true, optedInAt: now },
  });

  return {
    staffId,
    optedIn: true,
    optedInAt: now.toISOString(),
  };
}

/**
 * Increments cheer counter atomically on a participant card.
 */
export async function cheerParticipant(
  fastify: FastifyInstance,
  gameId: number,
  staffId: number
): Promise<BkGameCheerResponse> {
  const participant = await fastify.prisma.crm.crmBkGameParticipant.findUnique({
    where: { gameId_staffId: { gameId, staffId } },
  });
  if (!participant) {
    throw new Error('Không tìm thấy chiến binh trong Game này.');
  }

  const updated = await fastify.prisma.crm.crmBkGameParticipant.update({
    where: { id: participant.id },
    data: { cheersCount: { increment: 1 } },
    select: { staffId: true, cheersCount: true },
  });

  return {
    staffId: updated.staffId,
    cheersCount: updated.cheersCount,
  };
}

/**
 * Admin marks or unmarks completion of a stage penalty.
 */
export async function updateStagePenaltyStatus(
  fastify: FastifyInstance,
  gameId: number,
  stageId: number,
  input: BkGameStagePenaltyUpdateInput
): Promise<BkGameStage> {
  const stage = await fastify.prisma.crm.crmBkGameStage.findFirst({
    where: { id: stageId, gameId },
  });
  if (!stage) {
    throw new Error('Không tìm thấy chặng đua trong Game này.');
  }

  const data: SafeAny = {
    penaltyCompleted: input.penaltyCompleted,
    penaltyCompletedAt: input.penaltyCompleted ? new Date() : null,
  };
  if (input.penaltyCompletedNote !== undefined) {
    data.penaltyCompletedNote = input.penaltyCompletedNote;
  }
  if (input.penaltyAssigneeStaffId !== undefined) {
    data.penaltyAssigneeStaffId = input.penaltyAssigneeStaffId;
  }

  const updated = await fastify.prisma.crm.crmBkGameStage.update({
    where: { id: stageId },
    data,
  });

  return mapBkGameStageDto(updated);
}

/**
 * Admin marks whether a participant has paid their entry fee.
 */
export async function updateParticipantFeePaid(
  fastify: FastifyInstance,
  gameId: number,
  participantId: number,
  feePaid: boolean
): Promise<{ participantId: number; feePaid: boolean }> {
  const existing = await fastify.prisma.crm.crmBkGameParticipant.findFirst({
    where: { id: participantId, gameId },
  });
  if (!existing) {
    throw new Error('Không tìm thấy người chơi trong Game này.');
  }

  await fastify.prisma.crm.crmBkGameParticipant.update({
    where: { id: participantId },
    data: { feePaid },
  });

  return { participantId, feePaid };
}
