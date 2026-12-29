'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { extractYouTubeVideos, type YouTubeVideo } from '../utils/youtubeLinks';

function stopBubble(event: React.SyntheticEvent) {
  event.stopPropagation();
}

function VideoCard({ video }: { video: YouTubeVideo }) {
  const { id, shorts, start } = video;
  const card = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [info, setInfo] = useState<Awaited<ReturnType<typeof apiClient.chat.getYouTubeMetadata>>>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      void apiClient.chat.getYouTubeMetadata(id).then((result) => {
        if (active) setInfo(result);
      });
    };
    let observer: IntersectionObserver | undefined;
    if (card.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          observer?.disconnect();
          load();
        },
        { rootMargin: '300px' }
      );
      observer.observe(card.current);
    } else {
      load();
    }
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [id]);

  const source = shorts ? 'YouTube Shorts' : 'YouTube';
  const title = info?.title || source;
  const startParam = start ? `&start=${start}` : '';

  return (
    <div
      ref={card}
      className={`mt-2 first:mt-0 max-w-full overflow-hidden rounded-xl border border-current/15 bg-current/5 text-left leading-normal ${shorts ? 'w-[216px]' : 'w-[384px]'}`}
      onClick={stopBubble}
      onDoubleClick={stopBubble}
      onTouchStart={stopBubble}
      onTouchMove={stopBubble}
      onTouchEnd={stopBubble}
    >
      <div className={`relative overflow-hidden bg-black ${shorts ? 'aspect-[9/16]' : 'aspect-video min-h-[200px]'}`}>
        {playing ? (
          <iframe
            title={title}
            className="absolute inset-0 size-full border-0"
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1${startParam}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            aria-label={`Phát ${title}`}
            className="group/play absolute inset-0 flex size-full cursor-pointer items-center justify-center overflow-hidden"
            onClick={() => setPlaying(true)}
          >
            {!coverFailed && (
              <img
                src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() => setCoverFailed(true)}
                className={`absolute size-full object-cover ${shorts ? 'scale-[1.3334]' : ''}`}
              />
            )}
            <span className="relative flex h-10 w-14 items-center justify-center rounded-xl bg-red-600 text-white shadow-md transition-transform group-hover/play:scale-110">
              <Play size={21} fill="currentColor" />
            </span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-1 px-2.5 py-2">
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Mở trên YouTube: ${title}`}
          className="min-w-0 flex-1 text-inherit hover:underline"
        >
          <span className="line-clamp-2 break-words text-[13px] font-semibold">{title}</span>
          <span className="mt-0.5 flex items-center gap-1 text-[11px] opacity-75">
            <span className="truncate">{info?.channel ? `${info.channel} · ${source}` : 'Mở trên YouTube'}</span>
            <ExternalLink size={11} className="shrink-0" />
          </span>
        </a>
        {playing && (
          <button
            type="button"
            aria-label="Đóng trình phát"
            className="shrink-0 cursor-pointer rounded-full p-2 hover:bg-current/10"
            onClick={() => setPlaying(false)}
          >
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

interface PreviewProps {
  message: { id: string; text: string; isDeleted?: boolean };
  children: React.ReactNode;
}

export function MosChatYouTubePreview({ message, children }: PreviewProps) {
  const { id, text, isDeleted } = message;
  const videos = React.useMemo(() => (isDeleted || !text ? [] : extractYouTubeVideos(text)), [text, isDeleted]);
  if (!videos.length) return children;

  const linkOnly = videos.length === 1 && text.trim() === videos[0].url;
  return (
    <>
      {!linkOnly && children}
      {videos.map((video) => (
        <VideoCard key={`${id}:${video.id}:${video.start}`} video={video} />
      ))}
    </>
  );
}
