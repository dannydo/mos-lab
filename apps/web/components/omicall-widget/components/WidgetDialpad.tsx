'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Input, Select, Tag, type InputRef } from 'antd';
import { DeleteOutlined, NumberOutlined, PhoneOutlined } from '@ant-design/icons';
import { validateVietnamDialpadPhone, type OmiCallDialSource } from '@mos-lab/shared';
import type { DialpadPresetCustomer } from '../../../context/omicall/types';
import {
  detectVietnamCarrier,
  normalizeVietnamPhone,
  resolveTeamCallHotlineLabel,
  type OmiCallErrorInfo,
  type OmiCallHotline,
} from '../../../context/omicall/omicallRoutingUtils';
import DialpadCustomerPicker from './DialpadCustomerPicker';

export interface WidgetDialpadDialPayload {
  phone: string;
  customer: DialpadPresetCustomer | null;
  dialSource: OmiCallDialSource;
}

interface WidgetDialpadProps {
  isAdmin?: boolean;
  isRegistered: boolean;
  isSharedPoolMode?: boolean;
  isSimulated: boolean;
  availableHotlines: OmiCallHotline[];
  selectedHotline: string;
  setSelectedHotline: (hotline: string) => void;
  lastCallError: OmiCallErrorInfo | null;
  clearLastCallError: () => void;
  presetCustomer?: DialpadPresetCustomer | null;
  presetRequestId?: number;
  onClearPreset?: () => void;
  onDial: (payload: WidgetDialpadDialPayload) => void;
  borderColor: string;
  descColor: string;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

export const WidgetDialpad: React.FC<WidgetDialpadProps> = ({
  isAdmin = false,
  isRegistered,
  isSharedPoolMode = false,
  isSimulated,
  availableHotlines,
  selectedHotline,
  setSelectedHotline,
  lastCallError,
  clearLastCallError,
  presetCustomer = null,
  presetRequestId,
  onClearPreset,
  onDial,
  borderColor,
  descColor,
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<DialpadPresetCustomer | null>(presetCustomer);
  const [isFromCustomerDetail, setIsFromCustomerDetail] = useState(Boolean(presetCustomer));
  const phoneInputRef = useRef<InputRef | null>(null);

  useEffect(() => {
    if (!presetRequestId) return;
    if (presetCustomer) {
      setSelectedCustomer(presetCustomer);
      setIsFromCustomerDetail(true);
      setPhoneInput('');
    }
    const timer = setTimeout(() => {
      phoneInputRef.current?.focus?.();
    }, 80);
    return () => clearTimeout(timer);
  }, [presetCustomer, presetRequestId]);

  const phoneValidation = useMemo(() => validateVietnamDialpadPhone(phoneInput), [phoneInput]);
  const carrierDigits = phoneValidation.normalized || normalizeVietnamPhone(phoneInput);
  const carrier = useMemo(() => detectVietnamCarrier(carrierDigits), [carrierDigits]);
  const canDial = phoneValidation.valid && (isRegistered || isSharedPoolMode || isSimulated);

  const trimmedInput = phoneInput.trim();
  const shouldShowValidationError =
    trimmedInput.length > 0 &&
    !phoneValidation.valid &&
    (trimmedInput.length >= 3 ||
      trimmedInput.startsWith('+') ||
      trimmedInput.startsWith('00') ||
      trimmedInput.startsWith('1900') ||
      trimmedInput.startsWith('1800'));

  const hotlineOptions = useMemo(
    () => [
      { value: 'ROTATE', label: 'Xoay vòng: Team Call 1 & 2' },
      ...availableHotlines.map((h) => ({
        value: h.number,
        label: h.label ? `${h.label} (${h.number})` : `${h.number}${h.provider ? ` (${h.provider})` : ''}`,
      })),
      ...(isAdmin ? [{ value: 'AUTO', label: 'Để tổng đài tự định tuyến' }] : []),
    ],
    [availableHotlines, isAdmin]
  );

  const readOnlyHotlineLabel = useMemo(() => {
    if (selectedHotline === 'ROTATE') return 'Đầu số: Xoay vòng Team Call 1 & 2';
    const teamLabel = resolveTeamCallHotlineLabel(selectedHotline);
    return teamLabel ? `Đầu số: ${teamLabel} (${selectedHotline})` : `Đầu số: ${selectedHotline}`;
  }, [selectedHotline]);

  const handleSubmit = () => {
    if (!canDial) return;
    clearLastCallError();
    const customerPrimaryNormalized = selectedCustomer?.phone ? normalizeVietnamPhone(selectedCustomer.phone) : '';
    const dialSource: OmiCallDialSource =
      selectedCustomer && (isFromCustomerDetail || customerPrimaryNormalized !== phoneValidation.normalized)
        ? 'ALTERNATE_PHONE'
        : 'DIALPAD';
    onDial({
      phone: phoneValidation.normalized,
      customer: selectedCustomer,
      dialSource,
    });
    onClearPreset?.();
  };

  const handleKeyPress = (key: string) => {
    setPhoneInput((prev) => `${prev}${key}`);
  };

  const handleBackspace = () => {
    setPhoneInput((prev) => prev.slice(0, -1));
  };

  return (
    <div className="space-y-2.5 text-left">
      {lastCallError && (
        <Alert
          type="error"
          showIcon
          closable
          onClose={clearLastCallError}
          className="!py-1.5 !px-2.5 !rounded-xl text-xs"
          message={
            <span className="font-semibold text-[11px]">
              {lastCallError.code ? `Lỗi ${lastCallError.code}` : 'Cuộc gọi thất bại'}
              {lastCallError.phone ? ` • ${lastCallError.phone}` : ''}
            </span>
          }
          description={<span className="text-[11px] leading-snug block">{lastCallError.message}</span>}
        />
      )}

      <div className="space-y-1">
        <div className="flex items-center gap-1.5">
          <Input
            ref={phoneInputRef}
            size="middle"
            allowClear
            value={phoneInput}
            status={shouldShowValidationError ? 'error' : undefined}
            onChange={(e) => setPhoneInput(e.target.value)}
            onPressEnter={handleSubmit}
            placeholder="Nhập số ĐT gọi đi (VD: 0989...)"
            className="font-mono tabular-nums !rounded-xl"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            suffix={
              carrierDigits.length >= 3 && carrier.key !== 'other' ? (
                <Tag
                  color={carrier.color}
                  className="!m-0 !text-[10px] !leading-4 !px-1.5 !rounded-full font-semibold border-0"
                >
                  {carrier.label}
                </Tag>
              ) : null
            }
          />
          <Button
            size="middle"
            type={keypadOpen ? 'primary' : 'default'}
            icon={<NumberOutlined />}
            onClick={() => setKeypadOpen((prev) => !prev)}
            title={keypadOpen ? 'Ẩn bàn phím số' : 'Mở bàn phím số'}
            className="!rounded-xl shrink-0"
          />
        </div>
        {shouldShowValidationError && phoneValidation.reason && (
          <p className="text-[11px] text-red-500 leading-snug mb-0 px-0.5">{phoneValidation.reason}</p>
        )}
      </div>

      <DialpadCustomerPicker
        selectedCustomer={selectedCustomer}
        onChange={(customer) => {
          setSelectedCustomer(customer);
          setIsFromCustomerDetail(false);
          if (!customer) {
            onClearPreset?.();
          }
        }}
        placeholder="Gắn khách hàng (tuỳ chọn)..."
        borderColor={borderColor}
        descColor={descColor}
      />

      <div className="flex items-center gap-1.5">
        {isAdmin ? (
          <Select
            size="small"
            value={selectedHotline}
            onChange={setSelectedHotline}
            options={hotlineOptions}
            className="flex-1 min-w-0 text-xs"
            popupMatchSelectWidth={false}
            getPopupContainer={(trigger) => trigger.parentElement || document.body}
          />
        ) : (
          <div
            className="flex-1 min-w-0 text-[11px] font-medium truncate px-2.5 py-1 rounded-lg border"
            style={{ borderColor, color: descColor, background: 'rgba(120, 120, 128, 0.06)' }}
            title={readOnlyHotlineLabel}
          >
            {readOnlyHotlineLabel}
          </div>
        )}
        <Button
          type="primary"
          size="small"
          icon={<PhoneOutlined />}
          disabled={!canDial}
          onClick={handleSubmit}
          style={{
            background: canDial ? '#10b981' : undefined,
            borderColor: canDial ? '#10b981' : undefined,
          }}
          className="!rounded-lg font-semibold px-3 shrink-0"
        >
          Gọi
        </Button>
      </div>

      {keypadOpen && (
        <div
          className="p-2 rounded-xl border space-y-1.5"
          style={{ borderColor, background: 'rgba(120, 120, 128, 0.06)' }}
        >
          <div className="grid grid-cols-3 gap-1.5">
            {KEYPAD_KEYS.map((key) => (
              <Button
                key={key}
                size="small"
                onClick={() => handleKeyPress(key)}
                className="font-mono font-bold tabular-nums !h-7 !rounded-lg"
              >
                {key}
              </Button>
            ))}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[10px]" style={{ color: descColor }}>
              Hỗ trợ Viettel, MobiFone, VinaPhone
            </span>
            <Button
              size="small"
              type="text"
              icon={<DeleteOutlined />}
              disabled={!phoneInput}
              onClick={handleBackspace}
              className="text-xs"
            >
              Xóa
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default WidgetDialpad;
