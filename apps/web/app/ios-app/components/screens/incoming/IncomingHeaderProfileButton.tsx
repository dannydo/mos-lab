'use client';

import React, { useEffect, useState } from 'react';
import { FlaskConical, Settings } from 'lucide-react';
import type { ActiveActorProfile } from '../../../state/useIosAppState';

interface IncomingHeaderProfileButtonProps {
  actor?: ActiveActorProfile;
  actorName: string;
  isDark: boolean;
  isSimulationMode: boolean;
  onOpenProfileMenu?: () => void;
}

/**
 * Direct top-right header trigger for Personal Settings, Theme/Font controls,
 * and Simulation Mode (`Phòng Tập Luyện`) on `/ios-app` lobby screens.
 */
export function IncomingHeaderProfileButton({
  actor,
  actorName,
  isDark,
  isSimulationMode,
  onOpenProfileMenu,
}: IncomingHeaderProfileButtonProps) {
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [actor?.avatar]);

  return (
    <button
      type="button"
      data-testid="ios-open-profile-settings-btn"
      onClick={() => onOpenProfileMenu?.()}
      className={`relative w-8 h-8 rounded-full border flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
        isSimulationMode ? 'ring-2 ring-amber-400/35' : ''
      }`}
      style={{
        backgroundColor: 'var(--mos-surface-muted)',
        borderColor: isSimulationMode ? '#FFB400' : 'var(--mos-surface-border)',
        color: 'var(--mos-accent)',
      }}
      title={
        isSimulationMode
          ? 'Hồ sơ, Cài đặt cá nhân & Chế độ mô phỏng (Đang bật)'
          : 'Hồ sơ, Cài đặt cá nhân & Chế độ mô phỏng'
      }
      aria-label="Mở hồ sơ, cài đặt cá nhân và chế độ mô phỏng"
    >
      <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center text-[11px] font-black">
        {actor?.avatar && !avatarLoadError ? (
          <img
            src={actor.avatar}
            alt={actorName}
            className="w-full h-full object-cover"
            onError={() => setAvatarLoadError(true)}
          />
        ) : (
          <span>{(actorName || 'W').trim().charAt(0).toUpperCase()}</span>
        )}
      </div>
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center border shadow-xs ${
          isSimulationMode
            ? 'bg-amber-400 text-black border-amber-500'
            : isDark
              ? 'bg-neutral-900 text-amber-400 border-neutral-700'
              : 'bg-white text-amber-600 border-slate-200'
        }`}
      >
        {isSimulationMode ? (
          <FlaskConical className="w-2 h-2 stroke-[2.5]" />
        ) : (
          <Settings className="w-2 h-2 stroke-[2.5]" />
        )}
      </span>
    </button>
  );
}
