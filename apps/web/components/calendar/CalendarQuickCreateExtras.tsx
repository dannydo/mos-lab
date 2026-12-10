'use client';

import React, { useState } from 'react';
import { Select } from 'antd';
import { BookmarkPlus, Briefcase, Crown, Eye, MapPin, Users } from 'lucide-react';
import {
  isCalendarHttpUrl,
  vietnameseSearchFilter,
  type MosCalendarDelegationDto,
  type MosCalendarSavedLocation,
  type MosChatConversation,
  type MosChatStaffMember,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';
import { renderTextWithVectorFeather } from './CalendarAttendeeAvatars';

export interface CalendarQuickCreateExtrasProps {
  locationInput: string;
  setLocationInput: (val: string) => void;
  selectedSavedMapUrl: string | null;
  setSelectedSavedMapUrl: (url: string | null) => void;
  savedLocations: MosCalendarSavedLocation[];
  onSaveLocation?: (payload: SaveMosCalendarLocationRequest) => Promise<MosCalendarSavedLocation | null>;
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  conversations: MosChatConversation[];
  linkedConversation: MosChatConversation | null;
  staffOptions: Array<{ value: number; label: string }>;
  staffDirectory: MosChatStaffMember[];
  hostIds: number[];
  setHostIds: React.Dispatch<React.SetStateAction<number[]>>;
  invitedIds: number[];
  setInvitedIds: React.Dispatch<React.SetStateAction<number[]>>;
  audienceIds: number[];
  setAudienceIds: React.Dispatch<React.SetStateAction<number[]>>;
  myExecutives?: MosCalendarDelegationDto[];
  onBehalfOfStaffId?: number | null;
  onChangeOnBehalfOfStaffId?: (execId: number | null) => void;
  proposeForApproval?: boolean;
  onChangeProposeForApproval?: (propose: boolean) => void;
}

export const CalendarQuickCreateExtras: React.FC<CalendarQuickCreateExtrasProps> = ({
  locationInput,
  setLocationInput,
  selectedSavedMapUrl,
  setSelectedSavedMapUrl,
  savedLocations,
  onSaveLocation,
  conversationId,
  setConversationId,
  conversations,
  linkedConversation,
  staffOptions,
  staffDirectory,
  hostIds,
  setHostIds,
  invitedIds,
  setInvitedIds,
  audienceIds,
  setAudienceIds,
  myExecutives = [],
  onBehalfOfStaffId = null,
  onChangeOnBehalfOfStaffId,
  proposeForApproval = false,
  onChangeProposeForApproval,
}) => {
  const [savingLocation, setSavingLocation] = useState(false);

  const handleAddConvAsAudience = () => {
    if (!linkedConversation) return;
    const convMembers = (linkedConversation.memberIds || []).map(Number).filter((id) => Number.isFinite(id) && id > 0);
    const pool = convMembers.length > 0 ? convMembers : staffDirectory.map((s) => s.id);
    const busySet = new Set([...hostIds, ...invitedIds]);
    setAudienceIds((prev) => Array.from(new Set([...prev, ...pool.filter((id) => !busySet.has(id))])));
  };

  return (
    <div className="space-y-1.5">
      {myExecutives.length > 0 && onChangeOnBehalfOfStaffId && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Briefcase size={12} className="text-amber-500 shrink-0" />
            <Select
              size="small"
              value={onBehalfOfStaffId ?? 0}
              onChange={(val) => onChangeOnBehalfOfStaffId(val ? Number(val) : null)}
              className="flex-1"
              options={[
                { value: 0, label: 'Đặt lịch cá nhân của tôi' },
                ...myExecutives.map((exec) => ({
                  value: exec.executiveStaffId,
                  label: `Thay mặt ${exec.executiveName}`,
                })),
              ]}
            />
          </div>
          {onBehalfOfStaffId && onChangeProposeForApproval && (
            <div className="flex items-center gap-1.5 pl-4">
              <button
                type="button"
                onClick={() => onChangeProposeForApproval(false)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer ${
                  !proposeForApproval
                    ? 'bg-amber-500 text-black'
                    : 'bg-white/60 dark:bg-white/10 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                Đặt chốt ngay
              </button>
              <button
                type="button"
                onClick={() => onChangeProposeForApproval(true)}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer ${
                  proposeForApproval
                    ? 'bg-sky-500 text-white'
                    : 'bg-white/60 dark:bg-white/10 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                Đề xuất chờ Sếp duyệt
              </button>
            </div>
          )}
        </div>
      )}

      <div className="space-y-1">
        <div className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent px-2 py-1">
          <MapPin size={12} className="text-rose-500 shrink-0" />
          <input
            type="text"
            data-testid="calendar-quick-location-input"
            value={locationInput}
            onChange={(e) => {
              setLocationInput(e.target.value);
              setSelectedSavedMapUrl(null);
            }}
            placeholder="Địa điểm / link Google Maps (tùy chọn)..."
            className="flex-1 bg-transparent text-xs focus:outline-none placeholder:text-neutral-400"
          />
          {onSaveLocation && locationInput.trim() && !selectedSavedMapUrl && (
            <button
              type="button"
              disabled={savingLocation}
              title="Lưu vào địa điểm thường đến"
              onClick={() => {
                const val = locationInput.trim();
                setSavingLocation(true);
                void onSaveLocation({
                  label: isCalendarHttpUrl(val) ? '' : val,
                  mapUrl: isCalendarHttpUrl(val) ? val : null,
                })
                  .then((saved) => {
                    if (saved) {
                      setLocationInput(saved.label);
                      setSelectedSavedMapUrl(saved.mapUrl || null);
                    }
                  })
                  .finally(() => setSavingLocation(false));
              }}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold hover:bg-amber-500/25 cursor-pointer shrink-0"
            >
              <BookmarkPlus size={10} />
              <span>Lưu</span>
            </button>
          )}
        </div>

        {savedLocations.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {savedLocations.slice(0, 5).map((loc) => {
              const active = locationInput.trim() === loc.label;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    setLocationInput(loc.label);
                    setSelectedSavedMapUrl(loc.mapUrl || null);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                    active
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300'
                      : 'bg-neutral-50 dark:bg-white/5 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-rose-400'
                  }`}
                >
                  <MapPin size={9} className="text-rose-500 shrink-0" />
                  <span className="truncate max-w-[140px]">{loc.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <Select
        allowClear
        showSearch
        size="small"
        filterOption={vietnameseSearchFilter}
        placeholder="Gắn nhóm mOS Chat (tùy chọn)"
        value={conversationId || undefined}
        onChange={(v) => setConversationId(v || null)}
        className="w-full"
        options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
      />

      <div className="flex items-center gap-1.5">
        <Crown size={12} className="text-amber-500 shrink-0" />
        <Select
          mode="multiple"
          allowClear
          showSearch
          size="small"
          maxTagCount="responsive"
          filterOption={vietnameseSearchFilter}
          placeholder="Host / Chủ trì..."
          value={hostIds}
          onChange={(ids: number[]) => {
            const s = new Set(ids);
            setHostIds(ids);
            setInvitedIds((prev) => prev.filter((id) => !s.has(id)));
            setAudienceIds((prev) => prev.filter((id) => !s.has(id)));
          }}
          className="flex-1"
          options={staffOptions}
        />
      </div>

      <div className="flex items-center gap-1.5">
        <Users size={12} className="text-sky-500 shrink-0" />
        <Select
          mode="multiple"
          allowClear
          showSearch
          size="small"
          maxTagCount="responsive"
          filterOption={vietnameseSearchFilter}
          placeholder="Người được mời..."
          value={invitedIds}
          onChange={(ids: number[]) => {
            const hostSet = new Set(hostIds);
            const clean = ids.filter((id) => !hostSet.has(id));
            const cleanSet = new Set(clean);
            setInvitedIds(clean);
            setAudienceIds((prev) => prev.filter((id) => !cleanSet.has(id)));
          }}
          className="flex-1"
          options={staffOptions.filter((o) => !hostIds.includes(o.value))}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1.5">
          <Eye size={12} className="text-neutral-400 shrink-0" />
          <Select
            mode="multiple"
            allowClear
            showSearch
            size="small"
            maxTagCount="responsive"
            filterOption={vietnameseSearchFilter}
            placeholder="Khán giả (tùy chọn)..."
            value={audienceIds}
            onChange={(ids: number[]) => {
              const busy = new Set([...hostIds, ...invitedIds]);
              setAudienceIds(ids.filter((id) => !busy.has(id)));
            }}
            className="flex-1"
            options={staffOptions.filter((o) => !hostIds.includes(o.value) && !invitedIds.includes(o.value))}
          />
        </div>
        {linkedConversation && (
          <button
            type="button"
            onClick={handleAddConvAsAudience}
            className="ml-4 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
          >
            + Cả nhóm {renderTextWithVectorFeather(linkedConversation.name)} làm Khán giả
          </button>
        )}
      </div>
    </div>
  );
};
