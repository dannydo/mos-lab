import type {
  BkReviewAdminReviewStatus,
  BkReviewAiAnalysis,
  BkReviewAiSolutionItem,
  BkReviewAiStatus,
  BkReviewCoachingStatus,
  BkReviewGuessComparison,
  BkReviewPrevCommitmentCheck,
  BkReviewQaTurn,
  BkReviewStaffEntryDto,
  BkReviewStaffMetrics,
  BkReviewViewerRoleTier,
  BkStaffTag,
} from '@mos-lab/shared';

export interface RawStaffEntryRecord {
  id: number;
  snapshotId: number;
  crmStaffId: number;
  legacyStaffId: number;
  staffName: string;
  avatarUrl: string | null;
  staffTag: string;
  metricsJson: unknown;
  aiAnalysisJson: unknown;
  aiStatus: string;
  aiSource: string | null;
  coachingStatus: string;
  openedAt: Date | null;
  staffGuessSolutionsJson: unknown;
  staffGuessReasoning: string | null;
  staffGuessSubmittedAt: Date | null;
  aiGuessComparisonJson: unknown;
  qaHistoryJson: unknown;
  committedActionsJson: unknown;
  committedAt: Date | null;
  lastRemindedAt: Date | null;
  adminNote?: string | null;
  adminReviewStatus?: string;
  adminFeedback?: string | null;
  adminCheerSticker?: string | null;
  adminReviewedAt?: Date | null;
  adminReviewedByName?: string | null;
  prevCommitmentReviewJson?: unknown;
  autoNudgedAt?: Date | null;
}

export interface ViewerRedactionContext {
  isAdmin: boolean;
  roleTier?: BkReviewViewerRoleTier;
  crmStaffId: number;
  legacyStaffId?: number | null;
}

export function validateStaffGuessPayload(
  solutions: unknown,
  reasoning: unknown
): { ok: true; solutions: string[]; reasoning: string } | { ok: false; error: string } {
  if (!Array.isArray(solutions)) {
    return { ok: false, error: 'Vui lòng nhập ít nhất 1 giải pháp hành động cụ thể.' };
  }

  const cleanedSolutions = solutions
    .map((s) => String(s || '').trim())
    .filter((s) => s.length > 0)
    .slice(0, 3);

  if (cleanedSolutions.length === 0) {
    return { ok: false, error: 'Bạn cần đề xuất ít nhất 1 giải pháp trước khi mở khóa đáp án AI.' };
  }

  const cleanReasoning = String(reasoning || '').trim();
  const combinedText = `${cleanedSolutions.join(' ')} ${cleanReasoning}`.trim();

  if (combinedText.length < 30) {
    return {
      ok: false,
      error: 'Giải pháp và lý do quá ngắn (tối thiểu 30 ký tự). Hãy viết rõ việc bạn sẽ làm và vì sao.',
    };
  }

  const uniqueChars = new Set(combinedText.replace(/\s+/g, '').toLowerCase().split(''));
  if (uniqueChars.size < 6) {
    return {
      ok: false,
      error: 'Nội dung không hợp lệ (lặp ký tự). Vui lòng nhập giải pháp thực tế dựa trên số liệu của bạn.',
    };
  }

  const trivialPattern = /^(ok|oke|okay|yes|no|abc|test|123|khong biet|không biết|duoc|được)+$/i;
  if (cleanedSolutions.some((s) => trivialPattern.test(s))) {
    return {
      ok: false,
      error: 'Vui lòng nhập giải pháp hành động cụ thể thay vì từ ngữ chung chung.',
    };
  }

  return { ok: true, solutions: cleanedSolutions, reasoning: cleanReasoning };
}

