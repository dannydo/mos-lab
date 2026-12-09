'use client';

import React from 'react';

export interface IosPhotoZoomItem {
  url: string;
  title: string;
}

interface IosPhotoZoomModalProps {
  zoomPhoto: IosPhotoZoomItem | null;
  onClose: () => void;
}

export function IosPhotoZoomModal({ zoomPhoto, onClose }: IosPhotoZoomModalProps) {
  if (!zoomPhoto) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={zoomPhoto.title}
      className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-between p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full flex items-center justify-between text-white pt-2 px-2"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-[14px] font-black">{zoomPhoto.title}</span>
        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-neutral-800 text-white flex items-center justify-center font-bold text-sm cursor-pointer hover:bg-neutral-700"
        >
          ✕
        </button>
      </div>
      <div className="flex-1 w-full flex items-center justify-center py-4" onClick={(e) => e.stopPropagation()}>
        <img
          src={zoomPhoto.url}
          alt={zoomPhoto.title}
          className="max-w-full max-h-[75vh] object-contain rounded-2xl shadow-2xl border border-neutral-800"
        />
      </div>
      <div className="w-full pb-4 px-4 text-center">
        <button
          type="button"
          onClick={onClose}
          className="py-3 px-6 rounded-full bg-white text-black font-black text-[13px] shadow-lg cursor-pointer"
        >
          ✕ Đóng Ảnh Phóng To
        </button>
      </div>
    </div>
  );
}
