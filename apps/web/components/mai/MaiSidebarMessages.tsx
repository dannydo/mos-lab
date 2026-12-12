'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { AiChatAction, AiChatMessage } from '@mos-lab/shared';
import type { MaiActiveContextState, MaiActiveWorkItem } from '../../context/MaiAgentContext';
import { buildContextStarterPrompts } from './mai-skills';

export interface MaiSidebarMessagesProps {
  isDark: boolean;
  userFirstName: string;
  activeContext: MaiActiveContextState;
  messages: AiChatMessage[];
  sending: boolean;
  activeWorkItems: MaiActiveWorkItem[];
  executedActionKeys: Record<string, boolean>;
  onSelectStarterPrompt: (prompt: string) => void;
  onExecuteAction: (action: AiChatAction, messageId: string, actionKey: string) => Promise<void>;
}

function renderFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 text-[11px] font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SimpleMarkdownBody({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed break-words">
      {lines.map((raw, idx) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <div key={idx} className="text-[13px] font-bold pt-1">
              {renderFormattedLine(line.slice(4))}
            </div>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <div key={idx} className="text-[13.5px] font-bold pt-1">
              {renderFormattedLine(line.slice(3))}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(line.trim())) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="mt-1.5 w-1 h-1 rounded-full bg-current opacity-60 shrink-0" />
              <span>{renderFormattedLine(line.trim().replace(/^[-*•]\s+/, ''))}</span>
            </div>
          );
        }
        return <div key={idx}>{renderFormattedLine(line)}</div>;
      })}
    </div>
  );
}

