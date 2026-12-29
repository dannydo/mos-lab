export interface YouTubeVideo {
  id: string;
  url: string;
  shorts: boolean;
  start: number;
}

function parseStart(value: string): number {
  const time = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!time) return 0;
  const seconds = Number(time[1] || 0) * 3600 + Number(time[2] || 0) * 60 + Number(time[3] || 0);
  return Number.isSafeInteger(seconds) ? seconds : 0;
}

function parseVideo(raw: string): YouTubeVideo | null {
  let url: URL;
  try {
    url = new URL(raw.replace(/&amp;/gi, '&').replace(/[.,!?;:…]+$/, ''));
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;

  const path = url.pathname.replace(/\/$/, '');
  let id: string | null | undefined;
  if (/^(www\.)?youtu\.be$/.test(url.hostname)) {
    id = path.slice(1);
  } else if (/^(www\.|m\.|music\.)?youtube\.com$/.test(url.hostname)) {
    id = path === '/watch' ? url.searchParams.get('v') : path.match(/^\/(?:shorts|embed|live)\/([^/]+)$/)?.[1];
  } else if (/^(www\.)?youtube-nocookie\.com$/.test(url.hostname)) {
    id = path.match(/^\/embed\/([^/]+)$/)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;

  const at =
    url.searchParams.get('t') ?? url.searchParams.get('start') ?? new URLSearchParams(url.hash.slice(1)).get('t');
  return { id, url: url.href, shorts: path.startsWith('/shorts/'), start: parseStart(at ?? '') };
}

export function extractYouTubeVideos(text: string): YouTubeVideo[] {
  if (!/youtu\.be|youtube(?:-nocookie)?\.com/i.test(text)) return [];
  const videos = new Map<string, YouTubeVideo>();
  const urls = text.matchAll(/https?:\/\/[^\s<>)"'\]‘’“”\x60]+/gi);
  for (const [raw] of urls) {
    const video = parseVideo(raw);
    if (!video || videos.has(video.id)) continue;
    videos.set(video.id, video);
    if (videos.size === 3) break;
  }
  return [...videos.values()];
}
