'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Dropdown } from 'antd';
import { ArrowUp, ChevronDown, Eye, EyeOff, Plus, Sparkles, X } from 'lucide-react';
import type { AgModelOption } from '@mos-lab/shared';
import type { MaiActiveContextState } from '../../context/MaiAgentContext';
import { formatMaiLiveMetricsSummary } from '../../context/maiAgentHelpers';
import { getContextualMaiSkills, type MaiSlashSkill } from './mai-skills';

export interface MaiSidebarComposerProps {
  isDark: boolean;
  sending: boolean;
  activeContext: MaiActiveContextState;
  contextSharingEnabled: boolean;
  contextBadgeLabel: string;
  availableModels: AgModelOption[];
  selectedModelId?: string;
  onToggleContextSharing: (enabled: boolean) => void;
  onSelectModelId: (modelId: string | undefined) => void;
  onSend: (text: string, options?: { skillCommand?: string }) => Promise<void>;
}

export const MaiSidebarComposer: React.FC<MaiSidebarComposerProps> = ({
  isDark,
  sending,
  activeContext,
  contextSharingEnabled,
  contextBadgeLabel,
  availableModels,
  selectedModelId,
  onToggleContextSharing,
  onSelectModelId,
  onSend,
}) => {
  const [input, setInput] = useState('');
  const [selectedSkillIdx, setSelectedSkillIdx] = useState(0);
  const [pendingSkillCmd, setPendingSkillCmd] = useState<string | undefined>(undefined);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const slashQuery = useMemo(() => {
    const trimmed = input.trimStart();
    if (!trimmed.startsWith('/')) return null;
    const spaceIdx = trimmed.indexOf(' ');
    if (spaceIdx !== -1) return null;
    return trimmed.toLowerCase();
  }, [input]);

  const contextualSkills = useMemo(() => getContextualMaiSkills(activeContext), [activeContext]);
  const liveMetricsSummary = useMemo(() => formatMaiLiveMetricsSummary(activeContext), [activeContext]);

  const matchedSkills = useMemo(() => {
    if (slashQuery === null) return [];
    return contextualSkills.filter(
      (s) => s.command.toLowerCase().includes(slashQuery) || s.label.toLowerCase().includes(slashQuery.slice(1))
    );
  }, [slashQuery, contextualSkills]);

  const showSlashMenu = slashQuery !== null && matchedSkills.length > 0;

  const applySkill = (skill: MaiSlashSkill) => {
    setPendingSkillCmd(skill.command);
    setInput(skill.promptTemplate(activeContext));
    setSelectedSkillIdx(0);
    textareaRef.current?.focus();
  };

  const handleSubmit = async () => {
    const text = input.trim();
    if (!text || sending) return;
    const cmd = pendingSkillCmd || (text.startsWith('/') ? text.split(/\s+/)[0] : undefined);
    setInput('');
    setPendingSkillCmd(undefined);
    await onSend(text, { skillCommand: cmd });
  };

  const selectedModelLabel = useMemo(() => {
    if (!selectedModelId) return 'Hydrogen';
    const found = availableModels.find((m) => m.id === selectedModelId);
    return found?.shortLabel || found?.label || selectedModelId;
  }, [availableModels, selectedModelId]);

  const modelMenuItems = useMemo(() => {
    const base = [{ key: '__default__', label: 'Hydrogen (Mặc định)' }];
    const extras = availableModels.slice(0, 8).map((m) => ({
      key: m.id,
      label: m.shortLabel || m.label,
    }));
    return [...base, ...extras];
  }, [availableModels]);

  return (
    <div
      className={`shrink-0 px-3 pb-3 pt-2 border-t relative ${
        isDark ? 'border-white/10 bg-[#141418]' : 'border-slate-200 bg-white'
      }`}
    >
      {showSlashMenu && (
        <div
          data-testid="mai-slash-skills-menu"
          className={`absolute left-3 right-3 bottom-full mb-2 rounded-xl border shadow-xl overflow-hidden z-30 ${
            isDark ? 'bg-[#1c1c23] border-white/15' : 'bg-white border-slate-200'
          }`}
        >
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 dark:border-white/10">
            MAI Skills — Chọn lệnh nhanh
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {matchedSkills.map((skill, idx) => {
              const active = idx === selectedSkillIdx;
              return (
                <button
                  key={skill.command}
                  type="button"
                  onClick={() => applySkill(skill)}
                  className={`w-full text-left px-3 py-2 flex flex-col gap-0.5 cursor-pointer border-0 ${
                    active
                      ? isDark
                        ? 'bg-amber-500/15 text-amber-200'
                        : 'bg-amber-50 text-amber-950'
                      : 'bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className="font-mono text-amber-600 dark:text-amber-300">{skill.command}</span>
                    <span>{skill.label}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{skill.description}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className={`rounded-2xl border p-2.5 transition-colors ${
          isDark
            ? 'bg-[#1b1b22] border-white/15 focus-within:border-amber-400/50'
            : 'bg-slate-50/80 border-slate-300 focus-within:border-amber-500 focus-within:bg-white'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          {contextSharingEnabled ? (
            <div className="flex items-center gap-1.5 min-w-0 max-w-full">
              <div
                data-testid="mai-context-badge"
                className={`inline-flex items-center gap-1.5 min-w-0 max-w-full rounded-lg px-2 py-1 text-[11px] font-medium border ${
                  isDark
                    ? 'bg-white/[0.06] border-white/10 text-slate-200'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <Eye size={12} className="text-amber-500 shrink-0" />
                <span className="truncate">Đang chia sẻ: {contextBadgeLabel}</span>
                <button
                  type="button"
                  aria-label="Tạm tắt chia sẻ ngữ cảnh"
                  onClick={() => onToggleContextSharing(false)}
                  className="ml-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer bg-transparent border-0 p-0 inline-flex"
                >
                  <X size={12} />
                </button>
              </div>
              {liveMetricsSummary && (
                <span
                  data-testid="mai-live-metrics-pill"
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium tabular-nums border ${
                    isDark
                      ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  }`}
                >
                  {liveMetricsSummary}
                </span>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onToggleContextSharing(true)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-300 bg-transparent border border-dashed border-slate-300 dark:border-white/15 cursor-pointer"
            >
              <EyeOff size={12} />
              <span>Gắn lại ngữ cảnh màn hình</span>
            </button>
          )}
        </div>

        <textarea
          ref={textareaRef}
          data-testid="mai-composer-input"
          rows={2}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setSelectedSkillIdx(0);
          }}
          onKeyDown={(e) => {
            if (showSlashMenu) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedSkillIdx((prev) => (prev + 1) % matchedSkills.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedSkillIdx((prev) => (prev - 1 + matchedSkills.length) % matchedSkills.length);
                return;
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                applySkill(matchedSkills[selectedSkillIdx] || matchedSkills[0]);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setInput('');
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="Type / to use skills · Hỏi MAI hoặc giao việc..."
          className={`w-full resize-none bg-transparent border-0 outline-none text-[12.5px] leading-relaxed p-0.5 ${
            isDark ? 'text-slate-100 placeholder:text-slate-500' : 'text-slate-900 placeholder:text-slate-400'
          }`}
        />

        <div className="flex items-center justify-between gap-2 pt-1.5 mt-1 border-t border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-1.5">
            <Dropdown
              trigger={['click']}
              placement="topLeft"
              menu={{
                items: contextualSkills.map((skill) => ({
                  key: skill.command,
                  icon: <Sparkles size={13} />,
                  label: (
                    <div className="py-0.5">
                      <div className="text-xs font-semibold">
                        <span className="font-mono text-amber-600 dark:text-amber-300 mr-1.5">{skill.command}</span>
                        {skill.label}
                      </div>
                    </div>
                  ),
                  onClick: () => applySkill(skill),
                })),
              }}
            >
              <button
                type="button"
                aria-label="Chọn Skill nhanh"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 bg-transparent border-0"
              >
                <Plus size={15} />
              </button>
            </Dropdown>

            <Dropdown
              trigger={['click']}
              placement="topLeft"
              menu={{
                items: modelMenuItems.map((m) => ({
                  key: m.key,
                  label: m.label,
                  onClick: () => onSelectModelId(m.key === '__default__' ? undefined : m.key),
                })),
              }}
            >
              <button
                type="button"
                aria-label="Chọn model AI"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium cursor-pointer text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10 bg-transparent border-0"
              >
                <span>{selectedModelLabel}</span>
                <ChevronDown size={12} />
              </button>
            </Dropdown>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[10px] text-slate-400">Enter gửi</span>
            <button
              type="button"
              data-testid="mai-send-btn"
              aria-label="Gửi yêu cầu cho MAI"
              disabled={!input.trim() || sending}
              onClick={() => void handleSubmit()}
              className={`w-7 h-7 rounded-full inline-flex items-center justify-center border-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isDark
                  ? 'bg-[#e6c77a] text-slate-950 hover:bg-[#f0d58f]'
                  : 'bg-amber-500 text-white hover:bg-amber-600'
              }`}
            >
              <ArrowUp size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