export const MaiSidebarMessages: React.FC<MaiSidebarMessagesProps> = ({
  isDark,
  userFirstName,
  activeContext,
  messages,
  sending,
  activeWorkItems,
  executedActionKeys,
  onSelectStarterPrompt,
  onExecuteAction,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [executingKey, setExecutingKey] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const starters = buildContextStarterPrompts(activeContext);

  if (messages.length === 0) {
    return (
      <div
        data-testid="mai-empty-state"
        className={`flex-1 overflow-y-auto px-5 py-8 flex flex-col items-center justify-center text-center ${
          isDark
            ? 'bg-gradient-to-b from-[#121216] via-[#13151d] to-[#111827]'
            : 'bg-gradient-to-b from-white via-slate-50/70 to-sky-50/80'
        }`}
      >
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center mb-4 border shadow-sm ${
            isDark
              ? 'bg-gradient-to-br from-sky-500/20 via-amber-400/20 to-violet-500/20 border-white/15'
              : 'bg-gradient-to-br from-sky-100 via-amber-100 to-violet-100 border-amber-200/80'
          }`}
        >
          <Sparkles size={22} className={isDark ? 'text-amber-300' : 'text-amber-600'} />
        </div>
        <h2
          data-testid="mai-greeting-heading"
          className={`text-xl font-semibold tracking-tight m-0 ${isDark ? 'text-slate-100' : 'text-slate-800'}`}
        >
          What&apos;s next, {userFirstName}?
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 mb-5 max-w-[280px]">
          <strong>MAI</strong> — Your Personal AI at Work
          {activeContext.activeCampaignName
            ? ` · Đang theo dõi chiến dịch ${activeContext.activeCampaignName}`
            : activeContext.moduleLabel
              ? ` · ${activeContext.moduleLabel}`
              : ''}
        </p>

        <div className="w-full max-w-[330px] flex flex-col gap-2">
          {starters.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onSelectStarterPrompt(item.prompt)}
              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                isDark
                  ? 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/[0.08] hover:border-amber-400/40'
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-amber-50/60 hover:border-amber-300 shadow-xs'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="mai-message-list"
      className={`flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-3 ${
        isDark ? 'bg-[#111115]' : 'bg-slate-50/60'
      }`}
    >
      {messages.map((msg) => {
        const isUser = msg.role === 'user';
        if (isUser) {
          return (
            <div key={msg.id} className="flex justify-end">
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12.5px] leading-relaxed whitespace-pre-wrap ${
                  isDark
                    ? 'bg-[#22232b] text-slate-100 border border-white/10'
                    : 'bg-slate-900 text-white shadow-xs'
                }`}
              >
                {msg.content}
              </div>
            </div>
          );
        }

        const actionsList: AiChatAction[] =
          msg.suggestedActions && msg.suggestedActions.length > 0
            ? msg.suggestedActions
            : msg.suggestedAction
              ? msg.suggestedAction.actions || [msg.suggestedAction]
              : [];
        const isThinkingOpen = Boolean(expandedThinking[msg.id]);

        return (
          <div key={msg.id} className="flex flex-col items-start gap-2">
            {msg.thinking && (
              <div
                className={`w-full rounded-lg border overflow-hidden ${
                  isDark ? 'bg-violet-500/10 border-violet-400/25' : 'bg-violet-50 border-violet-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedThinking((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))}
                  className={`w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold cursor-pointer bg-transparent border-0 ${
                    isDark ? 'text-violet-300' : 'text-violet-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles size={12} /> Quá trình phân tích của MAI
                  </span>
                  {isThinkingOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
                {isThinkingOpen && (
                  <div className="px-2.5 pb-2 pt-1 text-[11px] text-slate-600 dark:text-slate-300 border-t border-violet-500/20 whitespace-pre-wrap">
                    {msg.thinking}
                  </div>
                )}
              </div>
            )}

            {msg.executedTools && msg.executedTools.length > 0 && (
              <div className="w-full flex flex-col gap-1.5">
                {msg.executedTools.map((tool) => (
                  <div
                    key={tool.id}
                    data-testid="mai-executed-tool-card"
                    className={`rounded-xl px-3 py-2.5 border text-xs ${
                      tool.status === 'WARNING'
                        ? isDark
                          ? 'bg-amber-500/10 border-amber-400/35 text-amber-200'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                        : isDark
                          ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold mb-1">
                      {tool.status === 'WARNING' ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                      <span>{tool.label}</span>
                    </div>
                    <div className="text-[11.5px] opacity-90">{tool.summary}</div>
                  </div>
                ))}
              </div>
            )}

            <div
              className={`w-full rounded-2xl px-3.5 py-2.5 border ${
                isDark ? 'bg-[#191920] border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-800 shadow-xs'
              }`}
            >
              <SimpleMarkdownBody content={msg.content} />
            </div>

            {actionsList.length > 0 && (
              <div className="w-full flex flex-wrap gap-1.5">
                {actionsList.map((act, idx) => {
                  const actionKey = `${msg.id}:${idx}:${act.type}`;
                  const done = Boolean(executedActionKeys[actionKey]);
                  const running = executingKey === actionKey;
                  return (
                    <button
                      key={actionKey}
                      type="button"
                      disabled={done || running}
                      onClick={async () => {
                        setExecutingKey(actionKey);
                        try {
                          await onExecuteAction(act, msg.id, actionKey);
                        } finally {
                          setExecutingKey(null);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer disabled:cursor-default ${
                        done
                          ? isDark
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : isDark
                            ? 'bg-[#211c12] border-amber-400/45 text-amber-300 hover:bg-[#2c2414]'
                            : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      {running ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : done ? (
                        <Check size={12} />
                      ) : (
                        <Play size={11} />
                      )}
                      <span>{done ? `Đã thực thi: ${act.label}` : act.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {(sending || activeWorkItems.some((w) => w.status === 'RUNNING')) && (
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
            isDark ? 'bg-[#191920] border-white/10 text-amber-300' : 'bg-white border-slate-200 text-amber-700'
          }`}
        >
          <Loader2 size={14} className="animate-spin shrink-0" />
          <Wrench size={13} className="shrink-0 opacity-75" />
          <span className="truncate">
            {activeWorkItems.find((w) => w.status === 'RUNNING')?.label || 'MAI đang phân tích & kiểm tra dữ liệu...'}
          </span>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
};
