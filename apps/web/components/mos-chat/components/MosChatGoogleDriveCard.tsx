'use client';

import React, { useState } from 'react';
import dayjs from 'dayjs';
import { Button, Checkbox, Input, Select, Tooltip } from 'antd';
import {
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  Forward,
  ListChecks,
  MessageSquare,
  Send,
  XCircle,
} from 'lucide-react';
import type { MosChatGoogleDriveEventCard, MosChatGoogleDriveRole, MosChatMessage } from '@mos-lab/shared';
import { MosChatDriveFileTypeBadge, MosChatGoogleDriveIcon } from './MosChatGoogleDriveIcon';

export interface MosChatGoogleDriveCardActions {
  submittingEventIds?: Record<number, boolean>;
  onAccessDecision?: (
    eventIndexId: number,
    payload: { decision: 'SHARE' | 'DECLINE'; role?: MosChatGoogleDriveRole; notify?: boolean; message?: string }
  ) => Promise<void> | void;
  onCommentReply?: (eventIndexId: number, payload: { content: string; resolve?: boolean }) => Promise<void> | void;
  onQuickPreview?: (driveEvent: MosChatGoogleDriveEventCard, msg: MosChatMessage) => void;
  onForwardMessage?: (msg: MosChatMessage) => void;
  onCreateTaskFromMessage?: (msg: MosChatMessage) => void;
}

export interface MosChatGoogleDriveCardProps {
  message: MosChatMessage;
  driveEvent: MosChatGoogleDriveEventCard;
  isDark: boolean;
  actions?: MosChatGoogleDriveCardActions;
}

const ROLE_OPTIONS: Array<{ value: MosChatGoogleDriveRole; label: string }> = [
  { value: 'reader', label: 'Viewer' },
  { value: 'commenter', label: 'Commenter' },
  { value: 'writer', label: 'Editor' },
];

function roleLabelVi(role?: MosChatGoogleDriveRole | null): string {
  if (role === 'writer') return 'Editor';
  if (role === 'commenter') return 'Commenter';
  return 'Viewer';
}

