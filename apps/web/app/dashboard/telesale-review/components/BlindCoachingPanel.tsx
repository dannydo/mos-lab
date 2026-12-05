'use client';

import { useState } from 'react';
import { Button, Checkbox, Input, message } from 'antd';
import type { BkReviewAiSolutionItem, BkReviewStaffEntryDto } from '@mos-lab/shared';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { StatusTag } from '../../../../components/ui';

interface BlindCoachingPanelProps {
  entry: BkReviewStaffEntryDto;
  isAdmin: boolean;
  onEntryUpdated: (updated: BkReviewStaffEntryDto) => void;
}

export function BlindCoachingPanel({ entry, isAdmin, onEntryUpdated }: BlindCoachingPanelProps) {
  const [sol1, setSol1] = useState('');
  const [sol2, setSol2] = useState('');
  const [sol3, setSol3] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [submittingGuess, setSubmittingGuess] = useState(false);

  const [adminPreviewUnlocked, setAdminPreviewUnlocked] = useState(false);

  const [question, setQuestion] = useState('');
  const [askingAi, setAskingAi] = useState(false);

  const [selectedCommitments, setSelectedCommitments] = useState<string[]>(() =>
    (entry.aiSolutions || []).map((s) => s.title)
  );
  const [customCommitment, setCustomCommitment] = useState('');
  const [committing, setCommitting] = useState(false);

  const isLocked = entry.solutionLocked;
  const solutions = entry.aiSolutions || [];
  const hasStaffGuessed = Boolean(entry.staffGuessSubmittedAt);

  const combinedLen = `${sol1.trim()} ${sol2.trim()} ${sol3.trim()} ${reasoning.trim()}`.trim().length;

  const handleSubmitGuess = async () => {
    const guessList = [sol1, sol2, sol3].map((s) => s.trim()).filter(Boolean);
    if (guessList.length === 0) {
      message.warning('Vui lòng nhập ít nhất 1 giải pháp hành động cụ thể.');
      return;
    }
    if (combinedLen < 30) {
      message.warning('Nội dung giải pháp và lý do cần ít nhất 30 ký tự để AI Win AG phân tích.');
      return;
    }
    setSubmittingGuess(true);
    try {
      const res = await apiClient.bkReview.submitGuess(entry.id, {
        solutions: guessList,
        reasoning: reasoning.trim(),
      });
      onEntryUpdated(res.entry);
      if (res.entry.aiSolutions?.length) {
        setSelectedCommitments(res.entry.aiSolutions.map((s) => s.title));
      }
      message.success('Đã mở khóa phân tích & giải pháp từ AI Win AG!');
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Không thể nộp bài đoán giải pháp';
      message.error(errMsg);
    } finally {
      setSubmittingGuess(false);
    }
  };

  const handleAskAi = async () => {
    const cleanQ = question.trim();
    if (cleanQ.length < 5) {
      message.warning('Vui lòng nhập câu hỏi rõ ràng (ít nhất 5 ký tự).');
      return;
    }
    setAskingAi(true);
    try {
      const res = await apiClient.bkReview.askAi(entry.id, cleanQ);
      onEntryUpdated(res.entry);
      setQuestion('');
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Không thể gửi câu hỏi tới AI Win AG';
      message.error(errMsg);
    } finally {
      setAskingAi(false);
    }
  };

  const handleCommit = async () => {
    const list = [...selectedCommitments, ...(customCommitment.trim() ? [customCommitment.trim()] : [])].filter(
      Boolean
    );
    if (list.length === 0) {
      message.warning('Vui lòng chọn ít nhất 1 hành động cam kết thực hiện.');
      return;
    }
    setCommitting(true);
    try {
      const res = await apiClient.bkReview.commitPlan(entry.id, list);
      onEntryUpdated(res.entry);
      message.success('Đã xác nhận hiểu rõ & cam kết thực hiện!');
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Không thể lưu cam kết';
      message.error(errMsg);
    } finally {
      setCommitting(false);
    }
  };

  const renderSolutionsList = (items: BkReviewAiSolutionItem[]) => (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.rank} className="wings-card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-extrabold wings-num-ink">
              {item.rank}. {item.title}
            </div>
            <div className="flex items-center gap-1.5">
              <StatusTag status="warning" label={item.metricLink} />
              <StatusTag status="success" label={item.expectedImpact} />
            </div>
          </div>
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 m-0 leading-relaxed">
            {item.actionDetail}
          </p>
          <div className="wings-why-box p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-extrabold wings-num-gold uppercase">
              <Lightbulb className="w-3.5 h-3.5" />
              Vì sao bắt buộc phải làm theo giải pháp này?
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 m-0 leading-relaxed">{item.whyMatters}</p>
          </div>
        </div>
      ))}
    </div>
  );

  // 1. BLIND LOCKED STATE (for non-admin before guessing)
  if (isLocked) {
    return (
      <div className="wings-blind-lock-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-500" />
            <div>
              <div className="text-sm font-extrabold wings-num-ink">
                GIẢI PHÁP CẢI THIỆN CỦA AI WIN AG ĐANG ĐƯỢC KHÓA
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Hãy tự phân tích số liệu của bạn ở trên và đề xuất 1–3 giải pháp + lý do vì sao trước khi mở khóa đáp án
                AI.
              </div>
            </div>
          </div>
          <StatusTag status="warning" label="CHỜ BẠN TỰ ĐOÁN" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">Giải pháp ưu tiên #1 *</label>
            <Input.TextArea
              rows={2}
              value={sol1}
              onChange={(e) => setSol1(e.target.value)}
              placeholder="Ví dụ: Rà soát và gọi xác nhận toàn bộ Incoming đến hạn..."
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Giải pháp #2 (tùy chọn)</label>
            <Input.TextArea
              rows={2}
              value={sol2}
              onChange={(e) => setSol2(e.target.value)}
              placeholder="Ví dụ: Nghe lại các cuộc Pickup chưa đặt lịch..."
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Giải pháp #3 (tùy chọn)</label>
            <Input.TextArea
              rows={2}
              value={sol3}
              onChange={(e) => setSol3(e.target.value)}
              placeholder="Ví dụ: Nâng Happy Call bằng câu mở đầu hỏi thăm..."
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">
            Vì sao bạn chọn những giải pháp này? (Gắn với con số thực tế của bạn) *
          </label>
          <Input.TextArea
            rows={2}
            value={reasoning}
            onChange={(e) => setReasoning(e.target.value)}
            placeholder="Ví dụ: Hiện tỷ lệ Booking/100 Pickup của em đang thấp, còn Incoming nhiều nên cần giữ chắc khách đến..."
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Độ dài hiện tại: {combinedLen}/30 ký tự tối thiểu
          </span>
          <Button
            type="primary"
            icon={<Sparkles className="w-4 h-4" />}
            loading={submittingGuess}
            onClick={handleSubmitGuess}
          >
            Nộp giải pháp &amp; Mở khóa phân tích AI
          </Button>
        </div>
      </div>
    );
  }

  // 2. ADMIN VIEWING STAFF WHO HAS NOT GUESSED YET
  if (isAdmin && !hasStaffGuessed) {
    return (
      <div className="wings-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <Lock className="w-4 h-4" />
            <span>
              Nhân viên chưa nộp bài đoán giải pháp (đang bị khóa ở màn hình nhân viên để rèn tư duy tự giải quyết).
            </span>
          </div>
          <Button
            size="small"
            icon={adminPreviewUnlocked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            onClick={() => setAdminPreviewUnlocked((prev) => !prev)}
          >
            {adminPreviewUnlocked ? 'Ẩn xem trước AI' : 'Xem trước giải pháp AI (Admin)'}
          </Button>
        </div>
        {adminPreviewUnlocked && renderSolutionsList(solutions)}
      </div>
    );
  }

  // 3. UNLOCKED / COACHING STATE
  const sourceLabel =
    entry.aiGuessComparison?.aiSource === 'WIN_AG' || entry.aiSource === 'WIN_AG'
      ? 'AI Win AG'
      : entry.aiGuessComparison?.aiSource === 'GEMINI_FALLBACK' || entry.aiSource === 'GEMINI_FALLBACK'
        ? 'Dự phòng Gemini'
        : 'Phân tích hệ thống';

  return (
    <div className="space-y-4">
      {/* Staff Guess vs AI Coaching Comparison */}
      <div className="wings-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-amber-500" />
            <span className="text-sm font-extrabold wings-num-ink">
              ĐỐI CHIẾU BÀI ĐOÁN CỦA BẠN &amp; COACHING TỪ {sourceLabel.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <StatusTag status="processing" label={sourceLabel} />
            {entry.aiGuessComparison && (
              <StatusTag
                status={entry.aiGuessComparison.alignmentScore >= 75 ? 'success' : 'warning'}
                label={`Độ khớp: ${entry.aiGuessComparison.alignmentScore}/100`}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-1.5">
            <div className="wings-card-label">GIẢI PHÁP BẠN ĐÃ ĐỀ XUẤT</div>
            <ul className="list-disc pl-4 m-0 space-y-1 text-xs text-slate-700 dark:text-slate-200">
              {(entry.staffGuessSolutions || []).map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
            {entry.staffGuessReasoning && (
              <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                Lý do: &ldquo;{entry.staffGuessReasoning}&rdquo;
              </div>
            )}
          </div>

          <div className="rounded-lg border border-amber-200 dark:border-amber-700/40 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-1.5">
            <div className="wings-card-label">NHẬN XÉT COACHING TỪ AI</div>
            {entry.coachingStatus === 'COMPARING' && !entry.aiGuessComparison ? (
              <div className="text-xs text-amber-600 dark:text-amber-300 animate-pulse">
                AI Win AG đang đối chiếu bài đoán của bạn với số liệu thực tế...
              </div>
            ) : entry.aiGuessComparison ? (
              <div className="space-y-1.5 text-xs">
                <div className="font-bold wings-num-gold">{entry.aiGuessComparison.verdictLabel}</div>
                {entry.aiGuessComparison.matchedPoints.map((pt, idx) => (
                  <div key={idx} className="wings-num-green">
                    ✓ {pt}
                  </div>
                ))}
                {entry.aiGuessComparison.blindSpots.map((bs, idx) => (
                  <div key={idx} className="wings-num-red">
                    ! Điểm cần bổ sung: {bs}
                  </div>
                ))}
                <p className="text-slate-700 dark:text-slate-200 m-0 pt-1 leading-relaxed">
                  {entry.aiGuessComparison.coachingExplanation}
                </p>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Đã mở khóa giải pháp chuẩn bên dưới.</div>
            )}
          </div>
        </div>
      </div>

      {/* 3 AI Solutions + Why Matters */}
      <div className="space-y-2">
        <div className="text-xs font-extrabold uppercase tracking-wide wings-num-ink">
          3 GIẢI PHÁP CẢI THIỆN CHUẨN &amp; LÝ GIẢI NHÂN-QUẢ TỪ SỐ LIỆU THỰC
        </div>
        {renderSolutionsList(solutions)}
      </div>

      {/* Interactive Q&A with Win AG AI */}
      <div className="wings-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase wings-num-ink">
            <MessageSquarePlus className="w-4 h-4 text-amber-500" />
            HỎI THÊM AI WIN AG NẾU BẠN CHƯA HIỂU RÕ ({entry.qaHistory.length}/5 lượt)
          </div>
        </div>

        {entry.qaHistory.length > 0 && (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {entry.qaHistory.map((turn) => (
              <div
                key={turn.id}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 space-y-1 text-xs"
              >
                <div className="font-bold text-slate-800 dark:text-slate-100">Bạn hỏi: {turn.question}</div>
                <div className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  AI ({turn.aiSource === 'WIN_AG' ? 'Win AG' : turn.aiSource}): {turn.answer}
                </div>
              </div>
            ))}
          </div>
        )}

        {entry.qaHistory.length < 5 && (
          <div className="flex gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onPressEnter={handleAskAi}
              placeholder="Ví dụ: Tại sao em cần tăng Happy Call trước khi gọi thêm data mới?"
            />
            <Button type="default" icon={<Send className="w-3.5 h-3.5" />} loading={askingAi} onClick={handleAskAi}>
              Hỏi AI
            </Button>
          </div>
        )}
      </div>

      {/* Commitment Confirmation */}
      <div className="wings-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase wings-num-ink">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            XÁC NHẬN HIỂU RÕ &amp; CAM KẾT HÀNH ĐỘNG
          </div>
          {entry.coachingStatus === 'COMMITTED' && entry.committedAt && (
            <StatusTag status="success" label={`ĐÃ CAM KẾT (${new Date(entry.committedAt).toLocaleString('vi-VN')})`} />
          )}
        </div>

        {entry.coachingStatus === 'COMMITTED' ? (
          <div className="wings-notice-green p-3 text-xs space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Bạn đã xác nhận hiểu rõ và cam kết thực hiện:
            </div>
            <ul className="list-disc pl-5 m-0 space-y-0.5">
              {(entry.committedActions || []).map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-2.5">
            <Checkbox.Group
              value={selectedCommitments}
              onChange={(vals) => setSelectedCommitments(vals as string[])}
              className="flex flex-col gap-1.5"
            >
              {solutions.map((s) => (
                <Checkbox key={s.rank} value={s.title}>
                  <span className="text-xs font-medium">{s.title}</span>
                </Checkbox>
              ))}
            </Checkbox.Group>
            <Input
              value={customCommitment}
              onChange={(e) => setCustomCommitment(e.target.value)}
              placeholder="Thêm cam kết cụ thể khác (tùy chọn)..."
            />
            <div className="flex justify-end">
              <Button
                type="primary"
                icon={<CheckCircle2 className="w-4 h-4" />}
                loading={committing}
                onClick={handleCommit}
              >
                Tôi đã hiểu rõ &amp; Cam kết thực hiện
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
