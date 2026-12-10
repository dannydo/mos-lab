import { createHash } from 'node:crypto';
import type { SocialCrawlSourceDto, SocialWorkerIngestItem } from '@mos-lab/shared';
import type { CrawlerConfig } from '../config.js';
import { detectCheckpointOrCaptcha, openPersistentProfileContext, randomDelayMs } from './browser-guard.js';
import type { BrowserCrawlResult } from './facebook-group.crawler.js';

export async function crawlTikTokSource(
  source: SocialCrawlSourceDto,
  config: CrawlerConfig
): Promise<BrowserCrawlResult> {
  const profileName = source.browserProfileName || 'tiktok-main';
  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName,
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    const targetUrl = /^https?:\/\//i.test(source.targetUrlOrQuery)
      ? source.targetUrlOrQuery
      : `https://www.tiktok.com/search?q=${encodeURIComponent(source.targetUrlOrQuery)}`;

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await randomDelayMs(3000, 5000);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 2000) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({
      url: page.url(),
      title,
      bodyText,
      platform: 'TIKTOK',
    });

    if (guard.blocked) {
      return {
        items: [],
        profileHealth: {
          profileName,
          platform: 'TIKTOK',
          status: guard.status,
          message: guard.reason,
        },
      };
    }

    const rawVideos = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/video/"]'));
      return anchors.slice(0, 12).map((a) => {
        const anchor = a as HTMLAnchorElement;
        const container = anchor.closest(
          '[data-e2e="search_top-item"], [class*="DivItemContainer"]'
        ) as HTMLElement | null;
        return {
          postUrl: anchor.href,
          text: (container?.innerText || anchor.innerText || '').trim().slice(0, 1200),
        };
      });
    });

    const items: SocialWorkerIngestItem[] = [];
    for (const vid of rawVideos) {
      if (!vid.postUrl || vid.text.length < 10) continue;
      const hashId = createHash('sha1').update(vid.postUrl).digest('hex').slice(0, 24);
      items.push({
        sourceId: source.id,
        platform: 'TIKTOK',
        externalPostId: `tt-${hashId}`,
        postUrl: vid.postUrl,
        threadTitle: vid.text.split('\n')[0]?.slice(0, 200) || null,
        content: vid.text,
        publishedAt: new Date().toISOString(),
        language: 'vi',
      });
    }

    return {
      items,
      profileHealth: {
        profileName,
        platform: 'TIKTOK',
        status: 'HEALTHY',
        message: `Đã quét ${items.length} video/chủ đề từ TikTok`,
        lastSuccessAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return {
      items: [],
      profileHealth: {
        profileName,
        platform: 'TIKTOK',
        status: 'ERROR',
        message: err instanceof Error ? err.message : 'Lỗi Playwright TikTok crawler',
      },
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}
