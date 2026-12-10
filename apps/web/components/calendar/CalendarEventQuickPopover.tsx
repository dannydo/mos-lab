'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  Clock,
  ExternalLink,
  HelpCircle,
  Lock,
  MapPin,
  Maximize2,
  MessageSquare,
  Pencil,
  PhoneCall,
  Repeat,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  buildGoogleCalendarAddUrl,
  resolvePhysicalLocationMapUrl,
  type MosCalendarAttendeeDto,
  type MosCalendarEditScope,
  type MosCalendarEventDto,
  type MosCalendarOccurrenceDto,
  type MosCalendarRsvpStatus,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import {
  CalendarGroupedAttendeesList,
  renderTextWithVectorFeather,
  type CalendarAttendeeActionHandlers,
} from './CalendarAttendeeAvatars';
import type { CalendarAnchorRect } from './calendar-types';
import {
  CALENDAR_CATEGORY_LABELS,
  CALENDAR_COLOR_STYLES,
  formatRecurrenceSummary,
  formatVnEventDateHeading,
  formatVnEventTimeRange,
} from './calendar-ui-helpers';

export interface CalendarEventQuickPopoverProps {
  occurrence: MosCalendarOccurrenceDto | null;
  anchorRect?: CalendarAnchorRect | null;
  currentStaffId: number | null;
  actingForStaffId?: number | null;
  currentUser?: CalendarAttendeeActionHandlers['currentUser'];
  isAdmin: boolean;
  staffDirectory?: MosChatStaffMember[];
  onClose: () => void;
  onExpandDetail: (occ: MosCalendarOccurrenceDto) => void;
  onEdit: (event: MosCalendarEventDto, occurrenceDate?: string | null) => void;
  onCancelEvent: (eventId: string, scope: MosCalendarEditScope, occurrenceDate?: string | null) => Promise<void>;
  onRsvp: (
    eventId: string,
    status: MosCalendarRsvpStatus,
    note?: string | null,
    onBehalfOfStaffId?: number | null
  ) => Promise<void>;
  onApproveProposal?: (eventId: string, decision: 'APPROVE' | 'REJECT', note?: string | null) => Promise<boolean>;
  onJumpToChat: (conversationId: string, messageId?: string | null) => void;
  onJoinVoiceCall?: (conversationId: string) => void;
  onDirectChatAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onDirectVoiceCallAttendee?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
}

function computePopoverStyle(anchorRect?: CalendarAnchorRect | null): React.CSSProperties {
  if (typeof window === 'undefined' || !anchorRect || window.innerWidth < 768) {
    return {};
  }
  const width = 360;
  const approxHeight = 430;
  const margin = 12;
  const preferRight = anchorRect.right + width + margin <= window.innerWidth;
  const left = preferRight ? anchorRect.right + margin : Math.max(margin, anchorRect.left - width - margin);
  const top = Math.max(64, Math.min(anchorRect.top, window.innerHeight - approxHeight - margin));
  return {
    position: 'fixed',
    top,
    left,
    width,
  };
}