export function redactStaffEntryForViewer(
  entry: RawStaffEntryRecord,
  viewer: ViewerRedactionContext
): BkReviewStaffEntryDto {
  const analysis = (entry.aiAnalysisJson as BkReviewAiAnalysis | null) || null;
  const metrics = entry.metricsJson as BkReviewStaffMetrics;
  const hasSubmittedGuess = Boolean(entry.staffGuessSubmittedAt);
  const isOwner =
    entry.crmStaffId === viewer.crmStaffId ||
    Boolean(viewer.legacyStaffId && entry.legacyStaffId === viewer.legacyStaffId);

  // Leader BK viewing a peer's row sees progress/metrics only — never private coaching answers or guesses
  const isPeerLeaderView = viewer.roleTier === 'LEADER' && !viewer.isAdmin && !isOwner;
  const solutionLocked = isPeerLeaderView || (!viewer.isAdmin && !hasSubmittedGuess);

  const solutions: BkReviewAiSolutionItem[] | null = solutionLocked ? null : analysis?.solutions || null;

  return {
    id: entry.id,
    snapshotId: entry.snapshotId,
    crmStaffId: entry.crmStaffId,
    legacyStaffId: entry.legacyStaffId,
    staffName: entry.staffName,
    avatarUrl: entry.avatarUrl,
    staffTag: (entry.staffTag as BkStaffTag) || 'ACTIVE',
    metrics,
    strengths: isPeerLeaderView ? [] : Array.isArray(analysis?.strengths) ? analysis.strengths : [],
    improvements: isPeerLeaderView ? [] : Array.isArray(analysis?.improvements) ? analysis.improvements : [],
    solutionLocked,
    aiSolutions: solutions,
    aiStatus: (entry.aiStatus as BkReviewAiStatus) || 'PENDING',
    aiSource: (entry.aiSource as BkReviewStaffEntryDto['aiSource']) || null,
    coachingStatus: (entry.coachingStatus as BkReviewCoachingStatus) || 'NOT_OPENED',
    openedAt: entry.openedAt ? entry.openedAt.toISOString() : null,
    staffGuessSolutions: isPeerLeaderView
      ? null
      : Array.isArray(entry.staffGuessSolutionsJson)
        ? (entry.staffGuessSolutionsJson as string[])
        : null,
    staffGuessReasoning: isPeerLeaderView ? null : (entry.staffGuessReasoning ?? null),
    staffGuessSubmittedAt: entry.staffGuessSubmittedAt ? entry.staffGuessSubmittedAt.toISOString() : null,
    aiGuessComparison: isPeerLeaderView
      ? null
      : (entry.aiGuessComparisonJson as BkReviewGuessComparison | null) || null,
    qaHistory: isPeerLeaderView
      ? []
      : Array.isArray(entry.qaHistoryJson)
        ? (entry.qaHistoryJson as BkReviewQaTurn[])
        : [],
    committedActions: isPeerLeaderView
      ? null
      : Array.isArray(entry.committedActionsJson)
        ? (entry.committedActionsJson as string[])
        : null,
    committedAt: entry.committedAt ? entry.committedAt.toISOString() : null,
    lastRemindedAt: entry.lastRemindedAt ? entry.lastRemindedAt.toISOString() : null,
    adminNote: isPeerLeaderView ? null : (entry.adminNote ?? null),
    adminReviewStatus: (entry.adminReviewStatus as BkReviewAdminReviewStatus) || 'PENDING',
    adminFeedback: isPeerLeaderView ? null : (entry.adminFeedback ?? null),
    adminCheerSticker: entry.adminCheerSticker ?? null,
    adminReviewedAt: entry.adminReviewedAt ? entry.adminReviewedAt.toISOString() : null,
    adminReviewedByName: entry.adminReviewedByName ?? null,
    prevCommitmentCheck: isPeerLeaderView
      ? null
      : (entry.prevCommitmentReviewJson as BkReviewPrevCommitmentCheck | null) || null,
    autoNudgedAt: entry.autoNudgedAt ? entry.autoNudgedAt.toISOString() : null,
  };
}
