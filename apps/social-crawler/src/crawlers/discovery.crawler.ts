import type { SocialWorkerDiscoveryCandidate, SocialWorkerDiscoveryJobDto } from '@mos-lab/shared';
import type { CrawlerConfig } from '../config.js';
import { detectCheckpointOrCaptcha, openPersistentProfileContext, randomDelayMs } from './browser-guard.js';

export interface RawSocialLinkHit {
  href: string;
  text: string;
}

const FB_EXCLUDED_SLUGS = new Set(['feed', 'discover', 'joins', 'search', 'notifications', 'create', 'categories']);

export function extractFacebookGroupSearchItems(params: {
  rawLinks: RawSocialLinkHit[];
  keywords: string[];
  limit: number;
}): SocialWorkerDiscoveryCandidate[] {
  const seen = new Set<string>();
  const results: SocialWorkerDiscoveryCandidate[] = [];

  for (const link of params.rawLinks) {
    const match = /https:\/\/(?:www\.|m\.)?facebook\.com\/groups\/([^/?#]+)/i.exec(link.href || '');
    if (!match) continue;
    const slug = match[1].trim();
    if (!slug || FB_EXCLUDED_SLUGS.has(slug.toLowerCase())) continue;

    const canonicalUrl = `https://www.facebook.com/groups/${slug}`;
    if (seen.has(canonicalUrl)) continue;

    const cleanName = String(link.text || '')
      .replace(/^Unread/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanName.length < 4 || /mentioned you in a comment/i.test(cleanName)) continue;

    seen.add(canonicalUrl);
    results.push({
      candidateKey: `fb-${results.length + 1}-${canonicalUrl}`,
      name: `FB Group · ${cleanName.slice(0, 110)}`,
      platform: 'FACEBOOK',
      sourceType: 'FB_GROUP',
      targetUrlOrQuery: canonicalUrl,
      suggestedKeywords: params.keywords,
      intervalMinutes: 25,
      priority: 90,
      browserProfileName: 'fb-main',
      snippet: 'Tìm trực tiếp từ Facebook Search bằng profile đã đăng nhập trên Win AG',
      relevanceScore: Math.max(78, 95 - results.length * 2),
      discoveryOrigin: 'LIVE_SEARCH',
    });

    if (results.length >= params.limit) break;
  }

  return results;
}

export function extractTikTokSearchItems(params: {
  rawLinks: RawSocialLinkHit[];
  keywords: string[];
  limit: number;
}): SocialWorkerDiscoveryCandidate[] {
  const seen = new Set<string>();
  const results: SocialWorkerDiscoveryCandidate[] = [];

  for (const link of params.rawLinks) {
    const cleanUrl = String(link.href || '').split('?')[0];
    if (!/https:\/\/(?:www\.)?tiktok\.com\/@[^/]+/i.test(cleanUrl)) continue;
    if (seen.has(cleanUrl)) continue;
    const text = String(link.text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 3) continue;

    seen.add(cleanUrl);
    results.push({
      candidateKey: `tt-live-${results.length + 1}-${cleanUrl}`,
      name: `TikTok · ${text.slice(0, 100)}`,
      platform: 'TIKTOK',
      sourceType: 'TIKTOK_KEYWORD',
      targetUrlOrQuery: cleanUrl,
      suggestedKeywords: params.keywords,
      intervalMinutes: 40,
      priority: 78,
      browserProfileName: 'tiktok-main',
      snippet: 'Tìm trực tiếp trên TikTok Search bằng profile trên Win AG',
      relevanceScore: Math.max(72, 86 - results.length * 2),
      discoveryOrigin: 'LIVE_SEARCH',
    });

    if (results.length >= params.limit) break;
  }

  return results;
}

const THREADS_RESERVED_HANDLES = new Set(['login', 'accounts', 'search', 'explore', 'about', 'privacy', 'terms']);

export function extractThreadsSearchItems(params: {
  rawLinks: RawSocialLinkHit[];
  keywords: string[];
  limit: number;
}): SocialWorkerDiscoveryCandidate[] {
  const seen = new Set<string>();
  const results: SocialWorkerDiscoveryCandidate[] = [];

  for (const link of params.rawLinks) {
    const match = /https:\/\/(?:www\.)?threads\.(?:com|net)\/@([^/?#]+)/i.exec(link.href || '');
    if (!match) continue;
    const handle = match[1].trim();
    if (!handle || THREADS_RESERVED_HANDLES.has(handle.toLowerCase())) continue;

    const canonicalUrl = `https://www.threads.com/@${handle}`;
    if (seen.has(canonicalUrl)) continue;

    const text = String(link.text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length < 2) continue;

    seen.add(canonicalUrl);
    results.push({
      candidateKey: `th-live-${results.length + 1}-${canonicalUrl}`,
      name: `Threads · ${text.slice(0, 100)}`,
      platform: 'THREADS',
      sourceType: 'THREADS_KEYWORD',
      targetUrlOrQuery: canonicalUrl,
      suggestedKeywords: params.keywords,
      intervalMinutes: 40,
      priority: 77,
      browserProfileName: 'threads-main',
      snippet: 'Tìm trực tiếp trên Threads Search bằng profile trên Win AG',
      relevanceScore: Math.max(72, 86 - results.length * 2),
      discoveryOrigin: 'LIVE_SEARCH',
    });

    if (results.length >= params.limit) break;
  }

  return results;
}

async function discoverFacebookGroupsViaWinAg(
  job: SocialWorkerDiscoveryJobDto,
  config: CrawlerConfig,
  query: string
): Promise<{ candidates: SocialWorkerDiscoveryCandidate[]; warning?: string }> {
  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName: 'fb-main',
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    const searchUrl = `https://www.facebook.com/search/groups/?q=${encodeURIComponent(query)}`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 22_000 });
    await randomDelayMs(2400, 3500);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 1500) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({ url: page.url(), title, bodyText, platform: 'FACEBOOK' });
    if (guard.blocked) {
      return { candidates: [], warning: guard.reason || 'Facebook profile cần kiểm tra đăng nhập lại.' };
    }

    const rawLinks = await page.evaluate(() => {
      const scope = document.querySelector('[role="main"]') || document.body;
      const anchors = Array.from(scope.querySelectorAll('a[href*="/groups/"]'));
      return anchors.slice(0, 40).map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: (a as HTMLElement).innerText || '',
      }));
    });

    const candidates = extractFacebookGroupSearchItems({
      rawLinks,
      keywords: job.keywords,
      limit: job.limitPerPlatform,
    });

    if (candidates.length === 0) {
      return {
        candidates: [],
        warning: `Chưa thấy Group Facebook nào cho từ khóa "${query}" (hãy thử cụm ngắn hơn như "hội nối mi").`,
      };
    }

    return { candidates };
  } catch (err: unknown) {
    return {
      candidates: [],
      warning: `Lỗi tìm Group Facebook trên Win AG: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function discoverTikTokViaWinAg(
  job: SocialWorkerDiscoveryJobDto,
  config: CrawlerConfig,
  query: string
): Promise<{ candidates: SocialWorkerDiscoveryCandidate[]; warning?: string }> {
  const candidates: SocialWorkerDiscoveryCandidate[] = [
    {
      candidateKey: `tt-query-${query}`,
      name: `TikTok · Từ khóa "${query}"`,
      platform: 'TIKTOK',
      sourceType: 'TIKTOK_KEYWORD',
      targetUrlOrQuery: query,
      suggestedKeywords: job.keywords,
      intervalMinutes: 30,
      priority: 86,
      browserProfileName: 'tiktok-main',
      snippet: 'Quét trực tiếp kết quả tìm kiếm TikTok theo từ khóa trên Win AG',
      relevanceScore: 88,
      discoveryOrigin: 'SMART_QUERY',
    },
  ];

  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName: 'tiktok-main',
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto(`https://www.tiktok.com/search?q=${encodeURIComponent(query)}`, {
      waitUntil: 'domcontentloaded',
      timeout: 18_000,
    });
    await randomDelayMs(2200, 3200);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 1200) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({ url: page.url(), title, bodyText, platform: 'TIKTOK' });
    if (guard.blocked) {
      return { candidates, warning: guard.reason || undefined };
    }

    const rawLinks = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/@"]'));
      return anchors.slice(0, 25).map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: (a as HTMLElement).innerText || '',
      }));
    });

    candidates.push(
      ...extractTikTokSearchItems({
        rawLinks,
        keywords: job.keywords,
        limit: Math.max(2, job.limitPerPlatform - 1),
      })
    );
    return { candidates };
  } catch {
    return { candidates };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function discoverYouTubeViaWinAg(
  job: SocialWorkerDiscoveryJobDto,
  query: string
): Promise<SocialWorkerDiscoveryCandidate[]> {
  const results: SocialWorkerDiscoveryCandidate[] = [
    {
      candidateKey: `yt-query-${query}`,
      name: `YouTube · Quét bình luận "${query}"`,
      platform: 'YOUTUBE',
      sourceType: 'YOUTUBE_QUERY',
      targetUrlOrQuery: query,
      suggestedKeywords: job.keywords,
      intervalMinutes: 30,
      priority: 82,
      browserProfileName: null,
      snippet: 'Quét bình luận hỏi đáp mới nhất trên các video YouTube khớp từ khóa',
      relevanceScore: 84,
      discoveryOrigin: 'SMART_QUERY',
    },
  ];

  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
      headers: { 'Accept-Language': 'vi-VN,vi;q=0.9' },
      signal: AbortSignal.timeout(7_000),
    });
    if (res.ok) {
      const html = await res.text();
      const titleMatches = [...html.matchAll(/"title":\{"runs":\[\{"text":"([^"]{8,110})"\}\]/g)];
      const seen = new Set<string>();
      for (const m of titleMatches) {
        const clean = m[1].replace(/\\u0026/g, '&').trim();
        if (!clean || seen.has(clean) || !/mi|lash/i.test(clean)) continue;
        seen.add(clean);
        results.push({
          candidateKey: `yt-live-${seen.size}-${clean.slice(0, 32)}`,
          name: `YouTube Video · ${clean}`,
          platform: 'YOUTUBE',
          sourceType: 'YOUTUBE_QUERY',
          targetUrlOrQuery: clean,
          suggestedKeywords: job.keywords,
          intervalMinutes: 45,
          priority: 77,
          browserProfileName: null,
          snippet: 'Video thực tế tìm thấy trên YouTube để quét bình luận hỏi đáp',
          relevanceScore: Math.max(72, 82 - seen.size),
          discoveryOrigin: 'LIVE_SEARCH',
        });
        if (seen.size >= Math.max(2, job.limitPerPlatform - 1)) break;
      }
    }
  } catch {
    // Non-fatal
  }

  return results;
}

async function discoverThreadsViaWinAg(
  job: SocialWorkerDiscoveryJobDto,
  config: CrawlerConfig,
  query: string
): Promise<{ candidates: SocialWorkerDiscoveryCandidate[]; warning?: string }> {
  const candidates: SocialWorkerDiscoveryCandidate[] = [
    {
      candidateKey: `th-query-${query}`,
      name: `Threads · Từ khóa "${query}"`,
      platform: 'THREADS',
      sourceType: 'THREADS_KEYWORD',
      targetUrlOrQuery: query,
      suggestedKeywords: job.keywords,
      intervalMinutes: 30,
      priority: 85,
      browserProfileName: 'threads-main',
      snippet: 'Quét trực tiếp kết quả tìm kiếm Threads theo từ khóa trên Win AG',
      relevanceScore: 88,
      discoveryOrigin: 'SMART_QUERY',
    },
  ];

  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName: 'threads-main',
    headless: config.headless,
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto(`https://www.threads.com/search?q=${encodeURIComponent(query)}&serp_type=default`, {
      waitUntil: 'domcontentloaded',
      timeout: 14_000,
    });
    await randomDelayMs(1600, 2400);

    const title = await page.title().catch(() => '');
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 1200) || '').catch(() => '');
    const guard = detectCheckpointOrCaptcha({ url: page.url(), title, bodyText, platform: 'THREADS' });
    if (guard.blocked) {
      return { candidates, warning: guard.reason || undefined };
    }

    const rawLinks = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/@"]'));
      return anchors.slice(0, 30).map((a) => ({
        href: (a as HTMLAnchorElement).href,
        text: (a as HTMLElement).innerText || '',
      }));
    });

    candidates.push(
      ...extractThreadsSearchItems({
        rawLinks,
        keywords: job.keywords,
        limit: Math.max(2, job.limitPerPlatform - 1),
      })
    );
    return { candidates };
  } catch {
    return { candidates };
  } finally {
    await context.close().catch(() => undefined);
  }
}

