'use client';

import React from 'react';
import { Input, Select } from 'antd';
import { ExternalLink, MapPin } from 'lucide-react';
import {
  isCalendarHttpUrl,
  resolvePhysicalLocationMapUrl,
  vietnameseSearchFilter,
  type MosCalendarLocationType,
  type MosChatConversation,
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
}) => {
  const previewMapUrl =
    locationType === 'PHYSICAL_LOCATION' ? resolvePhysicalLocationMapUrl(locationLabel, meetingUrl) : null;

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
      )}
    </>
  );
};
