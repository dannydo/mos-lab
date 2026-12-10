'use client';

import React from 'react';
import { Input, Select } from 'antd';
import { Briefcase, Clock, Plus, Trash2, UserPlus, Zap } from 'lucide-react';
import type { MosCalendarDelegationDto, MosCalendarExternalGuestDto } from '@mos-lab/shared';

export interface CalendarEventSecretaryAndGuestsSectionProps {
  myExecutives: MosCalendarDelegationDto[];
  isEditing: boolean;
  onBehalfOfStaffId: number | null;
  onChangeOnBehalfOfStaffId: (execId: number | null) => void;
  proposeForApproval: boolean;
  onChangeProposeForApproval: (propose: boolean) => void;
  externalGuests: MosCalendarExternalGuestDto[];
  onChangeExternalGuests: (guests: MosCalendarExternalGuestDto[]) => void;
  onSuggestEnableEmailInvite?: () => void;
}

export const CalendarEventSecretaryAndGuestsSection: React.FC<CalendarEventSecretaryAndGuestsSectionProps> = ({
  myExecutives,
  isEditing,
  onBehalfOfStaffId,
  onChangeOnBehalfOfStaffId,
  proposeForApproval,
  onChangeProposeForApproval,
  externalGuests,
  onChangeExternalGuests,
  onSuggestEnableEmailInvite,
}) => {
  const selectedDelegation = onBehalfOfStaffId
    ? myExecutives.find((d) => d.executiveStaffId === onBehalfOfStaffId) || null
    : null;

  const canDirectBook = selectedDelegation ? selectedDelegation.canDirectBook : true;
  const canPropose = selectedDelegation ? selectedDelegation.canPropose : true;

  const addGuestRow = () => {
    onChangeExternalGuests([...externalGuests, { name: '', email: '', phone: '', organization: '' }]);
  };

  const updateGuest = (idx: number, patch: Partial<MosCalendarExternalGuestDto>) => {
    const next = externalGuests.map((g, i) => (i === idx ? { ...g, ...patch } : g));
    onChangeExternalGuests(next);
    if (patch.email && patch.email.includes('@')) {
      onSuggestEnableEmailInvite?.();
    }
  };

  const removeGuest = (idx: number) => {
    onChangeExternalGuests(externalGuests.filter((_, i) => i !== idx));
  };

  return (
    <div className="space-y-3">
      {!isEditing && myExecutives.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-300">
              <Briefcase size={14} />
              <span>Chế độ Thư ký · Lên lịch thay mặt</span>
            </span>
            <Select
              size="small"
              value={onBehalfOfStaffId ?? 0}
              onChange={(val) => {
                const nextId = val ? Number(val) : null;
                onChangeOnBehalfOfStaffId(nextId);
                if (nextId) {
                  const del = myExecutives.find((e) => e.executiveStaffId === nextId);
                  if (del && !del.canDirectBook && del.canPropose) {
                    onChangeProposeForApproval(true);
                  }
                } else {
                  onChangeProposeForApproval(false);
                }
              }}
              className="min-w-[200px]"
              getPopupContainer={(n) => n.parentElement || document.body}
              options={[
                { value: 0, label: 'Lịch cá nhân của tôi' },
                ...myExecutives.map((exec) => ({
                  value: exec.executiveStaffId,
                  label: `Thay mặt ${exec.executiveName}`,
                })),
              ]}
            />
          </div>

          {onBehalfOfStaffId && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canDirectBook}
                onClick={() => onChangeProposeForApproval(false)}
                className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  !proposeForApproval
                    ? 'bg-amber-500 text-black border-amber-500 shadow-sm'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <Zap size={13} />
                  <span>Đặt chốt ngay</span>
                </div>
                <div className="text-[10.5px] opacity-80 mt-0.5">Sếp mặc định là Host & gửi mời ngay</div>
              </button>

              <button
                type="button"
                disabled={!canPropose}
                onClick={() => onChangeProposeForApproval(true)}
                className={`px-3 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  proposeForApproval
                    ? 'bg-sky-500 text-white border-sky-500 shadow-sm'
                    : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-sky-400'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold">
                  <Clock size={13} />
                  <span>Đề xuất chờ Sếp duyệt</span>
                </div>
                <div className="text-[10.5px] opacity-85 mt-0.5">Gửi thẻ duyệt 1 chạm vào DM Sếp</div>
              </button>
            </div>
          )}
        </div>
      )}

      {/* External Guests (Partners / Candidates without mOS account) */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 space-y-2 bg-neutral-50/40 dark:bg-neutral-900/30">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
            <UserPlus size={14} className="text-emerald-500" />
            <span>Khách mời bên ngoài ({externalGuests.length})</span>
          </span>
          <button
            type="button"
            onClick={addGuestRow}
            data-testid="calendar-add-external-guest-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-bold cursor-pointer"
          >
            <Plus size={12} />
            <span>Thêm khách ngoài</span>
          </button>
        </div>

        {externalGuests.length > 0 && (
          <div className="space-y-2">
            {externalGuests.map((guest, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-[1.1fr_1.3fr_0.9fr_auto] gap-1.5 items-center bg-white dark:bg-neutral-950/60 p-2 rounded-lg border border-neutral-200/80 dark:border-neutral-800"
              >
                <Input
                  size="small"
                  value={guest.name}
                  onChange={(e) => updateGuest(idx, { name: e.target.value })}
                  placeholder="Tên đối tác / khách..."
                />
                <Input
                  size="small"
                  value={guest.email || ''}
                  onChange={(e) => updateGuest(idx, { email: e.target.value })}
                  placeholder="Email nhận lịch .ics..."
                />
                <Input
                  size="small"
                  value={guest.phone || ''}
                  onChange={(e) => updateGuest(idx, { phone: e.target.value })}
                  placeholder="SĐT / Ghi chú..."
                />
                <button
                  type="button"
                  aria-label="Xóa khách mời ngoài"
                  onClick={() => removeGuest(idx)}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
