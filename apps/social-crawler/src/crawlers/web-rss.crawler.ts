import { createHash } from 'node:crypto';
import type { SocialCrawlSourceDto, SocialWorkerIngestItem } from '@mos-lab/shared';

function decodeHtmlEntities(text: string): string {
  return text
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

function extractTagValue(block: string, tagName: string): string {
  const match = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i').exec(block);
  return match ? decodeHtmlEntities(match[1]) : '';
}

export function parseRssFeedXml(params: {
  xml: string;
  source: Pick<SocialCrawlSourceDto, 'id' | 'platform' | 'keywords'>;
}): SocialWorkerIngestItem[] {
  const items: SocialWorkerIngestItem[] = [];
  const itemMatches = params.xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  const lowerKws = params.source.keywords.map((k) => k.toLowerCase()).filter(Boolean);

  for (const block of itemMatches.slice(0, 25)) {
    const title = extractTagValue(block, 'title');
    const description =
      extractTagValue(block, 'description') || extractTagValue(block, 'summary') || extractTagValue(block, 'content');
    let link = extractTagValue(block, 'link');
    if (!link) {
      const hrefMatch = /<link[^>]+href=["']([^"']+)["']/i.exec(block);
      link = hrefMatch?.[1] || '';
    }
    const pubDateRaw =
      extractTagValue(block, 'pubDate') || extractTagValue(block, 'published') || extractTagValue(block, 'updated');
    const author = extractTagValue(block, 'author') || extractTagValue(block, 'dc:creator') || null;
    const content = [title, description].filter(Boolean).join(' — ').trim();
    if (!link || content.length < 15) continue;

    const lower = content.toLowerCase();
    if (lowerKws.length > 0 && !lowerKws.some((kw) => lower.includes(kw)) && !lower.includes('mi')) {
      continue;
    }

    const hashId = createHash('sha1').update(link).digest('hex').slice(0, 24);
    const parsedDate = pubDateRaw ? new Date(pubDateRaw) : null;

    items.push({
      sourceId: params.source.id,
      platform: params.source.platform,
      externalPostId: `web-${hashId}`,
      postUrl: link,
      threadTitle: title.slice(0, 280) || null,
      content: content.slice(0, 2000),
      authorName: author?.slice(0, 120) || null,
      publishedAt: parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : null,
      language: 'vi',
    });
  }

  return items;
}

export async function crawlWebOrRssSource(source: SocialCrawlSourceDto): Promise<SocialWorkerIngestItem[]> {
  let targetUrl = source.targetUrlOrQuery.trim();
  if (source.sourceType === 'WEB_SEARCH' && !targetUrl.startsWith('http')) {
    targetUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(targetUrl)}&hl=vi&gl=VN&ceid=VN:vi`;
  }
  if (!/^https?:\/\//i.test(targetUrl)) return [];

  const res = await fetch(targetUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WingsSocialRadar/1.0)' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Web/RSS fetch failed HTTP ${res.status}`);
  }
  const body = await res.text();
  return parseRssFeedXml({ xml: body, source });
}