export const CalendarEventQuickPopover: React.FC<CalendarEventQuickPopoverProps> = ({
  occurrence,
  anchorRect,
  currentStaffId,
  actingForStaffId = null,
  currentUser,
  isAdmin,
  staffDirectory,
  onClose,
  onExpandDetail,
  onEdit,
  onCancelEvent,
  onRsvp,
  onApproveProposal,
  onJumpToChat,
  onJoinVoiceCall,
  onDirectChatAttendee,
  onDirectVoiceCallAttendee,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [rsvpLoading, setRsvpLoading] = useState(false);

  useEffect(() => {
    setConfirmCancel(false);
  }, [occurrence?.occurrenceKey]);

  useEffect(() => {
    if (!occurrence) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (cardRef.current?.contains(target)) return;
      if (target.closest('.ant-popover') || target.closest('.ant-tooltip') || target.closest('.omicall-widget')) return;
      onClose();
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [occurrence, onClose]);

  const floatingStyle = useMemo(() => computePopoverStyle(anchorRect), [anchorRect]);

  if (!occurrence) return null;

  const colorStyle = CALENDAR_COLOR_STYLES[occurrence.color] || CALENDAR_COLOR_STYLES.amber;
  const isCancelled = occurrence.status === 'CANCELLED';
  const isProposed = occurrence.status === 'PROPOSED' || occurrence.approvalStatus === 'PENDING';
  const canMutate = (occurrence.canEdit ?? isAdmin) && !occurrence.isPrivateMaskedForDelegate;
  const isRecurring = occurrence.recurrenceFreq !== 'NONE';
  const recurrenceText = formatRecurrenceSummary(
    occurrence.recurrenceFreq,
    occurrence.recurrenceInterval,
    occurrence.startAt
  );
  const rsvpTargetId = actingForStaffId || currentStaffId;
  const myAttendee = rsvpTargetId
    ? occurrence.attendees.find((a) => Number(a.staffId) === Number(rsvpTargetId))
    : undefined;
  const canApproveProposal = Boolean(
    onApproveProposal &&
    currentStaffId &&
    occurrence.onBehalfOfStaffId &&
    Number(currentStaffId) === Number(occurrence.onBehalfOfStaffId) &&
    occurrence.approvalStatus === 'PENDING' &&
    !isCancelled
  );
  const externalGuests = occurrence.externalGuests || [];
  const googleUrl = buildGoogleCalendarAddUrl(occurrence);

  const handleConfirmCancel = async (scope: MosCalendarEditScope) => {
    setCancelling(true);
    try {
      await onCancelEvent(occurrence.seriesMasterId || occurrence.id, scope, occurrence.occurrenceDate);
      onClose();
    } finally {
      setCancelling(false);
    }
  };

  const handleRsvpClick = async (status: MosCalendarRsvpStatus) => {
    setRsvpLoading(true);
    try {
      await onRsvp(occurrence.seriesMasterId || occurrence.id, status, undefined, actingForStaffId);
    } finally {
      setRsvpLoading(false);
    }
  };

  const isMobileOverlay = Object.keys(floatingStyle).length === 0;

  return (
    <div
      className={
        isMobileOverlay
          ? 'fixed inset-0 z-[1000] bg-black/45 flex items-center justify-center p-4'
          : 'pointer-events-none fixed inset-0 z-[1000]'
      }
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-label={`Xem nhanh: ${occurrence.title}`}
        data-testid="calendar-quick-view-popover"
        style={floatingStyle}
        className="pointer-events-auto w-full max-w-[360px] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl overflow-hidden text-neutral-900 dark:text-neutral-100"
      >
        {/* Top Toolbar (Google Calendar style) */}
        <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-1 bg-neutral-50/70 dark:bg-white/[0.03]">
          <div className="flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-full ${colorStyle.dotClass}`} />
            <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
              {CALENDAR_CATEGORY_LABELS[occurrence.category]}
            </span>
          </div>

          <div className="flex items-center gap-0.5">
            {canMutate && !isCancelled && (
              <>
                <button
                  type="button"
                  title="Chỉnh sửa"
                  aria-label="Chỉnh sửa lịch hẹn"
                  onClick={() => onEdit(occurrence, occurrence.occurrenceDate)}
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  title="Hủy lịch"
                  aria-label="Hủy lịch hẹn"
                  onClick={() => setConfirmCancel((v) => !v)}
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/15 cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}

            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Thêm vào Google Calendar"
              aria-label="Thêm vào Google Calendar"
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/10"
            >
              <ExternalLink size={14} />
            </a>

            <button
              type="button"
              title="Xem chi tiết đầy đủ"
              aria-label="Xem chi tiết đầy đủ"
              onClick={() => onExpandDetail(occurrence)}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <Maximize2 size={14} />
            </button>

            <button
              type="button"
              title="Đóng"
              aria-label="Đóng"
              onClick={onClose}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Inline Cancel Confirmation */}
        {confirmCancel && (
          <div className="px-3.5 py-2.5 bg-rose-500/10 border-b border-rose-500/30 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-600 dark:text-rose-300">Xác nhận hủy lịch?</span>
            <div className="flex items-center gap-1.5">
              {isRecurring ? (
                <>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleConfirmCancel('SINGLE')}
                    className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Chỉ buổi này
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => void handleConfirmCancel('ALL')}
                    className="px-2 py-1 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Cả chuỗi
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleConfirmCancel('ALL')}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  {cancelling ? 'Đang hủy...' : 'Hủy lịch'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-600 text-[11px] font-semibold cursor-pointer"
              >
                Không
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
          <div>
            <div className="flex items-start gap-2">
              <span className={`mt-1.5 w-3 h-3 rounded shrink-0 ${colorStyle.dotClass}`} />
              <div className="min-w-0 flex-1">
                <h3
                  className={`m-0 text-[15px] font-extrabold leading-snug ${
                    isCancelled ? 'line-through text-neutral-400' : ''
                  }`}
                >
                  {occurrence.title}
                </h3>
                <div className="mt-1 text-neutral-600 dark:text-neutral-300 font-medium tabular-nums">
                  {formatVnEventDateHeading(occurrence.startAt)} ·{' '}
                  {formatVnEventTimeRange(occurrence.startAt, occurrence.endAt, occurrence.allDay)}
                </div>
                {recurrenceText && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-300 font-semibold">
                    <Repeat size={11} />
                    <span>{recurrenceText}</span>
                  </div>
                )}
              </div>
              {occurrence.isPrivate && (
                <span
                  title="Lịch riêng tư — chỉ người tham dự được thấy"
                  className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold"
                >
                  <Lock size={10} />
                  Riêng tư
                </span>
              )}
            </div>
          </div>

          {occurrence.description && (
            <p className="m-0 text-xs text-neutral-600 dark:text-neutral-300 line-clamp-3 leading-relaxed">
              {occurrence.description}
            </p>
          )}

          {occurrence.onBehalfOfName && (
            <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              <Briefcase size={12} />
              <span>
                Thư ký {occurrence.creatorName} → {occurrence.onBehalfOfName}
              </span>
              {isProposed && !isCancelled && (
                <span className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-300 font-bold">
                  · <Clock size={10} /> Chờ duyệt
                </span>
              )}
            </div>
          )}

          {occurrence.approvalNote && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300 font-medium">
              Ghi chú duyệt: {occurrence.approvalNote}
            </div>
          )}

          {/* Location / Voice Call / Meeting URL / Physical Google Maps */}
          {(occurrence.locationType !== 'NONE' || occurrence.locationLabel || occurrence.meetingUrl) &&
            (() => {
              const mapUrl =
                occurrence.locationType === 'PHYSICAL_LOCATION' || occurrence.locationType === 'BRANCH'
                  ? resolvePhysicalLocationMapUrl(occurrence.locationLabel, occurrence.meetingUrl)
                  : null;
              return (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {occurrence.locationType === 'MOS_VOICE_CALL' && occurrence.conversationId ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onJoinVoiceCall?.(occurrence.conversationId!);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs cursor-pointer"
                    >
                      <PhoneCall size={13} />
                      <span>Tham gia Voice Call</span>
                    </button>
                  ) : occurrence.locationType === 'ONLINE_LINK' && occurrence.meetingUrl ? (
                    <a
                      href={occurrence.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 font-bold text-xs"
                    >
                      <Video size={13} />
                      <span>Mở link họp Online</span>
                    </a>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-200 font-medium">
                        <MapPin size={13} className="text-rose-500 shrink-0" />
                        <span>{occurrence.locationLabel || 'Địa điểm trực tiếp'}</span>
                      </div>
                      {mapUrl && (
                        <a
                          href={mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="calendar-open-maps-link"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 font-bold text-[11.5px]"
                        >
                          <ExternalLink size={11} />
                          <span>Mở Google Maps</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Linked Chat Room */}
          {occurrence.conversationId && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onJumpToChat(occurrence.conversationId!, occurrence.sourceMessageId);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-white/5 hover:bg-amber-500/15 text-neutral-700 dark:text-neutral-200 font-semibold cursor-pointer transition-colors"
              >
                <MessageSquare size={12} className="text-amber-500" />
                <span>Nhóm #{renderTextWithVectorFeather(occurrence.conversationName || 'mOS Chat')}</span>
              </button>
            </div>
          )}

          {/* Attendees & RSVP Summary */}
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Users size={13} />
                <span>{occurrence.rsvpSummary.total} người tham dự</span>
              </span>
              <span>
                {occurrence.rsvpSummary.accepted} tham gia · {occurrence.rsvpSummary.pending} chờ
              </span>
            </div>

            {occurrence.attendees.length > 0 && (
              <CalendarGroupedAttendeesList
                attendees={occurrence.attendees}
                staffDirectory={staffDirectory}
                variant="popover"
                maxPerGroup={6}
                actionHandlers={{
                  currentStaffId,
                  currentUser,
                  onDirectChat: onDirectChatAttendee,
                  onDirectVoiceCall: onDirectVoiceCallAttendee,
                }}
              />
            )}
            {externalGuests.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <UserPlus size={12} />
                  <span>Khách mời ngoài ({externalGuests.length})</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {externalGuests.map((g, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10.5px] font-medium text-emerald-800 dark:text-emerald-200"
                    >
                      {g.name}
                      {g.email ? ` · ${g.email}` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {canApproveProposal && (
            <div className="pt-2 border-t border-sky-500/30 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const targetId = occurrence.seriesMasterId || occurrence.id;
                  void onApproveProposal?.(targetId, 'APPROVE').then((ok) => {
                    if (ok) onClose();
                  });
                }}
                className="flex-1 h-7 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Check size={12} />
                <span>Duyệt chốt</span>
              </button>
              <button
                type="button"
                onClick={() => onExpandDetail(occurrence)}
                className="flex-1 h-7 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <X size={12} />
                <span>Đổi giờ / Từ chối</span>
              </button>
            </div>
          )}

          {/* Inline 1-Click RSVP Bar */}
          {myAttendee && !isCancelled && !isProposed && (
            <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                {actingForStaffId ? 'RSVP thay Sếp?' : 'Tham gia?'}
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { status: 'ACCEPTED', label: 'Có', Icon: Check },
                    { status: 'MAYBE', label: 'Có thể', Icon: HelpCircle },
                    { status: 'DECLINED', label: 'Không', Icon: X },
                  ] as const
                ).map(({ status, label, Icon }) => {
                  const active = myAttendee.rsvpStatus === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      disabled={rsvpLoading}
                      onClick={() => void handleRsvpClick(status)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500 text-black shadow-sm'
                          : 'bg-neutral-100 dark:bg-white/10 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-white/15'
                      }`}
                    >
                      <Icon size={12} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
