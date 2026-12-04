'use client';

import React from 'react';
import { Button, DatePicker, Input, InputNumber, Select } from 'antd';
import dayjs from 'dayjs';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { DEFAULT_BK_GAME_WORLD_THEMES, type BkGameStageInput } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';

interface BkGameStagesEditorProps {
  stages: BkGameStageInput[];
  onChange: (next: BkGameStageInput[]) => void;
}

const WORLD_OPTIONS = DEFAULT_BK_GAME_WORLD_THEMES.filter((w) => w.key.startsWith('stage-')).map((w) => ({
  value: w.key,
  label: `${w.emoji} ${w.label}`,
}));

/** Multi-Stage Reward & Penalty Builder (supports 1-stage Daily/Weekly or 8-stage Monthly) */
export function BkGameStagesEditor({ stages, onChange }: BkGameStagesEditorProps) {
  const handleAddStage = () => {
    const nextOrder = stages.length + 1;
    const worldIdx = Math.min(8, Math.max(1, nextOrder));
    const lastStage = stages[stages.length - 1];
    onChange([
      ...stages,
      {
        stageOrder: nextOrder,
        name: `Chặng ${String(nextOrder).padStart(2, '0')} · Đích mới`,
        shortName: `C${nextOrder}`,
        badgeEmoji: '🏁',
        themeKey: `stage-${worldIdx}`,
        posterUrl: `/images/bk-games/stage-${worldIdx}.webp`,
        targetScore: (lastStage?.targetScore || 0) + 50,
        rewardAmount: (lastStage?.rewardAmount || 100000) + 100000,
        deadlineAt: dayjs().endOf('day').toISOString(),
        penaltyType: 'FUN',
        penaltyDescription: 'Hát hoặc phục vụ nước cả team',
        penaltyAmount: 0,
      },
    ]);
  };

  const handleUpdate = (index: number, patch: Partial<BkGameStageInput>) => {
    const copy = [...stages];
    copy[index] = { ...copy[index], ...patch };
    if (patch.themeKey) {
      copy[index].posterUrl = `/images/bk-games/${patch.themeKey}.webp`;
    }
    onChange(copy);
  };

  const handleRemove = (index: number) => {
    const filtered = stages.filter((_, i) => i !== index).map((s, idx) => ({ ...s, stageOrder: idx + 1 }));
    onChange(filtered);
  };

  return (
    <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-3 my-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-200">
          <AppIcon icon={Sparkles} size="sm" className="text-amber-500" />
          <span>2 & 3. Lộ Trình Chặng Thưởng & Hình Phạt ({stages.length} chặng)</span>
        </div>

        <Button
          size="small"
          type="dashed"
          icon={<AppIcon icon={Plus} size="sm" />}
          onClick={handleAddStage}
          data-testid="studio-add-stage-btn"
        >
          + Thêm Chặng
        </Button>
      </div>

      {stages.length === 0 ? (
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Chưa có chặng tách riêng — game sẽ dùng mục tiêu & thưởng/phạt tổng bên dưới (hoặc bấm + Thêm Chặng để mở bản
          đồ Đấu Trường Idol).
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
          {stages.map((s, idx) => (
            <div
              key={`${s.stageOrder}-${idx}`}
              className="p-3 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-amber-200/70 dark:border-slate-700 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-pink-600 dark:text-pink-300">
                  Chặng {String(idx + 1).padStart(2, '0')}
                </span>
                <Button
                  size="small"
                  danger
                  type="text"
                  icon={<AppIcon icon={Trash2} size="sm" />}
                  onClick={() => handleRemove(idx)}
                  aria-label={`Xóa chặng ${idx + 1}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  size="small"
                  value={s.name}
                  onChange={(e) => handleUpdate(idx, { name: e.target.value })}
                  placeholder="Tên chặng (VD: Chặng 01 · Bờ Biển)"
                />
                <Select
                  size="small"
                  value={s.themeKey || 'stage-1'}
                  options={WORLD_OPTIONS}
                  onChange={(val) => handleUpdate(idx, { themeKey: val })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <InputNumber
                  size="small"
                  min={1}
                  className="w-full"
                  value={s.targetScore}
                  onChange={(v) => handleUpdate(idx, { targetScore: Number(v || 0) })}
                  addonBefore="Mốc"
                />
                <InputNumber
                  size="small"
                  min={0}
                  step={50000}
                  className="w-full"
                  value={s.rewardAmount}
                  onChange={(v) => handleUpdate(idx, { rewardAmount: Number(v || 0) })}
                  addonAfter="đ"
                />
                <DatePicker
                  size="small"
                  showTime={{ format: 'HH:mm' }}
                  format="DD/MM/YYYY HH:mm"
                  className="w-full"
                  value={s.deadlineAt ? dayjs(s.deadlineAt) : undefined}
                  onChange={(d) => d && handleUpdate(idx, { deadlineAt: d.toISOString() })}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <Input
                  size="small"
                  className="sm:col-span-2"
                  value={s.penaltyDescription || ''}
                  onChange={(e) => handleUpdate(idx, { penaltyDescription: e.target.value })}
                  placeholder="Hình phạt về cuối chặng này..."
                />
                <InputNumber
                  size="small"
                  min={0}
                  step={10000}
                  className="w-full"
                  value={s.penaltyAmount || 0}
                  onChange={(v) => handleUpdate(idx, { penaltyAmount: Number(v || 0) })}
                  placeholder="Phạt tiền (nếu có)"
                  addonAfter="đ"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
