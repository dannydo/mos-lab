'use client';

import React from 'react';
import { Tooltip } from 'antd';
import {
  History,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { AiChatSession } from '@mos-lab/shared';

export interface MaiSidebarHeaderProps {
  isDark: boolean;
  isPinned: boolean;
  isExpanded: boolean;
  isHistoryOpen: boolean;
  sending: boolean;
  sessions: AiChatSession[];
  activeSessionId: string | null;
  loadingSessions: boolean;
  onToggleHistory: () => void;
  onNewSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onTogglePin: () => void;
  onToggleExpand: () => void;
  onClose: () => void;
}

function formatSessionTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    hour12: false,
  });
}

export const MaiSidebarHeader: React.FC<MaiSidebarHeaderProps> = ({
  isDark,
  isPinned,
  isExpanded,
  isHistoryOpen,
  sending,
  sessions,
  activeSessionId,
  loadingSessions,
  onToggleHistory,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onTogglePin,
  onToggleExpand,
  onClose,
}) => {
  return (
    <div className="shrink-0 relative z-20">
      <div
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 border-b ${
          isDark ? 'border-white/10 bg-[#141418]' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
              isDark
                ? 'bg-gradient-to-br from-amber-500/25 to-yellow-600/15 border-amber-400/40 text-amber-300'
                : 'bg-gradient-to-br from-amber-100 to-amber-50 border-amber-300 text-amber-700'
            }`}
          >
            <Sparkles size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className={`text-sm font-bold tracking-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                MAI
              </span>
              <span
                className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full leading-none ${
                  isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-100 text-amber-800'
                }`}
              >
                Workspace
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  sending ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'
                }`}
              />
              <span className="truncate">
                {sending ? 'Đang thực thi tác vụ...' : 'Personal AI at Work · Sẵn sàng'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <Tooltip title="Cuộc trò chuyện mới">
            <button
              type="button"
              aria-label="Cuộc trò chuyện mới"
              onClick={onNewSession}
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/10"
            >
              <SquarePen size={14} />
            </button>
          </Tooltip>
          <Tooltip title="Lịch sử trò chuyện">
            <button
              type="button"
              aria-label="Lịch sử trò chuyện"
              aria-pressed={isHistoryOpen}
              onClick={onToggleHistory}
              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                isHistoryOpen
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/10'
              }`}
            >
              <History size={14} />
            </button>
          </Tooltip>
          <Tooltip title={isPinned ? 'Bỏ ghim (Floating)' : 'Ghim cố định bên phải'}>
            <button
              type="button"
              aria-label={isPinned ? 'Bỏ ghim MAI Sidebar' : 'Ghim MAI Sidebar'}
              aria-pressed={isPinned}
              onClick={onTogglePin}
              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                isPinned
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
          </Tooltip>
          <Tooltip title={isExpanded ? 'Thu gọn kích thước' : 'Mở rộng toàn màn hình'}>
            <button
              type="button"
              aria-label={isExpanded ? 'Thu gọn MAI Sidebar' : 'Mở rộng MAI Sidebar'}
              aria-pressed={isExpanded}
              onClick={onToggleExpand}
              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                isExpanded
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </Tooltip>
          <Tooltip title="Đóng MAI">
            <button
              type="button"
              aria-label="Đóng MAI Sidebar"
              onClick={onClose}
              className="w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/10"
            >
              <X size={15} />
            </button>
          </Tooltip>
        </div>
      </div>

      {isHistoryOpen && (
        <div
          data-testid="mai-history-panel"
          className={`border-b px-3 py-2.5 max-h-64 overflow-y-auto ${
            isDark ? 'border-white/10 bg-[#18181d]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              Lịch sử trò chuyện
            </span>
            <button
              type="button"
              onClick={() => {
                onNewSession();
                onToggleHistory();
              }}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer border ${
                isDark
                  ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Plus size={12} /> Mới
            </button>
          </div>
          {loadingSessions ? (
            <div className="text-xs text-slate-500 py-3 text-center">Đang tải lịch sử...</div>
          ) : sessions.length === 0 ? (
            <div className="text-xs text-slate-500 py-3 text-center">Chưa có phiên hội thoại nào.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {sessions.map((s) => {
                const isActive = s.id === activeSessionId;
                return (
                  <div
                    key={s.id}
                    className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 border transition-colors ${
                      isActive
                        ? isDark
                          ? 'bg-amber-500/15 border-amber-400/40'
                          : 'bg-amber-50 border-amber-300'
                        : isDark
                          ? 'bg-white/[0.03] border-white/5 hover:bg-white/[0.06]'
                          : 'bg-white border-slate-200 hover:bg-slate-100/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSession(s.id);
                        onToggleHistory();
                      }}
                      className="flex-1 min-w-0 text-left bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <div className={`text-xs font-medium truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                        {s.title || 'Cuộc trò chuyện mới'}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {formatSessionTimestamp(s.updatedAt)} · {s.messageCount ?? 0} tin nhắn
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa phiên ${s.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(s.id);
                      }}
                      className="w-6 h-6 rounded inline-flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
