import type { FastifyInstance } from 'fastify';
import {
  SOCIAL_PLATFORMS,
  type BulkCreateSocialSourcesRequest,
  type BulkCreateSocialSourcesResponse,
  type DiscoveredSocialSourceCandidate,
  type DiscoverSocialSourcesRequest,
  type DiscoverSocialSourcesResponse,
  type SocialCrawlSourceDto,
  type SocialPlatform,
  removeVietnameseTones,
} from '@mos-lab/shared';
import { createSocialSource } from './academy-social-admin.service.js';
import { enqueueDiscoveryJob } from './academy-social-discovery-broker.js';
import { AcademySocialError } from './academy-social-queue.service.js';

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

function stripTags(html: string): string {
  return html
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function decodeDuckDuckGoTargetUrl(rawHref: string): string {
  const trimmed = rawHref.trim();
  if (!trimmed) return '';
  const normalizedHref = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalizedHref, 'https://html.duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) return uddg;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
  } catch {
    // ignore malformed URL
  }
  return '';
}

export function parseDuckDuckGoHtmlResults(html: string): SearchHit[] {
  const results: SearchHit[] = [];
  const anchorRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const matches = [...html.matchAll(anchorRegex)];

  for (let i = 0; i < matches.length && results.length < 12; i += 1) {
    const match = matches[i];
    const url = decodeDuckDuckGoTargetUrl(match[1] || '');
    const title = stripTags(match[2] || '');
    if (!url || !title) continue;

    const startIdx = match.index ?? 0;
    const endIdx = matches[i + 1]?.index ?? Math.min(html.length, startIdx + 1800);
    const slice = html.slice(startIdx, endIdx);
    const snippetMatch = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(slice);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : '';

    results.push({ title, url, snippet });
  }

  return results;
}

export function normalizeFacebookGroupUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!/(\.|^)facebook\.com$/i.test(parsed.hostname)) return null;
    const match = /^\/groups\/([^/?#]+)/i.exec(parsed.pathname);
    if (!match) return null;
    const slug = match[1].trim();
    if (!slug || ['feed', 'discover', 'joins', 'search'].includes(slug.toLowerCase())) return null;
    return `https://www.facebook.com/groups/${slug}`;
  } catch {
    return null;
  }
}

const THREADS_RESERVED_HANDLES = new Set(['login', 'accounts', 'search', 'explore', 'about', 'privacy', 'terms']);

export function normalizeThreadsProfileUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (!/(\.|^)threads\.(?:com|net)$/i.test(parsed.hostname)) return null;
    const match = /^\/@([^/?#]+)/i.exec(parsed.pathname);
    if (!match) return null;
    const handle = match[1].trim();
    if (!handle || THREADS_RESERVED_HANDLES.has(handle.toLowerCase())) return null;
    return `https://www.threads.com/@${handle}`;
  } catch {
    return null;
  }
}

export function parseGoogleNewsRssDiscovery(xml: string): Array<{ title: string; url: string; sourceName: string }> {
  const items: Array<{ title: string; url: string; sourceName: string }> = [];
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks.slice(0, 8)) {
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(block);
    const linkMatch = /<link[^>]*>([\s\S]*?)<\/link>/i.exec(block);
    const sourceMatch = /<source[^>]*>([\s\S]*?)<\/source>/i.exec(block);
    const title = titleMatch ? stripTags(titleMatch[1]) : '';
    const url = linkMatch ? stripTags(linkMatch[1]) : '';
    const sourceName = sourceMatch ? stripTags(sourceMatch[1]) : 'Blog / Tin tức';
    if (title && /^https?:\/\//i.test(url)) {
      items.push({ title, url, sourceName });
    }
  }
  return items;
}

