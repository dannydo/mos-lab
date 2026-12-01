import React from 'react';
import { Button, Tag } from 'antd';
import { PhoneOutlined, CloseOutlined } from '@ant-design/icons';
import { detectVietnamCarrier, resolveTeamCallHotlineLabel } from '../../../context/omicall/omicallRoutingUtils';
import { CopyPhoneButton } from '../../ui';

interface CallRingingProps {
  currentCall: SafeAny;
  isSimulated: boolean;
  descColor: string;
  hangUp: () => void;
  children?: React.ReactNode;
}

export const CallRinging: React.FC<CallRingingProps> = ({ currentCall, isSimulated, descColor, hangUp, children }) => {
  const carrier = detectVietnamCarrier(currentCall?.phone || '');
  return (
    <div className="p-5 text-center space-y-4 relative overflow-hidden h-full flex flex-col justify-between">
      <div className="h-12 w-12 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center mx-auto text-blue-400 animate-bounce">
        <PhoneOutlined className="text-xl" />
      </div>
      <div>
        {isSimulated ? (
          <p className="text-xs uppercase tracking-widest font-semibold text-amber-500">
            MÔ PHỎNG: Tự kết nối sau 2s...
          </p>
        ) : (
          <p className="text-xs uppercase tracking-widest font-semibold text-amber-500">Đang đổ chuông...</p>
        )}
        <h4 className="text-base font-bold mt-1">{currentCall?.name}</h4>
        <div
          className="flex items-center justify-center gap-1.5 text-xs font-mono tabular-nums"
          style={{ color: descColor }}
        >
          <span>{currentCall?.phone}</span>
          {currentCall?.phone && <CopyPhoneButton phone={currentCall.phone} size="xs" />}
          {carrier.key !== 'other' && (
            <Tag color={carrier.color} className="!m-0 !text-[10px] !leading-4 !px-1.5 !rounded-full border-0">
              {carrier.label}
            </Tag>
          )}
        </div>
        {!isSimulated && (
          <p className="text-[11px] font-mono mt-1 mb-0" style={{ color: descColor }}>
            {currentCall?.routedHotline
              ? (() => {
                  const lbl = resolveTeamCallHotlineLabel(currentCall.routedHotline);
                  return lbl ? `Đầu số: ${lbl} (${currentCall.routedHotline})` : `Đầu số: ${currentCall.routedHotline}`;
                })()
              : 'Đầu số: Đang định tuyến...'}
          </p>
        )}
      </div>
      {children}
      <div className="flex justify-center">
        <Button
          danger
          type="primary"
          shape="round"
          icon={<CloseOutlined />}
          onClick={hangUp}
          className="px-6 font-semibold"
        >
          Hủy gọi
        </Button>
      </div>
    </div>
  );
};
export default CallRinging;
