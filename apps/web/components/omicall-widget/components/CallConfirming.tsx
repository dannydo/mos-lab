import React, { useMemo } from 'react';
import type { OmiCallSipPoolGroup, OmiCallSipPoolStatusPayload } from '@mos-lab/shared';
import { Button, Avatar, Segmented, Select, Tag } from 'antd';
import {
  UserOutlined,
  CheckCircleOutlined,
  LoadingOutlined,
  PhoneOutlined,
  ExperimentOutlined,
  ReloadOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  detectVietnamCarrier,
  resolveTeamCallHotlineLabel,
  type OmiCallHotline,
} from '../../../context/omicall/omicallRoutingUtils';
import { CopyPhoneButton } from '../../ui';

interface CallConfirmingProps {
  currentCall: SafeAny;
  isAdmin?: boolean;
  isRegistered: boolean;
  isSimulated: boolean;
  isSimulationOnly?: boolean;
  isSharedPoolMode?: boolean;
  omicallPoolGroup?: OmiCallSipPoolGroup | null;
  poolBusyInfo?: OmiCallSipPoolStatusPayload | null;
  isWaitingForPoolSlot?: boolean;
  isConnectingPool?: boolean;
  cancelPoolWait?: () => void;
  setIsSimulated?: (simulated: boolean) => void;
  availableHotlines?: OmiCallHotline[];
  selectedHotline?: string;
  setSelectedHotline?: (hotline: string) => void;
  lastRegisterEvent?: SafeAny;
  reconnectSip?: () => void;
  isDark: boolean;
  textColor: string;
  descColor: string;
  subBg: string;
  borderColor: string;
  executeCall: () => void;
  cancelConfirm: () => void;
}

