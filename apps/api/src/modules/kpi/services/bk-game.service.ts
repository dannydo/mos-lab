import { FastifyInstance } from 'fastify';
import {
  BkGame,
  BkGameCheerResponse,
  BkGameCloneInput,
  BkGameCreateInput,
  BkGameDetailResponse,
  BkGameFinalizeInput,
  BkGameListResponse,
  BkGameOptInResponse,
  BkGameParticipant,
  BkGameStage,
  BkGameStagePenaltyUpdateInput,
  BkGameTeamKpiSummary,
  BkGameUpdateInput,
} from '@mos-lab/shared';
import { syncGameDoneBonuses as syncGameDoneBonusesImpl } from './bk-game-service/bk-game-done-bonus.js';
import { computeTeamKpiSummary as computeTeamKpiSummaryImpl } from './bk-game-service/bk-game-team-kpi.js';
import { getGameDetail as getGameDetailImpl, getGames as getGamesImpl } from './bk-game-service/bk-game-queries.js';
import {
  cancelGame as cancelGameImpl,
  createGame as createGameImpl,
  finalizeGame as finalizeGameImpl,
  updateGame as updateGameImpl,
} from './bk-game-service/bk-game-mutations.js';
import {
  cheerParticipant as cheerParticipantImpl,
  cloneGameToNextPeriod as cloneGameToNextPeriodImpl,
  optInSelf as optInSelfImpl,
  updateParticipantFeePaid as updateParticipantFeePaidImpl,
  updateStagePenaltyStatus as updateStagePenaltyStatusImpl,
} from './bk-game-service/bk-game-stages.service.js';

export { parseTeamBookingDoneBonusConfig } from './bk-game-team-booking-done-bonus.service.js';
export {
  buildBookingChannelFilter,
  formatIctDate,
  formatIctDateTime,
  parseAllowedBookingChannels,
  parseDoneBonusConfig,
  parseEntryRulesConfig,
  parseTeamKpiConfig,
} from './bk-game-service/bk-game-helpers.js';

export class BkGameService {
  /**
   * Retrieves Telesales games, optionally filtered by status.
   */
  static async getGames(
    fastify: FastifyInstance,
    statusFilter?: string,
    options?: { includeTemplates?: boolean }
  ): Promise<BkGameListResponse> {
    return getGamesImpl(fastify, statusFilter, options);
  }

  /**
   * Synchronizes completed order bonuses for games configured with doneBonusConfig.
   */
  static async syncGameDoneBonuses(fastify: FastifyInstance, gameId: number): Promise<void> {
    return syncGameDoneBonusesImpl(fastify, gameId);
  }

  /**
   * Computes Team KPI summary, daily breakdown, and reward/penalty ledger.
   */
  static async computeTeamKpiSummary(
    fastify: FastifyInstance,
    game: {
      id: number;
      startDate: Date;
      endDate: Date;
      targetScore?: number | null;
      teamKpiConfig?: string | null;
      allowedBookingChannels?: string | null;
    },
    participants: BkGameParticipant[]
  ): Promise<BkGameTeamKpiSummary | null> {
    return computeTeamKpiSummaryImpl(fastify, game, participants);
  }

  /**
   * Retrieves single game with real-time computed scores, multi-stage summary & ranks.
   */
  static async getGameDetail(fastify: FastifyInstance, gameId: number): Promise<BkGameDetailResponse | null> {
    return getGameDetailImpl(fastify, gameId);
  }

  /**
   * Creates a new Telesales Game.
   */
  static async createGame(fastify: FastifyInstance, input: BkGameCreateInput, creatorStaffId: number): Promise<BkGame> {
    return createGameImpl(fastify, input, creatorStaffId);
  }

  /**
   * Updates an existing Telesales game's settings & stages.
   */
  static async updateGame(fastify: FastifyInstance, gameId: number, input: BkGameUpdateInput): Promise<BkGame> {
    return updateGameImpl(fastify, gameId, input);
  }

  /**
   * Clones an existing game (and stages) into the next period.
   */
  static async cloneGame(
    fastify: FastifyInstance,
    sourceGameId: number,
    input: BkGameCloneInput,
    creatorStaffId: number
  ): Promise<BkGame> {
    const newId = await cloneGameToNextPeriodImpl(fastify, sourceGameId, input, creatorStaffId);
    const detail = await getGameDetailImpl(fastify, newId);
    return detail!.game;
  }

  /**
   * Self opt-in for an enrolled participant.
   */
  static async optInSelf(fastify: FastifyInstance, gameId: number, staffId: number): Promise<BkGameOptInResponse> {
    return optInSelfImpl(fastify, gameId, staffId);
  }

  /**
   * Increments cheer reaction counter for a racer card.
   */
  static async cheerParticipant(
    fastify: FastifyInstance,
    gameId: number,
    staffId: number
  ): Promise<BkGameCheerResponse> {
    return cheerParticipantImpl(fastify, gameId, staffId);
  }

  /**
   * Updates penalty completion status on a stage.
   */
  static async updateStagePenalty(
    fastify: FastifyInstance,
    gameId: number,
    stageId: number,
    input: BkGameStagePenaltyUpdateInput
  ): Promise<BkGameStage> {
    return updateStagePenaltyStatusImpl(fastify, gameId, stageId, input);
  }

  /**
   * Updates participant entry-fee paid status.
   */
  static async updateParticipantFee(
    fastify: FastifyInstance,
    gameId: number,
    participantId: number,
    feePaid: boolean
  ): Promise<{ participantId: number; feePaid: boolean }> {
    return updateParticipantFeePaidImpl(fastify, gameId, participantId, feePaid);
  }

  /**
   * Finalizes game, calculates winners, distributes reward pool, and records fun penalty notes.
   */
  static async finalizeGame(fastify: FastifyInstance, gameId: number, input?: BkGameFinalizeInput): Promise<BkGame> {
    return finalizeGameImpl(fastify, gameId, input);
  }

  /**
   * Cancels a game.
   */
  static async cancelGame(fastify: FastifyInstance, gameId: number): Promise<boolean> {
    return cancelGameImpl(fastify, gameId);
  }
}