export async function executeWorkerDiscoveryJob(
  job: SocialWorkerDiscoveryJobDto,
  config: CrawlerConfig
): Promise<{ candidates: SocialWorkerDiscoveryCandidate[]; warnings: string[] }> {
  const primary = job.keywords.slice(0, 3).join(' ');
  const query = job.marketSegment === 'OVERSEAS_VIET' ? `${primary} việt kiều` : primary;
  const candidates: SocialWorkerDiscoveryCandidate[] = [];
  const warnings: string[] = [];

  const ytPromise = job.platforms.includes('YOUTUBE') ? discoverYouTubeViaWinAg(job, query) : Promise.resolve([]);

  if (job.platforms.includes('FACEBOOK')) {
    const fb = await discoverFacebookGroupsViaWinAg(job, config, query);
    candidates.push(...fb.candidates);
    if (fb.warning) warnings.push(fb.warning);
  }

  if (job.platforms.includes('TIKTOK')) {
    const tt = await discoverTikTokViaWinAg(job, config, query);
    candidates.push(...tt.candidates);
    if (tt.warning) warnings.push(tt.warning);
  }

  if (job.platforms.includes('THREADS')) {
    const th = await discoverThreadsViaWinAg(job, config, query);
    candidates.push(...th.candidates);
    if (th.warning) warnings.push(th.warning);
  }

  const yt = await ytPromise;
  candidates.push(...yt);

  return { candidates, warnings };
}
