'use client';

import React, { useState } from 'react';
import type {
  FmBranchCode,
  FmWeeklyQuestDefinition,
  FmWeeklyQuestType,
  SaveFmQuestsConfigRequest,
} from '@mos-lab/shared';
import { Plus, Save, Trash2, X } from 'lucide-react';

interface FmQuestEditorModalProps {
  readonly open: boolean;
  readonly initialQuests: FmWeeklyQuestDefinition[];
  readonly initialMonthlyCapVnd: number | null;
  readonly saving: boolean;
  readonly onClose: () => void;
  readonly onSave: (payload: SaveFmQuestsConfigRequest) => Promise<void>;
}

const QUEST_TYPE_OPTIONS: Array<{ value: FmWeeklyQuestType; label: string }> = [
  { value: 'undermink', label: 'Tự động · Undermink / CV' },
  { value: 'banana_no_late', label: 'Tự động · 100% Tặng Chuối (0 Đi Trễ)' },
  { value: 'fal_weekly_cap', label: 'Tự động · Trần FAL Tuần (F/A/L)' },
  { value: 'custom', label: 'Tùy chỉnh · HR & CEO tự thiết kế' },
];

export function FmQuestEditorModal({
  open,
  initialQuests,
  initialMonthlyCapVnd,
  saving,
  onClose,
  onSave,
}: FmQuestEditorModalProps) {
  const [monthlyCap, setMonthlyCap] = useState<string>(
    initialMonthlyCapVnd != null && initialMonthlyCapVnd > 0 ? String(initialMonthlyCapVnd) : ''
  );
  const [quests, setQuests] = useState<FmWeeklyQuestDefinition[]>(() =>
    initialQuests.map((q) => ({ ...q, targetConfig: { ...q.targetConfig } }))
  );

  if (!open) return null;

  const updateQuest = (idx: number, patch: Partial<FmWeeklyQuestDefinition>) => {
    setQuests((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const addCustomQuest = () => {
    const nextIdx = quests.length + 1;
    setQuests((prev) => [
      ...prev,
      {
        id: `quest-custom-${Date.now()}`,
        code: `QUEST_${nextIdx}`,
        title: 'Quest Văn Hóa Mới',
        description: 'Mô tả điều kiện đạt thưởng tuần cho chi nhánh',
        type: 'custom',
        rewardVnd: 400_000,
        branchScope: 'all',
        isActive: true,
        targetConfig: { customCriteria: 'Chụp ảnh / báo cáo xác nhận đạt KPI tuần' },
        sortOrder: nextIdx,
        updatedAt: new Date().toISOString(),
        updatedBy: 'HR/CEO',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCap = monthlyCap.trim() ? Math.max(0, Number(monthlyCap)) : null;
    await onSave({
      monthlyQuestCapVnd: parsedCap && parsedCap > 0 ? parsedCap : null,
      quests,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cấu hình Weekly Quest FM"
      className="career-modal-scope fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="cp-modal flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        <div className="cp-divider flex items-center justify-between border-b px-5 py-4">
          <div>
            <h3 className="cp-text text-sm font-semibold">Quản Lý Weekly Quest (HR &amp; CEO)</h3>
            <p className="cp-text-muted text-xs">
              Bật/tắt, chỉnh tiền thưởng VND và thiết kế nhiệm vụ tuần nạp vào Quỹ Shop
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="cp-btn-secondary inline-flex h-10 w-10 items-center justify-center rounded-full"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            <div className="cp-well rounded-2xl p-3.5">
              <label className="cp-text block text-xs font-medium">
                Trần tổng thưởng Weekly Quest / tháng (VND · để trống = không giới hạn)
              </label>
              <input
                type="number"
                min={0}
                step={100_000}
                value={monthlyCap}
                onChange={(e) => setMonthlyCap(e.target.value)}
                placeholder="Ví dụ: 4800000"
                className="cp-input mt-1.5 min-h-10 w-full rounded-xl px-3 text-xs tabular-nums"
              />
            </div>

            {quests.map((quest, idx) => (
              <div key={quest.id} className="cp-surface-flat space-y-2.5 rounded-2xl p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateQuest(idx, { isActive: !quest.isActive })}
                      className={`inline-flex min-h-8 items-center rounded-lg px-2.5 text-[11px] font-semibold transition ${
                        quest.isActive
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'cp-well cp-text-muted'
                      }`}
                    >
                      {quest.isActive ? 'Đang bật' : 'Tạm tắt'}
                    </button>
                    <select
                      value={quest.type}
                      onChange={(e) => updateQuest(idx, { type: e.target.value as FmWeeklyQuestType })}
                      className="cp-input min-h-8 rounded-lg px-2 text-xs"
                    >
                      {QUEST_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={quest.branchScope}
                      onChange={(e) => updateQuest(idx, { branchScope: e.target.value as 'all' | FmBranchCode })}
                      className="cp-input min-h-8 rounded-lg px-2 text-xs"
                    >
                      <option value="all">Tất cả Shop</option>
                      <option value="dt">Chỉ Đề Thám</option>
                      <option value="ep">Chỉ Estella Place</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Xóa ${quest.title}`}
                      disabled={quests.length <= 1}
                      onClick={() => setQuests((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-600 transition hover:bg-rose-500/10 disabled:opacity-30 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={quest.title}
                      onChange={(e) => updateQuest(idx, { title: e.target.value })}
                      placeholder="Tên Weekly Quest"
                      className="cp-input min-h-10 w-full rounded-xl px-3 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <input
                      type="number"
                      min={0}
                      step={50_000}
                      value={quest.rewardVnd}
                      onChange={(e) => updateQuest(idx, { rewardVnd: Math.max(0, Number(e.target.value || 0)) })}
                      placeholder="Thưởng VND"
                      className="cp-input min-h-10 w-full rounded-xl px-3 text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  value={quest.description}
                  onChange={(e) => updateQuest(idx, { description: e.target.value })}
                  placeholder="Mô tả quy tắc quest"
                  className="cp-input min-h-9 w-full rounded-xl px-3 text-xs"
                />

                {quest.type === 'undermink' ? (
                  <div className="cp-text-muted flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <span>Bộ Undermink / CV:</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={quest.targetConfig?.minUnderminkPerCv ?? 2}
                        onChange={(e) =>
                          updateQuest(idx, {
                            targetConfig: { ...quest.targetConfig, minUnderminkPerCv: Number(e.target.value || 2) },
                          })
                        }
                        className="cp-input min-h-8 w-16 rounded-lg px-2 text-center tabular-nums"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span>% CV tối thiểu đạt:</span>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        step={5}
                        value={quest.targetConfig?.minPassRatioPct ?? 85}
                        onChange={(e) =>
                          updateQuest(idx, {
                            targetConfig: { ...quest.targetConfig, minPassRatioPct: Number(e.target.value || 85) },
                          })
                        }
                        className="cp-input min-h-8 w-16 rounded-lg px-2 text-center tabular-nums"
                      />
                      <span>%</span>
                    </label>
                  </div>
                ) : null}

                {quest.type === 'fal_weekly_cap' ? (
                  <div className="cp-text-muted flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <span>Max Fix:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={quest.targetConfig?.maxFix ?? 1}
                        onChange={(e) =>
                          updateQuest(idx, {
                            targetConfig: { ...quest.targetConfig, maxFix: Number(e.target.value || 0) },
                          })
                        }
                        className="cp-input min-h-8 w-16 rounded-lg px-2 text-center tabular-nums"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Max Adjust:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={quest.targetConfig?.maxAdjust ?? 1}
                        onChange={(e) =>
                          updateQuest(idx, {
                            targetConfig: { ...quest.targetConfig, maxAdjust: Number(e.target.value || 0) },
                          })
                        }
                        className="cp-input min-h-8 w-16 rounded-lg px-2 text-center tabular-nums"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Max Log:</span>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={quest.targetConfig?.maxLog ?? 1}
                        onChange={(e) =>
                          updateQuest(idx, {
                            targetConfig: { ...quest.targetConfig, maxLog: Number(e.target.value || 0) },
                          })
                        }
                        className="cp-input min-h-8 w-16 rounded-lg px-2 text-center tabular-nums"
                      />
                    </label>
                  </div>
                ) : null}
              </div>
            ))}

            <button
              type="button"
              onClick={addCustomQuest}
              className="cp-btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border-dashed text-xs font-medium"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm Weekly Quest tùy chỉnh mới</span>
            </button>
          </div>

          <div className="cp-divider flex items-center justify-end gap-2 border-t px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="cp-btn-secondary inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-medium"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cp-btn-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu Cấu Hình Quest'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
