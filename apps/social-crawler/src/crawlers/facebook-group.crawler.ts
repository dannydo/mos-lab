import { createHash } from 'node:crypto';
import type { SocialCrawlSourceDto, SocialWorkerIngestItem, SocialWorkerProfileHealth } from '@mos-lab/shared';
import type { CrawlerConfig } from '../config.js';
import { detectCheckpointOrCaptcha, openPersistentProfileContext, randomDelayMs } from './browser-guard.js';

export interface BrowserCrawlResult {
  items: SocialWorkerIngestItem[];
  profileHealth: SocialWorkerProfileHealth;
}

export async function crawlFacebookGroupSource(
  source: SocialCrawlSourceDto,
  config: CrawlerConfig
): Promise<BrowserCrawlResult> {
  const profileName = source.browserProfileName || 'fb-main';
  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName,
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto(source.targetUrlOrQuery, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await randomDelayMs(2500, 4500);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 2000) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({
      url: page.url(),
      title,
      bodyText,
      platform: 'FACEBOOK',
    });

    if (guard.blocked) {
      return {
        items: [],
        profileHealth: {
          profileName,
          platform: 'FACEBOOK',
          status: guard.status,
          message: guard.reason,
        },
      };
    }

    // Gentle human scroll to load recent group posts
    for (let i = 0; i < 3; i += 1) {
      await page.mouse.wheel(0, 900);
      await randomDelayMs(1500, 2600);
    }

    const rawPosts = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('[role="article"]'));
      return nodes.slice(0, 15).map((node) => {
        const text = (node as HTMLElement).innerText?.trim() || '';
        const linkEl = node.querySelector('a[href*="/posts/"], a[href*="permalink"]') as HTMLAnchorElement | null;
        const authorEl = node.querySelector('h2 a, h3 a, strong a') as HTMLAnchorElement | null;
        return {
          text: text.slice(0, 2000),
          postUrl: linkEl?.href || '',
          authorName: authorEl?.innerText?.trim() || '',
          authorProfileUrl: authorEl?.href || '',
        };
      });
    });

    const lowerKws = source.keywords.map((k) => k.toLowerCase()).filter(Boolean);
    const items: SocialWorkerIngestItem[] = [];

    for (const post of rawPosts) {
      if (post.text.length < 20) continue;
      const lower = post.text.toLowerCase();
      if (lowerKws.length > 0 && !lowerKws.some((kw) => lower.includes(kw)) && !lower.includes('mi')) {
        continue;
      }
      const canonicalUrl = post.postUrl || source.targetUrlOrQuery;
      const hashId = createHash('sha1')
        .update(`${canonicalUrl}:${post.text.slice(0, 120)}`)
        .digest('hex')
        .slice(0, 24);
      items.push({
        sourceId: source.id,
        platform: 'FACEBOOK',
        externalPostId: `fb-${hashId}`,
        postUrl: canonicalUrl,
        threadTitle: post.text.split('\n')[0]?.slice(0, 200) || null,
        content: post.text,
        authorName: post.authorName || null,
        authorProfileUrl: post.authorProfileUrl || null,
        publishedAt: new Date().toISOString(),
        language: 'vi',
      });
    }

    return {
      items,
      profileHealth: {
        profileName,
        platform: 'FACEBOOK',
        status: 'HEALTHY',
        message: `Đã quét ${items.length} bài phù hợp từ ${source.name}`,
        lastSuccessAt: new Date().toISOString(),
      },
    };
  } catch (err: unknown) {
    return {
      items: [],
      profileHealth: {
        profileName,
        platform: 'FACEBOOK',
        status: 'ERROR',
        message: err instanceof Error ? err.message : 'Lỗi Playwright Facebook crawler',
      },
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}
