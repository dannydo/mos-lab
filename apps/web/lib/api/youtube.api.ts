interface YouTubeMetadata {
  title: string;
  channel: string;
}

const previews = new Map<string, Promise<YouTubeMetadata | null>>();

async function requestMetadata(id: string): Promise<YouTubeMetadata | null> {
  const params = new URLSearchParams({ url: `https://www.youtube.com/watch?v=${id}`, format: 'json' });
  // Public oEmbed request. Keep mOS auth headers and conversation URLs out of it.
  const response = await fetch(`https://www.youtube.com/oembed?${params}`, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const data = await response.json();
  if (typeof data?.title !== 'string') return null;
  return { title: data.title.trim(), channel: typeof data.author_name === 'string' ? data.author_name.trim() : '' };
}

export function getYouTubeMetadata(id: string): Promise<YouTubeMetadata | null> {
  if (!/^[\w-]{11}$/.test(id)) return Promise.resolve(null);
  const cached = previews.get(id);
  if (cached) return cached;

  const request = requestMetadata(id).catch(() => null);
  previews.set(id, request);
  if (previews.size > 100) previews.delete(previews.keys().next().value!);
  void request.then((data) => {
    if (!data && previews.get(id) === request) previews.delete(id);
  });
  return request;
}