export const CallConfirming: React.FC<CallConfirmingProps> = ({
  currentCall,
  isAdmin = false,
  isRegistered,
  isSimulated,
  isSimulationOnly = false,
  isSharedPoolMode = false,
  omicallPoolGroup = null,
  poolBusyInfo = null,
  isWaitingForPoolSlot = false,
  isConnectingPool = false,
  cancelPoolWait,
  setIsSimulated,
  availableHotlines = [],
  selectedHotline = 'ROTATE',
  setSelectedHotline,
  lastRegisterEvent,
  reconnectSip,
  isDark,
  textColor,
  descColor,
  subBg,
  borderColor,
  executeCall,
  cancelConfirm,
}) => {
  const carrier = useMemo(() => detectVietnamCarrier(currentCall?.phone || ''), [currentCall?.phone]);
  const hotlineOptions = useMemo(
    () => [
      { value: 'ROTATE', label: 'Xoay vòng: Team Call 1 & 2' },
      ...availableHotlines.map((h) => ({
        value: h.number,
        label: h.label
          ? `${h.label} (${h.number})`
          : h.provider
            ? `${h.number} (${h.provider})`
            : `Đầu số: ${h.number}`,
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

  const hasRegisterFailure =
    !isRegistered &&
    !isSimulated &&
    (lastRegisterEvent?.status === 'failed' ||
      lastRegisterEvent?.status === 'timeout' ||
      lastRegisterEvent?.status === 'disconnect');

  return (
    <div className="p-5 text-center space-y-3.5">
      <div className="flex justify-center relative">
        <div className="relative">
          <Avatar
            src={currentCall?.avatar || undefined}
            size={64}
            icon={!currentCall?.avatar ? <UserOutlined /> : undefined}
            style={{
              backgroundColor: 'var(--mos-accent, #D4A84B)',
              color: 'var(--mos-accent-contrast, black)',
              boxShadow: '0 8px 24px var(--mos-focus-ring, rgba(0, 0, 0, 0.25))',
              border: `2px solid ${isDark ? '#27272a' : '#e4e4e7'}`,
            }}
            className="transition-all duration-300 hover:scale-[1.05]"
          />
          <span
            className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 ${isDark ? 'border-zinc-900' : 'border-white'} ${
              isWaitingForPoolSlot
                ? 'bg-amber-500 animate-pulse'
                : isRegistered || isSimulated || (isSharedPoolMode && !isConnectingPool)
                  ? 'bg-emerald-500'
                  : hasRegisterFailure
                    ? 'bg-red-500'
                    : 'bg-amber-500 animate-pulse'
            }`}
          />
        </div>
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-widest font-bold font-sans" style={{ color: descColor }}>
          {isSimulationOnly ? 'Xác nhận gọi ĐT ngoài' : 'Xác nhận cuộc gọi đi'}
        </p>
        <h4 className="text-base font-extrabold mt-0.5 mb-0" style={{ color: textColor }}>
          {currentCall?.name}
        </h4>
        <div
          className={`flex items-center justify-center gap-1.5 font-mono tabular-nums mt-0.5 ${
            isSimulationOnly ? 'text-base font-bold' : 'text-sm font-semibold'
          }`}
          style={{ color: isSimulationOnly ? textColor : descColor }}
        >
          <span>{currentCall?.phone}</span>
          {currentCall?.phone && <CopyPhoneButton phone={currentCall.phone} size="xs" />}
          {carrier.key !== 'other' && (
            <Tag color={carrier.color} className="!m-0 !text-[10px] !leading-4 !px-1.5 !rounded-full border-0">
              {carrier.label}
            </Tag>
          )}
        </div>
      </div>

      {/* Hotline Selector (Admin editable; Telesales read-only per Admin config) */}
      {!isSimulated && (
        <div className="px-2">
          {isAdmin && setSelectedHotline ? (
            <Select
              size="small"
              value={selectedHotline}
              onChange={setSelectedHotline}
              options={hotlineOptions}
              className="w-full text-xs text-left"
              getPopupContainer={(trigger) => trigger.parentElement || document.body}
            />
          ) : (
            <div
              className="text-[11px] font-medium py-1 px-3 rounded-lg border text-center"
              style={{ borderColor, color: descColor, background: subBg }}
            >
              {readOnlyHotlineLabel}
            </div>
          )}
        </div>
      )}

      {/* Mode Selector: Admin Only */}
      {isAdmin && setIsSimulated && (
        <div className="flex flex-col items-center gap-1">
          <div className="text-[11px] font-medium" style={{ color: descColor }}>
            Chế độ cuộc gọi (Admin):
          </div>
          <Segmented
            size="small"
            options={[
              {
                label: (
                  <div className="flex items-center gap-1 text-xs px-1">
                    <PhoneOutlined />
                    <span>SIP Thực tế</span>
                  </div>
                ),
                value: 'real',
              },
              {
                label: (
                  <div className="flex items-center gap-1 text-xs px-1">
                    <ExperimentOutlined />
                    <span>Mô phỏng (Test)</span>
                  </div>
                ),
                value: 'simulated',
              },
            ]}
            value={isSimulated ? 'simulated' : 'real'}
            onChange={(val) => setIsSimulated(val === 'simulated')}
          />
        </div>
      )}

      {/* Connection Status / Pool Strict Wait Banner */}
      {isSharedPoolMode && !isSimulated && isWaitingForPoolSlot && poolBusyInfo ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-left space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
            <LoadingOutlined />
            <span className="tabular-nums">
              Đang bận {poolBusyInfo.busySlots}/{poolBusyInfo.totalSlots} đường dây ({poolBusyInfo.poolGroup})
            </span>
          </div>
          {poolBusyInfo.activeCallers.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {poolBusyInfo.activeCallers.map((caller) => (
                <Tag
                  key={`${caller.extension}-${caller.staffName}`}
                  color="gold"
                  className="!m-0 !text-[10px] !leading-4 !px-1.5"
                >
                  {caller.staffName} · Ext {caller.extension}
                </Tag>
              ))}
            </div>
          )}
          <div className="text-[11px] text-amber-700 dark:text-amber-300">
            Bắt buộc chờ đường dây OmiCall trống — hệ thống tự kiểm tra lại mỗi 3 giây...
          </div>
        </div>
      ) : (
        <div
          className="text-xs flex items-center justify-center gap-2 py-1 px-3 rounded-full mx-auto w-fit max-w-full"
          style={{ background: subBg }}
        >
          {isSharedPoolMode && !isSimulated ? (
            isConnectingPool ? (
              <>
                <LoadingOutlined className="text-amber-500" />
                <span className="font-semibold text-amber-500">Đang mượn &amp; kết nối máy lẻ Pool...</span>
              </>
            ) : (
              <>
                <CheckCircleOutlined className="text-emerald-500" />
                <span className="font-semibold text-emerald-500">
                  Pool SIP ({omicallPoolGroup || 'Chung'}) sẵn sàng gọi
                </span>
              </>
            )
          ) : isRegistered || isSimulated ? (
            <>
              <CheckCircleOutlined className={isSimulationOnly ? 'text-sky-500' : 'text-emerald-500'} />
              <span
                className={`font-semibold ${isSimulationOnly ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-500'}`}
              >
                {isSimulationOnly
                  ? 'Gọi ĐT ngoài (Mô phỏng) — Không qua tổng đài'
                  : isSimulated
                    ? 'Chế độ Mô phỏng (Sẵn sàng)'
                    : 'Tổng đài SIP đã kết nối'}
              </span>
            </>
          ) : hasRegisterFailure ? (
            <>
              <WarningOutlined className="text-red-500 shrink-0" />
              <span className="font-semibold text-red-500 truncate">
                {lastRegisterEvent?.message || 'Kết nối SIP thất bại'}
              </span>
            </>
          ) : (
            <>
              <LoadingOutlined className="text-amber-500" />
              <span className="font-semibold text-amber-500">Đang kết nối tổng đài...</span>
            </>
          )}
        </div>
      )}

      <div className="flex justify-center gap-2.5 pt-1">
        {isSharedPoolMode && !isSimulated && isWaitingForPoolSlot ? (
          <>
            <Button
              type="primary"
              shape="round"
              icon={<ReloadOutlined />}
              loading={isConnectingPool}
              onClick={executeCall}
              className="px-6 font-bold"
            >
              Thử lại ngay
            </Button>
            <Button
              shape="round"
              onClick={() => {
                cancelPoolWait?.();
                cancelConfirm();
              }}
              className="px-6 font-bold"
              style={{
                background: isDark ? '#27272a' : '#f4f4f5',
                borderColor: borderColor,
                color: textColor,
              }}
            >
              Hủy chờ
            </Button>
          </>
        ) : !isSharedPoolMode && hasRegisterFailure && reconnectSip ? (
          <>
            <Button
              type="primary"
              shape="round"
              icon={<ReloadOutlined />}
              onClick={reconnectSip}
              className="px-6 font-bold"
            >
              Thử kết nối lại
            </Button>
            <Button
              shape="round"
              onClick={cancelConfirm}
              className="px-6 font-bold hover:scale-[1.02] active:scale-95 transition-all duration-300"
              style={{
                background: isDark ? '#27272a' : '#f4f4f5',
                borderColor: borderColor,
                color: textColor,
              }}
            >
              Hủy
            </Button>
          </>
        ) : (
          <>
            <Button
              type="primary"
              shape="round"
              onClick={executeCall}
              disabled={!isSharedPoolMode && !isRegistered && !isSimulated}
              loading={
                isSharedPoolMode && !isSimulated
                  ? isConnectingPool
                  : !isRegistered && !isSimulated && !hasRegisterFailure
              }
              style={{
                background: isSharedPoolMode || isRegistered || isSimulated ? '#10b981' : undefined,
                borderColor: isSharedPoolMode || isRegistered || isSimulated ? '#10b981' : undefined,
                color: 'white',
              }}
              className="px-8 font-bold shadow-lg shadow-emerald-500/10 hover:scale-[1.02] active:scale-95 transition-all duration-300"
            >
              {isSimulationOnly ? 'Bắt đầu gọi (ĐT ngoài)' : 'Gọi ngay'}
            </Button>
            <Button
              shape="round"
              onClick={cancelConfirm}
              className="px-6 font-bold hover:scale-[1.02] active:scale-95 transition-all duration-300"
              style={{
                background: isDark ? '#27272a' : '#f4f4f5',
                borderColor: borderColor,
                color: textColor,
              }}
            >
              Hủy
            </Button>
          </>
        )}
      </div>
    </div>
  );
};
export default CallConfirming;
