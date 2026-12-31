'use client';

import React, { useMemo } from 'react';
import QRCode from 'qrcode';

export interface QrCodeImageProps {
  text: string;
  size: number;
  className?: string;
}

export function QrCodeImage({ text, size, className = '' }: QrCodeImageProps) {
  // A synchronous matrix stays sharp on thermal printers and is ready on the first print.
  const matrix = useMemo(() => {
    if (!text?.trim()) return null;
    try {
      return QRCode.create(text).modules;
    } catch {
      return null;
    }
  }, [text]);

  if (!matrix) return <span role="alert">Lỗi QR</span>;

  const extent = matrix.size + 8;
  let path = '';
  for (let row = 0; row < matrix.size; row++) {
    for (let col = 0; col < matrix.size; col++) {
      if (matrix.get(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`;
    }
  }

  return (
    <svg
      role="img"
      aria-label={text}
      width={size}
      height={size}
      className={className}
      viewBox={`0 0 ${extent} ${extent}`}
      shapeRendering="crispEdges"
    >
      <rect width={extent} height={extent} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}
