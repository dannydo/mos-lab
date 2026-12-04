import {
  DEFAULT_BK_GAME_WORLD_THEMES,
  type BkGame,
  type BkGameCadenceType,
  type BkGameDetailResponse,
  type BkGameParticipant,
  type BkGameStageProgress,
  type BkGameWorldThemeMeta,
  isAdminOrSuperAdminRole,
} from '@mos-lab/shared';

/** Clean tightly face-cropped portraits prepared for Dec 2026 racers */
export const CLEAN_RACER_PORTRAITS: Record<number, string> = {
  50670: '/images/bk-games/racer-50670.webp',
  52648: '/images/bk-games/racer-52648.webp',
  52796: '/images/bk-games/racer-52796.webp',
  52902: '/images/bk-games/racer-52902.webp',
};

export interface CurrentSessionUser {
  id: number | null;
  legacyStaffId: number | null;
  displayName: string;
  role: string;
  isAdmin: boolean;
}

export function readCurrentSessionUser(): CurrentSessionUser {
  if (typeof window === 'undefined') {
    return { id: null, legacyStaffId: null, displayName: '', role: 'guest', isAdmin: false };
  }
  try {
    const raw = window.localStorage.getItem('mos_user');
    if (!raw) {
      return { id: null, legacyStaffId: null, displayName: '', role: 'guest', isAdmin: false };
    }
    const parsed = JSON.parse(raw) as {
      id?: number;
      legacyStaffId?: number | null;
      displayName?: string;
      name?: string;
      role?: string;
    };
    const role = String(parsed.role || 'guest');
    return {
      id: typeof parsed.id === 'number' ? parsed.id : null,
      legacyStaffId: typeof parsed.legacyStaffId === 'number' ? parsed.legacyStaffId : null,
      displayName: parsed.displayName || parsed.name || '',
      role,
      isAdmin: isAdminOrSuperAdminRole(role),
    };
  } catch {
    return { id: null, legacyStaffId: null, displayName: '', role: 'guest', isAdmin: false };
  }
}

export function formatVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}đ`;
}

export function formatDateShortVi(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

export function getCadenceBadgeLabel(cadence?: BkGameCadenceType): string {
  switch (cadence) {
    case 'DAILY':
      return '🌸 Game Ngày';
    case 'WEEKLY':
      return '💜 Game Tuần';
    case 'MONTHLY':
      return '👑 Game Tháng';
    default:
      return '✨ Game Tùy Chỉnh';
  }
}

export function resolveRacerPortrait(participant: BkGameParticipant): string | null {
  if (CLEAN_RACER_PORTRAITS[participant.staffId]) {
    return CLEAN_RACER_PORTRAITS[participant.staffId];
  }
  return participant.avatar || null;
}

export function resolveStageArtworkUrl(stage: Pick<BkGameStageProgress, 'themeKey' | 'posterUrl'>): string {
  if (stage.posterUrl) return stage.posterUrl;
  const matched = DEFAULT_BK_GAME_WORLD_THEMES.find((w) => w.key === stage.themeKey);
  return matched?.imagePath || '/images/bk-games/stage-1.webp';
}

export function resolveActiveWorldKey(
  selectedWorld: string,
  gameDetail: BkGameDetailResponse | null
): { worldKey: string; meta: BkGameWorldThemeMeta } {
  const activeStageOrder = gameDetail?.stageSummary?.activeStageOrder;
  const activeStage = gameDetail?.stageSummary?.stages.find((s) => s.stageOrder === activeStageOrder);
  const autoKey = activeStage?.themeKey || 'stage-1';
  const worldKey = selectedWorld === 'auto' ? autoKey : selectedWorld;
  const meta =
    DEFAULT_BK_GAME_WORLD_THEMES.find((w) => w.key === worldKey) ||
    DEFAULT_BK_GAME_WORLD_THEMES.find((w) => w.key === 'stage-1')!;
  return { worldKey, meta };
}

export function computePkGapLabels(
  leaderboard: BkGameParticipant[],
  unit: string,
  currentStage: BkGameStageProgress | null,
  game: BkGame
): {
  topGapLabel: string;
  top1Percent: number;
  top2Percent: number;
  escapeGapLabel: string;
} {
  if (leaderboard.length === 0) {
    return {
      topGapLabel: 'Chưa có dữ liệu tay đua',
      top1Percent: 50,
      top2Percent: 50,
      escapeGapLabel: game.penaltyDescription || 'Cố gắng đừng về cuối nhé!',
    };
  }

  const first = leaderboard[0];
  const second = leaderboard[1];
  const last = leaderboard[leaderboard.length - 1];
  const secondFromLast = leaderboard.length >= 2 ? leaderboard[leaderboard.length - 2] : null;

  let topGapLabel = `${first.staffName} đang dẫn đầu với ${first.score} ${unit}`;
  let top1Percent = 65;
  let top2Percent = 35;

  if (second) {
    const gap = Math.max(0, first.score - second.score);
    const total = Math.max(1, first.score + second.score);
    top1Percent = Math.min(82, Math.max(50, Math.round((first.score / total) * 100)));
    top2Percent = 100 - top1Percent;
    topGapLabel =
      gap === 0
        ? `${first.staffName} & ${second.staffName} đang hòa ${first.score} ${unit}!`
        : `${second.staffName} kém ${first.staffName} ${gap} ${unit}`;
  }

  const currentPenalty = currentStage?.penaltyDescription || game.penaltyDescription || 'thực hiện thử thách vui';
  let escapeGapLabel = 'Cuộc đua đang kịch tính!';
  if (secondFromLast && last.staffId !== secondFromLast.staffId) {
    const gapToEscape = Math.max(1, secondFromLast.score - last.score + 1);
    escapeGapLabel =
      last.score === secondFromLast.score
        ? `${last.staffName} đang đồng hạng với ${secondFromLast.staffName} — thêm +1 ${unit} để thoát phạt "${currentPenalty}"`
        : `${last.staffName} cần +${gapToEscape} ${unit} để vượt ${secondFromLast.staffName}, thoát phạt "${currentPenalty}"`;
  }

  return { topGapLabel, top1Percent, top2Percent, escapeGapLabel };
}
