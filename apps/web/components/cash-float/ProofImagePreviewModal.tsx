'use client';

import React, { useEffect, useState } from 'react';
import { AdaptiveModal } from '../ui';
import { apiClient } from '../../lib/api-client';

interface ProofImagePreviewModalProps {
  open: boolean;
  title?: string;
  proofUrl: string | null;
  onClose: () => void;
}

export function ProofImagePreviewModal({ open, title, proofUrl, onClose }: ProofImagePreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!open || !proofUrl) {
      setObjectUrl(null);
      return;
    }
    setLoading(true);
    void apiClient.cashFloat
      .fetchProofObjectUrl(proofUrl)
      .then((url) => {
        activeUrl = url;
        setObjectUrl(url);
      })
      .catch(() => {
        setObjectUrl(null);
      })
      .finally(() => {
        setLoading(false);
      });
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [open, proofUrl]);

  return (
    <AdaptiveModal
      title={title || 'Ảnh chứng từ chuyển khoản'}
      open={open}
      onCancel={onClose}
      footer={null}
      width={560}
    >
      <div className="flex flex-col items-center justify-center py-2">
        {loading ? (
          <div className="text-xs opacity-70 py-12">Đang tải ảnh biên lai từ máy chủ...</div>
        ) : objectUrl ? (
          <img
            src={objectUrl}
            alt={title || 'Biên lai chuyển khoản'}
            className="max-h-[65vh] rounded-xl object-contain"
          />
        ) : (
          <div className="text-xs text-red-500 py-8">Không tải được ảnh biên lai.</div>
        )}
      </div>
    </AdaptiveModal>
  );
}
