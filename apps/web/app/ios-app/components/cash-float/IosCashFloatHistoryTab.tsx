'use client';

import React, { useEffect, useState } from 'react';
import type { StaffCashSweepRequestDto } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { Eye, X } from 'lucide-react';

interface IosCashFloatHistoryTabProps {
  sweeps: StaffCashSweepRequestDto[];
}

const SWEEP_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ nộp',
  AI_VERIFIED: 'AI khớp 100% (Chờ duyệt)',
  NEEDS_REVIEW: 'Cần đối soát',
  APPROVED: 'Đã duyệt',
  AUTO_MATCHED: 'Webhook tự khớp',
  REJECTED: 'Bị từ chối',
  OVERDUE: 'Quá hạn',
  CANCELLED: 'Đã hủy',
};

export function IosCashFloatHistoryTab({ sweeps }: IosCashFloatHistoryTabProps) {
  const [previewSweep, setPreviewSweep] = useState<StaffCashSweepRequestDto | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingImg, setLoadingImg] = useState(false);

  useEffect(() => {
    let activeUrl: string | null = null;
    if (!previewSweep?.proofImageUrl) {
      setPreviewUrl(null);
      return;
    }
    setLoadingImg(true);
    void apiClient.cashFloat
      .fetchProofObjectUrl(previewSweep.proofImageUrl)
      .then((objUrl) => {
        activeUrl = objUrl;
        setPreviewUrl(objUrl);
      })
      .catch(() => {
        setPreviewUrl(null);
      })
      .finally(() => {
        setLoadingImg(false);
      });
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [previewSweep]);

  if (sweeps.length === 0) {
    return <div className="text-xs opacity-65 py-8 text-center">Bạn chưa phát sinh lệnh nộp quỹ chuyển khoản nào.</div>;
  }

  return (
    <div className="space-y-2.5">
      {sweeps.map((sw) => (
        <div key={sw.id} className="rounded-2xl border border-[var(--mos-surface-border)] p-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <strong className="tabular-nums text-sm">{sw.requiredAmount.toLocaleString('vi-VN')}đ</strong>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-500">
              {SWEEP_STATUS_LABELS[sw.status] || sw.status}
            </span>
          </div>
          <div className="text-[11px] opacity-80">
            Mã CK: <code className="font-bold">{sw.referenceCode}</code>
          </div>
          <div className="text-[11px] opacity-75 tabular-nums">
            Tạo lúc: {new Date(sw.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
          </div>
          {sw.verifiedByStaffName && (
            <div className="text-[11px] text-emerald-500 font-medium tabular-nums">
              Duyệt bởi {sw.verifiedByStaffName}
              {sw.verifiedAt
                ? ` · ${new Date(sw.verifiedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`
                : ''}
            </div>
          )}
          {sw.rejectionReason && <div className="text-[11px] text-red-400">Lý do từ chối: {sw.rejectionReason}</div>}
          {sw.proofImageUrl && (
            <button
              type="button"
              onClick={() => setPreviewSweep(sw)}
              className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--mos-surface-border)] text-[11px] font-semibold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Xem ảnh biên lai</span>
            </button>
          )}
        </div>
      ))}

      {previewSweep && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--mos-surface-border)] bg-neutral-900 text-neutral-100 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div className="text-xs font-bold truncate">Biên lai {previewSweep.referenceCode}</div>
              <button
                type="button"
                onClick={() => setPreviewSweep(null)}
                className="p-1 rounded-full hover:bg-white/10 cursor-pointer"
                aria-label="Đóng xem ảnh"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex flex-col items-center gap-2">
              {loadingImg ? (
                <div className="text-xs opacity-70 py-10">Đang tải ảnh chứng từ...</div>
              ) : previewUrl ? (
                <img
                  src={previewUrl}
                  alt={previewSweep.referenceCode}
                  className="max-h-[60dvh] rounded-xl object-contain"
                />
              ) : (
                <div className="text-xs text-red-400 py-8">Không tải được ảnh chứng từ.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
