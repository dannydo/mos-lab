'use client';

import { AdaptiveDrawer } from '~/components/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Spin, theme, message, Row, Col } from 'antd';
import { isAdminOrSuperAdminRole, isOmicallQaReviewerRole, type UserRole } from '@mos-lab/shared';
import { Lock } from 'lucide-react';
import { AppIcon, StatusTag } from '~/components/ui';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../lib/api-client';
import { getViewportSize } from '../hooks/useResponsiveTier';
import { StaffSelfAssessmentCard } from './omicall/StaffSelfAssessmentCard';

// Custom Hook
import useAudioPlayer from './qa-player/useAudioPlayer';

// Sub-components
import QAHeader from './qa-player/components/QAHeader';
import AudioTimeline from './qa-player/components/AudioTimeline';
import TranscriptChat from './qa-player/components/TranscriptChat';
import AISatisfactionPanel from './qa-player/components/AISatisfactionPanel';
import QAEvaluationForm from './qa-player/components/QAEvaluationForm';

interface QAPlayerDrawerProps {
  open: boolean;
  omicallLogId: number | null;
  onClose: () => void;
  onVerifySuccess?: () => void;
}

export const QAPlayerDrawer: React.FC<QAPlayerDrawerProps> = ({ open, omicallLogId, onClose, onVerifySuccess }) => {
  const { themeMode } = useTheme();
  const { token } = theme.useToken();

  const [loading, setLoading] = useState(false);
  const [logDetails, setLogDetails] = useState<SafeAny>(null);
  const detailsRequestIdRef = useRef(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canReviewQa, setCanReviewQa] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('mos_user');
      if (raw) {
        const parsed = JSON.parse(raw) as { id?: number; role?: string };
        const adminFlag = isAdminOrSuperAdminRole(parsed.role as UserRole);
        setIsAdmin(adminFlag);
        setCanReviewQa(isOmicallQaReviewerRole(parsed.role));
        setCurrentUserId(typeof parsed.id === 'number' ? parsed.id : null);
      }
    } catch {
      setIsAdmin(false);
      setCanReviewQa(false);
      setCurrentUserId(null);
    }
  }, []);

  useEffect(
    () => () => {
      detailsRequestIdRef.current += 1;
    },
    []
  );

  // Form states
  const [happyCallStatus, setHappyCallStatus] = useState<string>('NONE');
  const [happyCallReason, setHappyCallReason] = useState<string>('');
  const [qaNotes, setQaNotes] = useState<string>('');
  const [qaScore, setQaScore] = useState<number>(0);
  const [qaTags, setQaTags] = useState<string[]>([]);
  const [qaChecklist, setQaChecklist] = useState<Record<string, boolean>>({});
  const [adminSatisfactionScore, setAdminSatisfactionScore] = useState<number>(0);
  const [adminNote, setAdminNote] = useState<string>('');
  const [managerSatisfactionScore, setManagerSatisfactionScore] = useState<number>(0);
  const [managerNote, setManagerNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Resizable Drawer Width (persists on F5)
  const [drawerWidth, setDrawerWidth] = useState<number>(1100);

  // Audio player hook
  const audioPlayer = useAudioPlayer(logDetails);
  const {
    audioRef,
    isPlaying,
    setIsPlaying,
    currentTime,
    setCurrentTime,
    duration,
    setDuration,
    playbackRate,
    togglePlay,
    skipTime,
    handleTimeUpdate,
    handleLoadedMetadata,
    handleAudioEnded,
    handleSliderChange,
    handleSpeedChange,
    seekTo,
    formatTime,
  } = audioPlayer;

  // Retrieve saved width or set default on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedWidth = localStorage.getItem('qa_drawer_width');
      if (savedWidth) {
        setDrawerWidth(parseInt(savedWidth, 10));
      } else {
        const defaultWidth = Math.min(1100, getViewportSize().width * 0.95);
        setDrawerWidth(defaultWidth);
      }
    }
  }, []);

  // Mouse drag handler to resize the drawer from the left edge
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = drawerWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = startX - moveEvent.clientX; // Drag left -> positive
      const newWidth = Math.max(500, Math.min(getViewportSize().width * 0.98, startWidth + deltaX));
      setDrawerWidth(newWidth);
    };

    const handleMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);

      const currentWidth = startWidth + (startX - upEvent.clientX);
      const finalWidth = Math.max(500, Math.min(getViewportSize().width * 0.98, currentWidth));
      localStorage.setItem('qa_drawer_width', String(finalWidth));
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const fetchLogDetails = useCallback(async () => {
    if (!omicallLogId) return;

    const requestId = ++detailsRequestIdRef.current;
    setLoading(true);
    try {
      const data = (await apiClient.omicall.getPlayDetails(omicallLogId)) as SafeAny;
      if (requestId !== detailsRequestIdRef.current) return;

      setLogDetails(data);
      setHappyCallStatus(data.happyCallStatus || 'NONE');
      setHappyCallReason(data.happyCallReason || '');
      setQaNotes(data.qaNotes || '');
      setQaScore(data.qaScore || 0);
      setQaTags(data.qaTags || []);
      setQaChecklist(data.qaChecklist || {});
      setAdminSatisfactionScore(data.adminSatisfactionScore || 0);
      setAdminNote(data.adminNote || '');
      setManagerSatisfactionScore(data.managerSatisfactionScore || 0);
      setManagerNote(data.managerNote || '');
    } catch (err) {
      if (requestId !== detailsRequestIdRef.current) return;

      console.error('[QAPlayerDrawer] Failed to fetch log details:', err);
      message.error((err as SafeAny).response?.data?.message || 'Không thể tải chi tiết cuộc gọi');
    } finally {
      if (requestId === detailsRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [omicallLogId]);

  useEffect(() => {
    if (open && omicallLogId) {
      void fetchLogDetails();
    } else {
      // Invalidate a pending request before clearing the drawer so a response
      // for the previously selected log cannot repopulate it after close.
      detailsRequestIdRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      handleSpeedChange(1);
      setLogDetails(null);
    }
  }, [audioRef, fetchLogDetails, handleSpeedChange, omicallLogId, open, setCurrentTime, setDuration, setIsPlaying]);

  const handleVerifySubmit = async () => {
    if (!omicallLogId) return;
    setSubmitting(true);
    try {
      const data = (await apiClient.omicall.verifyLog(omicallLogId, {
        happyCallStatus,
        happyCallReason: happyCallReason || null,
        qaNotes: qaNotes || null,
        qaScore: qaScore || null,
        qaTags: qaTags || [],
        qaChecklist: qaChecklist || {},
        ...(isAdmin
          ? {
              adminSatisfactionScore: adminSatisfactionScore || null,
              adminNote: adminNote || null,
            }
          : {
              managerSatisfactionScore: managerSatisfactionScore || null,
              managerNote: managerNote || null,
            }),
      })) as SafeAny;
      message.success('Cập nhật kết quả thẩm định QA thành công!');
      if (onVerifySuccess) {
        onVerifySuccess();
      }
      setLogDetails(data);
      setHappyCallStatus(data.happyCallStatus || 'NONE');
      setHappyCallReason(data.happyCallReason || '');
      setQaNotes(data.qaNotes || '');
      setQaScore(data.qaScore || 0);
      setQaTags(data.qaTags || []);
      setQaChecklist(data.qaChecklist || {});
      setAdminSatisfactionScore(data.adminSatisfactionScore || 0);
      setAdminNote(data.adminNote || '');
      setManagerSatisfactionScore(data.managerSatisfactionScore || 0);
      setManagerNote(data.managerNote || '');
      setAdminSatisfactionScore(data.adminSatisfactionScore || 0);
      setAdminNote(data.adminNote || '');
      setManagerSatisfactionScore(data.managerSatisfactionScore || 0);
      setManagerNote(data.managerNote || '');
    } catch (err) {
      console.error('[QAPlayerDrawer] Failed to verify log:', err);
      message.error((err as SafeAny).response?.data?.message || 'Thẩm định cuộc gọi thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  // Playback updates the drawer frequently. Parse the persisted timestamps
  // only when the selected log changes rather than on every playback render.
  const laughList = useMemo<SafeAny[]>(() => {
    const rawLaughTimestamps = logDetails?.laughTimestamps;
    if (!rawLaughTimestamps) return [];

    try {
      const parsed = typeof rawLaughTimestamps === 'string' ? JSON.parse(rawLaughTimestamps) : rawLaughTimestamps;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [logDetails?.laughTimestamps]);

  const isEvaluationDisabled = !logDetails?.recordingUrl;
  const isLockedForStaff = Boolean(logDetails?.aiLockedUntilSelfRated);
  const canSubmitSelfAssessment =
    canReviewQa ||
    Boolean(logDetails?.canSelfAssess) ||
    Boolean(currentUserId && logDetails?.staffId && logDetails.staffId === currentUserId);

  const handleSelfAssessmentUnlocked = (updatedLog: SafeAny) => {
    setLogDetails((prev: SafeAny) => ({ ...(prev || {}), ...updatedLog, aiLockedUntilSelfRated: false }));
    onVerifySuccess?.();
  };

  return (
    <AdaptiveDrawer
      intent="data"
      title={null} // custom header design inside the drawer content
      width={`min(100vw, ${drawerWidth}px)`}
      onClose={onClose}
      open={open}
      destroyOnHidden
      style={{
        background: themeMode === 'dark' ? '#111827' : '#f9f9f9',
        color: token.colorText,
      }}
      styles={{ body: { padding: '20px', position: 'relative' } }}
    >
      {/* Absolute positioned Drag handle on the left edge */}
      <div
        onMouseDown={handleMouseDown}
        className="absolute top-0 left-0 bottom-0 w-[5px] cursor-col-resize hover:bg-[#D4A84B]/40 active:bg-[#D4A84B] transition-colors duration-150 z-[9999]"
        title="Kéo để thay đổi kích thước"
      />

      {loading ? (
        <div className="flex flex-col justify-center items-center h-64 gap-3">
          <Spin size="large" />
          <span className="text-xs text-slate-400 font-medium">Đang tải chi tiết cuộc gọi...</span>
        </div>
      ) : logDetails ? (
        <div>
          {/* HIDDEN AUDIO ELEMENT */}
          {logDetails.recordingUrl && (
            <audio
              ref={audioRef}
              src={logDetails.recordingUrl}
              onTimeUpdate={handleTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              onEnded={handleAudioEnded}
            />
          )}

          {/* Premium Header */}
          <QAHeader logDetails={logDetails} themeMode={themeMode} token={token} formatTime={formatTime} />

          <Row gutter={24}>
            {/* LEFT COLUMN: PLAYER & TRANSCRIPT & AI INSIGHTS (60%) */}
            <Col xs={24} lg={14}>
              <AudioTimeline
                recordingUrl={logDetails.recordingUrl}
                currentTime={currentTime}
                duration={duration}
                playbackRate={playbackRate}
                isPlaying={isPlaying}
                themeMode={themeMode}
                token={token}
                laughList={laughList}
                formatTime={formatTime}
                handleSliderChange={handleSliderChange}
                handleSpeedChange={handleSpeedChange}
                skipTime={skipTime}
                togglePlay={togglePlay}
                seekTo={seekTo}
                logDetails={logDetails}
              />

              {isLockedForStaff ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] p-3.5 text-xs text-[var(--mos-text-secondary)]">
                    <AppIcon icon={Lock} size={15} className="shrink-0 text-[var(--color-warning)]" />
                    <span>
                      Transcript và đánh giá từ AI đang được ẩn tạm thời. Hãy tự đánh giá mức độ hài lòng của khách hàng
                      bên dưới để mở khóa và nhận AI Coaching.
                    </span>
                  </div>
                  <StaffSelfAssessmentCard
                    logId={logDetails.id}
                    callUuid={logDetails.callUuid}
                    phone={logDetails.destinationNumber || logDetails.sourceNumber}
                    aiLockedUntilSelfRated={logDetails.aiLockedUntilSelfRated}
                    analysisStatus={logDetails.analysisStatus}
                    staffSelfSatisfactionScore={logDetails.staffSelfSatisfactionScore}
                    staffSelfNote={logDetails.staffSelfNote}
                    staffAiCoachingFeedback={logDetails.staffAiCoachingFeedback}
                    customerSatisfactionScore={logDetails.customerSatisfactionScore}
                    canReviewQa={canReviewQa}
                    canSubmitSelfAssessment={canSubmitSelfAssessment}
                    isDark={themeMode === 'dark'}
                    onSubmitted={handleSelfAssessmentUnlocked}
                  />
                </div>
              ) : (
                <>
                  <TranscriptChat
                    logDetails={logDetails}
                    currentTime={currentTime}
                    themeMode={themeMode}
                    token={token}
                    laughList={laughList}
                    seekTo={seekTo}
                  />

                  <AISatisfactionPanel logDetails={logDetails} themeMode={themeMode} token={token} />

                  <div className="mt-4">
                    <StaffSelfAssessmentCard
                      logId={logDetails.id}
                      callUuid={logDetails.callUuid}
                      phone={logDetails.destinationNumber || logDetails.sourceNumber}
                      aiLockedUntilSelfRated={logDetails.aiLockedUntilSelfRated}
                      analysisStatus={logDetails.analysisStatus}
                      staffSelfSatisfactionScore={logDetails.staffSelfSatisfactionScore}
                      staffSelfNote={logDetails.staffSelfNote}
                      staffAiCoachingFeedback={logDetails.staffAiCoachingFeedback}
                      customerSatisfactionScore={logDetails.customerSatisfactionScore}
                      canReviewQa={canReviewQa}
                      isDark={themeMode === 'dark'}
                      onSubmitted={handleSelfAssessmentUnlocked}
                    />
                  </div>
                </>
              )}
            </Col>

            {/* RIGHT COLUMN: QA EVALUATION FORM OR READ-ONLY SUMMARY (40%) */}
            <Col xs={24} lg={10}>
              {canReviewQa ? (
                <QAEvaluationForm
                  happyCallStatus={happyCallStatus}
                  setHappyCallStatus={setHappyCallStatus}
                  happyCallReason={happyCallReason}
                  setHappyCallReason={setHappyCallReason}
                  qaNotes={qaNotes}
                  setQaNotes={setQaNotes}
                  qaScore={qaScore}
                  setQaScore={setQaScore}
                  qaTags={qaTags}
                  setQaTags={setQaTags}
                  qaChecklist={qaChecklist}
                  setQaChecklist={setQaChecklist}
                  submitting={submitting}
                  handleVerifySubmit={handleVerifySubmit}
                  themeMode={themeMode}
                  token={token}
                  disabled={isEvaluationDisabled}
                  isAdmin={isAdmin}
                  adminSatisfactionScore={adminSatisfactionScore}
                  setAdminSatisfactionScore={setAdminSatisfactionScore}
                  adminNote={adminNote}
                  setAdminNote={setAdminNote}
                  adminReviewedByName={logDetails.adminReviewedByName}
                  managerSatisfactionScore={managerSatisfactionScore}
                  setManagerSatisfactionScore={setManagerSatisfactionScore}
                  managerNote={managerNote}
                  setManagerNote={setManagerNote}
                  managerReviewedByName={logDetails.managerReviewedByName}
                  staffSelfSatisfactionScore={logDetails.staffSelfSatisfactionScore}
                  staffSelfNote={logDetails.staffSelfNote}
                  aiSatisfactionScore={logDetails.customerSatisfactionScore}
                />
              ) : (
                <div className="rounded-2xl border border-[var(--mos-surface-border)] bg-[var(--mos-surface-card)] p-4 text-xs space-y-3">
                  <div className="text-sm font-bold text-[var(--mos-text-primary)]">
                    Đánh giá từ Quản lý &amp; Admin
                  </div>
                  <div className="flex flex-wrap gap-1.5 tabular-nums">
                    <StatusTag
                      status={managerSatisfactionScore ? 'purple' : 'default'}
                      label={
                        managerSatisfactionScore
                          ? `Quản lý/QA: ${managerSatisfactionScore}/5 ★`
                          : 'Quản lý/QA: Chưa chấm'
                      }
                    />
                    <StatusTag
                      status={adminSatisfactionScore ? 'orange' : 'default'}
                      label={adminSatisfactionScore ? `Admin: ${adminSatisfactionScore}/5 ★` : 'Admin: Chưa chấm'}
                    />
                  </div>
                  {managerNote && (
                    <div className="rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] p-2.5">
                      <div className="font-semibold text-[var(--mos-text-secondary)]">Ghi chú Quản lý/QA:</div>
                      <div className="mt-1 text-[var(--mos-text-primary)]">{managerNote}</div>
                    </div>
                  )}
                  {adminNote && (
                    <div className="rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] p-2.5">
                      <div className="font-semibold text-[var(--mos-text-secondary)]">Ghi chú Admin:</div>
                      <div className="mt-1 text-[var(--mos-text-primary)]">{adminNote}</div>
                    </div>
                  )}
                  {qaNotes && (
                    <div className="rounded-lg border border-[var(--mos-surface-border)] bg-[var(--mos-surface-muted)] p-2.5">
                      <div className="font-semibold text-[var(--mos-text-secondary)]">Nhận xét thẩm định QA:</div>
                      <div className="mt-1 text-[var(--mos-text-primary)]">{qaNotes}</div>
                    </div>
                  )}
                </div>
              )}
            </Col>
          </Row>
        </div>
      ) : (
        <div className="py-20 text-center">
          <span className="text-slate-400">Không thể tải thông tin chi tiết cuộc gọi.</span>
        </div>
      )}
    </AdaptiveDrawer>
  );
};

export default QAPlayerDrawer;
