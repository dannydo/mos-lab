'use client';

import React from 'react';
import { Button } from 'antd';
import { Bell, BellOff, BellRing, CheckCircle2, PlusSquare, Send, Share, Smartphone } from 'lucide-react';
import { AdaptiveDrawer, AppIcon } from '~/components/ui';

export interface PwaPushStatusDrawerProps {
  open: boolean;
  onClose: () => void;
  isSupported: boolean;
  isIos: boolean;
  isStandalonePwa: boolean;
  needsIosHomeScreen: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  subscribedCount: number;
  isLoading: boolean;
  isTesting: boolean;
  onRequestPermission: () => void;
  onDisablePush: () => void;
  onSendTestPush: () => void;
}

export const PwaPushStatusDrawer: React.FC<PwaPushStatusDrawerProps> = ({
  open,
  onClose,
  isSupported,
  isIos,
  isStandalonePwa,
  needsIosHomeScreen,
  permission,
  isSubscribed,
  subscribedCount,
  isLoading,
  isTesting,
  onRequestPermission,
  onDisablePush,
  onSendTestPush,
}) => {
  const isDenied = permission === 'denied';

  return (
    <AdaptiveDrawer
      open={open}
      onClose={onClose}
      placement="bottom"
      height="auto"
      title={
        <div className="flex items-center gap-2">
          <AppIcon
            icon={isSubscribed ? BellRing : isDenied ? BellOff : Bell}
            size={18}
            className={
              isSubscribed
                ? 'text-emerald-600 dark:text-emerald-400'
                : isDenied
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-amber-600 dark:text-amber-400'
            }
          />
          <span>Thông báo PWA trên thiết bị</span>
        </div>
      }
    >
      <div className="space-y-3 pb-2">
        <div
          className={`rounded-2xl p-3.5 border ${
            isSubscribed
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : isDenied
                ? 'bg-rose-500/10 border-rose-500/30'
                : 'bg-slate-100/90 border-slate-200/80 dark:bg-white/[0.045] dark:border-white/[0.08]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  isSubscribed ? 'bg-emerald-500' : isDenied ? 'bg-rose-500' : 'bg-amber-500'
                }`}
                aria-hidden
              />
              <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                {isSubscribed
                  ? 'Đã bật thông báo PWA'
                  : isDenied
                    ? 'Quyền thông báo đang bị chặn'
                    : 'Chưa bật thông báo trên thiết bị này'}
              </span>
            </div>
            {subscribedCount > 0 && (
              <span className="inline-flex items-center justify-center leading-none py-1 px-2.5 rounded-full text-[11px] font-semibold bg-slate-200/80 text-slate-700 dark:bg-white/10 dark:text-slate-200 tabular-nums">
                {subscribedCount} thiết bị
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 mb-0 leading-relaxed">
            {isSubscribed
              ? 'Thiết bị này sẽ nhận thông báo đẩy từ mOS Lab ngay cả khi đóng tab hoặc khóa màn hình.'
              : isDenied
                ? 'Trình duyệt hoặc iOS đang chặn quyền thông báo. Vui lòng mở Cài đặt trình duyệt / Thông báo trên thiết bị và chuyển sang Cho phép.'
                : 'Nhấn bật thông báo để nhận cập nhật, nhắc việc và cuộc gọi trực tiếp qua PWA.'}
          </p>
        </div>

        {needsIosHomeScreen && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold text-[13px]">
              <AppIcon icon={Smartphone} size={16} />
              <span>Cài mOS ra Màn hình chính iPhone để bật thông báo</span>
            </div>
            <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-2 rounded-xl px-3 py-2 bg-white/70 dark:bg-black/25">
                <AppIcon icon={Share} size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
                <span>
                  <b>Bước 1:</b> Bấm biểu tượng <b>Chia sẻ (Share)</b> ở thanh dưới Safari
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-xl px-3 py-2 bg-white/70 dark:bg-black/25">
                <AppIcon icon={PlusSquare} size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <b>Bước 2:</b> Chọn <b>Thêm vào MH chính (Add to Home Screen)</b>
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-xl px-3 py-2 bg-white/70 dark:bg-black/25">
                <AppIcon icon={CheckCircle2} size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  <b>Bước 3:</b> Mở biểu tượng <b>mOS</b> từ màn hình chính rồi bấm nút chuông để bật thông báo
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2 pt-1">
          {!isSubscribed ? (
            <Button
              block
              type="primary"
              size="large"
              loading={isLoading}
              disabled={!isSupported || isDenied}
              icon={<AppIcon icon={BellRing} size={16} />}
              onClick={onRequestPermission}
            >
              {isLoading ? 'Đang kích hoạt...' : 'Bật thông báo ngay'}
            </Button>
          ) : (
            <>
              <Button
                block
                type="primary"
                size="large"
                loading={isTesting}
                icon={<AppIcon icon={Send} size={15} />}
                onClick={onSendTestPush}
              >
                Gửi thông báo thử nghiệm
              </Button>
              <Button block size="large" danger loading={isLoading} onClick={onDisablePush}>
                Tắt thông báo trên thiết bị này
              </Button>
            </>
          )}
        </div>

        {isIos && isStandalonePwa && (
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 text-center flex items-center justify-center gap-1.5">
            <AppIcon icon={CheckCircle2} size={13} />
            <span>Đang chạy ở chế độ iOS PWA (Home Screen App)</span>
          </div>
        )}
      </div>
    </AdaptiveDrawer>
  );
};
