import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { SafeAny } from '@mos-lab/shared';
import { chatRealtimeHub } from '../chat-realtime.hub.js';
import { getValidAccessToken } from './drive-oauth.service.js';
import { syncAccountIncremental } from './drive-sync.service.js';

const FAST_POLL_INTERVAL_MS = 60_000;
const BACKGROUND_SWEEP_INTERVAL_MS = 5 * 60_000;
const DRIVE_RENEW_BUFFER_MS = 4 * 60 * 60 * 1000;
const GMAIL_RENEW_BUFFER_MS = 24 * 60 * 60 * 1000;

export function isRealtimePushConfigured(): boolean {
  return Boolean(
    String(process.env.GOOGLE_GMAIL_PUBSUB_TOPIC || '').trim() ||
    String(process.env.GOOGLE_DRIVE_WORKSPACE_GMAIL_PUBSUB_TOPIC || '').trim() ||
    String(process.env.GOOGLE_DRIVE_WEBHOOK_BASE_URL || '').trim()
  );
}

export async function registerGmailWatch(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const isWorkspace = account?.oauthClientMode === 'workspace';
  const topicName = String(
    (isWorkspace ? process.env.GOOGLE_DRIVE_WORKSPACE_GMAIL_PUBSUB_TOPIC : '') ||
      process.env.GOOGLE_GMAIL_PUBSUB_TOPIC ||
      ''
  ).trim();
  if (!topicName) return false;

  try {
    const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
    const res = await fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/watch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        topicName,
        labelIds: ['INBOX'],
        labelFilterBehavior: 'INCLUDE',
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { historyId?: string; expiration?: string };
    const expMs = Number(data.expiration || Date.now() + 6 * 24 * 60 * 60 * 1000);
    const crm = (fastify as SafeAny)?.prisma?.crm;
    if (crm?.crmChatGoogleDriveAccount) {
      await crm.crmChatGoogleDriveAccount
        .update({
          where: { id: account.id },
          data: {
            gmailHistoryId: data.historyId ? String(data.historyId) : account.gmailHistoryId,
            gmailWatchExpiration: new Date(expMs),
          },
        })
        .catch(() => {});
    }
    return true;
  } catch (err) {
    fastify.log?.warn?.({ err, accountId: account.id }, 'registerGmailWatch warning');
    return false;
  }
}

export async function registerDriveWatch(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const webhookBase = String(process.env.GOOGLE_DRIVE_WEBHOOK_BASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (!webhookBase || !webhookBase.startsWith('https://')) return false;

  try {
    const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
    let pageToken = account.driveStartPageToken ? String(account.driveStartPageToken) : '';
    if (!pageToken) {
      const tokenRes = await fetchImpl(
        'https://www.googleapis.com/drive/v3/changes/startPageToken?supportsAllDrives=true',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(8_000),
        }
      );
      if (tokenRes.ok) {
        const tokenData = (await tokenRes.json().catch(() => ({}))) as { startPageToken?: string };
        pageToken = String(tokenData.startPageToken || '');
      }
    }
    if (!pageToken) return false;

    const channelId = `mos-gdrive-${account.id}-${crypto.randomUUID().slice(0, 12)}`;
    const channelToken = crypto.randomBytes(24).toString('hex');
    const expirationMs = Date.now() + 6 * 24 * 60 * 60 * 1000;

    const url = new URL('https://www.googleapis.com/drive/v3/changes/watch');
    url.searchParams.set('pageToken', pageToken);
    url.searchParams.set('includeItemsFromAllDrives', 'true');
    url.searchParams.set('supportsAllDrives', 'true');

    const res = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: channelId,
        type: 'web_hook',
        address: `${webhookBase}/api/chat/apps/google-drive/webhooks/drive`,
        token: channelToken,
        expiration: String(expirationMs),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { resourceId?: string; expiration?: string };
    const crm = (fastify as SafeAny)?.prisma?.crm;
    if (crm?.crmChatGoogleDriveAccount) {
      await crm.crmChatGoogleDriveAccount
        .update({
          where: { id: account.id },
          data: {
            driveStartPageToken: pageToken,
            driveChannelId: channelId,
            driveChannelResourceId: data.resourceId ? String(data.resourceId) : null,
            driveChannelToken: channelToken,
            driveWatchExpiration: new Date(Number(data.expiration || expirationMs)),
          },
        })
        .catch(() => {});
    }
    return true;
  } catch (err) {
    fastify.log?.warn?.({ err, accountId: account.id }, 'registerDriveWatch warning');
    return false;
  }
}

export async function stopDriveWatch(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!account?.driveChannelId || !account?.driveChannelResourceId) return;
  try {
    const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
    await fetchImpl('https://www.googleapis.com/drive/v3/channels/stop', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: account.driveChannelId,
        resourceId: account.driveChannelResourceId,
      }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // best-effort channel stop
  }
}

export function startGoogleDriveSyncScheduler(fastify: FastifyInstance): () => void {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_GOOGLE_DRIVE_SCHEDULER === 'true') {
    return () => {};
  }

  let running = false;
  let lastFullSweepAt = 0;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const crm = (fastify as SafeAny)?.prisma?.crm;
      if (!crm?.crmChatGoogleDriveAccount) return;

      const accounts: SafeAny[] = await crm.crmChatGoogleDriveAccount.findMany({
        where: { status: 'ACTIVE' },
      });
      if (accounts.length === 0) return;

      const now = Date.now();
      const doFullSweep = now - lastFullSweepAt >= BACKGROUND_SWEEP_INTERVAL_MS;
      const hasSseClients = chatRealtimeHub.getConnectedClientCount() > 0;

      if (doFullSweep) lastFullSweepAt = now;
      if (!doFullSweep && !hasSseClients) return;

      for (const account of accounts) {
        // Renew watches before expiration if configured
        const gmailExp = account.gmailWatchExpiration ? new Date(account.gmailWatchExpiration).getTime() : 0;
        if (gmailExp > 0 && gmailExp - now < GMAIL_RENEW_BUFFER_MS) {
          await registerGmailWatch(fastify, account);
        }
        const driveExp = account.driveWatchExpiration ? new Date(account.driveWatchExpiration).getTime() : 0;
        if (driveExp > 0 && driveExp - now < DRIVE_RENEW_BUFFER_MS) {
          await registerDriveWatch(fastify, account);
        }

        // Incremental polling fallback
        const lastSync = account.lastSyncedAt ? new Date(account.lastSyncedAt).getTime() : 0;
        const staleForFastPoll = now - lastSync >= FAST_POLL_INTERVAL_MS - 5_000;
        if (doFullSweep || (hasSseClients && staleForFastPoll)) {
          await syncAccountIncremental(fastify, account);
        }
      }
    } catch (err) {
      fastify.log?.warn?.({ err }, 'GoogleDriveSyncScheduler tick warning');
    } finally {
      running = false;
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, FAST_POLL_INTERVAL_MS);
  timer.unref?.();

  return () => {
    clearInterval(timer);
  };
}
