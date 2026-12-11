'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Popconfirm, Select, message } from 'antd';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Globe2,
  Lock,
  MessageSquareCheck,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Unlock,
  UserPlus,
  XCircle,
} from 'lucide-react';
import type {
  SocialDraftAngle,
  SocialIntentTier,
  SocialPlatform,
  SocialQuestionDto,
  SocialQuestionStatus,
} from '@mos-lab/shared';
import { AppIcon, SectionCard, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  formatCountdownLabel,
  formatRelativeTime,
  INTENT_TIER_META,
  PLATFORM_META,
  QUESTION_STATUS_META,
} from './social-radar-helpers';
import { PromoteLeadModal } from './PromoteLeadModal';

interface SocialWorkbenchTabProps {
  questions: SocialQuestionDto[];
  loading: boolean;
  currentStaffId: number | null;
  platformFilter: SocialPlatform | 'ALL';
  tierFilter: SocialIntentTier | 'ALL';
  statusFilter: SocialQuestionStatus | 'OPEN' | 'MINE' | 'ALL';
  search: string;
  onPlatformFilterChange: (val: SocialPlatform | 'ALL') => void;
  onTierFilterChange: (val: SocialIntentTier | 'ALL') => void;
  onStatusFilterChange: (val: SocialQuestionStatus | 'OPEN' | 'MINE' | 'ALL') => void;
  onSearchChange: (val: string) => void;
  onRefresh: () => Promise<void>;
  onQuestionUpdated: (q: SocialQuestionDto) => void;
}

