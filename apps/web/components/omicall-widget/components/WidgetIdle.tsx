import React from 'react';
import { PoweroffOutlined, PlayCircleOutlined, ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Switch } from 'antd';
import { useOmiCall } from '../../../context/OmiCallContext';
import { playRingtone } from '../../../context/omicall/useAudioManager';
import { triggerIncomingNotification } from '../../../context/omicall/incomingNotification';
import WidgetDialpad from './WidgetDialpad';

interface WidgetIdleProps {
  isSimulated: boolean;
  isSimulationOnly?: boolean;
  sipConfig: SafeAny;
  descColor: string;
  subBg: string;
  borderColor: string;
  children?: React.ReactNode; // For AudioDeviceControls
  lastRegisterEvent?: SafeAny;
}

export const WidgetIdle: React.FC<WidgetIdleProps> = ({
  isSimulated,
  isSimulationOnly = false,
  sipConfig,
  descColor,
  borderColor,
  children,
  lastRegisterEvent,
}) => {
  const {
    isAdmin,
    isRegistered,
    isSharedPoolMode,
    omicallPoolGroup,
    canUseDialpad,
    dialpadOpenTrigger,
    clearDialpadTrigger,
    setOmicallReady,
    setIsSimulated,
    setCallState,
    setCurrentCall,
    makeCall,
    availableHotlines,
    selectedHotline,
    setSelectedHotline,
    lastCallError,
    clearLastCallError,
    reconnectSip,
  } = useOmiCall();

  const handleSimulateIncoming = () => {
    setCallState('incoming');
    const mockPhone = '0901234567';
    setCurrentCall({
      phone: mockPhone,
      name: 'Khách hàng giả lập (Danny Do)',
      direction: 'inbound',
      callUuid: 'simulated-inbound-' + Date.now(),
      sdkUid: 'simulated-inbound-uid',
    });
    playRingtone();
    triggerIncomingNotification(mockPhone);
  };

  const hasRegisterFailure =
    !isRegistered &&
    !isSimulated &&
    (lastRegisterEvent?.status === 'failed' ||
      lastRegisterEvent?.status === 'timeout' ||
      lastRegisterEvent?.status === 'disconnect');

  if (isSimulationOnly) {
    return (
      <div className="p-4 text-center space-y-3 flex flex-col justify-center h-full">
        <div className="p-3.5 rounded-xl border border-sky-500/25 bg-sky-500/10 text-left space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400">
            <span className="h-2 w-2 rounded-full bg-sky-500 shrink-0" />
            <span>Chế độ Gọi ĐT ngoài (Mô phỏng)</span>
          </div>
          <p className="text-[11px] leading-relaxed mb-0" style={{ color: descColor }}>
            Bấm nút Gọi ở danh sách khách hàng để hiện SĐT, gọi bằng điện thoại thường và ghi nhận kết quả.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 text-center space-y-3.5 flex flex-col justify-between h-full relative">
      <div className="space-y-3">
        {/* Compact SIP Status Banner */}
        {isSimulated && isAdmin ? (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left bg-amber-500/10 border-amber-500/25">
            <div className="text-[11px]">
              <span className="font-bold text-amber-500">Chế độ Mô phỏng (Admin)</span>
              {sipConfig?.sipUser && (
                <span className="ml-1.5 font-mono text-[10px]" style={{ color: descColor }}>
                  Ext {sipConfig.sipUser}
                </span>
              )}
            </div>
            <Switch
              size="small"
              checked={isSimulated}
              onChange={(checked) => setIsSimulated(checked)}
              aria-label="Bật tắt chế độ mô phỏng"
            />
          </div>
        ) : hasRegisterFailure ? (
          <div className="flex items-start justify-between gap-2 p-2.5 rounded-xl border text-left bg-red-500/10 border-red-500/25">
            <div className="min-w-0 text-xs space-y-0.5">
              <div className="flex items-center gap-1.5 font-bold text-red-500 text-[11px]">
                <WarningOutlined />
                <span>Chưa kết nối tổng đài SIP</span>
              </div>
              <p className="text-[11px] leading-snug break-words" style={{ color: descColor }}>
                {lastRegisterEvent?.message || 'Mất kết nối hoặc chưa có máy lẻ OmiCall.'}
              </p>
            </div>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={reconnectSip}
              className="shrink-0 text-[11px] !rounded-lg"
            >
              Thử lại
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/5 border border-emerald-500/15">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isRegistered || isSharedPoolMode ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500 animate-pulse'
                }`}
              />
              <p className="text-[11px] font-medium truncate mb-0" style={{ color: descColor }}>
                {isRegistered ? (
                  <>
                    Sẵn sàng • Ext{' '}
                    <span className="font-bold text-emerald-500 font-mono">{sipConfig?.sipUser || '---'}</span>
                  </>
                ) : isSharedPoolMode ? (
                  <>Pool SIP ({omicallPoolGroup || 'Chung'}) sẵn sàng • Tự mượn khi gọi</>
                ) : (
                  'Đang kết nối tổng đài SIP...'
                )}
              </p>
            </div>
            {isAdmin && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px]" style={{ color: descColor }}>
                  Test
                </span>
                <Switch
                  size="small"
                  checked={isSimulated}
                  onChange={(checked) => setIsSimulated(checked)}
                  aria-label="Chế độ mô phỏng cho Admin"
                />
              </div>
            )}
          </div>
        )}

        {/* Free-form Dialpad */}
        {canUseDialpad && (
          <WidgetDialpad
            isAdmin={isAdmin}
            isRegistered={isRegistered}
            isSharedPoolMode={isSharedPoolMode}
            isSimulated={isSimulated}
            availableHotlines={availableHotlines}
            selectedHotline={selectedHotline}
            setSelectedHotline={setSelectedHotline}
            lastCallError={lastCallError}
            clearLastCallError={clearLastCallError}
            presetCustomer={dialpadOpenTrigger?.customer ?? null}
            presetRequestId={dialpadOpenTrigger?.requestId}
            onClearPreset={clearDialpadTrigger}
            onDial={({ phone, customer, dialSource }) =>
              void makeCall(
                phone,
                customer?.name || 'Số bấm trực tiếp',
                customer?.id,
                customer?.avatar || undefined,
                undefined,
                { dialSource }
              )
            }
            borderColor={borderColor}
            descColor={descColor}
          />
        )}

        {isSimulated && isAdmin && (
          <div>
            <Button
              type="primary"
              block
              size="small"
              icon={<PlayCircleOutlined className="animate-pulse" />}
              onClick={handleSimulateIncoming}
              style={{
                background: 'linear-gradient(135deg, #f59e0b, #ea580c)',
                borderColor: 'transparent',
                color: 'white',
                fontWeight: 600,
              }}
              className="border-0 rounded-xl h-8 flex items-center justify-center text-xs"
            >
              Giả lập cuộc gọi đến
            </Button>
          </div>
        )}
      </div>

      <div className="pt-1 flex flex-col items-center gap-2.5">
        {!isSharedPoolMode && (
          <Button
            danger
            type="text"
            size="small"
            icon={<PoweroffOutlined />}
            onClick={() => setOmicallReady(false)}
            className="px-4 py-1 h-auto text-[11px] font-bold border border-red-500/20 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500 text-red-500/80 rounded-full transition-all duration-200 flex items-center justify-center gap-1.5"
          >
            Tắt nhận cuộc gọi
          </Button>
        )}
        {children}
      </div>
    </div>
  );
};
export default WidgetIdle;
