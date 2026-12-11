import fs from 'node:fs';
import path from 'node:path';
import type { SocialWorkerProfileStatus } from '@mos-lab/shared';

export interface CheckpointCheckResult {
  blocked: boolean;
  status: SocialWorkerProfileStatus;
  reason: string | null;
}

/**
 * Detects login walls, Facebook checkpoints, or anti-bot CAPTCHA gates.
 * Policy: NEVER bypass or solve CAPTCHAs — immediately pause profile & alert mOS operators.
 */
export function detectCheckpointOrCaptcha(input: {
  url: string;
  title?: string;
  bodyText?: string;
  platform: 'FACEBOOK' | 'TIKTOK' | 'THREADS';
}): CheckpointCheckResult {
  const url = String(input.url || '').toLowerCase();
  const title = String(input.title || '').toLowerCase();
  const body = String(input.bodyText || '').toLowerCase();
  const combined = `${url} ${title} ${body}`;

  if (
    url.includes('/checkpoint') ||
    url.includes('/challenge') ||
    url.includes('two_step_verification') ||
    combined.includes('verify you are human') ||
    combined.includes('drag the puzzle') ||
    combined.includes('drag the slider') ||
    combined.includes('arkose') ||
    combined.includes('cloudflare turnstile') ||
    combined.includes('recaptcha') ||
    combined.includes('hcaptcha') ||
    combined.includes('security check') ||
    combined.includes('tài khoản của bạn tạm thời bị khóa') ||
    combined.includes('kiểm tra bảo mật')
  ) {
    return {
      blocked: true,
      status: 'CHECKPOINT_PAUSED',
      reason: `Phát hiện checkpoint/CAPTCHA trên ${input.platform} (${input.url}). Tự động tạm dừng profile để bảo vệ tài khoản.`,
    };
  }

  if (
    url.includes('/login') ||
    url.includes('/accounts/login') ||
    combined.includes('log in to facebook') ||
    combined.includes('đăng nhập facebook') ||
    (input.platform === 'TIKTOK' && combined.includes('log in to tiktok') && !combined.includes('search')) ||
    (input.platform === 'THREADS' &&
      (title.includes('log in') ||
        title.includes('đăng nhập') ||
        (combined.includes('say more with threads') && combined.includes('continue with instagram'))))
  ) {
    return {
      blocked: true,
      status: 'EXPIRED',
      reason: `Phiên đăng nhập ${input.platform} đã hết hạn. Vui lòng mở login-profile trên Win AG để đăng nhập lại.`,
    };
  }

  return {
    blocked: false,
    status: 'HEALTHY',
    reason: null,
  };
}

export async function randomDelayMs(minMs: number, maxMs: number): Promise<void> {
  const wait = Math.floor(minMs + Math.random() * Math.max(0, maxMs - minMs));
  await new Promise((resolve) => setTimeout(resolve, wait));
}

export async function openPersistentProfileContext(params: {
  profilesDir: string;
  profileName: string;
  headless: boolean;
}) {
  const targetDir = path.join(params.profilesDir, params.profileName);
  fs.mkdirSync(targetDir, { recursive: true });
  const { chromium } = await import('playwright');
  return chromium.launchPersistentContext(targetDir, {
    headless: params.headless,
    viewport: { width: 1366, height: 860 },
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    args: ['--disable-blink-features=AutomationControlled'],
  });
}
