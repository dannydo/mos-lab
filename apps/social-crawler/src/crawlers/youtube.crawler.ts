import type { SocialCrawlSourceDto, SocialWorkerIngestItem } from '@mos-lab/shared';

interface YouTubeSearchItem {
  id?: { videoId?: string };
  snippet?: { title?: string; publishedAt?: string };
}

interface YouTubeCommentThread {
  id?: string;
  snippet?: {
    topLevelComment?: {
      id?: string;
      snippet?: {
        textOriginal?: string;
        textDisplay?: string;
        authorDisplayName?: string;
        authorChannelUrl?: string;
        publishedAt?: string;
      };
    };
  };
}

export function mapYouTubeCommentsToIngestItems(params: {
  sourceId: number;
  videoId: string;
  videoTitle?: string;
  threads: YouTubeCommentThread[];
  keywords: string[];
}): SocialWorkerIngestItem[] {
  const results: SocialWorkerIngestItem[] = [];
  const lowerKws = params.keywords.map((k) => k.toLowerCase()).filter(Boolean);

  for (const thread of params.threads) {
    const comment = thread.snippet?.topLevelComment?.snippet;
    const commentId = thread.snippet?.topLevelComment?.id || thread.id;
    const text = (comment?.textOriginal || comment?.textDisplay || '').trim();
    if (!commentId || text.length < 12) continue;

    const lower = text.toLowerCase();
    const isQuestion = text.includes('?') || /\b(học|keo|mi|tư vấn|giá|bao lâu|ở đâu|chị ơi|cô ơi)\b/i.test(lower);
    const matchesKeyword = lowerKws.length === 0 || lowerKws.some((kw) => lower.includes(kw));
    if (!isQuestion && !matchesKeyword) continue;

    results.push({
      sourceId: params.sourceId,
      platform: 'YOUTUBE',
      externalPostId: `yt-${commentId}`,
      postUrl: `https://www.youtube.com/watch?v=${params.videoId}&lc=${commentId}`,
      threadTitle: params.videoTitle || null,
      content: text.slice(0, 2000),
      authorName: comment?.authorDisplayName || null,
      authorProfileUrl: comment?.authorChannelUrl || null,
      publishedAt: comment?.publishedAt || null,
      language: 'vi',
    });
  }

  return results;
}

export async function crawlYouTubeSource(
  source: SocialCrawlSourceDto,
  apiKey: string
): Promise<SocialWorkerIngestItem[]> {
  if (!apiKey) return [];

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('order', 'date');
  searchUrl.searchParams.set('maxResults', '5');
  searchUrl.searchParams.set('q', source.targetUrlOrQuery);
  searchUrl.searchParams.set('relevanceLanguage', 'vi');
  searchUrl.searchParams.set('key', apiKey);

  const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(10_000) });
  if (!searchRes.ok) {
    throw new Error(`YouTube search API error HTTP ${searchRes.status}`);
  }
  const searchJson = (await searchRes.json()) as { items?: YouTubeSearchItem[] };
  const videos = (searchJson.items || []).filter((item) => item.id?.videoId);

  const collected: SocialWorkerIngestItem[] = [];
  for (const video of videos) {
    const videoId = video.id?.videoId;
    if (!videoId) continue;

    const commentUrl = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
    commentUrl.searchParams.set('part', 'snippet');
    commentUrl.searchParams.set('order', 'time');
    commentUrl.searchParams.set('maxResults', '25');
    commentUrl.searchParams.set('videoId', videoId);
    commentUrl.searchParams.set('key', apiKey);

    const commentRes = await fetch(commentUrl, { signal: AbortSignal.timeout(10_000) });
    if (!commentRes.ok) continue;
    const commentJson = (await commentRes.json()) as { items?: YouTubeCommentThread[] };
    collected.push(
      ...mapYouTubeCommentsToIngestItems({
        sourceId: source.id,
        videoId,
        videoTitle: video.snippet?.title,
        threads: commentJson.items || [],
        keywords: source.keywords,
      })
    );
  }

  return collected;
}