export const MosChatGoogleDriveCard: React.FC<MosChatGoogleDriveCardProps> = React.memo(
  ({ message, driveEvent, isDark, actions }) => {
    const [selectedRole, setSelectedRole] = useState<MosChatGoogleDriveRole>(
      driveEvent.accessRequest?.requestedRole || 'reader'
    );
    const [notifyPeople, setNotifyPeople] = useState<boolean>(true);
    const [accessMessage, setAccessMessage] = useState<string>('');
    const [replyText, setReplyText] = useState<string>('');

    const isSubmitting = Boolean(actions?.submittingEventIds?.[driveEvent.eventIndexId]);
    const isPreviewableWorkspace = driveEvent.file.iconKind === 'sheet' || driveEvent.file.iconKind === 'doc';

    const cardBg = isDark ? '#1e293b' : '#ffffff';
    const cardInnerBg = isDark ? 'rgba(15, 23, 42, 0.72)' : '#f8fafc';
    const borderCol = isDark ? 'rgba(148, 163, 184, 0.24)' : '#e2e8f0';
    const textMain = isDark ? '#f1f5f9' : '#0f172a';
    const textSub = isDark ? '#94a3b8' : '#64748b';

    const accessReq = driveEvent.accessRequest;
    const isAccessPending = driveEvent.eventType === 'ACCESS_REQUEST' && accessReq?.status === 'PENDING';
    const commentData = driveEvent.comment;

    const actorDisplay = driveEvent.actor.email
      ? `${driveEvent.actor.name} (${driveEvent.actor.email})`
      : driveEvent.actor.name;

    return (
      <div
        data-testid={`gdrive-card-${driveEvent.eventIndexId}`}
        onClick={(e) => e.stopPropagation()}
        className="mt-1 rounded-2xl border p-3.5 max-w-[460px] w-full shadow-sm transition-colors text-left"
        style={{ background: cardBg, borderColor: borderCol, color: textMain }}
      >
        {/* Top App Identity + Receiving Account Badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <MosChatGoogleDriveIcon size={16} />
            <span className="text-[12px] font-extrabold tracking-tight">Google Drive</span>
            <span
              className="px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider"
              style={{
                background: isDark ? 'rgba(148, 163, 184, 0.16)' : '#e2e8f0',
                color: textSub,
              }}
            >
              App
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10.5px] tabular-nums" style={{ color: textSub }}>
            <Tooltip title={`Nhận qua tài khoản ${driveEvent.accountEmail}`}>
              <span
                className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold truncate max-w-[175px]"
                style={{
                  background: isDark ? 'rgba(59, 130, 246, 0.14)' : '#eff6ff',
                  color: isDark ? '#93c5fd' : '#1d4ed8',
                }}
              >
                {driveEvent.accountEmail}
              </span>
            </Tooltip>
            <span>{dayjs(driveEvent.eventOccurredAt).format('HH:mm')}</span>
          </div>
        </div>

        {/* Summary Headline */}
        <div
          className="text-[12.5px] leading-snug px-2.5 py-2 rounded-xl mb-2.5"
          style={{ background: cardInnerBg, border: `1px solid ${borderCol}` }}
        >
          {driveEvent.eventType === 'ACCESS_REQUEST' && (
            <span>
              <b>{actorDisplay}</b> đã xin quyền <b>{roleLabelVi(accessReq?.requestedRole)}</b> trên{' '}
              <a
                href={driveEvent.file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline text-blue-500 hover:text-blue-400"
              >
                {driveEvent.file.name}
              </a>
            </span>
          )}
          {driveEvent.eventType === 'FILE_SHARED' && (
            <span>
              <b>{actorDisplay}</b> đã chia sẻ{' '}
              <a
                href={driveEvent.file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline text-blue-500 hover:text-blue-400"
              >
                {driveEvent.file.name}
              </a>{' '}
              với bạn
            </span>
          )}
          {driveEvent.eventType === 'COMMENT_MENTION' && (
            <span>
              <b>{actorDisplay}</b>{' '}
              {commentData?.isActionItem ? 'đã giao việc cho bạn trên ' : 'đã bình luận / nhắc bạn trên '}
              <a
                href={driveEvent.file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline text-blue-500 hover:text-blue-400"
              >
                {driveEvent.file.name}
              </a>
            </span>
          )}
        </div>

        {/* Structured Interactive Body */}
        <div
          className="rounded-xl p-3 space-y-2.5"
          style={{ background: cardInnerBg, border: `1px solid ${borderCol}` }}
        >
          {/* File Link Row */}
          <a
            href={driveEvent.file.webViewLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 group min-w-0"
          >
            <MosChatDriveFileTypeBadge kind={driveEvent.file.iconKind} size={20} />
            <span className="text-[13px] font-bold truncate group-hover:underline" style={{ color: textMain }}>
              {driveEvent.file.name}
            </span>
            <ExternalLink size={12} className="shrink-0 opacity-60 group-hover:opacity-100" />
          </a>

          {/* Actor Row */}
          <div className="flex items-center gap-2 text-[12px]" style={{ color: textSub }}>
            <span
              className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[10px] font-extrabold shrink-0"
              style={{
                background: isDark ? 'rgba(16, 185, 129, 0.2)' : '#d1fae5',
                color: isDark ? '#34d399' : '#065f46',
              }}
            >
              {(driveEvent.actor.name || 'G').slice(0, 2).toUpperCase()}
            </span>
            <span className="truncate font-medium" style={{ color: textMain }}>
              {actorDisplay}
            </span>
          </div>

          {/* ACCESS_REQUEST Controls (matches Google Chat screenshot) */}
          {driveEvent.eventType === 'ACCESS_REQUEST' && (
            <div className="space-y-2 pt-1">
              {isAccessPending ? (
                <>
                  <div className="flex items-center gap-2">
                    <Select
                      size="small"
                      value={selectedRole}
                      onChange={(val) => setSelectedRole(val)}
                      options={ROLE_OPTIONS}
                      disabled={isSubmitting}
                      style={{ width: 136 }}
                      aria-label="Chọn quyền truy cập"
                    />
                    <Checkbox
                      checked={notifyPeople}
                      onChange={(e) => setNotifyPeople(e.target.checked)}
                      disabled={isSubmitting}
                    >
                      <span className="text-[12px]" style={{ color: textMain }}>
                        Notify
                      </span>
                    </Checkbox>
                  </div>

                  <Input
                    size="small"
                    value={accessMessage}
                    onChange={(e) => setAccessMessage(e.target.value)}
                    placeholder="Message (tuỳ chọn)"
                    disabled={isSubmitting}
                  />

                  <div className="flex items-center gap-2 pt-0.5">
                    <Button
                      size="small"
                      disabled={isSubmitting}
                      onClick={() =>
                        void actions?.onAccessDecision?.(driveEvent.eventIndexId, {
                          decision: 'DECLINE',
                          message: accessMessage.trim() || undefined,
                        })
                      }
                    >
                      Decline
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      loading={isSubmitting}
                      onClick={() =>
                        void actions?.onAccessDecision?.(driveEvent.eventIndexId, {
                          decision: 'SHARE',
                          role: selectedRole,
                          notify: notifyPeople,
                          message: accessMessage.trim() || undefined,
                        })
                      }
                    >
                      Share
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  {accessReq?.status === 'APPROVED' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-emerald-500/15 text-emerald-500">
                      <CheckCircle2 size={13} />
                      <span>
                        Đã cấp quyền {roleLabelVi(accessReq.grantedRole || accessReq.requestedRole)}
                        {accessReq.actedAt ? ` · ${dayjs(accessReq.actedAt).format('HH:mm DD/MM')}` : ''}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-bold bg-rose-500/15 text-rose-400">
                      <XCircle size={13} />
                      <span>
                        Đã từ chối
                        {accessReq?.actedAt ? ` · ${dayjs(accessReq.actedAt).format('HH:mm DD/MM')}` : ''}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* COMMENT_MENTION Body & Inline Reply */}
          {driveEvent.eventType === 'COMMENT_MENTION' && commentData && (
            <div className="space-y-2 pt-1">
              {commentData.quotedText && (
                <div
                  className="text-[11.5px] px-2.5 py-1.5 rounded-lg border-l-2 border-amber-500 italic"
                  style={{
                    background: isDark ? 'rgba(245, 158, 11, 0.08)' : '#fffbeb',
                    color: textSub,
                  }}
                >
                  “{commentData.quotedText}”
                </div>
              )}
              {commentData.body && (
                <div className="text-[12.5px] whitespace-pre-wrap leading-relaxed" style={{ color: textMain }}>
                  <MessageSquare size={12} className="inline mr-1.5 opacity-60" />
                  {commentData.body}
                </div>
              )}

              {Array.isArray(commentData.replies) && commentData.replies.length > 0 && (
                <div className="space-y-1.5 pl-2.5 border-l-2" style={{ borderColor: borderCol }}>
                  {commentData.replies.map((rep, idx) => (
                    <div key={rep.id || idx} className="text-[11.5px]">
                      <span className="font-bold">{rep.authorName}: </span>
                      <span>{rep.content}</span>
                    </div>
                  ))}
                </div>
              )}

              {commentData.resolved ? (
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-500">
                  <Check size={12} />
                  <span>Đã hoàn tất (Resolved)</span>
                </div>
              ) : commentData.commentId ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <Input
                    size="small"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Trả lời bình luận trên Drive..."
                    disabled={isSubmitting}
                    onPressEnter={() => {
                      if (!replyText.trim()) return;
                      const txt = replyText.trim();
                      setReplyText('');
                      void actions?.onCommentReply?.(driveEvent.eventIndexId, { content: txt });
                    }}
                  />
                  <Button
                    size="small"
                    type="primary"
                    icon={<Send size={11} />}
                    loading={isSubmitting}
                    disabled={!replyText.trim()}
                    onClick={() => {
                      const txt = replyText.trim();
                      if (!txt) return;
                      setReplyText('');
                      void actions?.onCommentReply?.(driveEvent.eventIndexId, { content: txt });
                    }}
                  >
                    Gửi
                  </Button>
                  <Tooltip title="Trả lời (nếu có) & Đánh dấu Resolve trên Drive">
                    <Button
                      size="small"
                      icon={<Check size={12} />}
                      loading={isSubmitting}
                      onClick={() => {
                        const txt = replyText.trim();
                        setReplyText('');
                        void actions?.onCommentReply?.(driveEvent.eventIndexId, {
                          content: txt,
                          resolve: true,
                        });
                      }}
                    >
                      Resolve
                    </Button>
                  </Tooltip>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* mOS Chat Deep Integration Footer */}
        <div className="flex flex-wrap items-center gap-1.5 mt-2.5 pt-2 border-t" style={{ borderColor: borderCol }}>
          {isPreviewableWorkspace && (
            <button
              type="button"
              onClick={() => actions?.onQuickPreview?.(driveEvent, message)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer hover:bg-emerald-500/15 text-emerald-500 transition-colors"
            >
              <Eye size={12} />
              <span>Xem nhanh</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => actions?.onForwardMessage?.(message)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer hover:bg-blue-500/15 text-blue-500 transition-colors"
          >
            <Forward size={12} />
            <span>Chuyển tiếp</span>
          </button>
          <button
            type="button"
            onClick={() => actions?.onCreateTaskFromMessage?.(message)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer hover:bg-amber-500/15 text-amber-500 transition-colors"
          >
            <ListChecks size={12} />
            <span>Tạo Task</span>
          </button>
        </div>
      </div>
    );
  }
);

MosChatGoogleDriveCard.displayName = 'MosChatGoogleDriveCard';
