'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Input, InputNumber, Segmented, Select, message } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Database,
  Lock,
  MessageSquareText,
  Repeat,
  Unlock,
} from 'lucide-react';
import type {
  CustomerCare24hWorkstationContext,
  CustomerCareChannel,
  CustomerCareDepartment,
  CustomerCareFollowUpTrigger,
  CustomerCareIssueCategory,
  CustomerCareIssueSeverity,
  CustomerCareOutcome,
  CustomerCareSentiment,
  SubmitCareWorkstationDto,
} from '@mos-lab/shared';
import { AppIcon, DataSection, StatePanel, StatusTag } from '~/components/ui';
import { apiClient } from '~/lib/api-client';
import {
  CARE_CHANNEL_OPTIONS,
  CARE_OUTCOME_META,
  DEPARTMENT_LABELS,
  FOLLOW_UP_TRIGGER_LABELS,
  ISSUE_CATEGORY_LABELS,
  ISSUE_SEVERITY_META,
  SENTIMENT_META,
} from './care-24h-labels';
import { WorkstationCustomerContext } from './WorkstationCustomerContext';

interface WorkstationTabProps {
  storeId: number | 'ALL';
  onWorkstationMutated: () => void;
}

export function WorkstationTab({ storeId, onWorkstationMutated }: WorkstationTabProps) {
  const [context, setContext] = useState<CustomerCare24hWorkstationContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Care form state (preserved across tab switches)
  const [careChannel, setCareChannel] = useState<CustomerCareChannel>('CALL');
  const [careOutcome, setCareOutcome] = useState<CustomerCareOutcome>('CONNECTED_SATISFIED');
  const [feedbackSentiment, setFeedbackSentiment] = useState<CustomerCareSentiment>('POSITIVE');
  const [satisfactionScore, setSatisfactionScore] = useState<number | null>(null);
  const [feedbackTags, setFeedbackTags] = useState<string[]>([]);
  const [feedbackSummary, setFeedbackSummary] = useState('');
  const [careNote, setCareNote] = useState('');

  // Optional Follow Up sub-section
  const [createFollowUp, setCreateFollowUp] = useState(false);
  const [followUpTriggerReason, setFollowUpTriggerReason] = useState<CustomerCareFollowUpTrigger>('NO_ANSWER');
  const [followUpScheduledAt, setFollowUpScheduledAt] = useState<Dayjs | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');

  // Optional Customer Issue sub-section
  const [createIssue, setCreateIssue] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueCategory, setIssueCategory] = useState<CustomerCareIssueCategory>('LASH_QUALITY');
  const [issueSeverity, setIssueSeverity] = useState<CustomerCareIssueSeverity>('MEDIUM');
  const [issueDepartment, setIssueDepartment] = useState<CustomerCareDepartment>('CSKH');
  const [issueDescription, setIssueDescription] = useState('');

  const resetForm = useCallback(() => {
    setCareChannel('CALL');
    setCareOutcome('CONNECTED_SATISFIED');
    setFeedbackSentiment('POSITIVE');
    setSatisfactionScore(null);
    setFeedbackTags([]);
    setFeedbackSummary('');
    setCareNote('');
    setCreateFollowUp(false);
    setFollowUpTriggerReason('NO_ANSWER');
    setFollowUpScheduledAt(null);
    setFollowUpNote('');
    setCreateIssue(false);
    setIssueTitle('');
    setIssueCategory('LASH_QUALITY');
    setIssueSeverity('MEDIUM');
    setIssueDepartment('CSKH');
    setIssueDescription('');
  }, []);

  const loadCurrent = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.customerCare24h.getCurrentWorkstation(storeId);
      setContext(res);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể tải Care Workstation');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent]);

  const handleClaimNext = async () => {
    setClaiming(true);
    try {
      const res = await apiClient.customerCare24h.claimNextCustomer(storeId);
      setContext(res);
      if (!res.task) {
        message.info('Kho Data Pool hiện đã hết khách hàng đến hạn Care 24h.');
      } else if (res.reusedActiveLock) {
        message.info('Bạn đang khóa xử lý khách hàng này. Hoàn tất hoặc trả lại kho trước khi nhận khách mới.');
      } else {
        resetForm();
        message.success(`Đã nhận & khóa đơn #${res.task.orderId} cho bạn.`);
      }
      onWorkstationMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể nhận khách tiếp theo');
    } finally {
      setClaiming(false);
    }
  };

  const handleRelease = async () => {
    if (!context?.task) return;
    setSubmitting(true);
    try {
      await apiClient.customerCare24h.releaseLock(context.task.id, 'Nhân viên trả lại Data Pool');
      message.success('Đã trả khách hàng về Data Pool chung.');
      resetForm();
      await loadCurrent();
      onWorkstationMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể nhả khóa nhiệm vụ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (claimNextAfter: boolean) => {
    if (!context?.task) return;
    if (createIssue && !issueTitle.trim()) {
      message.warning('Vui lòng nhập tiêu đề Vấn đề khách hàng.');
      return;
    }

    const dto: SubmitCareWorkstationDto = {
      careChannel,
      careOutcome,
      feedbackSentiment,
      satisfactionScore,
      feedbackTags,
      feedbackSummary: feedbackSummary.trim() || null,
      careNote: careNote.trim() || null,
      createFollowUp,
      followUpTriggerReason,
      followUpScheduledAt: followUpScheduledAt ? followUpScheduledAt.toISOString() : null,
      followUpNote: followUpNote.trim() || null,
      createIssue,
      issueTitle: issueTitle.trim() || undefined,
      issueCategory,
      issueSeverity,
      issueDepartment,
      issueDescription: issueDescription.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const res = await apiClient.customerCare24h.submitCareResult(context.task.id, dto);
      const extraInfo = [
        res.followUpId ? 'Đã tạo Follow Up' : '',
        res.issueCode ? `Đã tạo Vấn đề ${res.issueCode}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      message.success(`Đã lưu kết quả chăm sóc đơn #${context.task.orderId}${extraInfo ? ` (${extraInfo})` : ''}`);
      resetForm();
      if (claimNextAfter) {
        const nextRes = await apiClient.customerCare24h.claimNextCustomer(storeId);
        setContext(nextRes);
        if (!nextRes.task) message.info('Đã hoàn tất và hiện chưa còn khách hàng mới trong Data Pool.');
      } else {
        await loadCurrent();
      }
      onWorkstationMutated();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể lưu kết quả chăm sóc');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTag = (tag: string) => {
    setFeedbackTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const task = context?.task;
  const profile = context?.customerProfile;
  const settings = context?.settingsSnapshot;
  const maxRating = settings?.feedback.ratingScaleMax;
  const defaultFuDelay = settings?.dataPool.followUpDefaultDelayHours;

  const copyTemplate = async (body: string) => {
    try {
      await navigator.clipboard.writeText(body);
      message.success('Đã sao chép nội dung chăm sóc gợi ý');
    } catch {
      message.warning('Trình duyệt chưa cấp quyền sao chép tự động');
    }
  };

  return (
    <div className="space-y-4">
      {/* Data Pool & Atomic Lock Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            <AppIcon icon={Database} size="sm" className="text-sky-500" />
            <span>Kho Data Pool sẵn sàng:</span>
            <span className="font-bold tabular-nums text-sky-600 dark:text-sky-400">
              {context?.poolReadyCount ?? 0}
            </span>
          </div>
          {task ? (
            <StatusTag
              status="warning"
              icon={<AppIcon icon={Lock} size="sm" />}
              label={`Đang khóa đơn #${task.orderId} · ${task.lockedByStaffName || 'Bạn'}`}
            />
          ) : (
            <StatusTag status="default" label="Chưa khóa khách hàng nào" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {task && (
            <Button
              icon={<AppIcon icon={Unlock} size="sm" />}
              onClick={() => void handleRelease()}
              disabled={submitting || claiming}
            >
              Trả lại kho
            </Button>
          )}
          <Button
            type="primary"
            icon={<AppIcon icon={ArrowRight} size="sm" />}
            loading={claiming}
            disabled={submitting}
            onClick={() => void handleClaimNext()}
          >
            Next Customer
          </Button>
        </div>
      </div>

      {loading && !context ? (
        <StatePanel kind="loading" title="Đang tải Care Workstation..." />
      ) : !task || !profile ? (
        <StatePanel
          kind="empty"
          title="Sẵn sàng nhận khách hàng từ Data Pool"
          description={
            (context?.poolReadyCount ?? 0) > 0
              ? `Hiện có ${context?.poolReadyCount} khách hàng đã qua 24h kể từ trạng thái Done đang chờ chăm sóc.`
              : 'Chưa có nhiệm vụ mới đến hạn trong Data Pool. Hãy thử quét lại đơn Done 24h hoặc kiểm tra bộ lọc chi nhánh.'
          }
          extra={
            <Button
              type="primary"
              icon={<AppIcon icon={ArrowRight} size="sm" />}
              loading={claiming}
              onClick={() => void handleClaimNext()}
            >
              Nhận khách hàng tiếp theo (Next Customer)
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Column: Inherited Customer Profile, Combo, Orders & Prior History */}
          <div className="lg:col-span-5">
            <WorkstationCustomerContext profile={profile} />
          </div>

          {/* Right Column: Order Context, Suggested Templates & Unified 3-Layer Care Form */}
          <div className="space-y-4 lg:col-span-7">
            <Alert
              type="info"
              showIcon
              message={
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    Đơn vừa hoàn thành <strong className="tabular-nums">#{task.orderId}</strong> ·{' '}
                    <strong>{task.serviceNames || 'Dịch vụ'}</strong>
                  </span>
                  <span className="text-xs tabular-nums">Done lúc {dayjs(task.doneAt).format('DD/MM/YYYY HH:mm')}</span>
                </div>
              }
              description={
                <div className="text-xs">
                  Chi nhánh: <strong>{task.storeName || '—'}</strong> · CV thực hiện:{' '}
                  <strong>{task.technicianName || '—'}</strong> · Đến hạn Care 24h:{' '}
                  <strong className="tabular-nums">{dayjs(task.dueAt).format('DD/MM/YYYY HH:mm')}</strong>
                </div>
              }
            />

            {/* Suggested Care Templates */}
            <DataSection
              title={
                <div className="flex items-center gap-2">
                  <AppIcon icon={MessageSquareText} size="sm" className="text-indigo-500" />
                  <span>Nội dung chăm sóc gợi ý</span>
                </div>
              }
            >
              <div className="space-y-2">
                {context.suggestedTemplates.length > 0 ? (
                  context.suggestedTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{tpl.title}</span>
                        <Button
                          size="small"
                          icon={<AppIcon icon={Copy} size="sm" />}
                          onClick={() => void copyTemplate(tpl.renderedBody)}
                        >
                          Sao chép
                        </Button>
                      </div>
                      <p className="m-0 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {tpl.renderedBody}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Chưa có mẫu nội dung hoạt động trong Settings.
                  </div>
                )}
              </div>
            </DataSection>

            {/* Layer 1 & 2: Care Outcome + Feedback + Optional FollowUp & Issue */}
            <DataSection
              title={
                <div className="flex items-center gap-2">
                  <AppIcon icon={CheckCircle2} size="sm" className="text-emerald-500" />
                  <span>Ghi nhận kết quả Care – Feedback – Chuyển tiếp</span>
                </div>
              }
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Kênh liên hệ (Layer 1: Care)
                    </div>
                    <Select<CustomerCareChannel>
                      className="w-full"
                      value={careChannel}
                      onChange={setCareChannel}
                      options={CARE_CHANNEL_OPTIONS}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Kết quả tiếp xúc
                    </div>
                    <Select<CustomerCareOutcome>
                      className="w-full"
                      value={careOutcome}
                      onChange={(val) => {
                        setCareOutcome(val);
                        if (val === 'CONNECTED_ISSUE') {
                          setFeedbackSentiment('NEGATIVE');
                          setCreateIssue(true);
                        } else if (val === 'NO_ANSWER' || val === 'BUSY_CALLBACK') {
                          setFeedbackSentiment('NONE');
                          setFollowUpTriggerReason(val === 'NO_ANSWER' ? 'NO_ANSWER' : 'BUSY_CALLBACK');
                        }
                      }}
                      options={(Object.keys(CARE_OUTCOME_META) as CustomerCareOutcome[]).map((k) => ({
                        value: k,
                        label: CARE_OUTCOME_META[k].label,
                      }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Cảm nhận phản hồi (Layer 2: Feedback)
                    </div>
                    <Segmented<CustomerCareSentiment>
                      block
                      value={feedbackSentiment}
                      onChange={setFeedbackSentiment}
                      options={(Object.keys(SENTIMENT_META) as CustomerCareSentiment[]).map((k) => ({
                        value: k,
                        label: SENTIMENT_META[k].label,
                      }))}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Điểm hài lòng {maxRating ? `(1 - ${maxRating})` : '(Chưa cấu hình thang điểm)'}
                    </div>
                    <InputNumber
                      className="w-full"
                      min={1}
                      max={maxRating ?? 10}
                      disabled={!maxRating}
                      placeholder={maxRating ? `Nhập điểm 1-${maxRating}` : 'Chưa cấu hình trong Settings'}
                      value={satisfactionScore}
                      onChange={(v) => setSatisfactionScore(typeof v === 'number' ? v : null)}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Nhãn phản hồi nhanh
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...(settings?.feedback.positiveTags || []), ...(settings?.feedback.issueTags || [])].map(
                      (tag) => {
                        const active = feedbackTags.includes(tag);
                        return (
                          <Button
                            key={tag}
                            size="small"
                            type={active ? 'primary' : 'default'}
                            onClick={() => toggleTag(tag)}
                          >
                            {tag}
                          </Button>
                        );
                      }
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Tóm tắt phản hồi
                    </div>
                    <Input
                      placeholder="VD: Mi nhẹ mắt, khách rất hài lòng"
                      value={feedbackSummary}
                      onChange={(e) => setFeedbackSummary(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Ghi chú chi tiết
                    </div>
                    <Input.TextArea
                      rows={2}
                      placeholder="Nhập chi tiết nội dung trao đổi với khách hàng..."
                      value={careNote}
                      onChange={(e) => setCareNote(e.target.value)}
                    />
                  </div>
                </div>

                {/* Follow Up toggle */}
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/40 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                  <Checkbox checked={createFollowUp} onChange={(e) => setCreateFollowUp(e.target.checked)}>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                      <AppIcon icon={Repeat} size="sm" className="text-amber-500" />
                      Tạo nhiệm vụ Follow Up (tách riêng, không tính trùng Care 24h)
                    </span>
                  </Checkbox>
                  {createFollowUp && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                      <Select<CustomerCareFollowUpTrigger>
                        value={followUpTriggerReason}
                        onChange={setFollowUpTriggerReason}
                        options={(Object.keys(FOLLOW_UP_TRIGGER_LABELS) as CustomerCareFollowUpTrigger[]).map((k) => ({
                          value: k,
                          label: FOLLOW_UP_TRIGGER_LABELS[k],
                        }))}
                      />
                      <DatePicker
                        showTime
                        format="DD/MM/YYYY HH:mm"
                        className="w-full"
                        placeholder={
                          defaultFuDelay ? `Mặc định +${defaultFuDelay}h hoặc chọn giờ` : 'Chọn thời điểm hẹn Follow Up'
                        }
                        value={followUpScheduledAt}
                        onChange={setFollowUpScheduledAt}
                      />
                      <Input
                        placeholder="Ghi chú Follow Up..."
                        value={followUpNote}
                        onChange={(e) => setFollowUpNote(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Customer Issue toggle (Layer 3: Resolution) */}
                <div className="rounded-lg border border-rose-200/80 bg-rose-50/40 p-3 dark:border-rose-900/50 dark:bg-rose-950/20">
                  <Checkbox checked={createIssue} onChange={(e) => setCreateIssue(e.target.checked)}>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                      <AppIcon icon={AlertTriangle} size="sm" className="text-rose-500" />
                      Chuyển sang Customer Issues (Layer 3: Tiếp nhận & Xử lý vấn đề)
                    </span>
                  </Checkbox>
                  {createIssue && (
                    <div className="mt-3 space-y-2.5">
                      <Input
                        placeholder="Tiêu đề vấn đề khách hàng (VD: Rụng mi góc ngoài sau 24h)"
                        value={issueTitle}
                        onChange={(e) => setIssueTitle(e.target.value)}
                      />
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                        <Select<CustomerCareIssueCategory>
                          value={issueCategory}
                          onChange={setIssueCategory}
                          options={(Object.keys(ISSUE_CATEGORY_LABELS) as CustomerCareIssueCategory[]).map((k) => ({
                            value: k,
                            label: ISSUE_CATEGORY_LABELS[k],
                          }))}
                        />
                        <Select<CustomerCareIssueSeverity>
                          value={issueSeverity}
                          onChange={setIssueSeverity}
                          options={(Object.keys(ISSUE_SEVERITY_META) as CustomerCareIssueSeverity[]).map((k) => ({
                            value: k,
                            label: ISSUE_SEVERITY_META[k].label,
                          }))}
                        />
                        <Select<CustomerCareDepartment>
                          value={issueDepartment}
                          onChange={setIssueDepartment}
                          options={(Object.keys(DEPARTMENT_LABELS) as CustomerCareDepartment[]).map((k) => ({
                            value: k,
                            label: DEPARTMENT_LABELS[k],
                          }))}
                        />
                      </div>
                      <Input.TextArea
                        rows={2}
                        placeholder="Mô tả chi tiết tình trạng & yêu cầu hỗ trợ..."
                        value={issueDescription}
                        onChange={(e) => setIssueDescription(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <Button loading={submitting} disabled={claiming} onClick={() => void handleSubmit(false)}>
                    Lưu kết quả
                  </Button>
                  <Button
                    type="primary"
                    icon={<AppIcon icon={ArrowRight} size="sm" />}
                    loading={submitting}
                    disabled={claiming}
                    onClick={() => void handleSubmit(true)}
                  >
                    Lưu & Khách tiếp theo
                  </Button>
                </div>
              </div>
            </DataSection>
          </div>
        </div>
      )}
    </div>
  );
}
