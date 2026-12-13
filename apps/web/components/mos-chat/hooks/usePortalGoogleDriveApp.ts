'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MessageInstance } from 'antd/es/message/interface';
import type {
  MosChatConversation,
  MosChatGoogleDriveAccountSummary,
  MosChatGoogleDriveEventType,
  MosChatGoogleDriveOAuthMode,
  MosChatGoogleDriveRole,
  MosChatMessage,
  SafeAny,
} from '@mos-lab/shared';
import { apiClient } from '../../../lib/api-client';

export type DriveEventTypeFilter = 'ALL' | MosChatGoogleDriveEventType;

export interface UsePortalGoogleDriveAppParams {
  canAccessGoogleDriveApp: boolean;
  activeConversation: MosChatConversation | null;
  setConversations: React.Dispatch<React.SetStateAction<MosChatConversation[]>>;
  fetchBootstrap: (skipCache?: boolean) => Promise<SafeAny>;
  antdMessage: MessageInstance;
}

export function usePortalGoogleDriveApp({
  canAccessGoogleDriveApp,
  activeConversation,
  setConversations,
  fetchBootstrap,
  antdMessage,
}: UsePortalGoogleDriveAppParams) {
  const [accounts, setAccounts] = useState<MosChatGoogleDriveAccountSummary[]>([]);
  const [oauthConfigured, setOauthConfigured] = useState<boolean>(true);
  const [workspaceOAuthConfigured, setWorkspaceOAuthConfigured] = useState<boolean>(false);
  const [personalOAuthConfigured, setPersonalOAuthConfigured] = useState<boolean>(true);
  const [workspaceDomain, setWorkspaceDomain] = useState<string>('wingslashes.com');
  const [realtimePushConfigured, setRealtimePushConfigured] = useState<boolean>(false);
  const [loadingAccounts, setLoadingAccounts] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [accountsModalOpen, setAccountsModalOpen] = useState<boolean>(false);
  const [eventTypeFilter, setEventTypeFilter] = useState<DriveEventTypeFilter>('ALL');
  const [accountFilter, setAccountFilter] = useState<'ALL' | number>('ALL');
  const [submittingEventIds, setSubmittingEventIds] = useState<Record<number, boolean>>({});

  const isViewingGoogleDriveApp = Boolean(
    activeConversation?.type === 'app' && activeConversation?.appId === 'google_drive'
  );

  const loadAccounts = useCallback(async () => {
    if (!canAccessGoogleDriveApp) return;
    setLoadingAccounts(true);
    try {
      const res = await apiClient.chat.listGoogleDriveAccounts();
      setAccounts(Array.isArray(res.accounts) ? res.accounts : []);
      setOauthConfigured(Boolean(res.oauthConfigured));
      setWorkspaceOAuthConfigured(Boolean(res.workspaceOAuthConfigured));
      setPersonalOAuthConfigured(
        res.personalOAuthConfigured !== undefined ? Boolean(res.personalOAuthConfigured) : Boolean(res.oauthConfigured)
      );
      if (res.workspaceDomain) setWorkspaceDomain(String(res.workspaceDomain));
      setRealtimePushConfigured(Boolean(res.realtimePushConfigured));
    } catch {
      // silent fallback
    } finally {
      setLoadingAccounts(false);
    }
  }, [canAccessGoogleDriveApp]);

  useEffect(() => {
    if (canAccessGoogleDriveApp && (isViewingGoogleDriveApp || accountsModalOpen)) {
      void loadAccounts();
    }
  }, [canAccessGoogleDriveApp, isViewingGoogleDriveApp, accountsModalOpen, loadAccounts]);

  useEffect(() => {
    if (typeof window === 'undefined' || !canAccessGoogleDriveApp) return;
    const onMessage = (event: MessageEvent) => {
      if (!event.data || event.data.type !== 'MOS_CHAT_GOOGLE_DRIVE_CONNECTED') return;
      const expectedOrigin = window.location.origin;
      const apiBase = String(process.env.NEXT_PUBLIC_API_URL || '').trim();
      let apiOrigin = '';
      try {
        if (apiBase) apiOrigin = new URL(apiBase).origin;
      } catch {
        // ignore
      }
      if (event.origin !== expectedOrigin && (!apiOrigin || event.origin !== apiOrigin)) {
        return;
      }
      if (event.data.ok) {
        antdMessage.success(
          event.data.email
            ? `Đã kết nối Google Drive (${event.data.email}) thành công!`
            : 'Đã kết nối tài khoản Google Drive thành công!'
        );
        void loadAccounts();
        void fetchBootstrap(true);
      } else if (event.data.error) {
        antdMessage.error(String(event.data.error));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [canAccessGoogleDriveApp, loadAccounts, fetchBootstrap, antdMessage]);

  const handleConnectAccount = useCallback(
    async (mode?: MosChatGoogleDriveOAuthMode) => {
      try {
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        const res = await apiClient.chat.startGoogleDriveOAuth({ origin, mode });
        if (!res?.authUrl) {
          antdMessage.error('Không lấy được đường dẫn xác thực Google.');
          return;
        }
        if (typeof window !== 'undefined') {
          const w = 520;
          const h = 680;
          const left = Math.max(0, window.screenX + (window.outerWidth - w) / 2);
          const top = Math.max(0, window.screenY + (window.outerHeight - h) / 2);
          const popup = window.open(
            res.authUrl,
            'mos_google_drive_oauth',
            `width=${w},height=${h},left=${left},top=${top},noopener=no`
          );
          if (!popup) {
            window.location.href = res.authUrl;
          }
        }
      } catch (err: SafeAny) {
        antdMessage.error(err?.response?.data?.message || err?.message || 'Chưa thể kết nối Google Drive.');
      }
    },
    [antdMessage]
  );

  const handleDisconnectAccount = useCallback(
    async (accountId: number, email?: string) => {
      try {
        await apiClient.chat.disconnectGoogleDriveAccount(accountId);
        setAccounts((prev) => prev.filter((a) => a.id !== accountId));
        if (accountFilter === accountId) {
          setAccountFilter('ALL');
        }
        antdMessage.success(`Đã ngắt kết nối ${email || 'tài khoản Google'}`);
      } catch (err: SafeAny) {
        antdMessage.error(err?.response?.data?.message || 'Không thể ngắt kết nối tài khoản Google.');
      }
    },
    [accountFilter, antdMessage]
  );

  const handleSyncNow = useCallback(
    async (accountId?: number) => {
      if (syncing) return;
      setSyncing(true);
      try {
        const res = await apiClient.chat.syncGoogleDriveNow(accountId ? { accountId } : {});
        if (Array.isArray(res.accounts)) {
          setAccounts(res.accounts);
        }
        if (res.newEventsCount > 0) {
          antdMessage.success(`Đã đồng bộ ${res.newEventsCount} thông báo Google Drive mới.`);
          await fetchBootstrap(true);
        } else {
          antdMessage.info('Google Drive đã được cập nhật mới nhất.');
        }
      } catch (err: SafeAny) {
        antdMessage.error(err?.response?.data?.message || 'Không thể đồng bộ Google Drive.');
      } finally {
        setSyncing(false);
      }
    },
    [syncing, fetchBootstrap, antdMessage]
  );

  const patchDriveEventInState = useCallback(
    (eventIndexId: number, updatedCard: NonNullable<MosChatMessage['driveEvent']>) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.type !== 'app' || conv.appId !== 'google_drive') return conv;
          return {
            ...conv,
            messages: conv.messages.map((m) =>
              m.driveEvent?.eventIndexId === eventIndexId ? { ...m, driveEvent: updatedCard } : m
            ),
          };
        })
      );
    },
    [setConversations]
  );

  const handleAccessDecision = useCallback(
    async (
      eventIndexId: number,
      payload: { decision: 'SHARE' | 'DECLINE'; role?: MosChatGoogleDriveRole; notify?: boolean; message?: string }
    ) => {
      setSubmittingEventIds((prev) => ({ ...prev, [eventIndexId]: true }));
      try {
        const res = await apiClient.chat.submitGoogleDriveAccessDecision(eventIndexId, payload);
        if (res?.driveEvent) {
          patchDriveEventInState(eventIndexId, res.driveEvent);
        }
        antdMessage.success(
          payload.decision === 'SHARE'
            ? `Đã cấp quyền ${payload.role === 'writer' ? 'Editor' : payload.role === 'commenter' ? 'Commenter' : 'Viewer'} trên Google Drive`
            : 'Đã đánh dấu từ chối yêu cầu'
        );
      } catch (err: SafeAny) {
        antdMessage.error(err?.response?.data?.message || err?.message || 'Không thể xử lý yêu cầu quyền truy cập.');
      } finally {
        setSubmittingEventIds((prev) => ({ ...prev, [eventIndexId]: false }));
      }
    },
    [patchDriveEventInState, antdMessage]
  );

  const handleCommentReply = useCallback(
    async (eventIndexId: number, payload: { content: string; resolve?: boolean }) => {
      setSubmittingEventIds((prev) => ({ ...prev, [eventIndexId]: true }));
      try {
        const res = await apiClient.chat.submitGoogleDriveCommentReply(eventIndexId, payload);
        if (res?.driveEvent) {
          patchDriveEventInState(eventIndexId, res.driveEvent);
        }
        antdMessage.success(
          payload.resolve ? 'Đã phản hồi & đánh dấu hoàn tất (Resolve)' : 'Đã gửi phản hồi lên Google Drive'
        );
      } catch (err: SafeAny) {
        antdMessage.error(err?.response?.data?.message || err?.message || 'Không thể gửi phản hồi bình luận.');
      } finally {
        setSubmittingEventIds((prev) => ({ ...prev, [eventIndexId]: false }));
      }
    },
    [patchDriveEventInState, antdMessage]
  );

  const needsReconnectAccounts = useMemo(() => accounts.filter((a) => a.status === 'NEEDS_RECONNECT'), [accounts]);

  const missingScopeAccounts = useMemo(
    () => accounts.filter((a) => (a.missingRequiredScopes?.length || 0) > 0),
    [accounts]
  );

  const filteredDriveMessages = useMemo(() => {
    if (!isViewingGoogleDriveApp || !activeConversation) return null;
    return (activeConversation.messages || []).filter((m) => {
      const ev = m.driveEvent;
      if (!ev) return true;
      if (eventTypeFilter !== 'ALL' && ev.eventType !== eventTypeFilter) return false;
      if (accountFilter !== 'ALL' && ev.accountId !== accountFilter) return false;
      return true;
    });
  }, [isViewingGoogleDriveApp, activeConversation, eventTypeFilter, accountFilter]);

  return {
    accounts,
    needsReconnectAccounts,
    missingScopeAccounts,
    oauthConfigured,
    workspaceOAuthConfigured,
    personalOAuthConfigured,
    workspaceDomain,
    realtimePushConfigured,
    loadingAccounts,
    syncing,
    accountsModalOpen,
    setAccountsModalOpen,
    eventTypeFilter,
    setEventTypeFilter,
    accountFilter,
    setAccountFilter,
    submittingEventIds,
    isViewingGoogleDriveApp,
    filteredDriveMessages,
    loadAccounts,
    handleConnectAccount,
    handleDisconnectAccount,
    handleSyncNow,
    handleAccessDecision,
    handleCommentReply,
  };
}
