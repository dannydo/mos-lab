'use client';

import React, { useEffect, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type {
  FmBranchCode,
  FmMapsClaimableOrderItem,
  FmMapsReviewRecord,
  FmMapsRootCause,
  FmMapsRosterGroup,
} from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

export type FmMapsActiveModal =
  | { type: 'claim' }
  | { type: 'dark_cloud' }
  | { type: 'match_organic'; review: FmMapsReviewRecord }
  | { type: 'resolve'; review: FmMapsReviewRecord }
  | { type: 'spam'; review: FmMapsReviewRecord }
  | null;

interface FmMapsActionModalsProps {
  readonly modal: FmMapsActiveModal;
  readonly branch: FmBranchCode;
  readonly rosterGroups: readonly FmMapsRosterGroup[];
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onDone: () => Promise<void>;
}

export function FmMapsActionModals({ modal, branch, rosterGroups, busy, onClose, onDone }: FmMapsActionModalsProps) {
  const [orderQuery, setOrderQuery] = useState('');
  const [orders, setOrders] = useState<FmMapsClaimableOrderItem[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [reviewerName, setReviewerName] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [rating, setRating] = useState<1 | 2 | 3>(2);
  const [rootCause, setRootCause] = useState<FmMapsRootCause>('TECH');
  const [attributedFmStaffId, setAttributedFmStaffId] = useState<number | ''>('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [publicReplyUrl, setPublicReplyUrl] = useState('');
  const [spamReason, setSpamReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!modal) return;
    setOrderQuery('');
    setOrders([]);
    setSelectedOrderId(null);
    setReviewerName('');
    setReviewText('');
    setRating(2);
    setRootCause('TECH');
    setAttributedFmStaffId('');
    setResolutionNote('');
    setPublicReplyUrl('');
    setSpamReason('');
    setErrorText(null);
  }, [modal]);

  useEffect(() => {
    if (!modal || (modal.type !== 'claim' && modal.type !== 'match_organic' && modal.type !== 'dark_cloud')) return;
    let cancelled = false;
    apiClient.fmMaps
      .searchOrders({ branch, query: orderQuery })
      .then((rows) => {
        if (!cancelled) setOrders(rows);
      })
      .catch(() => {
        if (!cancelled) setOrders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [modal, branch, orderQuery]);

  if (!modal) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setSubmitting(true);
    try {
      if (modal.type === 'claim') {
        if (!selectedOrderId) throw new Error('Vui lòng chọn đơn hàng Completed.');
        await apiClient.fmMaps.claimReview({
          branch,
          orderId: selectedOrderId,
          source: 'CAREER_CLAIM',
          reviewerName,
          reviewText: reviewText || null,
        });
      } else if (modal.type === 'dark_cloud') {
        await apiClient.fmMaps.logDarkCloud({
          branch,
          orderId: selectedOrderId,
          rating,
          reviewerName,
          reviewText: reviewText || null,
          reviewedAt: new Date().toISOString(),
          rootCause,
          attributedFmStaffId: attributedFmStaffId ? Number(attributedFmStaffId) : null,
        });
      } else if (modal.type === 'match_organic') {
        if (!selectedOrderId) throw new Error('Vui lòng chọn đơn hàng để ghép.');
        await apiClient.fmMaps.matchOrganicOrder(modal.review.id, { orderId: selectedOrderId });
      } else if (modal.type === 'resolve') {
        await apiClient.fmMaps.submitResolution(modal.review.id, {
          resolutionNote,
          publicReplyUrl,
        });
      } else if (modal.type === 'spam') {
        await apiClient.fmMaps.markSpamExempt(modal.review.id, { reason: spamReason });
      }
      await onDone();
      onClose();
    } catch (err: any) {
      setErrorText(err?.response?.data?.message || err?.message || 'Thao tác thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    modal.type === 'claim'
      ? 'Ghi nhận Review 5★ gắn đơn hàng'
      : modal.type === 'dark_cloud'
        ? 'Ghi nhận Mây Đen (1–3★)'
        : modal.type === 'match_organic'
          ? `Ghép đơn cho review của "${modal.review.reviewerName}"`
          : modal.type === 'resolve'
            ? `Nộp xử lý Mây Đen · ${modal.review.reviewerName}`
            : `Miễn trừ Spam / Đối thủ · ${modal.review.reviewerName}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="career-modal-scope fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="cp-modal flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
      >
        <div className="cp-divider flex items-center justify-between border-b px-5 py-4">
          <h3 className="cp-text text-sm font-bold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="cp-btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-full"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
          {errorText ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-medium text-rose-700 dark:text-rose-300">
              {errorText}
            </div>
          ) : null}

          {modal.type === 'claim' || modal.type === 'match_organic' || modal.type === 'dark_cloud' ? (
            <div className="space-y-1.5">
              <label className="cp-text block font-semibold">
                {modal.type === 'dark_cloud'
                  ? 'Tìm đơn hàng liên quan (tùy chọn)'
                  : 'Chọn đơn hàng Completed (trong 7 ngày)'}
              </label>
              <div className="relative">
                <Search className="cp-text-muted absolute left-3 top-2.5 h-3.5 w-3.5" />
                <input
                  type="text"
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                  placeholder="Tìm mã đơn hoặc tên khách..."
                  className="cp-input min-h-9 w-full rounded-xl pl-8 pr-3 text-xs"
                />
              </div>
              <div className="cp-surface-flat cp-divider max-h-36 divide-y overflow-y-auto rounded-xl">
                {orders.map((o) => {
                  const disabled = modal.type !== 'dark_cloud' && o.alreadyClaimed;
                  const active = selectedOrderId === o.orderId;
                  return (
                    <button
                      key={o.orderId}
                      type="button"
                      disabled={disabled}
                      onClick={() => setSelectedOrderId(active ? null : o.orderId)}
                      className={`cp-divider flex w-full items-center justify-between px-3 py-2 text-left text-[11px] transition ${
                        active
                          ? 'cp-accent-badge font-semibold'
                          : disabled
                            ? 'cp-text-muted opacity-45'
                            : 'cp-table-row cp-text'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {active ? <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                        <span>
                          <strong>#{o.orderId}</strong> · {o.customerName}
                          {o.technicianName ? ` (CV: ${o.technicianName})` : ''}
                        </span>
                      </span>
                      <span className="tabular-nums">{o.alreadyClaimed ? 'Đã claim' : o.completedAt.slice(0, 10)}</span>
                    </button>
                  );
                })}
                {orders.length === 0 ? (
                  <div className="cp-text-muted p-3 text-center text-[11px]">Không có đơn Completed gần đây.</div>
                ) : null}
              </div>
            </div>
          ) : null}

          {modal.type === 'claim' || modal.type === 'dark_cloud' ? (
            <>
              <div>
                <label className="cp-text mb-1 block font-semibold">Tên tài khoản Google của khách</label>
                <input
                  type="text"
                  required
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder="VD: Minh Thư Nguyễn"
                  className="cp-input min-h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div>
                <label className="cp-text mb-1 block font-semibold">Nội dung review</label>
                <textarea
                  rows={2}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Tóm tắt nội dung khách viết..."
                  className="cp-input w-full rounded-xl p-2.5 text-xs"
                />
              </div>
            </>
          ) : null}

          {modal.type === 'dark_cloud' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="cp-text mb-1 block font-semibold">Số sao (1–3★)</label>
                <select
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value) as 1 | 2 | 3)}
                  className="cp-input min-h-9 w-full rounded-xl px-2 text-xs"
                >
                  <option value={1}>1★ (Mây Đen nặng)</option>
                  <option value={2}>2★ (Mây Đen)</option>
                  <option value={3}>3★ (Mây Đen)</option>
                </select>
              </div>
              <div>
                <label className="cp-text mb-1 block font-semibold">Lỗi gốc</label>
                <select
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value as FmMapsRootCause)}
                  className="cp-input min-h-9 w-full rounded-xl px-2 text-xs"
                >
                  <option value="TECH">Kỹ thuật CV</option>
                  <option value="CONSULTATION">Tư vấn FM/CC</option>
                  <option value="GENERAL">Chung</option>
                </select>
              </div>
              <div>
                <label className="cp-text mb-1 block font-semibold">Gán FM (tùy chọn)</label>
                <select
                  value={attributedFmStaffId}
                  onChange={(e) => setAttributedFmStaffId(e.target.value ? Number(e.target.value) : '')}
                  className="cp-input min-h-9 w-full rounded-xl px-2 text-xs"
                >
                  <option value="">Tự động theo đơn</option>
                  {rosterGroups.map((g) => (
                    <option key={g.fmLegacyStaffId} value={g.fmLegacyStaffId}>
                      {g.fmName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {modal.type === 'resolve' ? (
            <>
              <div>
                <label className="cp-text mb-1 block font-semibold">Minh chứng đã liên hệ chăm sóc khách</label>
                <textarea
                  rows={3}
                  required
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Ghi rõ đã gọi/nhắn tin lúc mấy giờ, phương án khắc phục cho khách..."
                  className="cp-input w-full rounded-xl p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="cp-text mb-1 block font-semibold">Link reply công khai trên Google Maps</label>
                <input
                  type="url"
                  required
                  value={publicReplyUrl}
                  onChange={(e) => setPublicReplyUrl(e.target.value)}
                  placeholder="https://maps.google.com/..."
                  className="cp-input min-h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
            </>
          ) : null}

          {modal.type === 'spam' ? (
            <div>
              <label className="cp-text mb-1 block font-semibold">Lý do Miễn trừ Spam / Đối thủ (Bắt buộc)</label>
              <textarea
                rows={3}
                required
                value={spamReason}
                onChange={(e) => setSpamReason(e.target.value)}
                placeholder="VD: Tài khoản ảo 1 review, không có lịch sử đặt hẹn tại hệ thống..."
                className="cp-input w-full rounded-xl p-2.5 text-xs"
              />
            </div>
          ) : null}
        </div>

        <div className="cp-divider flex items-center justify-end gap-2 border-t px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="cp-btn-secondary min-h-9 rounded-xl px-4 text-xs font-semibold"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting || busy}
            className="cp-btn-primary min-h-9 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
          >
            {submitting ? 'Đang xử lý...' : 'Xác nhận'}
          </button>
        </div>
      </form>
    </div>
  );
}
