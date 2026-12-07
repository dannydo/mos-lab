'use client';

import React, { useMemo, useState } from 'react';
import { App, Button, Input, Popover, Tooltip } from 'antd';
import { Crown, Eye, Headphones, MessageSquare, PhoneCall, Plus } from 'lucide-react';
import {
  isCanonicalSuperAdminIdentity,
  isSuperAdminRole,
  type MosCalendarAttendeeDto,
  type MosChatStaffMember,
} from '@mos-lab/shared';
import { useOmiCall } from '../../context/OmiCallContext';
import { apiClient } from '../../lib/api-client';
import { MosChatAvatar } from '../mos-chat/MosChatAvatar';
import { extractDialablePhones, normalizeDialablePhone } from '../mos-chat/utils/resolveDmOmiCallTarget';
import { CALENDAR_ATTENDEE_ROLE_LABELS, CALENDAR_RSVP_LABELS, getCalendarAttendeeRole } from './calendar-ui-helpers';

export interface CalendarAttendeeActionUser {
  id?: number | string;
  role?: string | null;
  username?: string | null;
  email?: string | null;
}

export interface CalendarAttendeeActionHandlers {
  currentStaffId?: number | null;
  currentUser?: CalendarAttendeeActionUser | null;
  onDirectChat?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
  onDirectVoiceCall?: (att: MosCalendarAttendeeDto) => void | Promise<void>;
}

interface CalendarAttendeeActionBaseProps extends CalendarAttendeeActionHandlers {
  att: MosCalendarAttendeeDto;
  staffDirectory?: MosChatStaffMember[];
}

export interface CalendarAttendeeActionPopoverProps extends CalendarAttendeeActionBaseProps {
  children: React.ReactNode;
}

function useAttendeeContactState(
  att: MosCalendarAttendeeDto,
  staffDirectory?: MosChatStaffMember[],
  currentStaffId?: number | null,
  currentUser?: CalendarAttendeeActionUser | null
) {
  const { makeCall, canAccessOmiCall } = useOmiCall();
  const [localExtras, setLocalExtras] = useState<string[]>([]);

  const staff = useMemo(
    () => staffDirectory?.find((s) => Number(s.id) === Number(att.staffId)) || null,
    [staffDirectory, att.staffId]
  );

  const mergedPhones = useMemo(
    () => extractDialablePhones(staff?.phone, [...(staff?.phones || []), ...localExtras]),
    [staff?.phone, staff?.phones, localExtras]
  );

  const isSelf = currentStaffId != null && Number(currentStaffId) === Number(att.staffId);
  const canManagePhones = Boolean(
    currentUser &&
    (isSuperAdminRole(currentUser.role) ||
      isCanonicalSuperAdminIdentity({ username: currentUser.username, email: currentUser.email }))
  );

  return {
    makeCall,
    canAccessOmiCall,
    staff,
    mergedPhones,
    isSelf,
    canManagePhones,
    setLocalExtras,
  };
}

