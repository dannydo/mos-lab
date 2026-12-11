import type {
  SocialIntentTier,
  SocialKnowledgeCategory,
  SocialPlatform,
  SocialQuestionStatus,
  SocialWorkerProfileStatus,
} from '@mos-lab/shared';
import type { StatusType } from '~/components/ui';

export const PLATFORM_META: Record<SocialPlatform, { label: string; tone: StatusType }> = {
  FACEBOOK: { label: 'Facebook', tone: 'processing' },
  TIKTOK: { label: 'TikTok', tone: 'purple' },
  THREADS: { label: 'Threads', tone: 'orange' },
  YOUTUBE: { label: 'YouTube', tone: 'error' },
  WEBSITE: { label: 'Website / Forum', tone: 'cyan' },
  BLOG: { label: 'Blog / News', tone: 'gold' },
};

export const INTENT_TIER_META: Record<SocialIntentTier, { label: string; tone: StatusType }> = {
  HOT: { label: 'HOT · Học nghề', tone: 'error' },
  WARM: { label: 'WARM · Kỹ thuật', tone: 'warning' },
  COLD: { label: 'COLD · Thảo luận', tone: 'default' },
  NOISE: { label: 'NOISE', tone: 'default' },
};

export const QUESTION_STATUS_META: Record<SocialQuestionStatus, { label: string; tone: StatusType }> = {
  NEW: { label: 'Chờ xử lý', tone: 'default' },
  ASSIGNED: { label: 'Đã giao HOT', tone: 'warning' },
  CLAIMED: { label: 'Đang khóa xử lý', tone: 'processing' },
  REPLIED: { label: 'Đã trả lời', tone: 'cyan' },
  ENGAGED: { label: 'Khách đã rep', tone: 'purple' },
  PROMOTED: { label: 'Đã thành Lead', tone: 'success' },
  DISMISSED: { label: 'Bỏ qua', tone: 'default' },
};

export const KNOWLEDGE_CATEGORY_LABELS: Record<SocialKnowledgeCategory, string> = {
  TECHNIQUE: 'Kỹ thuật nối mi',
  GLUE_RETENTION: 'Keo & Độ bền',
  COURSE_INFO: 'Khóa học & Học phí',
  OVERSEAS_CAREER: 'Việt kiều / Đi nước ngoài',
  OBJECTION: 'Xử lý từ chối',
};

export const WORKER_PROFILE_STATUS_META: Record<SocialWorkerProfileStatus, { label: string; tone: StatusType }> = {
  HEALTHY: { label: 'Hoạt động tốt', tone: 'success' },
  CHECKPOINT_PAUSED: { label: 'Tạm dừng · Checkpoint/CAPTCHA', tone: 'error' },
  EXPIRED: { label: 'Hết Cookie / Cần đăng nhập lại', tone: 'warning' },
  ERROR: { label: 'Lỗi kết nối', tone: 'error' },
  IDLE: { label: 'Đang chờ lịch', tone: 'default' },
};

export function formatCountdownLabel(
  targetIso: string | null | undefined,
  nowMs: number
): {
  text: string;
  isUrgent: boolean;
  isExpired: boolean;
} {
  if (!targetIso) return { text: '', isUrgent: false, isExpired: false };
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs)) return { text: '', isUrgent: false, isExpired: false };
  if (diffMs <= 0) return { text: '00:00 (Quá hạn)', isUrgent: true, isExpired: true };
  const totalSec = Math.floor(diffMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return {
    text: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    isUrgent: mins < 4,
    isExpired: false,
  };
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

const UNSAFE_URI_SCHEME_RE = /^(?:javascript|data|vbscript|file):/i;

export function getSocialSourcePreviewUrl(
  platform: SocialPlatform,
  targetUrlOrQuery: string | null | undefined
): string | null {
  const raw = String(targetUrlOrQuery || '').trim();
  if (!raw || UNSAFE_URI_SCHEME_RE.test(raw)) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  }

  const encoded = encodeURIComponent(raw);
  switch (platform) {
    case 'FACEBOOK':
      return `https://www.facebook.com/search/groups/?q=${encoded}`;
    case 'TIKTOK':
      return `https://www.tiktok.com/search?q=${encoded}`;
    case 'THREADS':
      return `https://www.threads.com/search?q=${encoded}&serp_type=default`;
    case 'YOUTUBE':
      return `https://www.youtube.com/results?search_query=${encoded}`;
    case 'WEBSITE':
      return `https://www.google.com/search?q=${encoded}`;
    case 'BLOG':
      return `https://news.google.com/search?q=${encoded}&hl=vi&gl=VN&ceid=VN:vi`;
    default:
      return null;
  }
}
