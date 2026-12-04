'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input, Switch, message } from 'antd';
import { Copy } from 'lucide-react';
import type { BkGame } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { AdaptiveModal, AppIcon } from '~/components/ui';

interface BkGameCloneModalProps {
  open: boolean;
  game: BkGame | null;
  onClose: () => void;
  onSuccess: (clonedGame: BkGame) => void;
}

/** 1-Click Clone to Next Period (auto-shifts startDate, endDate & stage deadlines) */
export function BkGameCloneModal({ open, game, onClose, onSuccess }: BkGameCloneModalProps) {
  const [title, setTitle] = useState('');
  const [shiftPeriod, setShiftPeriod] = useState(true);
  const [copyParticipants, setCopyParticipants] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && game) {
      setTitle(`${game.title} (Kỳ mới)`);
      setShiftPeriod(true);
      setCopyParticipants(true);
    }
  }, [open, game]);

  if (!game) return null;

  const handleClone = async () => {
    setLoading(true);
    try {
      const res = await apiClient.bk.cloneGame(game.id, {
        title: title.trim() || undefined,
        shiftPeriod,
        copyParticipants,
        resetStatusToActive: true,
      });
      message.success('Đã nhân bản Game sang kỳ tiếp theo!');
      onSuccess(res.game);
      onClose();
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : 'Lỗi nhân bản Game BK');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdaptiveModal
      intent="form"
      open={open}
      onCancel={onClose}
      footer={null}
      width={480}
      destroyOnHidden
      title={
        <div className="flex items-center gap-2 font-bold text-base">
          <AppIcon icon={Copy} size="sm" className="text-pink-500" />
          <span>Nhân Bản Game Sang Kỳ Tiếp Theo</span>
        </div>
      }
    >
      <div className="space-y-4 pt-2">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Tên Game mới</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} size="large" />
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700">
          <div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Tự động dời ngày & hạn chót các chặng
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {game.cadenceType === 'DAILY'
                ? 'Cộng thêm +1 ngày'
                : game.cadenceType === 'WEEKLY'
                  ? 'Cộng thêm +7 ngày'
                  : 'Tự động dời sang tháng/kỳ kế tiếp'}
            </div>
          </div>
          <Switch checked={shiftPeriod} onChange={setShiftPeriod} />
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-700">
          <div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Giữ nguyên danh sách chiến binh tham gia
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Reset điểm & thưởng về 0 để bắt đầu kỳ mới
            </div>
          </div>
          <Switch checked={copyParticipants} onChange={setCopyParticipants} />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <Button onClick={onClose} disabled={loading}>
            Hủy
          </Button>
          <Button type="primary" loading={loading} onClick={() => void handleClone()}>
            ✨ Tạo Kỳ Mới Ngay
          </Button>
        </div>
      </div>
    </AdaptiveModal>
  );
}