async function fetchDuckDuckGoSearch(query: string): Promise<SearchHit[]> {
  const endpoint = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(endpoint, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Search HTTP ${res.status}`);
  const html = await res.text();
  return parseDuckDuckGoHtmlResults(html);
}

function scoreRelevance(text: string, keywords: string[], baseScore: number, isOverseasMode: boolean): number {
  const norm = removeVietnameseTones(text).toLowerCase();
  let score = baseScore;
  for (const kw of keywords) {
    const kwNorm = removeVietnameseTones(kw).toLowerCase().trim();
    if (kwNorm && norm.includes(kwNorm)) score += 6;
  }
  if (isOverseasMode && /(viet kieu|my|uc|canada|nuoc ngoai|dinh cu)/.test(norm)) {
    score += 8;
  }
  return Math.max(40, Math.min(98, score));
}

function buildTargetKey(platform: string, targetUrlOrQuery: string): string {
  return `${platform.toUpperCase()}::${targetUrlOrQuery.trim().toLowerCase().replace(/\/+$/, '')}`;
}

export async function discoverSocialCrawlSources(
  fastify: FastifyInstance,
  input: DiscoverSocialSourcesRequest
): Promise<DiscoverSocialSourcesResponse> {
  const keywords = [...new Set((input.keywords || []).map((k) => String(k).trim()).filter(Boolean))].slice(0, 10);
  if (keywords.length === 0) {
    throw new AcademySocialError('Vui lòng nhập ít nhất 1 từ khóa để tìm nguồn crawl.');
  }

  const validPlatformSet = new Set<SocialPlatform>(SOCIAL_PLATFORMS);
  const requestedPlatforms = (
    input.platforms && input.platforms.length > 0 ? input.platforms : [...SOCIAL_PLATFORMS]
  ).filter((p): p is SocialPlatform => validPlatformSet.has(p));
  const limitPerPlatform = Math.max(2, Math.min(8, Number(input.limitPerPlatform) || 5));
  const marketSegment = input.marketSegment || 'ALL';
  const isOverseas = marketSegment === 'OVERSEAS_VIET';

  const existingRows = fastify.prisma?.crm?.crmSocialCrawlSource?.findMany
    ? await fastify.prisma.crm.crmSocialCrawlSource.findMany({
        select: { platform: true, targetUrlOrQuery: true },
      })
    : [];
  const existingKeySet = new Set(existingRows.map((r) => buildTargetKey(r.platform, r.targetUrlOrQuery)));

  const primaryPhrase = keywords.slice(0, 3).join(' ');
  const overseasSuffix = isOverseas ? ' việt kiều đi Mỹ Úc' : '';
  const querySummary = `${primaryPhrase}${overseasSuffix}`.trim();

  const candidates: DiscoveredSocialSourceCandidate[] = [];
  const warnings: string[] = [];

  // 1. Prefer live Playwright + residential search executed by an online Win AG worker node
  const recentThreshold = new Date(Date.now() - 3 * 60 * 1000);
  const onlineWorker = fastify.prisma?.crm?.crmSocialWorkerNode?.findFirst
    ? await fastify.prisma.crm.crmSocialWorkerNode.findFirst({
        where: {
          lastHeartbeatAt: { gte: recentThreshold },
        },
        select: { workerKey: true },
      })
    : null;

  let handledLiveByWorker = false;
  if (onlineWorker) {
    const { promise } = enqueueDiscoveryJob({
      keywords,
      platforms: requestedPlatforms,
      marketSegment,
      limitPerPlatform,
    });
    const workerResult = await promise;
    if (workerResult) {
      handledLiveByWorker = true;
      for (const c of workerResult.candidates) {
        candidates.push({
          ...c,
          alreadyAdded: existingKeySet.has(buildTargetKey(c.platform, c.targetUrlOrQuery)),
        });
      }
      warnings.push(...workerResult.warnings);
    } else {
      warnings.push('Worker Win AG đang bận quét bài nên tạm chuyển sang chế độ gợi ý nhanh.');
    }
  }

  const workerReturnedThreads = candidates.some((c) => c.platform === 'THREADS');
  const tasks: Array<Promise<void>> = [];

  if (requestedPlatforms.includes('FACEBOOK') && !handledLiveByWorker) {
    tasks.push(
      (async () => {
        try {
          const hits = await fetchDuckDuckGoSearch(`site:facebook.com/groups ${querySummary}`);
          const seenGroups = new Set<string>();
          for (const hit of hits) {
            const groupUrl = normalizeFacebookGroupUrl(hit.url);
            if (!groupUrl || seenGroups.has(groupUrl)) continue;
            seenGroups.add(groupUrl);
            candidates.push({
              candidateKey: `fb-${seenGroups.size}-${groupUrl}`,
              name: `FB Group · ${hit.title.replace(/\s*\|\s*Facebook.*$/i, '').slice(0, 110)}`,
              platform: 'FACEBOOK',
              sourceType: 'FB_GROUP',
              targetUrlOrQuery: groupUrl,
              suggestedKeywords: keywords,
              intervalMinutes: 25,
              priority: 90,
              browserProfileName: 'fb-main',
              snippet: hit.snippet || 'Tìm thấy trực tiếp từ tìm kiếm Facebook Groups',
              relevanceScore: scoreRelevance(`${hit.title} ${hit.snippet}`, keywords, 80, isOverseas),
              discoveryOrigin: 'LIVE_SEARCH',
              alreadyAdded: existingKeySet.has(buildTargetKey('FACEBOOK', groupUrl)),
            });
            if (seenGroups.size >= limitPerPlatform) break;
          }
          if (seenGroups.size === 0) {
            warnings.push(
              'Tìm kiếm trực tiếp chưa trả về URL Facebook Group công khai nào cho cụm từ khóa này (có thể thử từ khóa ngắn hơn như "hội nối mi", "học nối mi").'
            );
          }
        } catch {
          warnings.push('Không thể truy vấn tìm kiếm Facebook Groups lúc này (bị giới hạn tạm thời).');
        }
      })()
    );
  }

  if (requestedPlatforms.includes('TIKTOK') && !handledLiveByWorker) {
    tasks.push(
      (async () => {
        const smartQuery = `${primaryPhrase}${isOverseas ? ' đi nước ngoài' : ''}`.trim();
        candidates.push({
          candidateKey: `tt-query-${smartQuery}`,
          name: `TikTok · Từ khóa "${smartQuery}"`,
          platform: 'TIKTOK',
          sourceType: 'TIKTOK_KEYWORD',
          targetUrlOrQuery: smartQuery,
          suggestedKeywords: keywords,
          intervalMinutes: 30,
          priority: 85,
          browserProfileName: 'tiktok-main',
          snippet: 'Từ khóa quét trực tiếp trên ô tìm kiếm TikTok bằng Playwright profile win-ag',
          relevanceScore: 86,
          discoveryOrigin: 'SMART_QUERY',
          alreadyAdded: existingKeySet.has(buildTargetKey('TIKTOK', smartQuery)),
        });

        try {
          const hits = await fetchDuckDuckGoSearch(`site:tiktok.com ${primaryPhrase}`);
          let count = 0;
          for (const hit of hits) {
            if (!hit.url.includes('tiktok.com/')) continue;
            const cleanUrl = hit.url.split('?')[0];
            candidates.push({
              candidateKey: `tt-live-${count}-${cleanUrl}`,
              name: `TikTok · ${hit.title.replace(/\s*\|\s*TikTok.*$/i, '').slice(0, 110)}`,
              platform: 'TIKTOK',
              sourceType: 'TIKTOK_KEYWORD',
              targetUrlOrQuery: cleanUrl,
              suggestedKeywords: keywords,
              intervalMinutes: 45,
              priority: 75,
              browserProfileName: 'tiktok-main',
              snippet: hit.snippet || 'Kênh/Chủ đề TikTok nổi bật khớp từ khóa',
              relevanceScore: scoreRelevance(`${hit.title} ${hit.snippet}`, keywords, 74, isOverseas),
              discoveryOrigin: 'LIVE_SEARCH',
              alreadyAdded: existingKeySet.has(buildTargetKey('TIKTOK', cleanUrl)),
            });
            count += 1;
            if (count >= limitPerPlatform - 1) break;
          }
        } catch {
          // Smart query candidate is already added
        }
      })()
    );
  }

  if (requestedPlatforms.includes('THREADS') && (!handledLiveByWorker || !workerReturnedThreads)) {
    tasks.push(
      (async () => {
        const smartQuery = `${primaryPhrase}${isOverseas ? ' đi nước ngoài' : ''}`.trim();
        candidates.push({
          candidateKey: `th-query-${smartQuery}`,
          name: `Threads · Từ khóa "${smartQuery}"`,
          platform: 'THREADS',
          sourceType: 'THREADS_KEYWORD',
          targetUrlOrQuery: smartQuery,
          suggestedKeywords: keywords,
          intervalMinutes: 30,
          priority: 84,
          browserProfileName: 'threads-main',
          snippet: 'Từ khóa quét trực tiếp trên Threads Search bằng Playwright profile win-ag',
          relevanceScore: 86,
          discoveryOrigin: 'SMART_QUERY',
          alreadyAdded: existingKeySet.has(buildTargetKey('THREADS', smartQuery)),
        });

        try {
          const hits = await fetchDuckDuckGoSearch(`(site:threads.com OR site:threads.net) ${primaryPhrase}`);
          const seenProfiles = new Set<string>();
          for (const hit of hits) {
            const profileUrl = normalizeThreadsProfileUrl(hit.url);
            if (!profileUrl || seenProfiles.has(profileUrl)) continue;
            seenProfiles.add(profileUrl);
            candidates.push({
              candidateKey: `th-live-${seenProfiles.size}-${profileUrl}`,
              name: `Threads · ${hit.title.replace(/\s*(?:\||•|-)\s*Threads.*$/i, '').slice(0, 105)}`,
              platform: 'THREADS',
              sourceType: 'THREADS_KEYWORD',
              targetUrlOrQuery: profileUrl,
              suggestedKeywords: keywords,
              intervalMinutes: 45,
              priority: 76,
              browserProfileName: 'threads-main',
              snippet: hit.snippet || 'Tài khoản/Chủ đề Threads nổi bật khớp từ khóa',
              relevanceScore: scoreRelevance(`${hit.title} ${hit.snippet}`, keywords, 74, isOverseas),
              discoveryOrigin: 'LIVE_SEARCH',
              alreadyAdded: existingKeySet.has(buildTargetKey('THREADS', profileUrl)),
            });
            if (seenProfiles.size >= limitPerPlatform - 1) break;
          }
        } catch {
          // Smart query candidate is already added
        }
      })()
    );
  }

  if (requestedPlatforms.includes('YOUTUBE') && !handledLiveByWorker) {
    tasks.push(
      (async () => {
        const ytQuery = `${primaryPhrase} nối mi`.trim();
        candidates.push({
          candidateKey: `yt-query-${ytQuery}`,
          name: `YouTube · Quét bình luận "${ytQuery}"`,
          platform: 'YOUTUBE',
          sourceType: 'YOUTUBE_QUERY',
          targetUrlOrQuery: ytQuery,
          suggestedKeywords: keywords,
          intervalMinutes: 30,
          priority: 82,
          browserProfileName: null,
          snippet: 'Quét bình luận hỏi đáp mới nhất trên video YouTube qua YouTube Data API v3',
          relevanceScore: 84,
          discoveryOrigin: 'SMART_QUERY',
          alreadyAdded: existingKeySet.has(buildTargetKey('YOUTUBE', ytQuery)),
        });

        const ytApiKey = process.env.YOUTUBE_API_KEY?.trim();
        if (ytApiKey) {
          try {
            const url = new URL('https://www.googleapis.com/youtube/v3/search');
            url.searchParams.set('part', 'snippet');
            url.searchParams.set('type', 'video');
            url.searchParams.set('maxResults', String(Math.min(4, limitPerPlatform)));
            url.searchParams.set('q', querySummary);
            url.searchParams.set('relevanceLanguage', 'vi');
            url.searchParams.set('key', ytApiKey);
            const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
            if (res.ok) {
              const json = (await res.json()) as {
                items?: Array<{ snippet?: { title?: string; channelTitle?: string } }>;
              };
              for (const item of json.items || []) {
                const title = item.snippet?.title?.trim();
                if (!title) continue;
                candidates.push({
                  candidateKey: `yt-api-${title.slice(0, 40)}`,
                  name: `YouTube Chủ đề · ${title.slice(0, 100)}`,
                  platform: 'YOUTUBE',
                  sourceType: 'YOUTUBE_QUERY',
                  targetUrlOrQuery: title.slice(0, 120),
                  suggestedKeywords: keywords,
                  intervalMinutes: 45,
                  priority: 78,
                  browserProfileName: null,
                  snippet: `Kênh: ${item.snippet?.channelTitle || 'YouTube'} (Xác thực từ YouTube API)`,
                  relevanceScore: scoreRelevance(title, keywords, 78, isOverseas),
                  discoveryOrigin: 'YOUTUBE_API',
                  alreadyAdded: existingKeySet.has(buildTargetKey('YOUTUBE', title.slice(0, 120))),
                });
              }
            }
          } catch {
            // Non-fatal
          }
        }
      })()
    );
  }

  if (requestedPlatforms.includes('WEBSITE')) {
    tasks.push(
      (async () => {
        const forumQuery = `site:webtretho.com OR site:reddit.com "${keywords[0]}"`;
        candidates.push({
          candidateKey: `web-query-${forumQuery}`,
          name: `Diễn đàn · Webtretho & Reddit ("${keywords[0]}")`,
          platform: 'WEBSITE',
          sourceType: 'WEB_SEARCH',
          targetUrlOrQuery: forumQuery,
          suggestedKeywords: keywords,
          intervalMinutes: 60,
          priority: 76,
          browserProfileName: null,
          snippet: 'Quét các chủ đề hỏi đáp trên diễn đàn Webtretho & Reddit',
          relevanceScore: 80,
          discoveryOrigin: 'SMART_QUERY',
          alreadyAdded: existingKeySet.has(buildTargetKey('WEBSITE', forumQuery)),
        });

        try {
          const hits = await fetchDuckDuckGoSearch(`(diễn đàn OR hỏi đáp OR webtretho OR reddit) ${querySummary}`);
          let count = 0;
          for (const hit of hits) {
            const domainQuery = `site:${new URL(hit.url).hostname} ${keywords[0]}`;
            if (candidates.some((c) => c.targetUrlOrQuery === domainQuery)) continue;
            candidates.push({
              candidateKey: `web-live-${count}-${domainQuery}`,
              name: `Website · ${new URL(hit.url).hostname} (${hit.title.slice(0, 60)})`,
              platform: 'WEBSITE',
              sourceType: 'WEB_SEARCH',
              targetUrlOrQuery: domainQuery,
              suggestedKeywords: keywords,
              intervalMinutes: 60,
              priority: 72,
              browserProfileName: null,
              snippet: hit.snippet || hit.url,
              relevanceScore: scoreRelevance(`${hit.title} ${hit.snippet}`, keywords, 72, isOverseas),
              discoveryOrigin: 'LIVE_SEARCH',
              alreadyAdded: existingKeySet.has(buildTargetKey('WEBSITE', domainQuery)),
            });
            count += 1;
            if (count >= limitPerPlatform - 1) break;
          }
        } catch {
          // Non-fatal
        }
      })()
    );
  }

  if (requestedPlatforms.includes('BLOG')) {
    tasks.push(
      (async () => {
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(querySummary)}&hl=vi&gl=VN&ceid=VN:vi`;
        let liveRssHits = 0;
        try {
          const res = await fetch(rssUrl, { signal: AbortSignal.timeout(8_000) });
          if (res.ok) {
            const xml = await res.text();
            const parsed = parseGoogleNewsRssDiscovery(xml);
            liveRssHits = parsed.length;
          }
        } catch {
          // Non-fatal
        }

        candidates.push({
          candidateKey: `blog-rss-${rssUrl}`,
          name: `Blog / RSS · Theo dõi "${querySummary}"`,
          platform: 'BLOG',
          sourceType: 'WEB_RSS',
          targetUrlOrQuery: rssUrl,
          suggestedKeywords: keywords,
          intervalMinutes: 60,
          priority: 70,
          browserProfileName: null,
          snippet:
            liveRssHits > 0
              ? `RSS đang hoạt động (tìm thấy ${liveRssHits} bài viết/blog mới nhất khớp từ khóa)`
              : 'Nguồn Google News RSS tự động cập nhật bài blog & tin tức mới',
          relevanceScore: liveRssHits > 0 ? 84 : 72,
          discoveryOrigin: 'RSS_FEED',
          alreadyAdded: existingKeySet.has(buildTargetKey('BLOG', rssUrl)),
        });
      })()
    );
  }

  await Promise.all(tasks);

  // Deduplicate candidates by platform + normalized target
  const deduped = new Map<string, DiscoveredSocialSourceCandidate>();
  for (const item of candidates) {
    const key = buildTargetKey(item.platform, item.targetUrlOrQuery);
    const existing = deduped.get(key);
    if (!existing || item.relevanceScore > existing.relevanceScore) {
      deduped.set(key, item);
    }
  }

  const sorted = [...deduped.values()].sort((a, b) => {
    if (a.alreadyAdded !== b.alreadyAdded) return a.alreadyAdded ? 1 : -1;
    return b.relevanceScore - a.relevanceScore;
  });

  return {
    querySummary,
    candidates: sorted,
    warnings,
  };
}

export async function bulkCreateSocialSources(
  fastify: FastifyInstance,
  staffId: number,
  input: BulkCreateSocialSourcesRequest
): Promise<BulkCreateSocialSourcesResponse> {
  const items = Array.isArray(input.items) ? input.items.slice(0, 30) : [];
  if (items.length === 0) {
    throw new AcademySocialError('Vui lòng chọn ít nhất 1 nguồn crawl để thêm.');
  }

  const existingRows = await fastify.prisma.crm.crmSocialCrawlSource.findMany({
    select: { platform: true, targetUrlOrQuery: true },
  });
  const existingKeys = new Set(existingRows.map((r) => buildTargetKey(r.platform, r.targetUrlOrQuery)));

  const created: SocialCrawlSourceDto[] = [];
  let skippedDuplicates = 0;

  for (const item of items) {
    const key = buildTargetKey(item.platform, item.targetUrlOrQuery);
    if (existingKeys.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    const row = await createSocialSource(fastify, staffId, item);
    existingKeys.add(key);
    created.push(row);
  }

  return { created, skippedDuplicates };
}
