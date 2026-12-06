'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Switch, message } from 'antd';
import type { BkReviewSnapshotDto } from '@mos-lab/shared';
import { FileEdit, Rocket, Save } from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';

interface BkReviewDraftPublishBarProps {
  snapshot: BkReviewSnapshotDto;
  onSnapshotUpdated: (snapshot: BkReviewSnapshotDto) => void;
}

export function BkReviewDraftPublishBar({ snapshot, onSnapshotUpdated }: BkReviewDraftPublishBarProps) {
  const [teamNote, setTeamNote] = useState(snapshot.adminTeamNote || '');
  const [autoNotifyChat, setAutoNotifyChat] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    setTeamNote(snapshot.adminTeamNote || '');
  }, [snapshot.id, snapshot.adminTeamNote]);

  if (snapshot.publishStatus !== 'DRAFT') {
    if (!snapshot.adminTeamNote) return null;
    return (
      <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 dark:border-amber-700/50 dark:bg-amber-950/30 px-4 py-3 text-xs sm:text-sm space-y-1">
        <div className="font-extrabold text-amber-800 dark:text-amber-200">
          💬 LỜI NHẮN CỦA SẾP {snapshot.publishedByName ? `(${snapshot.publishedByName})` : ''}
        </div>
        <div className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{snapshot.adminTeamNote}</div>
      </div>
    );
  }

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      const res = await apiClient.bkReview.updateDraftNotes(snapshot.id, { adminTeamNote: teamNote });
      onSnapshotUpdated(res.snapshot);
      message.success('Đã lưu Lời nhắn Sếp cho bản Nháp.');
    } catch {
      message.error('Không thể lưu Lời nhắn Sếp');
    } finally {
      setSavingNote(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await apiClient.bkReview.publishSnapshot(snapshot.id, {
        adminTeamNote: teamNote,
        autoNotifyChat,
      });
      onSnapshotUpdated(res.snapshot);
      window.dispatchEvent(new Event('bk-review-workflow-updated'));
      message.success(
        autoNotifyChat
          ? '🚀 Đã duyệt phát hành kỳ Review & gửi mOS Chat tới đội BK!'
          : '🚀 Đã duyệt phát hành kỳ Review lên hệ thống!'
      );
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Không thể duyệt phát hành bản Review';
      message.error(errMsg);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="rounded-2xl border-2 border-amber-400/80 bg-amber-50/90 dark:border-amber-500/60 dark:bg-amber-950/35 p-4 space-y-3 shadow-sm wings-no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
          <FileEdit className="w-4 h-4 shrink-0" />
          <span className="text-sm font-black">
            BẢN NHÁP (DRAFT) — Nhân viên BK chưa thấy kỳ Review này cho đến khi Admin duyệt phát hành
          </span>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
          💬 Lời nhắn / Chỉ đạo của Sếp cho toàn đội (tùy chọn, đính kèm khi phát hành &amp; DM)
        </label>
        <Input.TextArea
          rows={2}
          value={teamNote}
          onChange={(e) => setTeamNote(e.target.value)}
          placeholder="Ví dụ: Hôm nay team tập trung giữ nhịp Happy Call và rà lại khách Incoming trước 14h nhé!"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <Switch size="small" checked={autoNotifyChat} onChange={setAutoNotifyChat} />
          <span>Bắn thông báo mOS Chat mời nhân viên BK vào đoán giải pháp khi phát hành</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button icon={<Save className="w-3.5 h-3.5" />} loading={savingNote} onClick={handleSaveNote}>
            Lưu nháp
          </Button>
          <Button type="primary" icon={<Rocket className="w-4 h-4" />} loading={publishing} onClick={handlePublish}>
            Duyệt &amp; Phát hành 1 chạm
          </Button>
        </div>
      </div>
    </div>
  );
}
