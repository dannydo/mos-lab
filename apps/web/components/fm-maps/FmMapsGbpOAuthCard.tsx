'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  MapPin,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import type { FmMapsGbpLocationCandidate, FmMapsGbpOAuthStatus } from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

interface FmMapsGbpOAuthCardProps {
  readonly status?: FmMapsGbpOAuthStatus;
  readonly storeName: string;
  readonly onRefreshOverview?: () => Promise<void>;
  readonly onApplyLocation: (loc: FmMapsGbpLocationCandidate) => void;
}

export function FmMapsGbpOAuthCard({ status, storeName, onRefreshOverview, onApplyLocation }: FmMapsGbpOAuthCardProps) {
  const [clientId, setClientId] = useState(status?.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [busyAction, setBusyAction] = useState<'save' | 'connect' | 'locations' | 'disconnect' | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [locations, setLocations] = useState<FmMapsGbpLocationCandidate[]>([]);

  useEffect(() => {
    setClientId(status?.clientId || '');
  }, [status?.clientId]);

  const redirectUri = status?.redirectUri || 'https://api.lab.masteros.app/api/fm-maps/gbp/oauth/callback';

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      setMessage({ kind: 'error', text: 'Không copy được clipboard, vui lòng bôi đen URI để copy thủ công.' });
    }
  };

  const handleSaveCredentials = async () => {
    setMessage(null);
    setBusyAction('save');
    try {
      await apiClient.fmMaps.saveGbpOAuthConfig({
        clientId: clientId.trim(),
        clientSecret: clientSecret.trim() || undefined,
      });
      setClientSecret('');
      await onRefreshOverview?.();
      setMessage({
        kind: 'success',
        text: 'Đã lưu Google OAuth Client. Bước tiếp theo: bấm Kết nối Google Business Profile.',
      });
    } catch (err: any) {
      setMessage({
        kind: 'error',
        text: err?.response?.data?.message || err?.message || 'Lỗi lưu Google OAuth Client.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectGoogle = async () => {
    setMessage(null);
    setBusyAction('connect');
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://lab.masteros.app';
      const { authUrl } = await apiClient.fmMaps.startGbpOAuth(origin);
      const popup = window.open(authUrl, 'mos_gbp_oauth', 'width=560,height=680,scrollbars=yes');
      if (!popup) {
        window.location.assign(authUrl);
        return;
      }

      const handleMessage = async (event: MessageEvent) => {
        const data = event.data as { type?: string; ok?: boolean; email?: string; error?: string } | null;
        if (!data || data.type !== 'MOS_GBP_OAUTH_RESULT') return;
        window.removeEventListener('message', handleMessage);
        setBusyAction(null);
        if (data.ok) {
          await onRefreshOverview?.();
          setMessage({
            kind: 'success',
            text: `Đã kết nối Google Business Profile${data.email ? ` (${data.email})` : ''}. Token sẽ tự động gia hạn 24/7.`,
          });
        } else {
          setMessage({ kind: 'error', text: data.error || 'Kết nối Google Business Profile thất bại.' });
        }
      };

      window.addEventListener('message', handleMessage);
    } catch (err: any) {
      setBusyAction(null);
      setMessage({
        kind: 'error',
        text: err?.response?.data?.message || err?.message || 'Không mở được Google OAuth.',
      });
    }
  };

  const handleFetchLocations = async () => {
    setMessage(null);
    setBusyAction('locations');
    try {
      const list = await apiClient.fmMaps.listGbpLocations();
      setLocations(list);
      if (list.length === 0) {
        setMessage({
          kind: 'error',
          text: 'Tài khoản Google này chưa thấy chi nhánh (Location) nào trên Google Business Profile.',
        });
      }
    } catch (err: any) {
      setMessage({
        kind: 'error',
        text: err?.response?.data?.message || err?.message || 'Không tải được danh sách chi nhánh từ Google.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async () => {
    setMessage(null);
    setBusyAction('disconnect');
    try {
      await apiClient.fmMaps.disconnectGbpOAuth(false);
      setLocations([]);
      await onRefreshOverview?.();
      setMessage({ kind: 'success', text: 'Đã ngắt kết nối token OAuth Google Business Profile.' });
    } catch (err: any) {
      setMessage({ kind: 'error', text: err?.response?.data?.message || err?.message || 'Lỗi ngắt kết nối.' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="cp-well space-y-3 rounded-2xl p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-amber-500" />
          <div>
            <div className="cp-text font-semibold">Kết nối Google Business Profile OAuth 2.0</div>
            <div className="cp-text-muted text-[11px]">
              {status?.connected ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    Đã kết nối{status.connectedEmail ? ` · ${status.connectedEmail}` : ''}
                    {status.hasRefreshToken ? ' (Tự gia hạn Refresh Token)' : ''}
                  </span>
                </span>
              ) : (
                <span>Chưa kết nối OAuth (hệ thống đang chạy chế độ Hybrid đối soát đơn).</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.connected ? (
            <>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleFetchLocations}
                className="cp-btn-primary inline-flex min-h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold disabled:opacity-50"
              >
                {busyAction === 'locations' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Tải chi nhánh từ Google</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDisconnect}
                className="cp-btn-secondary inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Ngắt kết nối</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!status?.hasClientCredentials || busyAction !== null}
              onClick={handleConnectGoogle}
              className="cp-btn-primary inline-flex min-h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold disabled:opacity-50"
              title={!status?.hasClientCredentials ? 'Hãy lưu Client ID & Secret bên dưới trước' : undefined}
            >
              {busyAction === 'connect' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>Kết nối Google Business Profile</span>
            </button>
          )}
        </div>
      </div>

      {message ? (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] ${
            message.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <details open={!status?.hasClientCredentials} className="cp-surface-flat rounded-xl p-3">
        <summary className="cp-text cursor-pointer select-none text-[11px] font-semibold">
          Thiết lập Google Cloud OAuth Client {status?.clientIdMasked ? `(${status.clientIdMasked})` : '(3 bước 1 lần)'}
        </summary>
        <div className="mt-2.5 space-y-2.5 text-[11px]">
          <ol className="cp-text-muted list-decimal space-y-1 pl-4 leading-relaxed">
            <li>
              Xin Google cấp quyền Basic API Access (cần <strong>Project Number</strong>):{' '}
              <a
                href="https://support.google.com/business/contact/api_default"
                target="_blank"
                rel="noreferrer"
                className="cp-accent-text inline-flex items-center gap-0.5 font-medium underline"
              >
                <span>Form xin mở GBP API</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </li>
            <li>
              Vào{' '}
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                className="cp-accent-text inline-flex items-center gap-0.5 font-medium underline"
              >
                <span>Google Cloud Credentials</span>
                <ExternalLink className="h-3 w-3" />
              </a>{' '}
              (dùng đúng tài khoản sở hữu Đề Thám &amp; Estella Place), bật <em>My Business Account Management</em>,{' '}
              <em>Business Information</em> &amp; <em>Google My Business API</em>, rồi tạo{' '}
              <strong>OAuth Client ID (Web)</strong> với Redirect URI:
            </li>
          </ol>

          <div className="cp-well flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5">
            <code className="cp-text truncate text-[10px]">{redirectUri}</code>
            <button
              type="button"
              onClick={handleCopyRedirectUri}
              className="cp-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold"
            >
              {copiedUri ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              <span>{copiedUri ? 'Đã copy' : 'Copy URI'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="cp-text-muted mb-1 block text-[10px] font-medium">Google OAuth Client ID</label>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="123456789-xxx.apps.googleusercontent.com"
                className="cp-input min-h-9 w-full rounded-xl px-2.5 text-[11px]"
              />
            </div>
            <div>
              <label className="cp-text-muted mb-1 block text-[10px] font-medium">Google OAuth Client Secret</label>
              <input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={status?.hasClientCredentials ? 'Đã mã hóa lưu (để trống nếu giữ nguyên)' : 'GOCSPX-...'}
                className="cp-input min-h-9 w-full rounded-xl px-2.5 text-[11px]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSaveCredentials}
              className="cp-btn-secondary min-h-8 rounded-xl px-3 text-[11px] font-semibold disabled:opacity-50"
            >
              {busyAction === 'save' ? 'Đang lưu...' : 'Lưu Client OAuth'}
            </button>
          </div>
        </div>
      </details>

      {locations.length > 0 ? (
        <div className="cp-surface-flat space-y-2 rounded-xl p-2.5">
          <div className="cp-text text-[11px] font-semibold">
            Chọn chi nhánh áp dụng cho <strong>{storeName}</strong>:
          </div>
          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {locations.map((loc) => (
              <div
                key={`${loc.accountId}-${loc.locationId}`}
                className="cp-well flex flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="cp-text flex items-center gap-1.5 text-[11px] font-semibold">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span className="truncate">{loc.locationTitle}</span>
                    <span className="cp-text-muted text-[10px] font-normal">({loc.accountName})</span>
                  </div>
                  <div className="cp-text-muted truncate text-[10px] tabular-nums">
                    Account: {loc.accountId} · Location: {loc.locationId}
                    {loc.placeId ? ` · Place: ${loc.placeId}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyLocation(loc)}
                  className="cp-btn-primary shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-semibold"
                >
                  Áp dụng cho {storeName}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
