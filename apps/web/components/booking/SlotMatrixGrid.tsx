'use client';

import React, { useState } from 'react';
import { Spin, theme, Popover, Avatar } from 'antd';
import { SlotMatrixMap, SlotBookingInfo, SafeAny } from '@mos-lab/shared';
import { LashDetailModal } from './LashDetailModal';
import { SlotBookingTooltipContent } from './SlotBookingTooltipContent';

interface SlotMatrixGridProps {
  slotMatrix:
    | SlotMatrixMap
    | { [time: string]: { available: number; roster: number; booked?: number; bookings?: SlotBookingInfo[] } };
  loadingSlots: boolean;
  selectedSlot: string | null;
  setSelectedSlot: (slot: string | null) => void;
  selectedCN: SafeAny;
  selectedCV?: SafeAny;
  morning: string[];
  afternoon: string[];
  night: string[];
  themeMode: string;
}

export const SlotMatrixGrid: React.FC<SlotMatrixGridProps> = ({
  slotMatrix,
  loadingSlots,
  selectedSlot,
  setSelectedSlot,
  selectedCN,
  selectedCV,
  morning,
  afternoon,
  night,
  themeMode,
}) => {
  const { token } = theme.useToken();
  const [selectedBookingForDetail, setSelectedBookingForDetail] = useState<SlotBookingInfo | null>(null);

  const cvDisplayName = selectedCV ? selectedCV.displayName || selectedCV.fullName || 'Chuyên viên' : null;

  return (
    <div>
      <h3 style={{ fontSize: '14px', fontWeight: 'bold', color: token.colorText, marginBottom: '12px' }}>
        {cvDisplayName
          ? `BẢNG KHUNG GIỜ ĐẶT LỊCH - CHUYÊN VIÊN: ${cvDisplayName.toUpperCase()} (${selectedCN?.name || 'Vui lòng chọn chi nhánh'})`
          : `BẢNG KHUNG GIỜ HOẠT ĐỘNG CHI NHÁNH (${selectedCN?.name || 'Vui lòng chọn chi nhánh'})`}
      </h3>

      <Spin spinning={loadingSlots}>
        <div
          style={{
            background: token.colorBgContainer,
            border: '1px solid var(--mos-surface-border)',
            borderRadius: token.borderRadiusLG,
            padding: 'clamp(8px, 2vw, 20px)',
            maxHeight: 'clamp(16rem, 58dvh, 44rem)',
            overflowY: 'auto',
          }}
        >
          {/* Slot Matrix Legend */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '12px',
              fontSize: '11px',
              color: token.colorTextSecondary,
              marginBottom: '16px',
              flexWrap: 'wrap',
            }}
          >
            {cvDisplayName && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Avatar
                  size={16}
                  style={{
                    backgroundColor: 'var(--mos-accent)',
                    color: 'var(--mos-accent-contrast)',
                    fontSize: '11px',
                  }}
                >
                  K
                </Avatar>{' '}
                Avatar khách đã đặt slot
              </span>
            )}
            <span>
              <span style={{ color: 'var(--mos-warning-text)' }}>1–2 chỗ trống</span>
            </span>
            <span>
              <span style={{ color: 'var(--mos-error-text)' }}>Hết chỗ</span>
            </span>
            <span>
              <span
                style={{
                  padding: '2px 4px',
                  background: 'var(--color-error)',
                  color: 'var(--mos-on-error)',
                  borderRadius: '3px',
                  fontSize: '9px',
                  fontWeight: 'bold',
                }}
              >
                -1
              </span>{' '}
              Overbook
            </span>
          </div>

          {/* Render Category slots */}
          {[
            { title: 'Morning (Sáng)', list: morning },
            { title: 'Afternoon (Chiều)', list: afternoon },
            { title: 'Night (Tối)', list: night },
          ].map((cat) => (
            <div key={cat.title} style={{ marginBottom: '20px' }}>
              <div
                style={{
                  fontWeight: 'bold',
                  color: token.colorTextSecondary,
                  fontSize: '12px',
                  marginBottom: '10px',
                  textTransform: 'uppercase',
                }}
              >
                {cat.title}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))',
                  gap: 8,
                }}
              >
                {cat.list.map((time) => {
                  const slotInfo = (slotMatrix as SafeAny)[time] || { available: 0, roster: 0 };
                  const availableVal = slotInfo.available;
                  const isActive = selectedSlot === time;
                  const bookings: SlotBookingInfo[] = slotInfo.bookings || [];
                  const hasBookings = bookings.length > 0;

                  const availableColor =
                    availableVal <= 0
                      ? 'var(--mos-error-text)'
                      : availableVal <= 2
                        ? 'var(--mos-warning-text)'
                        : token.colorText;
                  const availability = availableVal < 0 ? `Vượt ${-availableVal} chỗ` : `Còn ${availableVal} chỗ`;
                  return (
                    <div key={time} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        aria-pressed={isActive}
                        aria-label={`${time}, ${availability}`}
                        onClick={() => setSelectedSlot(time)}
                        className="flex-1 cursor-pointer rounded-lg text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2"
                        style={{
                          minHeight: 44,
                          background: isActive ? 'var(--mos-accent)' : token.colorBgContainer,
                          color: isActive ? 'var(--mos-accent-contrast)' : availableColor,
                          border: isActive
                            ? '2px solid var(--mos-accent-text)'
                            : '1px solid var(--mos-surface-border-strong)',
                        }}
                      >
                        {time}
                      </button>

                      {/* Customer Avatar when booked for this CV */}
                      {hasBookings && (
                        <Popover
                          content={
                            <SlotBookingTooltipContent
                              booking={bookings[0]}
                              onOpenDetail={(b) => setSelectedBookingForDetail(b)}
                              themeMode={themeMode}
                            />
                          }
                          trigger="hover"
                          placement="top"
                          mouseEnterDelay={0.15}
                          styles={{
                            body: {
                              padding: 0,
                              borderRadius: 12,
                              overflow: 'hidden',
                              background: token.colorBgElevated,
                              border: '1px solid var(--mos-surface-border)',
                              boxShadow: 'var(--mos-shadow)',
                            },
                          }}
                        >
                          <button
                            type="button"
                            aria-label={`Chi tiết lịch ${time} của ${bookings[0].customerName}`}
                            className="min-h-11 min-w-11 justify-center rounded-full focus-visible:outline-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedBookingForDetail(bookings[0]);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              cursor: 'pointer',
                              position: 'relative',
                              flexShrink: 0,
                              transition: 'transform 0.15s ease',
                            }}
                            title={`${bookings[0].customerName} (${bookings[0].serviceName || 'Đã đặt'})`}
                          >
                            <Avatar
                              size={26}
                              src={bookings[0].customerAvatar || undefined}
                              style={{
                                border: '2px solid var(--mos-accent)',
                                boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                                backgroundColor: 'var(--mos-accent)',
                                color: 'var(--mos-accent-contrast)',
                                fontWeight: 'bold',
                                fontSize: '11px',
                              }}
                            >
                              {bookings[0].customerName ? bookings[0].customerName.trim().charAt(0).toUpperCase() : 'K'}
                            </Avatar>
                            {bookings.length > 1 && (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: -4,
                                  right: -4,
                                  background: 'var(--color-error)',
                                  color: 'var(--mos-on-error)',
                                  fontSize: '9px',
                                  fontWeight: 'bold',
                                  borderRadius: '50%',
                                  width: '14px',
                                  height: '14px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  border: '1px solid #fff',
                                }}
                              >
                                +{bookings.length - 1}
                              </span>
                            )}
                          </button>
                        </Popover>
                      )}

                      <span
                        aria-hidden="true"
                        className="min-w-6 text-center text-xs font-bold tabular-nums rounded-full"
                        style={{
                          color: availableVal < 0 ? 'var(--mos-on-error)' : availableColor,
                          background: availableVal < 0 ? 'var(--color-error)' : token.colorBgContainer,
                          border: '1px solid currentColor',
                        }}
                      >
                        {availableVal}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Spin>

      {/* Full detail modal with Before & After photos */}
      <LashDetailModal
        open={Boolean(selectedBookingForDetail)}
        onClose={() => setSelectedBookingForDetail(null)}
        booking={selectedBookingForDetail}
        themeMode={themeMode}
      />
    </div>
  );
};

export default SlotMatrixGrid;
