'use client';

import React, { useMemo, useState } from 'react';
import { Button, Input } from 'antd';
import { Award, BarChart3, CheckCircle2, MessageSquareText, Play, Plus, RotateCcw, Trophy } from 'lucide-react';
import type { AcademySimulationAttemptSummary } from '@mos-lab/shared';
import { AdaptiveDrawer, AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { formatVND } from '~/lib/format-utils';
import { useAcademySimulation } from './AcademySimulationContext';

const SOURCE_LABELS: Record<AcademySimulationAttemptSummary['sourceAction'], string> = {
  GRADUATED: 'Hoàn tất Tốt nghiệp SOP',
  SIM_SAVE_ATTEMPT: 'Lưu phương án thủ công',
  SIM_REVERT_TO_TALENT: 'Lưu trước khi quay lại Tố Chất',
  SIM_REVERT_TO_PENDING_TEACHER: 'Lưu trước khi quay lại Chờ GV nhận',
  SIM_RESET_ENTITY: 'Lưu trước khi Reset về gốc',
};

export function AcaSimulationHistoryDrawer() {
  const {
    isHistoryOpen,
    setIsHistoryOpen,
    activeEntity,
    attempts,
    attemptsLoading,
    isBusy,
    isReadOnlyMentorView,
    simContext,
    executeSimAction,
    loadAttemptsForLead,
  } = useAcademySimulation();

  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  const bestMetrics = useMemo(() => {
    let bestRevenueId = '';
    let maxRevenue = -1;
    let bestPaidId = '';
    for (const a of attempts) {
      if (a.tuitionTotalVnd > maxRevenue) {
        maxRevenue = a.tuitionTotalVnd;
        bestRevenueId = a.attemptId;
      }
      if (!bestPaidId && a.tuitionTotalVnd > 0 && a.tuitionDebtVnd === 0) {
        bestPaidId = a.attemptId;
      }
    }
    return { bestRevenueId, bestPaidId };
  }, [attempts]);

  const canReview = Boolean(simContext?.canInspectOthers);

  return (
    <AdaptiveDrawer
      intent="detail"
      open={isHistoryOpen}
      onClose={() => setIsHistoryOpen(false)}
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <AppIcon icon={BarChart3} className="w-4 h-4 text-amber-500" />
          <span>So sánh Phương án ACA · {activeEntity?.name || 'Hồ sơ Sandbox'}</span>
          <StatusTag status="purple" label={`${attempts.length} PA`} />
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {!isReadOnlyMentorView && activeEntity?.leadId ? (
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="small"
                loading={isBusy}
                icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
                onClick={() => void executeSimAction({ action: 'SIM_SAVE_ATTEMPT' })}
              >
                Lưu PA hiện tại
              </Button>
              <Button
                size="small"
                type="primary"
                loading={isBusy}
                icon={<AppIcon icon={RotateCcw} className="w-3.5 h-3.5" />}
                onClick={() => {
                  setIsHistoryOpen(false);
                  void executeSimAction({ action: 'SIM_REVERT_TO_TALENT' });
                }}
              >
                Thử PA mới (Về Tố Chất)
              </Button>
            </div>
          ) : (
            <span className="text-xs text-slate-500">Chế độ xem bài tập của Quản lý</span>
          )}
          <Button onClick={() => setIsHistoryOpen(false)}>Đóng</Button>
        </div>
      }
    >
      {attemptsLoading ? (
        <StatePanel kind="loading" surface={false} minHeight={200} title="Đang tải các phương án mô phỏng..." />
      ) : !activeEntity?.leadId ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
          Hãy chọn hoặc mở một Lead / Học viên trong Sandbox để lưu và so sánh các phương án tư vấn &amp; tốt nghiệp.
        </div>
      ) : attempts.length === 0 ? (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-5 text-center space-y-3">
          <div className="text-sm font-bold text-amber-700 dark:text-amber-300">Chưa có phương án PA nào được lưu</div>
          <p className="text-xs text-slate-600 dark:text-slate-400 m-0">
            Hoàn tất quy trình Tốt nghiệp SOP ở lần thử đầu tiên (PA #1) hoặc bấm &ldquo;Lưu PA hiện tại&rdquo; để so
            sánh học phí, học bổng, công nợ và thưởng Giáo viên giữa các kịch bản.
          </p>
          {!isReadOnlyMentorView && (
            <Button
              type="primary"
              size="small"
              loading={isBusy}
              icon={<AppIcon icon={Plus} className="w-3.5 h-3.5" />}
              onClick={() => void executeSimAction({ action: 'SIM_SAVE_ATTEMPT' })}
            >
              Chụp &amp; Lưu PA #1 hiện tại
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {attempts.map((a) => {
            const isBestRev = bestMetrics.bestRevenueId === a.attemptId && a.tuitionTotalVnd > 0;
            const isZeroDebt = a.tuitionTotalVnd > 0 && a.tuitionDebtVnd === 0;
            const draftReview = reviewDrafts[a.attemptId] ?? a.mentorReviewNote ?? '';

            return (
              <div
                key={a.attemptId}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  isZeroDebt
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[11px] font-black tabular-nums">
                      PA #{a.attemptNumber}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {SOURCE_LABELS[a.sourceAction]}
                    </span>
                    <StatusTag
                      status="processing"
                      label={
                        a.rolePlayAtSnapshot === 'INSTRUCTOR'
                          ? 'Vai Giáo viên'
                          : a.rolePlayAtSnapshot === 'SALES'
                            ? 'Vai Sales'
                            : 'Vai Tự động'
                      }
                    />
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {isBestRev && (
                      <StatusTag status="warning" icon={<Trophy className="w-3 h-3" />} label="Học phí cao nhất" />
                    )}
                    {isZeroDebt && (
                      <StatusTag status="success" icon={<CheckCircle2 className="w-3 h-3" />} label="Thu đủ 0 nợ" />
                    )}
                  </div>
                </div>

                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    Khóa học: {a.courseNames.length ? a.courseNames.join(', ') : 'Chưa chọn khóa'}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 tabular-nums">
                    Tố Chất: <strong>{a.talentTierTitle || 'Chưa đánh giá'}</strong>
                    {a.strands5Min > 0 ? ` (${a.strands5Min} sợi/5p · Học bổng ${a.scholarshipPercent}%)` : ''}
                    {' · '}
                    Tiến độ:{' '}
                    <strong>
                      {a.lessonsDone}/{a.lessonsTotal} buổi
                    </strong>{' '}
                    ·{' '}
                    <strong>
                      {a.modelsDone}/{a.modelsTotal} mẫu
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-center tabular-nums">
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-950/70">
                    <div className="text-[10px] text-slate-500">Tổng học phí</div>
                    <div className="text-xs font-bold">{formatVND(a.tuitionTotalVnd)}</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-950/70">
                    <div className="text-[10px] text-slate-500">Đã thu</div>
                    <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {formatVND(a.tuitionPaidVnd)}
                    </div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-950/70">
                    <div className="text-[10px] text-slate-500">Còn nợ</div>
                    <div
                      className={`text-xs font-bold ${
                        a.tuitionDebtVnd > 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {formatVND(a.tuitionDebtVnd)}
                    </div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-950/70">
                    <div className="text-[10px] text-slate-500">Thưởng GV (nếu đủ)</div>
                    <div className="text-xs font-bold text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5">
                      <Award className="w-3 h-3" />
                      <span>{formatVND(a.estimatedTeacherBonusVnd)}</span>
                    </div>
                  </div>
                </div>

                {editingNoteId === a.attemptId ? (
                  <div className="flex gap-2">
                    <Input
                      size="small"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Ghi chú kịch bản tư vấn..."
                    />
                    <Button
                      size="small"
                      type="primary"
                      loading={isBusy}
                      onClick={async () => {
                        await executeSimAction({
                          action: 'SIM_UPDATE_ATTEMPT',
                          attemptId: a.attemptId,
                          notes: noteText,
                        });
                        setEditingNoteId(null);
                      }}
                    >
                      Lưu
                    </Button>
                  </div>
                ) : (
                  a.notes && (
                    <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
                      <strong>Ghi chú:</strong> {a.notes}
                    </div>
                  )
                )}

                {a.mentorReviewNote && (
                  <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-sky-900 dark:text-sky-200">
                    <strong>Nhận xét chấm bài ({a.mentorReviewerName || 'Quản lý'}):</strong> {a.mentorReviewNote}
                  </div>
                )}

                {canReview && isReadOnlyMentorView && (
                  <div className="flex gap-2 pt-1">
                    <Input
                      size="small"
                      value={draftReview}
                      onChange={(e) => setReviewDrafts((prev) => ({ ...prev, [a.attemptId]: e.target.value }))}
                      placeholder="Nhập nhận xét chấm bài cho PA này..."
                    />
                    <Button
                      size="small"
                      type="primary"
                      loading={isBusy}
                      icon={<AppIcon icon={MessageSquareText} className="w-3.5 h-3.5" />}
                      onClick={async () => {
                        const ok = await executeSimAction({
                          action: 'SIM_REVIEW_ATTEMPT',
                          leadId: a.leadId,
                          attemptId: a.attemptId,
                          mentorReviewNote: draftReview,
                        });
                        if (ok && activeEntity?.leadId) {
                          await loadAttemptsForLead(activeEntity.leadId);
                        }
                      }}
                    >
                      Chấm bài
                    </Button>
                  </div>
                )}

                {!isReadOnlyMentorView && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      size="small"
                      onClick={() => {
                        setEditingNoteId(a.attemptId);
                        setNoteText(a.notes || '');
                      }}
                    >
                      Sửa ghi chú
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      icon={<AppIcon icon={Play} className="w-3 h-3" />}
                      onClick={() => {
                        setIsHistoryOpen(false);
                        void executeSimAction({ action: 'SIM_APPLY_ATTEMPT', attemptId: a.attemptId });
                      }}
                    >
                      Nạp ngữ cảnh PA
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AdaptiveDrawer>
  );
}