export function SocialWorkbenchTab({
  questions,
  loading,
  currentStaffId,
  platformFilter,
  tierFilter,
  statusFilter,
  search,
  onPlatformFilterChange,
  onTierFilterChange,
  onStatusFilterChange,
  onSearchChange,
  onRefresh,
  onQuestionUpdated,
}: SocialWorkbenchTabProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedAngle, setSelectedAngle] = useState<SocialDraftAngle>('EXPERT');
  const [draftText, setDraftText] = useState('');
  const [replyUrl, setReplyUrl] = useState('');
  const [accountLabel, setAccountLabel] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const activeQuestion = useMemo(
    () => questions.find((q) => q.id === selectedId) || questions[0] || null,
    [questions, selectedId]
  );

  useEffect(() => {
    if (!activeQuestion) return;
    setSelectedId(activeQuestion.id);
    const matchingDraft = activeQuestion.aiDrafts.find((d) => d.angle === selectedAngle) || activeQuestion.aiDrafts[0];
    setDraftText(matchingDraft?.content || '');
    setReplyUrl('');
  }, [activeQuestion?.id]);

  const handleSelectAngle = (angle: SocialDraftAngle) => {
    setSelectedAngle(angle);
    const draft = activeQuestion?.aiDrafts.find((d) => d.angle === angle);
    if (draft) setDraftText(draft.content);
  };

  const isLockedByOther = Boolean(
    activeQuestion?.status === 'CLAIMED' &&
    activeQuestion.claimedByStaff &&
    activeQuestion.claimedByStaff.id !== currentStaffId
  );

  const isLockedByMe = Boolean(
    activeQuestion?.status === 'CLAIMED' && activeQuestion.claimedByStaff?.id === currentStaffId
  );

  const handleClaim = async (q: SocialQuestionDto) => {
    setBusyAction('claim');
    try {
      const updated = await apiClient.academySocial.claimQuestion(q.id);
      onQuestionUpdated(updated);
      setSelectedId(updated.id);
      message.success('Đã khóa bài trong 15 phút cho bạn xử lý.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Không thể nhận khóa bài này.';
      message.error(msg);
      await onRefresh();
    } finally {
      setBusyAction(null);
    }
  };

  const handleClaimNextBest = async () => {
    const candidate = questions.find(
      (q) =>
        (q.status === 'NEW' || (q.status === 'ASSIGNED' && q.assignedStaff?.id === currentStaffId)) &&
        q.claimedByStaff === null
    );
    if (!candidate) {
      message.info('Hiện không còn bài trống nào trong hàng chờ để nhận.');
      return;
    }
    await handleClaim(candidate);
  };

  const handleRelease = async (q: SocialQuestionDto) => {
    setBusyAction('release');
    try {
      const updated = await apiClient.academySocial.releaseQuestion(q.id);
      onQuestionUpdated(updated);
      message.info('Đã trả bài về hàng chờ chung.');
    } catch {
      message.error('Không thể nhả khóa.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerate = async (q: SocialQuestionDto) => {
    setBusyAction('regen');
    try {
      const updated = await apiClient.academySocial.regenerateDrafts(q.id);
      onQuestionUpdated(updated);
      const nextDraft = updated.aiDrafts.find((d) => d.angle === selectedAngle) || updated.aiDrafts[0];
      if (nextDraft) setDraftText(nextDraft.content);
      message.success('Đã soạn lại 3 góc độ trả lời từ kho kiến thức mới nhất.');
    } catch {
      message.error('Không thể tạo lại bản nháp AI.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyAndOpen = async (q: SocialQuestionDto) => {
    if (!draftText.trim()) {
      message.warning('Nội dung trả lời đang trống.');
      return;
    }
    try {
      await navigator.clipboard.writeText(draftText.trim());
      message.success('Đã sao chép câu trả lời vào bộ nhớ tạm và mở bài gốc!');
    } catch {
      message.info('Đã mở bài gốc (bạn copy thủ công ô văn bản nhé).');
    }
    if (q.status === 'NEW' || q.status === 'ASSIGNED') {
      try {
        const claimed = await apiClient.academySocial.claimQuestion(q.id);
        onQuestionUpdated(claimed);
      } catch {
        // Non-blocking auto-claim
      }
    }
    window.open(q.postUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSubmitReply = async (q: SocialQuestionDto) => {
    if (!draftText.trim()) {
      message.warning('Vui lòng nhập nội dung đã trả lời.');
      return;
    }
    setBusyAction('reply');
    try {
      const updated = await apiClient.academySocial.submitReply(q.id, {
        selectedAngle,
        replyContent: draftText.trim(),
        replyUrl: replyUrl.trim() || null,
        accountLabel: accountLabel.trim() || null,
      });
      onQuestionUpdated(updated);
      message.success('Đã ghi nhận trả lời thành công!');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        'Không thể lưu kết quả trả lời.';
      message.error(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMarkEngaged = async (q: SocialQuestionDto, status: 'AUTHOR_REPLIED' | 'DM_STARTED') => {
    setBusyAction('engage');
    try {
      const updated = await apiClient.academySocial.updateEngagement(q.id, { engagementStatus: status });
      onQuestionUpdated(updated);
      message.success(
        status === 'DM_STARTED' ? 'Đã đánh dấu khách đã nhắn tin riêng!' : 'Đã đánh dấu người hỏi tương tác lại!'
      );
    } catch {
      message.error('Không thể cập nhật trạng thái tương tác.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDismiss = async (q: SocialQuestionDto) => {
    setBusyAction('dismiss');
    try {
      const updated = await apiClient.academySocial.dismissQuestion(q.id);
      onQuestionUpdated(updated);
      message.info('Đã bỏ qua bài viết này.');
    } catch {
      message.error('Không thể bỏ qua bài viết.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard className="p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={platformFilter}
              onChange={onPlatformFilterChange}
              className="w-40"
              options={[
                { value: 'ALL', label: 'Tất cả nền tảng' },
                { value: 'FACEBOOK', label: 'Facebook Groups' },
                { value: 'TIKTOK', label: 'TikTok' },
                { value: 'THREADS', label: 'Threads' },
                { value: 'YOUTUBE', label: 'YouTube' },
                { value: 'WEBSITE', label: 'Website / Forum' },
                { value: 'BLOG', label: 'Blog / News' },
              ]}
            />
            <Select
              value={tierFilter}
              onChange={onTierFilterChange}
              className="w-40"
              options={[
                { value: 'ALL', label: 'Tất cả mức độ' },
                { value: 'HOT', label: 'HOT · Học nghề' },
                { value: 'WARM', label: 'WARM · Kỹ thuật' },
                { value: 'COLD', label: 'COLD · Thảo luận' },
              ]}
            />
            <Select
              value={statusFilter}
              onChange={onStatusFilterChange}
              className="w-44"
              options={[
                { value: 'OPEN', label: 'Hàng chờ chưa xử lý' },
                { value: 'MINE', label: 'Việc của tôi' },
                { value: 'REPLIED', label: 'Đã trả lời' },
                { value: 'ENGAGED', label: 'Khách đã rep / Inbox' },
                { value: 'PROMOTED', label: 'Đã chuyển Lead' },
                { value: 'ALL', label: 'Tất cả trạng thái' },
              ]}
            />
            <Input.Search
              allowClear
              placeholder="Tìm nội dung, tác giả..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              onSearch={() => void onRefresh()}
              className="w-56"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="primary"
              icon={<AppIcon icon={Flame} size={14} />}
              onClick={() => void handleClaimNextBest()}
              loading={busyAction === 'claim'}
            >
              Nhận bài ưu tiên tiếp theo
            </Button>
            <Button icon={<AppIcon icon={RefreshCw} size={14} />} onClick={() => void onRefresh()} loading={loading}>
              Làm mới
            </Button>
          </div>
        </div>
      </SectionCard>

      {loading && questions.length === 0 ? (
        <StatePanel kind="loading" title="Đang tải hàng chờ Social Radar..." />
      ) : questions.length === 0 ? (
        <StatePanel
          kind="empty"
          title="Chưa có câu hỏi nào khớp bộ lọc"
          description="Khi crawler trên Win AG đẩy dữ liệu về (hoặc bấm Tạo dữ liệu mẫu), câu hỏi sẽ hiện tức thì tại đây."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Column: Real-Time Priority Queue */}
          <div className="space-y-2.5 lg:col-span-5 max-h-[760px] overflow-y-auto pr-1">
            {questions.map((q) => {
              const isSelected = activeQuestion?.id === q.id;
              const pMeta = PLATFORM_META[q.platform];
              const tierMeta = INTENT_TIER_META[q.intentTier];
              const statusMeta = QUESTION_STATUS_META[q.status];
              const lockTimer = formatCountdownLabel(q.claimExpiresAt, nowMs);
              const slaTimer = formatCountdownLabel(q.slaDueAt, nowMs);
              const lockedOther = q.status === 'CLAIMED' && q.claimedByStaff && q.claimedByStaff.id !== currentStaffId;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedId(q.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 shadow-sm'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700'
                  } ${lockedOther ? 'opacity-70' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusTag status={pMeta.tone} label={pMeta.label} />
                      <StatusTag
                        status={tierMeta.tone}
                        label={<span className="tabular-nums">{`${q.intentTier} ${q.intentScore}đ`}</span>}
                      />
                      {q.marketSegment === 'OVERSEAS_VIET' && (
                        <StatusTag status="purple" icon={<AppIcon icon={Globe2} size={11} />} label="Việt kiều" />
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatRelativeTime(q.publishedAt || q.createdAt)}
                    </span>
                  </div>

                  {q.threadTitle && (
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 line-clamp-1 mb-1">
                      {q.threadTitle}
                    </div>
                  )}
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 m-0 mb-2">{q.content}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <StatusTag status={statusMeta.tone} label={statusMeta.label} />
                      {q.claimedByStaff && (
                        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium">
                          <AppIcon icon={Lock} size={11} />
                          {q.claimedByStaff.id === currentStaffId ? 'Bạn đang giữ' : q.claimedByStaff.displayName}
                          {lockTimer.text && <span className="tabular-nums">({lockTimer.text})</span>}
                        </span>
                      )}
                      {!q.claimedByStaff && q.assignedStaff && q.status === 'ASSIGNED' && (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                          <AppIcon icon={Clock} size={11} />
                          {q.assignedStaff.id === currentStaffId ? 'Giao cho bạn' : q.assignedStaff.displayName}
                          {slaTimer.text && <span className="tabular-nums">SLA {slaTimer.text}</span>}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400 truncate max-w-[140px]">
                      {q.authorName || q.authorHandle || 'Ẩn danh'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Detail & 3-Angle AI Reply Workbench */}
          <div className="lg:col-span-7">
            {activeQuestion ? (
              <SectionCard className="p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusTag
                        status={PLATFORM_META[activeQuestion.platform].tone}
                        label={PLATFORM_META[activeQuestion.platform].label}
                      />
                      <StatusTag
                        status={INTENT_TIER_META[activeQuestion.intentTier].tone}
                        label={
                          <span className="tabular-nums">
                            {activeQuestion.intentTier} · {activeQuestion.intentScore}/100
                          </span>
                        }
                      />
                      <StatusTag
                        status={QUESTION_STATUS_META[activeQuestion.status].tone}
                        label={QUESTION_STATUS_META[activeQuestion.status].label}
                      />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 m-0 pt-1">
                      {activeQuestion.threadTitle ||
                        `Câu hỏi từ ${activeQuestion.authorName || activeQuestion.platform}`}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Tác giả: <span className="font-medium">{activeQuestion.authorName || 'Chưa rõ'}</span>
                      {activeQuestion.authorHandle ? ` (${activeQuestion.authorHandle})` : ''} · Nguồn:{' '}
                      {activeQuestion.sourceName || activeQuestion.platform}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isLockedByMe ? (
                      <Button
                        size="small"
                        icon={<AppIcon icon={Unlock} size={13} />}
                        onClick={() => void handleRelease(activeQuestion)}
                        loading={busyAction === 'release'}
                      >
                        Nhả khóa
                      </Button>
                    ) : (
                      ['NEW', 'ASSIGNED', 'CLAIMED'].includes(activeQuestion.status) && (
                        <Button
                          size="small"
                          type="primary"
                          ghost
                          disabled={isLockedByOther}
                          icon={<AppIcon icon={Lock} size={13} />}
                          onClick={() => void handleClaim(activeQuestion)}
                          loading={busyAction === 'claim'}
                        >
                          {isLockedByOther
                            ? `Đang khóa bởi ${activeQuestion.claimedByStaff?.displayName}`
                            : 'Nhận xử lý (15p)'}
                        </Button>
                      )
                    )}
                    <Popconfirm
                      title="Bỏ qua câu hỏi này?"
                      onConfirm={() => void handleDismiss(activeQuestion)}
                      okText="Bỏ qua"
                      cancelText="Hủy"
                    >
                      <Button size="small" danger ghost icon={<AppIcon icon={XCircle} size={13} />}>
                        Bỏ qua
                      </Button>
                    </Popconfirm>
                  </div>
                </div>

                {/* Original Post */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2">
                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap m-0">
                    {activeQuestion.content}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      <AppIcon icon={Sparkles} size={12} className="inline mr-1 text-amber-500" />
                      {activeQuestion.aiSummary || activeQuestion.intentReason}
                    </span>
                    <a
                      href={activeQuestion.postUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline"
                    >
                      Mở bài gốc <AppIcon icon={ExternalLink} size={12} />
                    </a>
                  </div>
                </div>

                {/* 3 AI Draft Angles */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['EXPERT', 'SEEDING', 'SOFT_DM'] as SocialDraftAngle[]).map((angle) => {
                        const draft = activeQuestion.aiDrafts.find((d) => d.angle === angle);
                        const label =
                          draft?.label ||
                          (angle === 'EXPERT'
                            ? 'Chuyên gia chia sẻ'
                            : angle === 'SEEDING'
                              ? 'Seeding đồng cảm'
                              : 'Mở lời kéo Inbox');
                        return (
                          <Button
                            key={angle}
                            size="small"
                            type={selectedAngle === angle ? 'primary' : 'default'}
                            onClick={() => handleSelectAngle(angle)}
                          >
                            {label}
                          </Button>
                        );
                      })}
                    </div>
                    <Button
                      size="small"
                      icon={<AppIcon icon={RefreshCw} size={12} />}
                      onClick={() => void handleRegenerate(activeQuestion)}
                      loading={busyAction === 'regen'}
                    >
                      AI soạn lại
                    </Button>
                  </div>

                  {activeQuestion.aiDrafts.find((d) => d.angle === selectedAngle)?.safetyNote && (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-md px-2.5 py-1.5">
                      <AppIcon icon={ShieldAlert} size={13} />
                      <span>{activeQuestion.aiDrafts.find((d) => d.angle === selectedAngle)?.safetyNote}</span>
                    </div>
                  )}

                  <Input.TextArea
                    rows={5}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    disabled={isLockedByOther}
                    placeholder="Nội dung câu trả lời gợi ý..."
                  />

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      value={accountLabel}
                      onChange={(e) => setAccountLabel(e.target.value)}
                      placeholder="Nick đã dùng đăng (VD: Nick Thảo Mi)"
                      disabled={isLockedByOther}
                    />
                    <Input
                      value={replyUrl}
                      onChange={(e) => setReplyUrl(e.target.value)}
                      placeholder="Link comment vừa đăng (không bắt buộc)"
                      disabled={isLockedByOther}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="primary"
                      icon={<AppIcon icon={Copy} size={14} />}
                      onClick={() => void handleCopyAndOpen(activeQuestion)}
                      disabled={isLockedByOther}
                    >
                      Copy & Mở đúng bài gốc
                    </Button>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        icon={<AppIcon icon={CheckCircle2} size={14} />}
                        onClick={() => void handleSubmitReply(activeQuestion)}
                        loading={busyAction === 'reply'}
                        disabled={isLockedByOther}
                      >
                        Xác nhận đã trả lời
                      </Button>

                      {['REPLIED', 'ENGAGED'].includes(activeQuestion.status) && (
                        <Button
                          icon={<AppIcon icon={MessageSquareCheck} size={14} />}
                          onClick={() => void handleMarkEngaged(activeQuestion, 'DM_STARTED')}
                          loading={busyAction === 'engage'}
                        >
                          Khách đã rep / Inbox
                        </Button>
                      )}

                      {activeQuestion.promotedLead ? (
                        <Link href="/dashboard/academy-leads/lead-manager">
                          <Button type="dashed" icon={<AppIcon icon={UserPlus} size={14} />}>
                            Đã thành Lead #{activeQuestion.promotedLead.id} ({activeQuestion.promotedLead.status})
                          </Button>
                        </Link>
                      ) : (
                        <Button
                          type="primary"
                          ghost
                          icon={<AppIcon icon={UserPlus} size={14} />}
                          onClick={() => setPromoteOpen(true)}
                          disabled={isLockedByOther}
                        >
                          Chuyển thành Academy Lead
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Reply Logs */}
                {activeQuestion.replyLogs.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Lịch sử trả lời ({activeQuestion.replyLogs.length})
                    </div>
                    {activeQuestion.replyLogs.map((log) => (
                      <div
                        key={log.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {log.staffName} · {log.selectedAngle}
                            {log.accountLabel ? ` (${log.accountLabel})` : ''}
                          </span>
                          <span className="text-slate-400 tabular-nums">{formatRelativeTime(log.createdAt)}</span>
                        </div>
                        <p className="m-0 text-slate-600 dark:text-slate-300">{log.replyContent}</p>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            ) : null}
          </div>
        </div>
      )}

      <PromoteLeadModal
        question={activeQuestion}
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        onPromoted={onQuestionUpdated}
      />
    </div>
  );
}
