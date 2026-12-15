'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Radio, Switch, message } from 'antd';
import type { BkReviewPeriodType, BkReviewPublishStatus, BkReviewSnapshotDto } from '@mos-lab/shared';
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
  const [publishMode, setPublishMode] = useState<BkReviewPublishStatus>('DRAFT');
  const [adminTeamNote, setAdminTeamNote] = useState('');
  const [autoNotifyChat, setAutoNotifyChat] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle);
      setAdminTeamNote('');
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
        publishStatus: publishMode,
        adminTeamNote: adminTeamNote.trim() || undefined,
        autoNotifyChat: publishMode === 'PUBLISHED' ? autoNotifyChat : false,
      });
      window.dispatchEvent(new Event('bk-review-workflow-updated'));
      message.success(
        publishMode === 'DRAFT'
          ? 'Đã tạo bản Nháp & kích hoạt AI Zorin AG phân tích! Admin xem trước rồi bấm Phát hành.'
          : 'Đã chốt & phát hành Snapshot số liệu cùng AI Zorin AG!'
      );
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
      width={540}
      title={
        <div className="flex items-center gap-2 font-bold">
          <Camera className="w-4 h-4 text-amber-500" />
          <span>Chốt Số Liệu &amp; Chạy AI Review (Zorin AG)</span>
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onClose}>Hủy</Button>
          <Button type="primary" icon={<Sparkles className="w-4 h-4" />} loading={submitting} onClick={handlePublish}>
            {publishMode === 'DRAFT' ? 'Tạo bản Nháp & Chạy AI' : 'Chốt & Phát hành ngay'}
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
            Hệ thống sẽ lưu cứng số liệu Team &amp; từng nhân viên BK, chạy AI Zorin AG phân tích điểm tốt / chưa tốt /
            3 giải pháp kèm lý do &ldquo;Vì sao&rdquo;, và khóa phần giải pháp để nhân viên tự đoán trước.
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Chế độ phát hành</label>
          <Radio.Group
            value={publishMode}
            onChange={(e) => setPublishMode(e.target.value)}
            className="flex flex-col gap-1.5"
          >
            <Radio value="DRAFT">
              <span className="text-xs font-semibold">
                Tạo bản Nháp (Draft) để Admin xem trước &amp; thêm Lời nhắn Sếp rồi mới phát hành
              </span>
            </Radio>
            <Radio value="PUBLISHED">
              <span className="text-xs font-semibold">Phát hành ngay (Published) — Mở thẳng cho toàn đội BK</span>
            </Radio>
          </Radio.Group>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Tiêu đề kỳ Review</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle} />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Lời nhắn của Sếp cho toàn đội (tùy chọn)</label>
          <Input.TextArea
            rows={2}
            value={adminTeamNote}
            onChange={(e) => setAdminTeamNote(e.target.value)}
            placeholder="Ví dụ: Đội tập trung xử lý 100% khách Incoming đến hạn trước khi gọi data lạnh."
          />
        </div>

        {publishMode === 'PUBLISHED' && (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5">
            <div>
              <div className="text-xs font-bold">Gửi thông báo mOS Chat cho từng nhân viên BK</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Nhắc nhân viên mở bài Review &amp; tự đoán giải pháp ngay
              </div>
            </div>
            <Switch checked={autoNotifyChat} onChange={setAutoNotifyChat} />
          </div>
        )}
      </div>
    </AdaptiveModal>
  );
}