export const CalendarAttendeeActionPopover: React.FC<CalendarAttendeeActionPopoverProps> = ({
  att,
  staffDirectory,
  currentStaffId,
  currentUser,
  onDirectChat,
  onDirectVoiceCall,
  children,
}) => {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [customPhone, setCustomPhone] = useState('');
  const [addingPhone, setAddingPhone] = useState(false);
  const [savingPhone, setSavingPhone] = useState(false);

  const { makeCall, canAccessOmiCall, staff, mergedPhones, isSelf, canManagePhones, setLocalExtras } =
    useAttendeeContactState(att, staffDirectory, currentStaffId, currentUser);

  if (isSelf || (!onDirectChat && !onDirectVoiceCall && !canAccessOmiCall)) {
    return <>{children}</>;
  }

  const role = getCalendarAttendeeRole(att);
  const roleLabel = CALENDAR_ATTENDEE_ROLE_LABELS[role];
  const rsvpLabel = CALENDAR_RSVP_LABELS[att.rsvpStatus] || 'Chờ phản hồi';
  const avatarSrc = att.staffAvatar || staff?.avatarUrl || undefined;

  const dialPhone = (rawPhone: string) => {
    const cleanPhone = normalizeDialablePhone(rawPhone);
    if (!cleanPhone) {
      message.warning('Số điện thoại không hợp lệ (cần tối thiểu 8 chữ số).');
      return;
    }
    setOpen(false);
    void makeCall(cleanPhone, att.staffName, undefined, avatarSrc, undefined, { autoEnableAdmin: true });
  };

  const handleSaveExtraPhone = async () => {
    const cleanPhone = normalizeDialablePhone(customPhone);
    if (!cleanPhone) {
      message.warning('Số điện thoại không hợp lệ (cần tối thiểu 8 chữ số).');
      return;
    }
    const primaryNorm = staff?.phone ? normalizeDialablePhone(staff.phone) : '';
    const existingExtras = mergedPhones.filter((p) => normalizeDialablePhone(p) !== primaryNorm);
    const nextExtras = extractDialablePhones(null, [...existingExtras, customPhone.trim()]).filter(
      (p) => normalizeDialablePhone(p) !== primaryNorm
    );
    setSavingPhone(true);
    try {
      await apiClient.staff.update(att.staffId, { extraPhones: nextExtras });
      setLocalExtras(nextExtras);
      setCustomPhone('');
      setAddingPhone(false);
      message.success(`Đã lưu số ${cleanPhone} cho ${att.staffName}`);
    } catch {
      message.error('Không thể lưu số điện thoại phụ.');
    } finally {
      setSavingPhone(false);
    }
  };

  const content = (
    <div
      className="w-[270px] space-y-2.5 text-neutral-900 dark:text-neutral-100"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 pb-2 border-b border-neutral-100 dark:border-neutral-800">
        <MosChatAvatar
          src={att.staffAvatar}
          name={att.staffName}
          staffId={att.staffId}
          staffDirectory={staffDirectory}
          size={34}
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold truncate">{att.staffName}</div>
          <div className="flex items-center gap-1.5 text-[10.5px] text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-0.5 font-semibold">
              {role === 'HOST' && <Crown size={10} className="text-amber-500" />}
              {role === 'AUDIENCE' && <Eye size={10} />}
              {roleLabel}
            </span>
            <span>·</span>
            <span>{rsvpLabel}</span>
          </div>
        </div>
      </div>

      {/* Direct Chat & mOS Voice buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        {onDirectChat && (
          <button
            type="button"
            data-testid={`attendee-action-chat-${att.staffId}`}
            onClick={() => {
              setOpen(false);
              void onDirectChat(att);
            }}
            className="h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <MessageSquare size={13} />
            <span>Chat riêng</span>
          </button>
        )}
        {onDirectVoiceCall && (
          <button
            type="button"
            data-testid={`attendee-action-voice-${att.staffId}`}
            onClick={() => {
              setOpen(false);
              void onDirectVoiceCall(att);
            }}
            className="h-8 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Headphones size={13} />
            <span>mOS Voice</span>
          </button>
        )}
      </div>

      {/* OmiCall Section */}
      {canAccessOmiCall && (
        <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-1.5">
          <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wide text-amber-500">
            <span>Gọi OmiCall</span>
            {canManagePhones && mergedPhones.length > 0 && (
              <button
                type="button"
                onClick={() => setAddingPhone((v) => !v)}
                className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold normal-case text-amber-500 hover:underline cursor-pointer"
              >
                <Plus size={11} />
                <span>Thêm số</span>
              </button>
            )}
          </div>

          {mergedPhones.length > 0 && (
            <div className="space-y-1">
              {mergedPhones.map((phone, idx) => (
                <div
                  key={phone}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-neutral-50 dark:bg-white/5 border border-neutral-200/70 dark:border-white/10"
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="text-xs font-mono font-semibold tabular-nums truncate">{phone}</span>
                    <span className="text-[9.5px] font-bold px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
                      {idx === 0 ? 'Chính' : 'Phụ'}
                    </span>
                  </div>
                  <Button
                    size="small"
                    type="primary"
                    data-testid={idx === 0 ? `attendee-action-omicall-${att.staffId}` : undefined}
                    icon={<PhoneCall size={11} />}
                    onClick={() => dialPhone(phone)}
                    style={{ background: '#f59e0b', borderColor: '#f59e0b', color: '#111827', fontWeight: 700 }}
                  >
                    Gọi
                  </Button>
                </div>
              ))}
            </div>
          )}

          {(mergedPhones.length === 0 || addingPhone) && (
            <div className="flex items-center gap-1.5">
              <Input
                size="small"
                value={customPhone}
                onChange={(e) => setCustomPhone(e.target.value)}
                onPressEnter={() => dialPhone(customPhone)}
                placeholder="Nhập SĐT để gọi..."
                data-testid={`attendee-action-phone-input-${att.staffId}`}
              />
              <Button
                size="small"
                type="primary"
                data-testid={mergedPhones.length === 0 ? `attendee-action-omicall-${att.staffId}` : undefined}
                icon={<PhoneCall size={11} />}
                onClick={() => dialPhone(customPhone)}
                style={{ background: '#f59e0b', borderColor: '#f59e0b', color: '#111827', fontWeight: 700 }}
              >
                Gọi
              </Button>
              {canManagePhones && addingPhone && (
                <Button size="small" loading={savingPhone} onClick={() => void handleSaveExtraPhone()}>
                  Lưu
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <Popover open={open} onOpenChange={setOpen} trigger="click" placement="bottomLeft" zIndex={10030} content={content}>
      <span className="inline-flex">{children}</span>
    </Popover>
  );
};

export const CalendarAttendeeInlineActions: React.FC<CalendarAttendeeActionBaseProps> = ({
  att,
  staffDirectory,
  currentStaffId,
  currentUser,
  onDirectChat,
  onDirectVoiceCall,
}) => {
  const { makeCall, canAccessOmiCall, staff, mergedPhones, isSelf } = useAttendeeContactState(
    att,
    staffDirectory,
    currentStaffId,
    currentUser
  );

  if (isSelf || (!onDirectChat && !onDirectVoiceCall && !canAccessOmiCall)) {
    return null;
  }

  return (
    <div className="inline-flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
      {onDirectChat && (
        <Tooltip title={`Chat riêng với ${att.staffName}`}>
          <button
            type="button"
            aria-label={`Chat riêng với ${att.staffName}`}
            onClick={() => void onDirectChat(att)}
            className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-sky-500/12 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25 cursor-pointer transition-colors"
          >
            <MessageSquare size={12} />
          </button>
        </Tooltip>
      )}
      {onDirectVoiceCall && (
        <Tooltip title={`Gọi mOS Voice cho ${att.staffName}`}>
          <button
            type="button"
            aria-label={`Gọi mOS Voice cho ${att.staffName}`}
            onClick={() => void onDirectVoiceCall(att)}
            className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/30 cursor-pointer transition-colors"
          >
            <Headphones size={12} />
          </button>
        </Tooltip>
      )}
      {canAccessOmiCall &&
        (mergedPhones.length === 1 ? (
          <Tooltip title={`Gọi OmiCall (${mergedPhones[0]})`}>
            <button
              type="button"
              aria-label={`Gọi OmiCall cho ${att.staffName}`}
              onClick={() => {
                const clean = normalizeDialablePhone(mergedPhones[0]);
                if (clean) {
                  void makeCall(
                    clean,
                    att.staffName,
                    undefined,
                    att.staffAvatar || staff?.avatarUrl || undefined,
                    undefined,
                    { autoEnableAdmin: true }
                  );
                }
              }}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500/30 cursor-pointer transition-colors"
            >
              <PhoneCall size={12} />
            </button>
          </Tooltip>
        ) : (
          <CalendarAttendeeActionPopover
            att={att}
            staffDirectory={staffDirectory}
            currentStaffId={currentStaffId}
            currentUser={currentUser}
            onDirectChat={onDirectChat}
            onDirectVoiceCall={onDirectVoiceCall}
          >
            <button
              type="button"
              title={`Gọi OmiCall cho ${att.staffName}`}
              aria-label={`Gọi OmiCall cho ${att.staffName}`}
              className="w-6 h-6 rounded-lg inline-flex items-center justify-center bg-amber-500/15 text-amber-600 dark:text-amber-300 hover:bg-amber-500/30 cursor-pointer transition-colors"
            >
              <PhoneCall size={12} />
            </button>
          </CalendarAttendeeActionPopover>
        ))}
    </div>
  );
};
