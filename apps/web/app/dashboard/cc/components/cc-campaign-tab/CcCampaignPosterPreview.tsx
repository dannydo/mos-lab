'use client';

import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { AppIcon } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

interface CcCampaignPosterPreviewProps {
  posterUrl?: string | null;
  posterFileName?: string | null;
  className?: string;
}

export function CcCampaignPosterPreview({
  posterUrl,
  posterFileName,
  className = '',
}: CcCampaignPosterPreviewProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    let createdBlobUrl: string | null = null;
    setLoadError(false);

    if (!posterUrl) {
      setResolvedSrc(null);
      return undefined;
    }

    if (/^https?:\/\//i.test(posterUrl) || posterUrl.startsWith('data:')) {
      setResolvedSrc(posterUrl);
      return undefined;
    }

    if (posterUrl.startsWith('/cc/campaigns/posters/')) {
      apiClient.ccCampaigns
        .fetchPosterBlob(posterUrl)
        .then((blob) => {
          if (!active) return;
          createdBlobUrl = URL.createObjectURL(blob);
          setResolvedSrc(createdBlobUrl);
        })
        .catch(() => {
          if (active) setLoadError(true);
        });
    } else {
      setResolvedSrc(posterUrl);
    }

    return () => {
      active = false;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [posterUrl]);

  if (!posterUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50/80 dark:bg-white/[0.03] px-3 py-5 text-center text-xs text-slate-500 dark:text-slate-400 ${className}`}
      >
        <AppIcon icon={ImageIcon} size="md" className="mb-1.5 opacity-60" />
        <span>Chưa đính kèm poster chiến dịch</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 px-3 py-4 text-center text-xs text-amber-700 dark:text-amber-300 ${className}`}
      >
        <AppIcon icon={ImageIcon} size="md" className="mb-1" />
        <span className="font-medium truncate max-w-full">{posterFileName || posterUrl}</span>
        <span className="opacity-80 mt-0.5">Liên kết poster ngoài / chưa xem trước trực tiếp</span>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-white/[0.03] ${className}`}
    >
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={posterFileName || 'Poster chiến dịch'}
          onError={() => setLoadError(true)}
          className="w-full max-h-48 object-cover block"
        />
      ) : (
        <div className="h-32 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
          Đang tải xem trước poster...
        </div>
      )}
      {posterFileName ? (
        <div className="px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate border-t border-slate-200/80 dark:border-white/10">
          {posterFileName}
        </div>
      ) : null}
    </div>
  );
}
