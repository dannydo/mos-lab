'use client';

import React from 'react';
import dayjs from 'dayjs';
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Hash,
  ListChecks,
  MessageSquare,
  MessageSquareReply,
  UserCheck,
} from 'lucide-react';
import { Tooltip, type GlobalToken } from 'antd';
import {
  parseChecklistTitleBadges,
  type MosChatConversation,
  type MosChatTaskItem,
  type SafeAny,
} from '@mos-lab/shared';
import type { PortalSubtaskEntry } from '../utils/portal-task-selectors';
import { formatShortDeadlineLabel, getDomainBadgeClassName } from './mos-chat-task-inline-checklist/checklistHelpers';

export interface MosChatSubtasksSectionProps {
  subtasks: PortalSubtaskEntry[];
  isMineFilterActive: boolean;
  isDark: boolean;
  surfaceRaised: string;
  borderColor: string;
  token: GlobalToken;
  activeConversation: MosChatConversation | null;
  conversations: MosChatConversation[];
  collapseSubtasks: boolean;
  setCollapseSubtasks: React.Dispatch<React.SetStateAction<boolean>>;
  onToggleSubtaskDone: (taskId: string, checklistItemId: string) => void;
  onOpenParentTask?: (task: MosChatTaskItem) => void;
  onSelectConversation?: (convId: string) => void;
  onOpenThread?: (msgId: string, convId?: string, opts?: { autoFocus?: boolean }) => void;
  renderUserAvatarNode?: (props: SafeAny) => React.ReactNode;
}

