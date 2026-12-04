'use client';

import React from 'react';
import { Input, InputNumber, Switch } from 'antd';
import { ClipboardCheck } from 'lucide-react';
import type { BkGameEntryRulesConfig } from '@mos-lab/shared';
import { AppIcon } from '~/components/ui';

interface BkGameEntryRulesEditorProps {
  value: BkGameEntryRulesConfig;
  onChange: (next: BkGameEntryRulesConfig) => void;
}

/** Mandatory "Điều Kiện Tham Gia" builder shown on Game Studio Create & Edit modals */
export function BkGameEntryRulesEditor({ value, onChange }: BkGameEntryRulesEditorProps) {
  return (
    <div className="p-3.5 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/20 space-y-3 my-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-purple-800 dark:text-purple-200">
          <AppIcon icon={ClipboardCheck} size="sm" className="text-purple-500" />
          <span>1. Điều Kiện Tham Gia (Bắt buộc cho mọi Game)</span>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
          Quy định tham gia & cách tính điểm *
        </label>
        <Input.TextArea
          rows={2}
          value={value.summary}
          onChange={(e) => onChange({ ...value, summary: e.target.value })}
          placeholder="Ví dụ: Toàn đội BK tự động tham gia (0đ). Tính Done cá nhân từ đầu kỳ..."
          data-testid="studio-entry-rules-input"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Yêu cầu bấm tham gia</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Hiển thị nút Opt-in trên thẻ Idol</div>
          </div>
          <Switch
            checked={Boolean(value.requireOptIn)}
            onChange={(checked) => onChange({ ...value, requireOptIn: checked })}
          />
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Miễn phạt nếu đạt mốc</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Đạt đủ Done chặng sẽ không bị phạt</div>
          </div>
          <Switch
            checked={Boolean(value.exemptPenaltyIfTargetReached)}
            onChange={(checked) => onChange({ ...value, exemptPenaltyIfTargetReached: checked })}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
            Sàn cuộc gọi tối thiểu (tùy chọn)
          </label>
          <InputNumber
            min={0}
            className="w-full"
            value={value.minCalls ?? undefined}
            onChange={(val) => onChange({ ...value, minCalls: typeof val === 'number' ? val : null })}
            placeholder="Ví dụ: 100 cuộc"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
            Tỉ lệ Done tối thiểu % (tùy chọn)
          </label>
          <InputNumber
            min={0}
            max={100}
            className="w-full"
            value={value.minDoneRate ?? undefined}
            onChange={(val) => onChange({ ...value, minDoneRate: typeof val === 'number' ? val : null })}
            placeholder="Ví dụ: 35%"
          />
        </div>
      </div>
    </div>
  );
}
