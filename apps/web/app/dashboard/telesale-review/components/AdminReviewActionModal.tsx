'use client';

import { useEffect, useState } from 'react';
import { Button, Input, message } from 'antd';
import type { BkReviewStaffEntryDto } from '@mos-lab/shared';
import { Award, RotateCcw } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { AdaptiveModal } from '../../../../components/ui';

interface AdminReviewActionModalProps {
  open: boolean;
  entry: BkReviewStaffEntryDto | null;
  mode: 'APPROVE' | 'REQUEST_REVISION';
  onClose: () => void;
  onUpdated: (updated: BkReviewStaffEntryDto) => void;
}

const CHEER_STICKERS = ['🔥 Xuất sắc', '👏 Rất chủ động', '⭐ Tư duy sắc bén', '💪 Bứt phá Idol'];

export function AdminReviewActionModal({ open, entry, mode, onClose, onUpdated }: AdminReviewActionModalProps) {
  const [sticker, setSticker] = useState(CHEER_STICKERS[0]);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setSticker(CHEER_STICKERS[0]);
      setFeedback('');
    }
  }, [open, mode, entry?.id]);

  if (!entry) return null;

  const isApprove = mode === 'APPROVE';

  const handleSubmit = async () => {
    if (!isApprove && !feedback.trim()) {
      message.warning('Vui lòng nhập ít nhất 1 câu góp ý để nhân viên biết cần chỉnh sửa điểm nào.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.bkReview.adminReviewEntry(entry.id, {
        decision: mode,
        cheerSticker: isApprove ? sticker : undefined,
        feedback: feedback.trim() || undefined,
      });
      onUpdated(res.entry);
      window.dispatchEvent(new Event('bk-review-workflow-updated'));
      message.success(
        isApprove
          ? `🎉 Đã duyệt & gửi lời khen tới ${entry.staffName}!`
          : `🔁 Đã gửi yêu cầu bổ sung cam kết kèm góp ý tới ${entry.staffName}.`
      );
      onClose();
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Không thể thực hiện thao tác duyệt bài';
      message.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdaptiveModal
      open={open}
      onCancel={onClose}
      width={500}
      title={
        <div className="flex items-center gap-2 font-bold">
          {isApprove ? (
            <Award className="w-4 h-4 text-emerald-500" />
          ) : (
            <RotateCcw className="w-4 h-4 text-amber-500" />
          )}
          <span>
            {isApprove ? `Duyệt & Khen bài của ${entry.staffName}` : `Yêu cầu ${entry.staffName} làm lại cam kết`}
          </span>
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button type="primary" danger={!isApprove} loading={submitting} onClick={handleSubmit}>
            {isApprove ? 'Xác nhận Duyệt & Gửi DM' : 'Gửi yêu cầu làm lại'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-1">
        {entry.committedActions?.length ? (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 text-xs space-y-1">
            <div className="font-bold text-slate-700 dark:text-slate-200">Hành động nhân viên đã cam kết:</div>
            <ul className="list-disc pl-4 m-0 space-y-0.5 text-slate-600 dark:text-slate-300">
              {entry.committedActions.map((act, i) => (
                <li key={i}>{act}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {isApprove && (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold">Chọn huy hiệu động viên 1 chạm</label>
            <div className="flex flex-wrap gap-2">
              {CHEER_STICKERS.map((s) => (
                <Button key={s} size="small" type={sticker === s ? 'primary' : 'default'} onClick={() => setSticker(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-bold">
            {isApprove ? 'Lời khen / Nhắn nhủ thêm của Sếp (tùy chọn)' : 'Góp ý cụ thể của Sếp *'}
          </label>
          <Input.TextArea
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={
              isApprove
                ? 'Ví dụ: Rất sát số liệu thực tế! Sếp chờ xem kết quả Happy Call chiều nay nhé.'
                : 'Ví dụ: Cần cam kết rõ khung giờ gọi lại khách Incoming và mục tiêu số lượng Happy Call cụ thể.'
            }
          />
        </div>
      </div>
    </AdaptiveModal>
  );
}
