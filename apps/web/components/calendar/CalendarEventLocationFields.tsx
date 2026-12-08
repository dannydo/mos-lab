'use client';

import React, { useMemo, useState } from 'react';
import { Input, Select } from 'antd';
import { BookmarkCheck, BookmarkPlus, ExternalLink, MapPin, X } from 'lucide-react';
import {
  isCalendarHttpUrl,
  removeVietnameseTones,
  resolvePhysicalLocationMapUrl,
  vietnameseSearchFilter,
  type MosCalendarLocationType,
  type MosCalendarSavedLocation,
  type MosChatConversation,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';
import { CALENDAR_LOCATION_LABELS } from './calendar-ui-helpers';

export interface CalendarEventLocationFieldsProps {
  locationType: MosCalendarLocationType;
  setLocationType: (v: MosCalendarLocationType) => void;
  locationLabel: string;
  setLocationLabel: (v: string) => void;
  meetingUrl: string;
  setMeetingUrl: (v: string) => void;
  conversationId: string | null;
  setConversationId: (v: string | null) => void;
  conversations: MosChatConversation[];
  savedLocations?: MosCalendarSavedLocation[];
  onSaveLocation?: (payload: SaveMosCalendarLocationRequest) => Promise<MosCalendarSavedLocation | null>;
  onDeleteSavedLocation?: (id: string) => Promise<void>;
}

export const CalendarEventLocationFields: React.FC<CalendarEventLocationFieldsProps> = ({
  locationType,
  setLocationType,
  locationLabel,
  setLocationLabel,
  meetingUrl,
  setMeetingUrl,
  conversationId,
  setConversationId,
  conversations,
  savedLocations = [],
  onSaveLocation,
  onDeleteSavedLocation,
}) => {
  const [savingLocation, setSavingLocation] = useState(false);

  const previewMapUrl =
    locationType === 'PHYSICAL_LOCATION' ? resolvePhysicalLocationMapUrl(locationLabel, meetingUrl) : null;

  const matchedSavedLocation = useMemo(() => {
    const cleanUrl = meetingUrl.trim();
    const normLabel = removeVietnameseTones(locationLabel.trim().toLowerCase());
    if (!cleanUrl && !normLabel) return null;
    return (
      savedLocations.find((loc) => {
        if (cleanUrl && loc.mapUrl && loc.mapUrl.trim() === cleanUrl) return true;
        return Boolean(normLabel) && removeVietnameseTones(loc.label.trim().toLowerCase()) === normLabel;
      }) || null
    );
  }, [savedLocations, locationLabel, meetingUrl]);

  const canSaveLocation = Boolean(
    locationType === 'PHYSICAL_LOCATION' &&
    onSaveLocation &&
    (locationLabel.trim() || meetingUrl.trim()) &&
    !matchedSavedLocation
  );

  const handleSaveCurrentLocation = async () => {
    if (!onSaveLocation || savingLocation) return;
    setSavingLocation(true);
    try {
      const saved = await onSaveLocation({
        label: locationLabel.trim(),
        mapUrl: meetingUrl.trim() || null,
      });
      if (saved) {
        if (!locationLabel.trim()) setLocationLabel(saved.label);
        if (saved.mapUrl && !meetingUrl.trim()) setMeetingUrl(saved.mapUrl);
      }
    } finally {
      setSavingLocation(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <div className="text-xs font-semibold text-neutral-500 mb-1 flex items-center gap-1">
            <MapPin size={12} />
            <span>Hình thức / Địa điểm</span>
          </div>
          <Select
            value={locationType}
            onChange={(v) => setLocationType(v)}
            className="w-full"
            data-testid="calendar-location-type-select"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={(Object.keys(CALENDAR_LOCATION_LABELS) as MosCalendarLocationType[]).map((k) => ({
              value: k,
              label: CALENDAR_LOCATION_LABELS[k],
            }))}
          />
        </div>

        <div>
          <div className="text-xs font-semibold text-neutral-500 mb-1">Gắn phòng mOS Chat</div>
          <Select
            allowClear
            showSearch
            filterOption={vietnameseSearchFilter}
            value={conversationId || undefined}
            onChange={(val) => setConversationId(val || null)}
            placeholder="Chọn nhóm chat (tuỳ chọn)"
            className="w-full"
            getPopupContainer={(n) => n.parentElement || document.body}
            options={conversations.filter((c) => c.type === 'space').map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>
      </div>

      {locationType !== 'NONE' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              data-testid="calendar-location-label-input"
              value={locationLabel}
              onChange={(e) => {
                const next = e.target.value;
                if (locationType === 'PHYSICAL_LOCATION' && isCalendarHttpUrl(next) && !meetingUrl.trim()) {
                  setMeetingUrl(next.trim());
                  setLocationLabel('');
                  return;
                }
                setLocationLabel(next);
              }}
              placeholder={
                locationType === 'BRANCH'
                  ? 'Tên chi nhánh (vd: Đề Thám, Thảo Điền...)'
                  : locationType === 'PHYSICAL_LOCATION'
                    ? 'Tên địa điểm / địa chỉ (vd: Highlands Coffee, Q.1)'
                    : 'Tên phòng họp / ghi chú địa điểm'
              }
            />
            {(locationType === 'ONLINE_LINK' || locationType === 'PHYSICAL_LOCATION') && (
              <div className="flex items-center gap-1.5">
                <Input
                  data-testid="calendar-location-url-input"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                  placeholder={
                    locationType === 'PHYSICAL_LOCATION'
                      ? 'Link Google Maps (vd: https://maps.app.goo.gl/...)'
                      : 'https://meet.google.com/...'
                  }
                />
                {previewMapUrl && (
                  <a
                    href={previewMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Mở thử trên Google Maps"
                    className="shrink-0 h-8 px-2.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span>Mở Maps</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
            )}
          </div>

          {locationType === 'PHYSICAL_LOCATION' &&
            (savedLocations.length > 0 || canSaveLocation || matchedSavedLocation) && (
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-white/[0.02] p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-neutral-600 dark:text-neutral-300 flex items-center gap-1">
                    <MapPin size={11} className="text-rose-500" />
                    <span>Địa điểm thường đến ({savedLocations.length})</span>
                  </span>

                  <div className="flex items-center gap-2">
                    {canSaveLocation && (
                      <button
                        type="button"
                        disabled={savingLocation}
                        data-testid="calendar-save-location-btn"
                        onClick={() => void handleSaveCurrentLocation()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <BookmarkPlus size={12} />
                        <span>{savingLocation ? 'Đang lưu...' : 'Lưu thường đến'}</span>
                      </button>
                    )}
                    {matchedSavedLocation && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                        <BookmarkCheck size={12} />
                        <span>Đã lưu</span>
                      </span>
                    )}
                  </div>
                </div>

                {savedLocations.length > 6 && (
                  <Select
                    size="small"
                    showSearch
                    allowClear
                    filterOption={vietnameseSearchFilter}
                    value={matchedSavedLocation?.id}
                    placeholder="Tìm nhanh trong địa điểm đã lưu..."
                    className="w-full"
                    getPopupContainer={(n) => n.parentElement || document.body}
                    onChange={(locId: string | undefined) => {
                      const picked = savedLocations.find((l) => l.id === locId);
                      if (picked) {
                        setLocationLabel(picked.label);
                        setMeetingUrl(picked.mapUrl || '');
                      }
                    }}
                    options={savedLocations.map((loc) => ({
                      value: loc.id,
                      label: `${loc.label}${loc.useCount > 1 ? ` (${loc.useCount} lần)` : ''}`,
                    }))}
                  />
                )}

                {savedLocations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {savedLocations.slice(0, 8).map((loc) => {
                      const isActive = matchedSavedLocation?.id === loc.id;
                      return (
                        <div
                          key={loc.id}
                          role="button"
                          tabIndex={0}
                          data-testid={`saved-location-chip-${loc.id}`}
                          onClick={() => {
                            setLocationLabel(loc.label);
                            setMeetingUrl(loc.mapUrl || '');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setLocationLabel(loc.label);
                              setMeetingUrl(loc.mapUrl || '');
                            }
                          }}
                          className={`inline-flex items-center gap-1 pl-2 pr-1.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300'
                              : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:border-rose-400'
                          }`}
                        >
                          <MapPin size={10} className="text-rose-500 shrink-0" />
                          <span className="truncate max-w-[170px]">{loc.label}</span>
                          {loc.useCount > 1 && (
                            <span className="text-[9.5px] opacity-65 tabular-nums">×{loc.useCount}</span>
                          )}
                          {onDeleteSavedLocation && (
                            <button
                              type="button"
                              aria-label={`Xóa ${loc.label}`}
                              data-testid={`delete-saved-location-${loc.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                void onDeleteSavedLocation(loc.id);
                              }}
                              className="ml-0.5 w-4 h-4 rounded-full inline-flex items-center justify-center text-neutral-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <X size={10} />
                            </button>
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
    </>
  );
};
