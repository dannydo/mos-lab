'use client';

import React, { useState } from 'react';
import { Input } from 'antd';
import { Briefcase, Check, Clock, Lock, Settings2, ShieldCheck, X } from 'lucide-react';
import type { MosCalendarDelegationDto, MosCalendarOccurrenceDto } from '@mos-lab/shared';
import { formatVnEventDateHeading, formatVnEventTimeRange } from './calendar-ui-helpers';

export interface CalendarDelegationBarProps {
  currentStaffId: number | null;
  isAdmin: boolean;
  myExecutives: MosCalendarDelegationDto[];
  actingForStaffId: number | null;
  onChangeActingForStaffId: (staffId: number | null) => void;
  activeExecutive: MosCalendarDelegationDto | null;
  pendingApprovalCount: number;
  occurrences: MosCalendarOccurrenceDto[];
  onApproveProposal: (eventId: string, decision: 'APPROVE' | 'REJECT', note?: string | null) => Promise<boolean>;
  onOpenDelegationConfig: () => void;
  onOpenEventDetail?: (occ: MosCalendarOccurrenceDto) => void;
}

export const CalendarDelegationBar: React.FC<CalendarDelegationBarProps> = ({
  currentStaffId,
  isAdmin,
  myExecutives,
  actingForStaffId,
  onChangeActingForStaffId,
  activeExecutive,
  pendingApprovalCount,
  occurrences,
  onApproveProposal,
  onOpenDelegationConfig,
  onOpenEventDetail,
}) => {
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingProposals = occurrences.filter(
    (occ) =>
      occ.approvalStatus === 'PENDING' &&
      occ.status === 'PROPOSED' &&
      (actingForStaffId
        ? Number(occ.onBehalfOfStaffId) === actingForStaffId
        : Number(occ.onBehalfOfStaffId) === Number(currentStaffId))
  );

  const effectivePendingCount = Math.max(pendingApprovalCount, pendingProposals.length);
  const showBar = myExecutives.length > 0 || effectivePendingCount > 0 || isAdmin;
  if (!showBar) return null;

  const canApproveCurrent =
    !actingForStaffId || (currentStaffId !== null && actingForStaffId === Number(currentStaffId));

  return (
    <div className="shrink-0 px-3 sm:px-4 py-1.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-[#0d121d] flex flex-wrap items-center justify-between gap-2 relative z-20">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {myExecutives.length > 0 && (
          <div className="inline-flex items-center p-0.5 rounded-xl bg-neutral-200/70 dark:bg-white/5 border border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              data-testid="calendar-switch-self-btn"
              onClick={() => onChangeActingForStaffId(null)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                actingForStaffId === null
                  ? 'bg-white dark:bg-[#192235] text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Lịch của tôi
            </button>
            {myExecutives.map((exec) => {
              const active = actingForStaffId === exec.executiveStaffId;
              return (
                <button
                  key={exec.id}
                  type="button"
                  data-testid={`calendar-switch-exec-${exec.executiveStaffId}`}
                  onClick={() => onChangeActingForStaffId(exec.executiveStaffId)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-amber-500 text-black shadow-sm'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-amber-600 dark:hover:text-amber-300'
                  }`}
                >
                  <Briefcase size={12} />
                  <span>Thư ký · {exec.executiveName}</span>
                </button>
              );
            })}
          </div>
        )}

        {activeExecutive && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-[11.5px] font-semibold text-amber-800 dark:text-amber-200">
            <Lock size={12} className="shrink-0 text-amber-500" />
            <span>
              Đang quản lý lịch <strong>{activeExecutive.executiveName}</strong> · Lịch riêng tư được bảo mật tự động
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {effectivePendingCount > 0 && (
          <div className="relative">
            <button
              type="button"
              data-testid="calendar-pending-approvals-btn"
              onClick={() => setApprovalOpen((v) => !v)}
              className="h-7 px-2.5 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
            >
              <Clock size={13} />
              <span>Chờ duyệt ({effectivePendingCount})</span>
            </button>

            {approvalOpen && (
              <div
                data-testid="calendar-pending-approvals-popover"
                className="absolute right-0 mt-2 w-[340px] sm:w-[390px] max-w-[92vw] rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#131926] shadow-2xl p-3 space-y-2.5 z-50"
              >
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
                  <span className="text-xs font-extrabold text-neutral-900 dark:text-neutral-100">
                    Đề xuất lịch hẹn từ Thư ký ({pendingProposals.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setApprovalOpen(false)}
                    className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>

                {pendingProposals.length === 0 ? (
                  <div className="text-xs text-neutral-500 py-2">
                    Không có đề xuất chờ duyệt trong khung ngày đang xem. Hãy mở chế độ Lịch biểu hoặc chuyển tuần để
                    xem thêm.
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-2 pr-0.5">
                    {pendingProposals.map((occ) => {
                      const targetId = occ.seriesMasterId || occ.id;
                      const isRejecting = rejectingId === targetId;
                      const isBusy = busyId === targetId;
                      return (
                        <div
                          key={occ.occurrenceKey}
                          className="rounded-xl border border-dashed border-sky-500/45 bg-sky-500/5 p-2.5 space-y-2 text-xs"
                        >
                          <div
                            onClick={() => {
                              setApprovalOpen(false);
                              onOpenEventDetail?.(occ);
                            }}
                            className="cursor-pointer hover:underline"
                          >
                            <div className="font-extrabold text-neutral-900 dark:text-neutral-100">{occ.title}</div>
                            <div className="text-[11px] text-neutral-600 dark:text-neutral-300 tabular-nums mt-0.5">
                              {formatVnEventDateHeading(occ.startAt)} ·{' '}
                              {formatVnEventTimeRange(occ.startAt, occ.endAt, occ.allDay)}
                            </div>
                            <div className="text-[11px] text-neutral-500 mt-0.5">
                              Đề xuất bởi: <strong>{occ.creatorName}</strong>
                            </div>
                          </div>

                          {canApproveCurrent && !isRejecting && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setBusyId(targetId);
                                  void onApproveProposal(targetId, 'APPROVE').finally(() => setBusyId(null));
                                }}
                                className="flex-1 h-7 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                <Check size={12} />
                                <span>Duyệt chốt</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRejectingId(targetId);
                                  setRejectNote('');
                                }}
                                className="flex-1 h-7 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 font-bold text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <X size={12} />
                                <span>Đổi giờ / Từ chối</span>
                              </button>
                            </div>
                          )}

                          {canApproveCurrent && isRejecting && (
                            <div className="space-y-1.5 pt-1">
                              <Input
                                size="small"
                                value={rejectNote}
                                onChange={(e) => setRejectNote(e.target.value)}
                                placeholder="Nhắn Thư ký đổi sang giờ khác (vd: Dời 15h mai)..."
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setBusyId(targetId);
                                    void onApproveProposal(targetId, 'REJECT', rejectNote).finally(() => {
                                      setBusyId(null);
                                      setRejectingId(null);
                                      setRejectNote('');
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Gửi phản hồi
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingId(null)}
                                  className="px-2 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[11px] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {isAdmin && (
          <button
            type="button"
            data-testid="calendar-delegation-config-btn"
            onClick={onOpenDelegationConfig}
            className="h-7 px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-white/5 hover:border-amber-500 text-xs font-bold text-neutral-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ShieldCheck size={13} className="text-amber-500" />
            <span>Ủy quyền Thư ký</span>
            <Settings2 size={11} className="opacity-65" />
          </button>
        )}
      </div>
    </div>
  );
};