export const MosChatSubtasksSection: React.FC<MosChatSubtasksSectionProps> = React.memo(
  ({
    subtasks,
    isMineFilterActive,
    isDark,
    surfaceRaised,
    borderColor,
    token,
    activeConversation,
    conversations,
    collapseSubtasks,
    setCollapseSubtasks,
    onToggleSubtaskDone,
    onOpenParentTask,
    onSelectConversation,
    onOpenThread,
    renderUserAvatarNode,
  }) => {
    const mySubtasksCount = subtasks.filter((entry) => entry.isAssignedToMe).length;

    return (
      <div className="space-y-2 pt-2" data-testid="mos-chat-subtasks-section">
        <div
          className="flex items-center justify-between pb-1"
          style={{ borderBottom: `1px solid ${borderColor}` }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <ListChecks size={15} className="text-amber-500 shrink-0" />
            <span
              className="text-[12.5px] font-black uppercase tracking-wide"
              style={{ color: token.colorText }}
            >
              {isMineFilterActive ? 'Các Subtask của tôi' : 'Các Subtask'}
            </span>
            <span
              className="inline-flex items-center justify-center leading-none px-2 py-1 rounded-full text-[10px] font-bold tabular-nums"
              style={{
                background: isDark ? 'rgba(212, 168, 75, 0.2)' : '#fef3c7',
                color: isDark ? '#fbbf24' : '#b45309',
              }}
            >
              {subtasks.length} subtask
            </span>
            {!isMineFilterActive && mySubtasksCount > 0 && (
              <span
                className="inline-flex items-center justify-center gap-1 leading-none px-2 py-1 rounded-full text-[10px] font-bold tabular-nums"
                style={{
                  background: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ecfdf5',
                  color: isDark ? '#34d399' : '#047857',
                  border: `1px solid ${isDark ? 'rgba(16, 185, 129, 0.3)' : '#a7f3d0'}`,
                }}
              >
                <UserCheck size={10} />
                <span>{mySubtasksCount} của tôi</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCollapseSubtasks((prev) => !prev)}
            className="px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
            style={{ color: token.colorTextSecondary }}
          >
            {collapseSubtasks ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            <span>{collapseSubtasks ? 'Mở rộng' : 'Thu gọn'}</span>
          </button>
        </div>

        {!collapseSubtasks && (
          <>
            {subtasks.length === 0 ? (
              <div
                className="p-3 rounded-xl text-center text-[12px]"
                style={{
                  background: surfaceRaised,
                  border: `1px dashed ${borderColor}`,
                  color: token.colorTextSecondary,
                }}
              >
                Chưa có subtask nào do bạn phụ trách.
              </div>
            ) : (
              <div className="space-y-2">
                {subtasks.map((entry) => {
                  const {
                    task,
                    item,
                    effectiveAssigneeId,
                    effectiveAssigneeName,
                    isAssignedToMe,
                    isOverdue,
                  } = entry;
                  const parsed = parseChecklistTitleBadges(item.title);
                  const displayBody = parsed.cleanTitle || item.title;
                  const deadlineMeta = formatShortDeadlineLabel(item.deadline);
                  const taskConv = conversations.find((c) => c.id === task.conversationId);
                  const taskCode = `#TASK-${
                    (task.id || '')
                      .replace(/[^a-zA-Z0-9]/g, '')
                      .slice(-5)
                      .toUpperCase() || 'CHAT'
                  }`;
                  const assigneeLabel = effectiveAssigneeName || 'Chưa phân công';

                  return (
                    <div
                      key={`${task.id}::${item.id}`}
                      className="rounded-xl p-2.5 transition-all space-y-1.5"
                      style={{
                        background: isDark ? 'rgba(15, 23, 42, 0.68)' : 'rgba(255, 255, 255, 0.96)',
                        border: `1.5px solid ${
                          item.done
                            ? 'rgba(16, 185, 129, 0.3)'
                            : isOverdue
                              ? 'rgba(239, 68, 68, 0.45)'
                              : isAssignedToMe
                                ? isDark
                                  ? 'rgba(212, 168, 75, 0.32)'
                                  : 'rgba(217, 119, 6, 0.28)'
                                : borderColor
                        }`,
                        opacity: item.done ? 0.72 : 1,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          <Tooltip title={item.done ? 'Mở lại subtask' : 'Đánh dấu hoàn thành subtask'}>
                            <button
                              type="button"
                              aria-label={
                                item.done ? `Mở lại subtask ${displayBody}` : `Hoàn thành subtask ${displayBody}`
                              }
                              onClick={() => onToggleSubtaskDone(task.id, item.id)}
                              className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                                item.done
                                  ? 'bg-emerald-500 text-white'
                                  : 'border border-slate-400 dark:border-slate-500 hover:border-emerald-500 hover:bg-emerald-500/10 text-transparent hover:text-emerald-500'
                              }`}
                            >
                              <Check size={10} strokeWidth={item.done ? 3 : 2} />
                            </button>
                          </Tooltip>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div
                              className={`text-[12.5px] font-semibold leading-snug break-words ${
                                item.done ? 'line-through opacity-70' : ''
                              }`}
                              style={{ color: token.colorText }}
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
                                <span
                                  className="inline-flex items-center justify-center px-1.5 py-0.5 mr-1.5 rounded text-[9.5px] font-semibold leading-none align-middle"
                                  style={{
                                    background: isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.12)',
                                    color: token.colorTextSecondary,
                                    border: `1px solid ${borderColor}`,
                                  }}
                                >
                                  {parsed.timeframeBadge}
                                </span>
                              )}
                              <span>{displayBody}</span>
                            </div>

                            {/* Parent Task & Space Context */}
                            <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                              <Tooltip title={`Thuộc task cha: ${task.title}`}>
                                <button
                                  type="button"
                                  onClick={() => onOpenParentTask?.(task)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-medium cursor-pointer transition-opacity hover:opacity-85 max-w-[260px]"
                                  style={{
                                    background: surfaceRaised,
                                    color: token.colorTextSecondary,
                                    border: `1px solid ${borderColor}`,
                                  }}
                                >
                                  <span className="font-mono font-bold text-amber-500 shrink-0">{taskCode}</span>
                                  <span className="truncate">{task.title}</span>
                                </button>
                              </Tooltip>

                              {(taskConv || task.conversationName) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (task.conversationId && task.conversationId !== activeConversation?.id) {
                                      onSelectConversation?.(task.conversationId);
                                    }
                                  }}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-opacity hover:opacity-85"
                                  style={{
                                    background:
                                      taskConv?.type === 'space'
                                        ? isDark
                                          ? 'rgba(59, 130, 246, 0.15)'
                                          : '#eff6ff'
                                        : isDark
                                          ? 'rgba(168, 85, 247, 0.15)'
                                          : '#faf5ff',
                                    color:
                                      taskConv?.type === 'space'
                                        ? isDark
                                          ? '#93c5fd'
                                          : '#2563eb'
                                        : isDark
                                          ? '#c084fc'
                                          : '#7e22ce',
                                  }}
                                >
                                  {taskConv?.type === 'space' ? <Hash size={9} /> : <MessageSquare size={9} />}
                                  <span className="truncate max-w-[120px]">
                                    {taskConv?.name || task.conversationName}
                                  </span>
                                </button>
                              )}

                              {isOverdue && !item.done && (
                                <span className="inline-flex items-center justify-center gap-1 leading-none px-1.5 py-1 rounded text-[9.5px] font-extrabold uppercase tracking-wide bg-rose-500/20 text-rose-500 border border-rose-500/30">
                                  QUÁ HẠN
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Right: Thread jump button */}
                        {task.sourceMessageId && onOpenThread && (
                          <Tooltip title="Mở luồng trao đổi của task cha">
                            <button
                              type="button"
                              onClick={() => {
                                if (task.conversationId && task.conversationId !== activeConversation?.id) {
                                  onSelectConversation?.(task.conversationId);
                                }
                                onOpenThread(task.sourceMessageId!, task.conversationId, { autoFocus: true });
                              }}
                              className="h-6 px-2 rounded-md inline-flex items-center gap-1 text-[10.5px] font-bold cursor-pointer transition-all hover:bg-amber-500/15 shrink-0"
                              style={{
                                background: surfaceRaised,
                                border: `1px solid ${borderColor}`,
                                color: token.colorTextSecondary,
                              }}
                            >
                              <MessageSquareReply size={11} className="text-amber-500" />
                              <span>Luồng</span>
                            </button>
                          </Tooltip>
                        )}
                      </div>

                      {/* Footer: Assignee + Deadline */}
                      <div
                        className="flex items-center justify-between gap-2 pt-1 text-[10.5px]"
                        style={{ borderTop: `1px solid ${borderColor}` }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {renderUserAvatarNode &&
                            renderUserAvatarNode({
                              staffId: effectiveAssigneeId ?? undefined,
                              name: assigneeLabel,
                              sizeClass: 'w-[16px] h-[16px]',
                              textSizeClass: 'text-[8px]',
                              roundedClass: 'rounded-full',
                              bgColor: isAssignedToMe ? '#d97706' : '#64748b',
                            })}
                          <span
                            className="font-semibold truncate max-w-[150px]"
                            style={{
                              color: isAssignedToMe
                                ? isDark
                                  ? '#fbbf24'
                                  : '#b45309'
                                : token.colorTextSecondary,
                            }}
                          >
                            {assigneeLabel}
                          </span>
                          {isAssignedToMe && (
                            <span
                              className="inline-flex items-center justify-center leading-none px-1.5 py-0.5 rounded text-[9px] font-bold"
                              style={{
                                background: isDark ? 'rgba(212, 168, 75, 0.18)' : '#fef3c7',
                                color: isDark ? '#fbbf24' : '#b45309',
                              }}
                            >
                              Phụ trách
                            </span>
                          )}
                        </div>

                        {deadlineMeta && (
                          <Tooltip title={`Hạn subtask: ${dayjs(item.deadline).format('HH:mm DD/MM/YYYY')}`}>
                            <span
                              className="inline-flex items-center justify-center gap-1 leading-none px-1.5 py-1 rounded text-[10px] font-bold tabular-nums shrink-0"
                              style={{
                                background: item.done
                                  ? 'rgba(16, 185, 129, 0.12)'
                                  : deadlineMeta.isOverdue
                                    ? 'rgba(239, 68, 68, 0.16)'
                                    : deadlineMeta.isDueSoon
                                      ? 'rgba(245, 158, 11, 0.16)'
                                      : isDark
                                        ? 'rgba(139, 92, 246, 0.14)'
                                        : '#f5f3ff',
                                color: item.done
                                  ? '#10b981'
                                  : deadlineMeta.isOverdue
                                    ? '#ef4444'
                                    : deadlineMeta.isDueSoon
                                      ? '#d97706'
                                      : '#7c3aed',
                              }}
                            >
                              <CalendarClock size={10} />
                              <span>{deadlineMeta.label}</span>
                            </span>
                          </Tooltip>
                        )}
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
  }
);

MosChatSubtasksSection.displayName = 'MosChatSubtasksSection';
