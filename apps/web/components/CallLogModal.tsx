'use client';

import React from 'react';
import { Phone } from 'lucide-react';
import { AdaptiveModal, AppIcon } from './ui';
import { CallActiveBanner } from './call-log-modal/CallActiveBanner';
import { CallAiAnalysisPanel } from './call-log-modal/CallAiAnalysisPanel';
import { CallLogForm } from './call-log-modal/CallLogForm';
import { QuickActionsPanel } from './call-log-modal/QuickActionsPanel';
import { QUICK_NOTE_PRESETS } from './call-log-modal/callLogModalConstants';
import type { CallLogModalProps } from './call-log-modal/callLogModalTypes';
import { useCallLogModal } from './call-log-modal/useCallLogModal';

export { QUICK_NOTE_PRESETS };
export type { CallLogModalProps, QuickActionType, QuickNotePreset } from './call-log-modal/callLogModalTypes';

export default function CallLogModal(props: CallLogModalProps) {
  const {
    form,
    isDark,
    visible,
    loading,
    onCancel,
    activeCall,
    customerName,
    callDuration,
    resolvedLog,
    isSimulated,
    canReviewQa,
    callResult,
    outcome,
    audioRef,
    noteInputRef,
    handleSelfAssessmentSubmitted,
    handleQuickAction,
    handleFinish,
    handleApplyQuickNotePreset,
    handleCallResultChange,
    handleOutcomeChange,
    handleApplyAiAnalysisToNote,
    handleSubmitShortcut,
  } = useCallLogModal(props);

  return (
    <AdaptiveModal
      intent="form"
      className="call-log-modal"
      maskClosable={false}
      title={
        <div className={`flex items-center gap-2 text-lg font-bold ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
          <AppIcon icon={Phone} size={18} />
          <span>
            Ghi Nhận Cuộc Gọi: <span className={isDark ? 'text-zinc-100' : 'text-zinc-900'}>{customerName}</span>
          </span>
        </div>
      }
      open={visible}
      onCancel={onCancel}
      footer={null}
      style={{ top: 80 }}
    >
      {activeCall && <CallActiveBanner activeCall={activeCall} callDuration={callDuration} isDark={isDark} />}

      <QuickActionsPanel isDark={isDark} loading={loading} onQuickAction={handleQuickAction} />

      {activeCall && isSimulated && (
        <div
          className={`mb-3 rounded-xl border px-3 py-2 text-xs ${
            isDark ? 'border-sky-500/25 bg-sky-500/10 text-sky-300' : 'border-sky-200 bg-sky-50 text-sky-700'
          }`}
        >
          Gọi ĐT ngoài (Mô phỏng) — Không có ghi âm OmiCall. Chọn kết quả &amp; ghi chú để lưu vào lịch sử cuộc gọi.
        </div>
      )}

      {activeCall && callDuration > 0 && !isSimulated && (
        <CallAiAnalysisPanel
          callDuration={callDuration}
          resolvedLog={resolvedLog}
          isDark={isDark}
          audioRef={audioRef}
          callUuid={activeCall.callUuid || resolvedLog?.callUuid || null}
          phone={activeCall.phone || null}
          canReviewQa={canReviewQa}
          onSelfAssessmentSubmitted={handleSelfAssessmentSubmitted}
        />
      )}

      <CallLogForm
        form={form}
        isDark={isDark}
        loading={loading}
        callResult={callResult}
        outcome={outcome}
        resolvedLog={resolvedLog}
        noteInputRef={noteInputRef}
        onCancel={onCancel}
        onFinish={handleFinish}
        onCallResultChange={handleCallResultChange}
        onOutcomeChange={handleOutcomeChange}
        onApplyQuickNotePreset={handleApplyQuickNotePreset}
        onApplyAiAnalysisToNote={handleApplyAiAnalysisToNote}
        onSubmitShortcut={handleSubmitShortcut}
      />
    </AdaptiveModal>
  );
}
