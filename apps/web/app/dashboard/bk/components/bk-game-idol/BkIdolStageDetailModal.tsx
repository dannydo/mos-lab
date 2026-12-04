'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input, Switch } from 'antd';
import { CheckCircle2, Trophy, XCircle } from 'lucide-react';
import type { BkGameStageProgress } from '@mos-lab/shared';
import { AdaptiveModal, AppIcon } from '~/components/ui';
import BkAvatar from '../BkAvatar';
import { formatDateShortVi, formatVnd, resolveRacerPortrait, resolveStageArtworkUrl } from './bkGameIdolHelpers';
import styles from './bkGameIdol.module.css';

interface BkIdolStageDetailModalProps {
  open: boolean;
  stage: BkGameStageProgress | null;
  unit: string;
  canManageGames: boolean;
  onClose: () => void;
  onSavePenaltyStatus: (stageId: number, completed: boolean, note: string) => Promise<void>;
}

/** Detail modal for a single stage: deadline leaderboard + admin penalty completion ledger */
export function BkIdolStageDetailModal({
  open,
  stage,
  unit,
  canManageGames,
  onClose,
  onSavePenaltyStatus,
}: BkIdolStageDetailModalProps) {
  const [penaltyDone, setPenaltyDone] = useState(false);
  const [penaltyNote, setPenaltyNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (stage) {
      setPenaltyDone(stage.penaltyCompleted);
      setPenaltyNote(stage.penaltyCompletedNote || '');
    }
  }, [stage]);

  if (!stage) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePenaltyStatus(stage.id, penaltyDone, penaltyNote.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdaptiveModal
      intent="data"
      open={open}
      onCancel={onClose}
      footer={null}
      width={560}
      destroyOnHidden
      title={
        <div className="flex items-center gap-2 font-black text-base">
          <AppIcon icon={Trophy} size="md" className="text-amber-500" />
          <span>{stage.name}</span>
        </div>
      }
    >
      <div className="space-y-4 pt-1">
        {/* Clean Scenic Artwork Banner */}
        <div className={styles.stageModalArt}>
          <img src={resolveStageArtworkUrl(stage)} alt={stage.name} className="w-full h-full object-cover" />
          <div className={styles.stageThumbScrim} />
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-end justify-between gap-2 text-white">
            <div>
              <div className="text-[11px] font-bold text-pink-200">Hạn chót: {formatDateShortVi(stage.deadlineAt)}</div>
              <div className="text-base font-black">
                Mốc: {stage.targetScore} {unit}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-bold text-amber-200">Thưởng chặng</div>
              <div className="text-lg font-black text-amber-300 tabular-nums">+{formatVnd(stage.rewardAmount)}</div>
            </div>
          </div>
        </div>

        {/* Snapshot Leaderboard at Deadline */}
        <div className="space-y-2">
          <div className="text-xs font-black text-slate-700 dark:text-slate-200">
            📊 Bảng điểm {stage.isDeadlinePassed ? 'tại hạn chót chặng' : 'tạm tính hiện tại'}
          </div>
          <div className="space-y-1.5">
            {stage.snapshots.map((snap) => (
              <div
                key={snap.staffId}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/50"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <BkAvatar
                    src={resolveRacerPortrait({
                      id: 0,
                      gameId: stage.gameId,
                      staffId: snap.staffId,
                      staffName: snap.staffName,
                      avatar: snap.avatar,
                      betAmount: 0,
                      score: snap.scoreAtDeadline,
                      rewardAmount: 0,
                      status: 'ACTIVE',
                    })}
                    name={snap.staffName}
                    size={28}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-white truncate">{snap.staffName}</div>
                    {snap.isLastPlace && (
                      <span className="text-[10px] font-extrabold text-rose-600 dark:text-rose-300">
                        🆘 Nhóm về cuối chặng
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                    {snap.scoreAtDeadline}/{stage.targetScore} {unit}
                  </span>
                  {snap.isUnlocked ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 text-[11px] font-black">
                      <AppIcon icon={CheckCircle2} size="sm" />
                      <span>+{formatVnd(snap.rewardEarned)}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-[11px] font-bold">
                      <AppIcon icon={XCircle} size="sm" />
                      <span>Chưa qua</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Penalty Section */}
        <div className="rounded-2xl p-3.5 border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/20 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-black text-rose-700 dark:text-rose-300">
              😜 Thử thách về cuối: {stage.penaltyDescription || 'Không có phạt'}
              {stage.penaltyAmount > 0 ? ` (${formatVnd(stage.penaltyAmount)})` : ''}
            </div>
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {stage.penaltyCompleted ? '✅ Đã hoàn thành' : '⏳ Chờ thực hiện'}
            </span>
          </div>

          {canManageGames ? (
            <div className="space-y-2 pt-1 border-t border-rose-200/70 dark:border-rose-800/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Admin xác nhận đã thực hiện hình phạt
                </span>
                <Switch checked={penaltyDone} onChange={setPenaltyDone} />
              </div>
              <Input
                value={penaltyNote}
                onChange={(e) => setPenaltyNote(e.target.value)}
                placeholder="Ghi chú xác nhận (ví dụ: Quốc Khánh đã làm DJ thứ 2)..."
              />
              <div className="flex justify-end gap-2">
                <Button onClick={onClose}>Đóng</Button>
                <Button type="primary" loading={saving} onClick={() => void handleSave()}>
                  Lưu trạng thái phạt
                </Button>
              </div>
            </div>
          ) : (
            stage.penaltyCompletedNote && (
              <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Ghi chú: {stage.penaltyCompletedNote}
              </div>
            )
          )}
        </div>
      </div>
    </AdaptiveModal>
  );
}
