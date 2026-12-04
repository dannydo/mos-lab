'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { message } from 'antd';
import type { BkGame, BkGameDetailResponse, BkGameParticipant, BkGameStageProgress } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { BkIdolCoverAndPkHeader } from './BkIdolCoverAndPkHeader';
import { BkIdolSceneryBar } from './BkIdolSceneryBar';
import { BkIdolShowcaseGrid } from './BkIdolShowcaseGrid';
import { BkIdolStageDetailModal } from './BkIdolStageDetailModal';
import { BkIdolStageGallery } from './BkIdolStageGallery';
import { BkIdolThreePillarsStrip } from './BkIdolThreePillarsStrip';
import { resolveActiveWorldKey } from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolArenaViewProps {
  game: BkGame;
  gameDetail: BkGameDetailResponse;
  unit: string;
  secondsRemaining: number;
  canManageGames: boolean;
  currentStaffId: number | null;
  onRefreshGame: () => void;
  onOpenEditModal: () => void;
  onOpenCloneModal: () => void;
  onOpenFinalizeModal: () => void;
}

/** Approved Mockup 3: 👑 Đấu Trường Idol & Thẻ Bài (supports 8 worlds, cheers, opt-in & TV Mode) */
export function BkIdolArenaView({
  game,
  gameDetail,
  unit,
  secondsRemaining,
  canManageGames,
  currentStaffId,
  onRefreshGame,
  onOpenEditModal,
  onOpenCloneModal,
  onOpenFinalizeModal,
}: BkIdolArenaViewProps) {
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const [selectedWorld, setSelectedWorld] = useState<string>('auto');
  const [tvMode, setTvMode] = useState(false);
  const [selectedStage, setSelectedStage] = useState<BkGameStageProgress | null>(null);
  const [optInLoading, setOptInLoading] = useState(false);

  const stageSummary = gameDetail.stageSummary ?? null;
  const stages = useMemo(() => stageSummary?.stages ?? [], [stageSummary]);
  const currentStage = useMemo(
    () => stages.find((s) => s.stageOrder === stageSummary?.activeStageOrder) || stages[0] || null,
    [stages, stageSummary]
  );

  const stageSummaryMap = useMemo(
    () => new Map((stageSummary?.participantSummaries || []).map((s) => [s.staffId, s])),
    [stageSummary]
  );

  const leaderboard: BkGameParticipant[] = gameDetail.leaderboard || [];
  const { worldKey, meta: worldMeta } = resolveActiveWorldKey(selectedWorld, gameDetail);

  const myParticipant = useMemo(
    () => (currentStaffId !== null ? leaderboard.find((p) => p.staffId === currentStaffId) || null : null),
    [leaderboard, currentStaffId]
  );
  const canSelfOptIn = Boolean(
    game.status === 'ACTIVE' && game.entryRulesConfig?.requireOptIn && myParticipant && myParticipant.optedIn === false
  );

  const handleToggleTvMode = useCallback(() => {
    setTvMode((prev) => {
      const next = !prev;
      if (next && arenaRef.current?.requestFullscreen) {
        arenaRef.current.requestFullscreen().catch(() => {});
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && tvMode) {
        setTvMode(false);
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && tvMode) {
        setTvMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [tvMode]);

  const handleOptIn = async () => {
    setOptInLoading(true);
    try {
      await apiClient.bk.optInGame(game.id);
      message.success('Đã xác nhận tham gia đường đua thành công!');
      onRefreshGame();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Không thể xác nhận tham gia');
    } finally {
      setOptInLoading(false);
    }
  };

  const handleCheer = async (staffId: number, emoji: 'heart' | 'fuel' | 'clap') => {
    try {
      await apiClient.bk.cheerParticipant(game.id, { staffId, emoji });
      onRefreshGame();
    } catch {
      // Optimistic floating emoji already animated
    }
  };

  const handleToggleFeePaid = async (participantId: number, nextFeePaid: boolean) => {
    try {
      await apiClient.bk.updateParticipantFee(game.id, participantId, nextFeePaid);
      message.success(nextFeePaid ? 'Đã đánh dấu đóng phí' : 'Đã bỏ đánh dấu đóng phí');
      onRefreshGame();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái đóng phí');
    }
  };

  const handleSavePenaltyStatus = async (stageId: number, completed: boolean, note: string) => {
    try {
      await apiClient.bk.updateStagePenalty(game.id, stageId, {
        penaltyCompleted: completed,
        penaltyCompletedNote: note || null,
      });
      message.success('Đã cập nhật trạng thái hình phạt chặng!');
      onRefreshGame();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Lỗi cập nhật hình phạt');
    }
  };

  const handleSelectStageCard = (stage: BkGameStageProgress) => {
    setSelectedWorld(stage.themeKey);
    setSelectedStage(stage);
  };

  return (
    <section
      ref={arenaRef}
      className={`${styles.arenaRoot} ${tvMode ? styles.tvFullscreen : ''} space-y-4`}
      data-testid="bk-idol-arena"
      data-tv={tvMode ? 'true' : 'false'}
    >
      {/* Dynamic 8-World Scenic Backdrop */}
      <div className={styles.worldBackdrop} data-world={worldKey} data-testid="bk-idol-backdrop">
        <div className={styles.worldVeil} />
      </div>

      {/* 1. Scenery Switcher + TV Mode */}
      <BkIdolSceneryBar
        selectedWorld={selectedWorld}
        onSelectWorld={setSelectedWorld}
        activeWorldLabel={worldMeta.label}
        stages={stages}
        tvMode={tvMode}
        onToggleTvMode={handleToggleTvMode}
      />

      {/* 2. Cover + PK Gap Bar */}
      <BkIdolCoverAndPkHeader
        game={game}
        leaderboard={leaderboard}
        unit={unit}
        currentStage={currentStage}
        totalMaxRewardPerPerson={stageSummary?.totalMaxRewardPerPerson ?? game.rewardPool}
        secondsRemaining={secondsRemaining}
        canManageGames={canManageGames}
        canSelfOptIn={canSelfOptIn}
        optInLoading={optInLoading}
        onOptIn={() => void handleOptIn()}
        onOpenCloneModal={onOpenCloneModal}
        onOpenEditModal={onOpenEditModal}
        onOpenFinalizeModal={onOpenFinalizeModal}
      />

      {/* 3. Idol Character Cards */}
      <BkIdolShowcaseGrid
        game={game}
        leaderboard={leaderboard}
        unit={unit}
        stageSummaryMap={stageSummaryMap}
        totalStagesCount={stages.length}
        currentStaffId={currentStaffId}
        canManageGames={canManageGames}
        onCheer={handleCheer}
        onToggleFeePaid={handleToggleFeePaid}
      />

      {/* 4. 3 Mandatory Pillars Strip */}
      <BkIdolThreePillarsStrip
        game={game}
        currentStage={currentStage}
        totalMaxRewardPerPerson={stageSummary?.totalMaxRewardPerPerson ?? game.rewardPool}
      />

      {/* 5. 8-Stage Clean Artwork Reward Cards */}
      {stages.length > 0 && (
        <BkIdolStageGallery
          stages={stages}
          unit={unit}
          currentStaffId={currentStaffId}
          totalParticipants={leaderboard.length}
          onSelectStage={handleSelectStageCard}
        />
      )}

      {/* Stage Detail & Penalty Completion Modal */}
      <BkIdolStageDetailModal
        open={Boolean(selectedStage)}
        stage={selectedStage}
        unit={unit}
        canManageGames={canManageGames}
        onClose={() => setSelectedStage(null)}
        onSavePenaltyStatus={handleSavePenaltyStatus}
      />
    </section>
  );
}
