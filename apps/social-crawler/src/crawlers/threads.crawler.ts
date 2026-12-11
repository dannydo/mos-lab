import { createHash } from 'node:crypto';
import type { SocialCrawlSourceDto, SocialWorkerIngestItem } from '@mos-lab/shared';
import type { CrawlerConfig } from '../config.js';
import { detectCheckpointOrCaptcha, openPersistentProfileContext, randomDelayMs } from './browser-guard.js';
import type { BrowserCrawlResult } from './facebook-group.crawler.js';

export interface RawThreadsPostHit {
  postUrl: string;
  text: string;
  authorName?: string;
}

const THREADS_POST_RE = /^https:\/\/(?:www\.)?threads\.(?:com|net)\/@([^/?#]+)\/post\/([^/?#]+)/i;

/**
 * Normalizes raw scraped Threads post entries, filters by keywords/length, and deduplicates by canonical post URL.
 */
export function extractThreadsPostsFromRaw(params: {
  sourceId: number;
  keywords: string[];
  rawPosts: RawThreadsPostHit[];
}): SocialWorkerIngestItem[] {
  const lowerKws = params.keywords.map((k) => k.toLowerCase().trim()).filter(Boolean);
  const seenUrls = new Set<string>();
  const items: SocialWorkerIngestItem[] = [];

  for (const post of params.rawPosts) {
    const rawUrl = String(post.postUrl || '').split(/[?#]/)[0];
    const match = THREADS_POST_RE.exec(rawUrl);
    if (!match) continue;

    const handle = match[1].trim();
    const postCode = match[2].trim();
    const canonicalUrl = `https://www.threads.com/@${handle}/post/${postCode}`;
    if (seenUrls.has(canonicalUrl)) continue;

    const text = String(post.text || '').trim();
    if (text.length < 15) continue;

    const lower = text.toLowerCase();
    if (
      lowerKws.length > 0 &&
      !lowerKws.some((kw) => lower.includes(kw)) &&
      !lower.includes('mi') &&
      !lower.includes('lash')
    ) {
      continue;
    }

    seenUrls.add(canonicalUrl);
    const hashId = createHash('sha1').update(canonicalUrl).digest('hex').slice(0, 24);
    items.push({
      sourceId: params.sourceId,
      platform: 'THREADS',
      externalPostId: `th-${hashId}`,
      postUrl: canonicalUrl,
      threadTitle: text.split('\n')[0]?.slice(0, 200) || null,
      content: text.slice(0, 2000),
      authorName: post.authorName?.trim() || handle,
      authorHandle: `@${handle}`,
      authorProfileUrl: `https://www.threads.com/@${handle}`,
      publishedAt: new Date().toISOString(),
      language: 'vi',
    });
  }

  return items;
}

/**
 * Crawls a Threads keyword search or profile URL using the persistent Playwright profile on Win AG.
 */
export async function crawlThreadsSource(
  source: SocialCrawlSourceDto,
  config: CrawlerConfig
): Promise<BrowserCrawlResult> {
  const profileName = source.browserProfileName || 'threads-main';
  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName,
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    const targetUrl = /^https?:\/\//i.test(source.targetUrlOrQuery)
      ? source.targetUrlOrQuery
      : `https://www.threads.com/search?q=${encodeURIComponent(source.targetUrlOrQuery)}&serp_type=default`;

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await randomDelayMs(2400, 3800);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 2000) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({
      url: page.url(),
      title,
      bodyText,
      platform: 'THREADS',
    });

    if (guard.blocked) {
      return {
        items: [],
        profileHealth: {
          profileName,
          platform: 'THREADS',
          status: guard.status,
          message: guard.reason,
        },
      };
    }

    for (let i = 0; i < 2; i += 1) {
      await page.mouse.wheel(0, 850);
      await randomDelayMs(1500, 2400);
    }

    const rawPosts = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/post/"]'));
      return anchors.slice(0, 20).map((a) => {
        const anchor = a as HTMLAnchorElement;
        const container =
          (anchor.closest('[data-pressable-container="true"], article') as HTMLElement | null) ||
          (anchor.parentElement?.parentElement as HTMLElement | null);
        const authorEl = container?.querySelector('a[href*="/@"]') as HTMLAnchorElement | null;
        return {
          postUrl: anchor.href,
          text: (container?.innerText || anchor.innerText || '').trim().slice(0, 2000),
          authorName: authorEl?.innerText?.trim() || '',
        };
      });
    });

    const items = extractThreadsPostsFromRaw({
      sourceId: source.id,
      keywords: source.keywords,
      rawPosts,
    });

    return {
      items,
      profileHealth: {
        profileName,
        platform: 'THREADS',
        status: 'HEALTHY',
        message: `Đã quét ${items.length} bài viết từ Threads`,
        lastSuccessAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return {
      items: [],
      profileHealth: {
        profileName,
        platform: 'THREADS',
        status: 'ERROR',
        message: err instanceof Error ? err.message : 'Lỗi Playwright Threads crawler',
      },
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}
