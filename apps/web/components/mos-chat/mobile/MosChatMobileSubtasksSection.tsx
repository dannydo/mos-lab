'use client';

import React, { useState } from 'react';
import { CheckSquare, ChevronDown, ChevronRight, Clock, ListChecks, Square, UserCheck } from 'lucide-react';
import dayjs from 'dayjs';
import {
  parseChecklistTitleBadges,
  type MosChatStaffMember,
  type MosChatTaskItem,
} from '@mos-lab/shared';
import type { PortalSubtaskEntry } from '../utils/portal-task-selectors';
import { getDomainBadgeClassName } from '../components/mos-chat-task-inline-checklist/checklistHelpers';
import { MosChatAvatar } from '../MosChatAvatar';

export interface MosChatMobileSubtasksSectionProps {
  subtasks: PortalSubtaskEntry[];
  isMineScope: boolean;
  isDark: boolean;
  staffDirectory: MosChatStaffMember[];
  onToggleSubtaskDone: (taskId: string, checklistItemId: string) => void;
  onSelectParentTask?: (task: MosChatTaskItem) => void;
}

export const MosChatMobileSubtasksSection: React.FC<MosChatMobileSubtasksSectionProps> = ({
  subtasks,
  isMineScope,
  isDark,
  staffDirectory,
  onToggleSubtaskDone,
  onSelectParentTask,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const mySubtasksCount = subtasks.filter((entry) => entry.isAssignedToMe).length;

  return (
    <div className="pt-2 space-y-2" data-testid="mos-chat-mobile-subtasks-section">
      <div className="flex items-center justify-between pb-1 border-b border-[var(--mos-surface-border)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <ListChecks className={`w-4 h-4 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
          <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--mos-text)]">
            {isMineScope ? 'Các Subtask của tôi' : 'Các Subtask'}
          </span>
          <span
            className={`inline-flex items-center justify-center leading-none px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
              isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
            }`}
          >
            {subtasks.length} subtask
          </span>
          {!isMineScope && mySubtasksCount > 0 && (
            <span
              className={`inline-flex items-center justify-center gap-1 leading-none px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <UserCheck className="w-2.5 h-2.5" />
              <span>{mySubtasksCount} của tôi</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="px-1.5 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-0.5 text-[var(--mos-text-muted)]"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Mở' : 'Thu gọn'}</span>
        </button>
      </div>

      {!collapsed && (
        <>
          {subtasks.length === 0 ? (
            <div className="p-3 rounded-xl text-center text-xs text-[var(--mos-text-muted)] bg-[var(--mos-surface)] border border-dashed border-[var(--mos-surface-border)]">
              Chưa có subtask nào do bạn phụ trách.
            </div>
          ) : (
            <div className="space-y-2">
              {subtasks.map((entry) => {
                const { task, item, effectiveAssigneeId, effectiveAssigneeName, isAssignedToMe, isOverdue } = entry;
                const parsed = parseChecklistTitleBadges(item.title);
                const displayBody = parsed.cleanTitle || item.title;
                const parentCode = `#TASK-${task.id
                  .replace(/^task_/, '')
                  .slice(-6)
                  .toUpperCase()}`;
                const assigneeLabel = effectiveAssigneeName || 'Chưa phân công';

                return (
                  <div
                    key={`${task.id}::${item.id}`}
                    onClick={() => onSelectParentTask?.(task)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Mở chi tiết subtask: ${displayBody}`}
                    className={`p-3 rounded-2xl border transition-all active:scale-[0.99] select-none cursor-pointer ${
                      item.done
                        ? 'bg-[var(--mos-surface-muted)] border-[var(--mos-surface-border)] opacity-65'
                        : 'bg-[var(--mos-surface)] border-[var(--mos-surface-border)] shadow-sm'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSubtaskDone(task.id, item.id);
                        }}
                        aria-label={item.done ? `Mở lại subtask ${displayBody}` : `Hoàn thành subtask ${displayBody}`}
                        className="mt-0.5 text-[var(--mos-text-muted)] hover:text-[var(--mos-accent)] active:scale-90 transition-transform p-0.5 shrink-0"
                      >
                        {item.done ? (
                          <CheckSquare
                            className={`w-4 h-4 fill-emerald-400/20 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}
                          />
                        ) : (
                          <Square className="w-4 h-4 text-[var(--mos-text-muted)]" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap mb-1 text-[10px]">
                          <span className={`font-mono font-bold ${isDark ? 'text-amber-400/90' : 'text-amber-700'}`}>
                            {parentCode}
                          </span>
                          <span className="truncate max-w-[160px] text-[var(--mos-text-muted)]">{task.title}</span>
                          {task.conversationName && (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] truncate max-w-[110px]">
                              {task.conversationName}
                            </span>
                          )}
                          {isOverdue && !item.done && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold bg-rose-500/15 border border-rose-500/30 ${
                                isDark ? 'text-rose-400' : 'text-rose-700'
                              }`}
                            >
                              Quá hạn
                            </span>
                          )}
                        </div>

                        <p
                          className={`text-[13px] font-medium leading-snug break-words ${
                            item.done ? 'line-through text-[var(--mos-text-muted)]' : 'text-[var(--mos-text)]'
                          }`}
                        >
                          {parsed.domainBadge && (
                            <span
                              className={`inline-flex items-center justify-center px-1.5 py-0.5 mr-1.5 rounded text-[9.5px] font-extrabold leading-none align-middle ${getDomainBadgeClassName(
                                parsed.domainBadge,
                                isDark
                              )}`}
                            >
                              {parsed.domainBadge}
                            </span>
                          )}
                          {parsed.timeframeBadge && (
                            <span className="inline-flex items-center justify-center px-1.5 py-0.5 mr-1.5 rounded text-[9.5px] font-semibold leading-none align-middle bg-[var(--mos-surface-muted)] text-[var(--mos-text-muted)] border border-[var(--mos-surface-border)]">
                              {parsed.timeframeBadge}
                            </span>
                          )}
                          <span>{displayBody}</span>
                        </p>

                        <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-[var(--mos-surface-border)] text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <MosChatAvatar
                              size="xs"
                              name={assigneeLabel}
                              staffId={effectiveAssigneeId ?? undefined}
                              staffDirectory={staffDirectory}
                            />
                            <span
                              className={`truncate font-medium ${
                                isAssignedToMe
                                  ? isDark
                                    ? 'text-amber-300'
                                    : 'text-amber-700'
                                  : 'text-[var(--mos-text-muted)]'
                              }`}
                            >
                              {assigneeLabel}
                            </span>
                            {isAssignedToMe && (
                              <span
                                className={`inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                Phụ trách
                              </span>
                            )}
                          </div>

                          {item.deadline && (
                            <div
                              className={`flex items-center gap-1 text-[10.5px] font-medium tabular-nums shrink-0 ${
                                isOverdue && !item.done
                                  ? isDark
                                    ? 'text-rose-400'
                                    : 'text-rose-600'
                                  : 'text-[var(--mos-text-muted)]'
                              }`}
                            >
                              <Clock className="w-3 h-3" />
                              <span>{dayjs(item.deadline).format('HH:mm DD/MM')}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
