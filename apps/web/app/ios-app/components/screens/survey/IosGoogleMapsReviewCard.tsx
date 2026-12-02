'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Copy, ExternalLink, MapPin, QrCode, Sparkles } from 'lucide-react';
import type { FmMapsIosOrderContext } from '@mos-lab/shared';
import { apiClient } from '../../../../../lib/api-client';
import type { BookingItem } from '../../../state/mockData';

interface IosGoogleMapsReviewCardProps {
  readonly booking?: BookingItem;
  readonly rating: number;
}

export function IosGoogleMapsReviewCard({ booking, rating }: IosGoogleMapsReviewCardProps) {
  const orderId = booking?.id;
  const isLiveOrder = Boolean(orderId && orderId > 0 && orderId < 900_000_000);

  const [context, setContext] = useState<FmMapsIosOrderContext | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isClaimOpen, setIsClaimOpen] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [claimSuccessName, setClaimSuccessName] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (rating !== 5 || !isLiveOrder || !orderId) return;
    let cancelled = false;
    apiClient.fmMaps
      .getIosOrderContext(orderId)
      .then((res) => {
        if (!cancelled) {
          setContext(res);
          if (res.existingClaim) {
            setClaimSuccessName(res.existingClaim.reviewerName);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setContext(null);
      });
    return () => {
      cancelled = true;
    };
  }, [rating, isLiveOrder, orderId]);

  useEffect(() => {
    if (!context?.googleReviewUrl) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(context.googleReviewUrl, { width: 156, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(null));
  }, [context?.googleReviewUrl]);

  if (rating !== 5 || !isLiveOrder || !context || !context.eligible) {
    return null;
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(context.googleReviewUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderId) return;
    const cleanName = reviewerName.trim();
    if (!cleanName) {
      setErrorText('Vui lòng nhập tên tài khoản Google của khách.');
      return;
    }
    setSubmitting(true);
    setErrorText(null);
    try {
      const saved = await apiClient.fmMaps.claimReview({
        branch: context.branchCode,
        orderId,
        source: 'IOS_CLAIM',
        reviewerName: cleanName,
        reviewText: reviewText.trim() || null,
      });
      setClaimSuccessName(saved.reviewerName);
      setIsClaimOpen(false);
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Không thể ghi nhận review lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="ios-gmaps-review-card"
      className="bg-[var(--mos-surface)] border-[var(--mos-surface-border)] rounded-2xl border p-3.5 shadow-sm space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <MapPin className="h-3.5 w-3.5" />
            <span>Mời Chị Tặng Wings 5★ Google Maps</span>
          </div>
          <p className="text-[11px] text-[var(--mos-text-muted)] m-0">
            Chi nhánh {context.storeName} · Đơn #{context.orderId}
            {context.attributedFmName ? ` · Tính điểm cho ${context.attributedFmName}` : ''}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
          <Sparkles className="h-3 w-3" />
          <span>5★ Maps</span>
        </span>
      </div>

      <div className="flex items-center gap-3 rounded-xl border border-black/5 bg-black/[0.02] p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="QR Google Maps Review"
            className="h-20 w-20 shrink-0 rounded-lg bg-white p-1 shadow-xs"
          />
        ) : (
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-neutral-200 dark:bg-neutral-800">
            <QrCode className="h-7 w-7 text-neutral-400" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="text-[11px] font-medium text-[var(--mos-text)]">
            Khách quét mã QR hoặc mở link để đăng đánh giá 5★ trên Google Maps:
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={context.googleReviewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white"
            >
              <span>Mở Google Maps</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-black/10 px-2.5 text-[11px] font-semibold text-[var(--mos-text)] dark:border-white/15"
            >
              <Copy className="h-3 w-3" />
              <span>{copied ? 'Đã copy' : 'Copy link'}</span>
            </button>
          </div>
        </div>
      </div>

      {claimSuccessName ? (
        <div
          data-testid="ios-gmaps-claimed-badge"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Đã ghi nhận Review 5★ ({claimSuccessName}) cho đơn #{context.orderId}
          </span>
        </div>
      ) : !isClaimOpen ? (
        <button
          type="button"
          data-testid="ios-gmaps-open-claim-btn"
          onClick={() => setIsClaimOpen(true)}
          className="w-full min-h-10 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/15 dark:text-emerald-300"
        >
          + Ghi nhận khách đã đăng Review 5★ (gắn đơn #{context.orderId})
        </button>
      ) : (
        <form onSubmit={handleClaim} className="space-y-2 rounded-xl border border-black/10 p-2.5 dark:border-white/10">
          {errorText ? (
            <div className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-300">
              {errorText}
            </div>
          ) : null}
          <input
            type="text"
            value={reviewerName}
            onChange={(e) => setReviewerName(e.target.value)}
            placeholder="Tên tài khoản Google của khách (VD: Ngọc Anh)"
            className="min-h-9 w-full rounded-lg border border-black/10 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
          />
          <input
            type="text"
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder="Ghi chú ngắn nội dung review (không bắt buộc)"
            className="min-h-9 w-full rounded-lg border border-black/10 bg-white px-2.5 text-xs text-neutral-900 dark:border-white/15 dark:bg-neutral-900 dark:text-white"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsClaimOpen(false)}
              className="min-h-8 rounded-lg px-3 text-[11px] font-semibold text-[var(--mos-text-muted)]"
            >
              Để sau
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-8 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : 'Xác nhận 5★'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
