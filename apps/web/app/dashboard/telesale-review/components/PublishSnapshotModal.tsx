'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Switch, message } from 'antd';
import type { BkReviewPeriodType, BkReviewSnapshotDto } from '@mos-lab/shared';
import { Camera, Sparkles } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { AdaptiveModal } from '../../../../components/ui';

interface PublishSnapshotModalProps {
  open: boolean;
  periodType: BkReviewPeriodType;
  cutoffDate: string;
  month: string;
  defaultTitle: string;
  onClose: () => void;
  onCreated: (snapshot: BkReviewSnapshotDto) => void;
}

export function PublishSnapshotModal({
  open,
  periodType,
  cutoffDate,
  month,
  defaultTitle,
  onClose,
  onCreated,
}: PublishSnapshotModalProps) {
  const [title, setTitle] = useState(defaultTitle);
  const [autoNotifyChat, setAutoNotifyChat] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle);
    }
  }, [open, defaultTitle]);

  const handlePublish = async () => {
    setSubmitting(true);
    try {
      const res = await apiClient.bkReview.createSnapshot({
        periodType,
        date: cutoffDate,
        month,
        title: title.trim() || defaultTitle,
        autoNotifyChat,
      });
      message.success('Đã chốt Snapshot số liệu & kích hoạt AI Win AG phân tích!');
      onCreated(res.snapshot);
      onClose();
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Không thể chốt Snapshot Review';
      message.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      width={520}
      title={
        <div className="flex items-center gap-2 font-bold">
          <Camera className="w-4 h-4 text-amber-500" />
          <span>Chốt Số Liệu &amp; Chạy AI Review (Win AG)</span>
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button type="primary" icon={<Sparkles className="w-4 h-4" />} loading={submitting} onClick={handlePublish}>
            Chốt Snapshot &amp; Chạy AI
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-1">
        <div className="rounded-lg border border-amber-200 dark:border-amber-700/40 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs space-y-1">
          <div className="font-bold">
            Kỳ chốt: {periodType} • Ngày chốt: {cutoffDate}
          </div>
          <div className="text-slate-600 dark:text-slate-300">
            Hệ thống sẽ lưu cứng số liệu Team &amp; từng nhân viên BK, chạy AI Win AG phân tích điểm tốt / chưa tốt / 3
            giải pháp kèm lý do &ldquo;Vì sao&rdquo;, và khóa phần giải pháp để nhân viên tự đoán trước.
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Tiêu đề kỳ Review</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle} />
        </div>

        <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5">
          <div>
            <div className="text-xs font-bold">Gửi thông báo mOS Chat cho từng nhân viên BK</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Nhắc nhân viên mở bài Review &amp; tự đoán giải pháp ngay
            </div>
          </div>
          <Switch checked={autoNotifyChat} onChange={setAutoNotifyChat} />
        </div>
      </div>
    </AdaptiveModal>
  );
}
