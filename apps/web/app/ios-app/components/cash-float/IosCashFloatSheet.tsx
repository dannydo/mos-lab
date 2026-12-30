'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  ActorCashFloatSummaryDto,
  StaffCashLedgerItemDto,
  StaffCashLedgerPeriod,
  StaffCashShiftSummaryDto,
  StaffCashSweepRequestDto,
  StaffCashWalletDto,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { compressLashImage } from '../../utils/imageCompressor';
import { Check, Copy, Download, Maximize2, QrCode, RefreshCw, Upload, Wallet, X } from 'lucide-react';
import { IosCashFloatLedgerTab } from './IosCashFloatLedgerTab';
import { IosCashFloatHistoryTab } from './IosCashFloatHistoryTab';

interface IosCashFloatSheetProps {
  isOpen: boolean;
  isDark?: boolean;
  initialSummary?: ActorCashFloatSummaryDto | null;
  onClose: () => void;
  onUpdated?: () => void;
}

type SheetTab = 'overview' | 'ledger' | 'history';

export function IosCashFloatSheet({
  isOpen,
  isDark = false,
  initialSummary,
  onClose,
  onUpdated,
}: IosCashFloatSheetProps) {
  const [activeTab, setActiveTab] = useState<SheetTab>('overview');
  const [period, setPeriod] = useState<StaffCashLedgerPeriod>('since_sweep');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [wallet, setWallet] = useState<StaffCashWalletDto | null>(null);
  const [summary, setSummary] = useState<ActorCashFloatSummaryDto | null>(initialSummary || null);
  const [sweeps, setSweeps] = useState<StaffCashSweepRequestDto[]>([]);
  const [ledgers, setLedgers] = useState<StaffCashLedgerItemDto[]>([]);
  const [shiftSummary, setShiftSummary] = useState<StaffCashShiftSummaryDto | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrFullscreenOpen, setQrFullscreenOpen] = useState(false);

  const loadWallet = useCallback(async (targetPeriod: StaffCashLedgerPeriod) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.cashFloat.getMyWallet(targetPeriod);
      setSummary(res.summary);
      setWallet(res.wallet);
      setSweeps(res.sweeps || []);
      setLedgers(res.ledgers || []);
      setShiftSummary(res.shiftSummary || null);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Không thể tải thông tin ví quỹ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadWallet(period);
    }
  }, [isOpen, period, loadWallet]);

  if (!isOpen) return null;

  const activeSweep =
    sweeps.find((s) => ['PENDING', 'AI_VERIFIED', 'NEEDS_REVIEW', 'REJECTED', 'OVERDUE'].includes(s.status)) ||
    summary?.activeSweep ||
    null;

  const currentBalance = wallet?.currentBalance ?? summary?.currentBalance ?? 0;
  const baseFloat = wallet?.baseFloatAmount ?? summary?.baseFloatAmount ?? 1_000_000;
  const excessAmount = Math.max(0, currentBalance - baseFloat);
  const status = wallet?.status ?? summary?.status;

  const handleCopy = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const handleAcceptFloat = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiClient.cashFloat.acceptMyFloat();
      await loadWallet(period);
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Không thể xác nhận nhận quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSweep = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await apiClient.cashFloat.createMySweep();
      await loadWallet(period);
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Không thể tạo lệnh nộp quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadProof = async (sweepId: number, file?: File) => {
    if (!file) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
        reader.readAsDataURL(file);
      });
      const compressed = await compressLashImage(rawDataUrl, 1400, 0.82);
      await apiClient.cashFloat.uploadSweepProof(sweepId, { imageBase64: compressed });
      await loadWallet(period);
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error || err?.message || 'Không thể tải ảnh biên lai.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadCsv = async () => {
    try {
      await apiClient.cashFloat.downloadMyCsv(period);
    } catch {
      setErrorMsg('Không thể tải file CSV sao kê.');
    }
  };

  const handleDownloadQrImage = async (url: string, referenceCode: string) => {
    const filename = `vietqr-${referenceCode.replace(/\s+/g, '-')}.png`;
    try {
      const blob = await new Promise<Blob | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 600;
          canvas.height = img.naturalHeight || 600;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0);
          canvas.toBlob((b) => resolve(b), 'image/png');
        };
        img.onerror = () => resolve(null);
        img.src = url;
      });
      if (blob) {
        const objUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
        return;
      }
    } catch {
      // Fallback below
    }
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const cardCls = isDark
    ? 'bg-neutral-900 border-neutral-800 text-neutral-100'
    : 'bg-white border-slate-200 text-slate-900';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className={`w-full max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl border flex flex-col overflow-hidden shadow-2xl ${cardCls}`}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--mos-surface-border)]">
          <div className="flex items-center gap-2 font-bold text-base">
            <Wallet className="w-5 h-5 text-amber-500" />
            <span>Ví Quỹ Tiền Mặt Cá Nhân</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadWallet(period)}
              className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Làm mới"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Mục Ví Quỹ Cá Nhân"
          className="flex border-b border-[var(--mos-surface-border)] px-3 gap-1"
        >
          {[
            { id: 'overview' as const, label: 'Tổng quan & Nộp QR' },
            { id: 'ledger' as const, label: 'Sao kê nguồn tiền' },
            { id: 'history' as const, label: `Lịch sử đã nộp (${sweeps.length})` },
          ].map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2.5 text-xs font-bold border-b-2 transition cursor-pointer whitespace-nowrap ${
                  selected ? 'border-amber-500 text-amber-500' : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-500 font-medium">
              {errorMsg}
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {status === 'PENDING_ACCEPTANCE' && (
                <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-3">
                  <div className="text-sm font-bold text-amber-500">
                    Xác nhận nhận quỹ tiền mặt gốc {baseFloat.toLocaleString('vi-VN')}đ
                  </div>
                  <p className="text-xs opacity-80 leading-relaxed">
                    Quỹ dùng để thối tiền cho khách. Khi xác nhận nhận đủ tiền, bạn có thể chốt thẳng hoàn tất mọi đơn
                    Tiền mặt &amp; POS trên /ios-app.
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleAcceptFloat}
                    className="w-full py-2.5 rounded-xl bg-amber-500 text-black font-bold text-xs cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Đang xác nhận...' : `Xác nhận đã nhận đủ ${baseFloat.toLocaleString('vi-VN')}đ`}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-[var(--mos-surface-border)] p-3">
                  <div className="text-[11px] opacity-70">Quỹ gốc</div>
                  <div className="text-sm font-extrabold tabular-nums mt-0.5">{baseFloat.toLocaleString('vi-VN')}đ</div>
                </div>
                <div className="rounded-2xl border border-[var(--mos-surface-border)] p-3">
                  <div className="text-[11px] opacity-70">Đang giữ</div>
                  <div className="text-sm font-extrabold tabular-nums mt-0.5">
                    {currentBalance.toLocaleString('vi-VN')}đ
                  </div>
                </div>
                <div className="rounded-2xl border border-[var(--mos-surface-border)] p-3">
                  <div className="text-[11px] opacity-70">Phần dư</div>
                  <div
                    className={`text-sm font-extrabold tabular-nums mt-0.5 ${excessAmount > 0 ? 'text-amber-500' : 'text-emerald-500'}`}
                  >
                    {excessAmount.toLocaleString('vi-VN')}đ
                  </div>
                </div>
              </div>

              {status === 'ACTIVE' && !activeSweep && excessAmount > 0 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCreateSweep}
                  className="w-full py-2.5 rounded-2xl bg-mos-accent text-mos-on-accent font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Tạo mã VietQR nộp phần dư ({excessAmount.toLocaleString('vi-VN')}đ)</span>
                </button>
              )}

              {activeSweep && (
                <div className="rounded-2xl border border-[var(--mos-surface-border)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">Lệnh nộp quỹ #{activeSweep.id}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500">
                      {activeSweep.status}
                    </span>
                  </div>

                  <div className="flex flex-col items-center gap-3">
                    <div className="p-2.5 rounded-2xl border border-slate-200 bg-white shadow-sm">
                      <img
                        src={activeSweep.vietQrUrl}
                        alt={`VietQR ${activeSweep.referenceCode}`}
                        className="w-64 h-64 sm:w-72 sm:h-72 object-contain"
                      />
                    </div>
                    <div className="w-full grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="ios-qr-fullscreen-btn"
                        onClick={() => setQrFullscreenOpen(true)}
                        className="py-2 px-3 rounded-xl border border-[var(--mos-surface-border)] bg-black/5 dark:bg-white/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Phóng to QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadQrImage(activeSweep.vietQrUrl, activeSweep.referenceCode)}
                        className="py-2 px-3 rounded-xl border border-[var(--mos-surface-border)] bg-black/5 dark:bg-white/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Tải ảnh QR về máy</span>
                      </button>
                    </div>
                    <div className="w-full rounded-xl border border-[var(--mos-surface-border)] p-3 space-y-1.5 text-xs">
                      <div>
                        <span className="opacity-70">Ngân hàng:</span>{' '}
                        <strong>{activeSweep.targetBankCode || 'VCB'}</strong> ·{' '}
                        <span className="tabular-nums font-bold">{activeSweep.targetAccountNumber}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy('acct', activeSweep.targetAccountNumber || '')}
                          className="ml-1.5 inline-flex items-center text-amber-500 cursor-pointer"
                        >
                          {copiedKey === 'acct' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <div>
                        <span className="opacity-70">Số tiền nộp:</span>{' '}
                        <strong className="tabular-nums text-amber-500">
                          {activeSweep.requiredAmount.toLocaleString('vi-VN')}đ
                        </strong>
                      </div>
                      <div>
                        <span className="opacity-70">Nội dung CK:</span>{' '}
                        <code className="font-bold">{activeSweep.referenceCode}</code>
                        <button
                          type="button"
                          onClick={() => handleCopy('ref', activeSweep.referenceCode)}
                          className="ml-1.5 inline-flex items-center text-amber-500 cursor-pointer"
                        >
                          {copiedKey === 'ref' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <div className="text-[11px] opacity-75">
                        Hạn nộp: {new Date(activeSweep.dueAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                      </div>
                    </div>
                  </div>

                  {activeSweep.rejectionReason && (
                    <div className="rounded-xl bg-red-500/10 border border-red-400/30 px-3 py-2 text-[11px] text-red-400">
                      Lý do từ chối: {activeSweep.rejectionReason}
                    </div>
                  )}

                  {activeSweep.aiVerification && (
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1">
                      {[
                        { label: 'Đúng STK nhận', ok: activeSweep.aiVerification.checks.accountMatched },
                        { label: 'Đúng số tiền', ok: activeSweep.aiVerification.checks.amountMatched },
                        { label: 'Đúng mã WINGS NOPQUY', ok: activeSweep.aiVerification.checks.referenceMatched },
                        { label: 'Có mã GD ngân hàng', ok: activeSweep.aiVerification.checks.transactionRefPresent },
                      ].map((c) => (
                        <div
                          key={c.label}
                          className={`px-2 py-1 rounded-lg border ${c.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500' : 'border-red-400/30 bg-red-500/10 text-red-400'}`}
                        >
                          {c.ok ? '✓' : '✕'} {c.label}
                        </div>
                      ))}
                    </div>
                  )}

                  <label className="w-full py-2.5 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/10 text-amber-500 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{submitting ? 'AI đang đọc biên lai...' : 'Tải ảnh chụp biên lai chuyển khoản'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={submitting}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void handleUploadProof(activeSweep.id, file);
                      }}
                    />
                  </label>
                </div>
              )}
            </>
          )}

          {activeTab === 'ledger' && (
            <IosCashFloatLedgerTab
              period={period}
              ledgers={ledgers}
              shiftSummary={shiftSummary}
              currentBalance={currentBalance}
              loading={loading}
              onChangePeriod={setPeriod}
              onDownloadCsv={() => void handleDownloadCsv()}
            />
          )}

          {activeTab === 'history' && <IosCashFloatHistoryTab sweeps={sweeps} />}
        </div>
      </div>

      {qrFullscreenOpen && activeSweep && (
        <div
          data-testid="ios-qr-lightbox"
          className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4 gap-4"
        >
          <div className="w-full max-w-sm bg-white text-slate-900 rounded-3xl p-4 space-y-3 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">Quét mã VietQR nộp quỹ</span>
              <button
                type="button"
                onClick={() => setQrFullscreenOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 text-slate-700 cursor-pointer"
                aria-label="Đóng phóng to QR"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={activeSweep.vietQrUrl}
              alt={`VietQR Fullscreen ${activeSweep.referenceCode}`}
              className="w-full max-w-[340px] aspect-square object-contain mx-auto"
            />
            <div className="space-y-1 text-xs">
              <div className="text-base font-extrabold text-amber-600 tabular-nums">
                {activeSweep.requiredAmount.toLocaleString('vi-VN')}đ
              </div>
              <div>
                <code>{activeSweep.referenceCode}</code>
              </div>
              <div className="opacity-70">
                {activeSweep.targetBankCode || 'VCB'} · {activeSweep.targetAccountNumber}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadQrImage(activeSweep.vietQrUrl, activeSweep.referenceCode)}
              className="w-full py-2.5 rounded-xl bg-amber-500 text-black font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Tải ảnh QR về máy</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
