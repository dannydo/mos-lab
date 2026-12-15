'use client';

import { useState } from 'react';
import { Button, Checkbox, Input, message } from 'antd';
import type { BkReviewStaffEntryDto } from '@mos-lab/shared';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  Lock,
  MessageSquarePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { apiClient } from '../../../../lib/api-client';
import { StatusTag } from '../../../../components/ui';
import { BkReviewCelebrationOverlay, RankBadgePill, StreakPill, useAnimatedCount } from './BkReviewCelebrationOverlay';
import { BkReviewQuestCard } from './BkReviewQuestCard';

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
  const [showConfetti, setShowConfetti] = useState(false);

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
  const animatedAlignmentScore = useAnimatedCount(entry.aiGuessComparison?.alignmentScore ?? 0, 800);

  const triggerConfetti = () => {
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 2100);
  };

  const handleSubmitGuess = async () => {
    const guessList = [sol1, sol2, sol3].map((s) => s.trim()).filter(Boolean);
    if (guessList.length === 0) {
      message.warning('Vui lòng nhập ít nhất 1 giải pháp hành động cụ thể.');
      return;
    }
    if (combinedLen < 30) {
      message.warning('Nội dung giải pháp và lý do cần ít nhất 30 ký tự để AI Zorin AG phân tích.');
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
      triggerConfetti();
      message.success('🎉 Mở Rương Bí Kíp thành công! Cùng xem kèo với AI Zorin AG nhé!');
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
        'Không thể gửi câu hỏi tới AI Zorin AG';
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
      triggerConfetti();
      message.success('🔥 Đã đóng dấu Cam Kết & cộng Chuỗi Streak!');
    } catch (err: unknown) {
      const errMsg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Không thể lưu cam kết';
      message.error(errMsg);
    } finally {
      setCommitting(false);
    }
  };

  // 1. TREASURE CHEST BLIND LOCKED STATE
  if (isLocked) {
    return (
      <div className="wings-blind-lock-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bk-chest-float">
              <Gift className="w-6 h-6" />
            </div>
            <div>
              <div className="text-sm sm:text-base font-black wings-num-ink">🎁 RƯƠNG BÍ KÍP AI ZORIN AG ĐANG KHÓA</div>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Thử thách Idol: Tự đề xuất 1–3 nước đi chiến lược dựa trên số liệu của bạn để mở rương &amp; so kèo tư
                duy cùng AI Zorin AG!
              </div>
            </div>
          </div>
          <StatusTag status="warning" label="CHỜ MỞ RƯƠNG" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">🎯 Nước đi ưu tiên #1 *</label>
            <Input.TextArea
              rows={2}
              value={sol1}
              onChange={(e) => setSol1(e.target.value)}
              placeholder="Ví dụ: Gọi chốt xác nhận toàn bộ Incoming đến hạn trước 11h..."
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">⚡ Nước đi #2 (tùy chọn)</label>
            <Input.TextArea
              rows={2}
              value={sol2}
              onChange={(e) => setSol2(e.target.value)}
              placeholder="Ví dụ: Nghe lại 5 cuộc Pickup chưa book lịch..."
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">💖 Nước đi #3 (tùy chọn)</label>
            <Input.TextArea
              rows={2}
              value={sol3}
              onChange={(e) => setSol3(e.target.value)}
              placeholder="Ví dụ: Giữ năng lượng vui vẻ để kéo Happy Call..."
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">
            💡 Vì sao bạn chọn chiến lược này? (Gắn với con số thực tế của bạn) *
          </label>
          <Input.TextArea
            rows={2}
            value={reasoning}
            onChange={(e) => setReasoning(e.target.value)}
            placeholder="Ví dụ: Hiện tỷ lệ Booking/100 Pickup đang thấp hơn chuẩn, còn Incoming cao nên cần bảo vệ..."
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            Độ dài hiện tại: {combinedLen}/30 ký tự tối thiểu
          </span>
          <Button
            type="primary"
            icon={<Unlock className="w-4 h-4" />}
            loading={submittingGuess}
            onClick={handleSubmitGuess}
          >
            Mở Rương Bí Kíp &amp; So Kèo AI
          </Button>
        </div>
      </div>
    );
  }

  // 2. ADMIN VIEWING STAFF WHO HAS NOT GUESSED YET
  if (isAdmin && !hasStaffGuessed) {
    return (
      <div className="bk-glam-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-pink-700 dark:text-pink-300">
            <Lock className="w-4 h-4" />
            <span>
              Rương Bí Kíp đang khóa ở màn hình của {entry.staffName} để bạn ấy tự đoán chiến lược trước khi mở Quest.
            </span>
          </div>
          <Button
            size="small"
            icon={adminPreviewUnlocked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            onClick={() => setAdminPreviewUnlocked((prev) => !prev)}
          >
            {adminPreviewUnlocked ? 'Ẩn Quest AI' : 'Xem trước Quest AI (Admin)'}
          </Button>
        </div>
        {adminPreviewUnlocked && (
          <div className="space-y-3">
            {solutions.map((item) => (
              <BkReviewQuestCard key={item.rank} item={item} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // 3. UNLOCKED / GAMIFIED COACHING STATE
  const sourceLabel =
    entry.aiGuessComparison?.aiSource === 'WIN_AG' || entry.aiSource === 'WIN_AG'
      ? 'AI Zorin AG'
      : entry.aiGuessComparison?.aiSource === 'GEMINI_FALLBACK' || entry.aiSource === 'GEMINI_FALLBACK'
        ? 'Dự phòng Gemini'
        : 'Phân tích hệ thống';

  return (
    <div className="space-y-4">
      <BkReviewCelebrationOverlay active={showConfetti} />

      {/* Staff Guess vs AI Zorin AG Coach Scoreboard */}
      <div className="bk-glam-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-pink-500" />
            <span className="text-sm font-black wings-num-ink">
              🏆 BẢNG SO KÈO TƯ DUY CÙNG {sourceLabel.toUpperCase()}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag status="processing" label={sourceLabel} />
            {entry.rankBadge && <RankBadgePill rank={entry.rankBadge} />}
            {entry.aiGuessComparison && (
              <span className="bk-hero-badge px-3 py-1 rounded-full text-xs font-black tabular-nums">
                ĐỘ KHỚP: {animatedAlignmentScore}/100
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-pink-200/70 dark:border-pink-800/40 p-3.5 space-y-1.5">
            <div className="wings-card-label">🎯 NƯỚC ĐI BẠN ĐÃ CHỌN</div>
            <ul className="list-disc pl-4 m-0 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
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

          <div className="rounded-xl border border-amber-300/60 dark:border-amber-600/40 bg-amber-50/50 dark:bg-amber-950/25 p-3.5 space-y-1.5">
            <div className="wings-card-label">✨ COACH AI ZORIN AG NHẬN XÉT</div>
            {entry.coachingStatus === 'COMPARING' && !entry.aiGuessComparison ? (
              <div className="text-xs font-bold text-pink-600 dark:text-pink-300 animate-pulse flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Zorin AG đang chấm điểm &amp; đối chiếu nước đi của bạn...</span>
              </div>
            ) : entry.aiGuessComparison ? (
              <div className="space-y-1.5 text-xs">
                <div className="font-black wings-num-gold text-sm">{entry.aiGuessComparison.verdictLabel}</div>
                {entry.aiGuessComparison.matchedPoints.map((pt, idx) => (
                  <div key={idx} className="wings-num-green font-semibold">
                    ✓ {pt}
                  </div>
                ))}
                {entry.aiGuessComparison.blindSpots.map((bs, idx) => (
                  <div key={idx} className="wings-num-red font-semibold">
                    ! Điểm cần bổ sung: {bs}
                  </div>
                ))}
                <p className="text-slate-700 dark:text-slate-200 m-0 pt-1 leading-relaxed">
                  {entry.aiGuessComparison.coachingExplanation}
                </p>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Đã mở khóa bộ Quest chuẩn bên dưới.</div>
            )}
          </div>
        </div>
      </div>

      {/* 3 Glossy Quest Cards */}
      <div className="space-y-2.5">
        <div className="text-xs font-black uppercase tracking-wide wings-num-ink">
          🎁 3 QUEST HÀNH ĐỘNG &amp; LÝ GIẢI NHÂN-QUẢ TỪ SỐ LIỆU THỰC
        </div>
        <div className="space-y-3">
          {solutions.map((item) => (
            <BkReviewQuestCard key={item.rank} item={item} />
          ))}
        </div>
      </div>

      {/* Interactive Q&A with Zorin AG AI */}
      <div className="bk-glam-card p-4 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-black uppercase wings-num-ink">
          <MessageSquarePlus className="w-4 h-4 text-pink-500" />
          <span>💬 HỎI THÊM COACH AI ZORIN AG ({entry.qaHistory.length}/5 lượt)</span>
        </div>

        {entry.qaHistory.length > 0 && (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {entry.qaHistory.map((turn) => (
              <div
                key={turn.id}
                className="rounded-xl border border-pink-200/70 dark:border-pink-800/40 p-2.5 space-y-1 text-xs"
              >
                <div className="font-bold text-slate-800 dark:text-slate-100">Bạn hỏi: {turn.question}</div>
                <div className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  Coach ({turn.aiSource === 'WIN_AG' ? 'Zorin AG' : turn.aiSource}): {turn.answer}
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
              placeholder="Ví dụ: Tại sao em nên ưu tiên nâng Happy Call trước khi gọi thêm data mới?"
            />
            <Button type="default" icon={<Send className="w-3.5 h-3.5" />} loading={askingAi} onClick={handleAskAi}>
              Hỏi AI
            </Button>
          </div>
        )}
      </div>

      {/* Commitment Seal & Streak */}
      <div className="bk-glam-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase wings-num-ink">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>🔥 XÁC NHẬN HIỂU RÕ &amp; ĐÓNG DẤU CAM KẾT</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StreakPill streak={entry.commitmentStreak} />
            {entry.coachingStatus === 'COMMITTED' && entry.committedAt && (
              <span className="bk-stamp-pop inline-flex">
                <StatusTag
                  status="success"
                  label={`ĐÃ ĐÓNG DẤU CAM KẾT (${new Date(entry.committedAt).toLocaleString('vi-VN')})`}
                />
              </span>
            )}
          </div>
        </div>

        {entry.coachingStatus === 'COMMITTED' ? (
          <div className="wings-notice-green p-3.5 text-xs space-y-1 bk-stamp-pop">
            <div className="font-black flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Tuyệt vời! Bạn đã hiểu rõ &amp; cam kết hoàn thành các Quest sau:
            </div>
            <ul className="list-disc pl-5 m-0 space-y-0.5 font-medium">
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
                  <span className="text-xs font-semibold">{s.title}</span>
                </Checkbox>
              ))}
            </Checkbox.Group>
            <Input
              value={customCommitment}
              onChange={(e) => setCustomCommitment(e.target.value)}
              placeholder="Thêm cam kết cá nhân khác (tùy chọn)..."
            />
            <div className="flex justify-end">
              <Button
                type="primary"
                icon={<CheckCircle2 className="w-4 h-4" />}
                loading={committing}
                onClick={handleCommit}
              >
                Tôi đã hiểu rõ &amp; Đóng dấu Cam Kết!
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
