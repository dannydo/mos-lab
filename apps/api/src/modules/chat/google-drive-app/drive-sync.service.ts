import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { MosChatConversation, MosChatGoogleDriveEventCard, MosChatMessage, SafeAny } from '@mos-lab/shared';
import { formatTimeLabel } from '../chat-format.service.js';
import { withChatMutationLock } from '../chat-repository.service.js';
import { loadStaffDirectoryCached } from '../chat-staff-directory.service.js';
import { loadChatState, saveConversations, saveUserSidebarPrefs } from '../chat-state-store.js';
import { buildDefaultUserSidebarPrefs } from '../chat-state-defaults.js';
import { resolveUserPrefKey } from '../chat-access.service.js';
import { chatRealtimeHub } from '../chat-realtime.hub.js';
import { sendWebPushToStaffIds } from '../chat-web-push.service.js';
import {
  buildDriveEventDedupeKey,
  inferDriveIconKind,
  parseGmailMessageToDriveEvent,
  type ParsedGoogleDriveEmailEvent,
} from './drive-email-parser.service.js';
import {
  fetchCursors,
  fetchDriveFileMetadata,
  fetchGmailFullMessage,
  fetchGmailMessageIdsFromQuery,
  fetchRecentDriveSharedFiles,
  type DriveFileMetadata,
} from './drive-google-api.client.js';
import { getValidAccessToken, markAccountNeedsReconnect } from './drive-oauth.service.js';

export const GOOGLE_DRIVE_APP_ID = 'google_drive';
export const GOOGLE_DRIVE_BOT_SENDER_ID = 'app-google-drive-bot';
const INITIAL_BACKFILL_MAX_ITEMS = 30;
const INITIAL_BACKFILL_DAYS = 7;

export function buildGoogleDriveAppConversationId(staffId: number): string {
  return `app-google-drive-${staffId}`;
}

export function scopeDriveEventDedupeKeyForStaff(staffId: number, rawDedupeKey: string): string {
  const prefix = `s${staffId}:`;
  const raw = String(rawDedupeKey || '').trim();
  const scoped = raw.startsWith(prefix) ? raw : `${prefix}${raw}`;
  return scoped.slice(0, 190);
}

export function ensureGoogleDriveAppConversation(
  staffId: number,
  conversations: MosChatConversation[]
): { conv: MosChatConversation; created: boolean } {
  const convId = buildGoogleDriveAppConversationId(staffId);
  const existing = conversations.find((c) => c.id === convId);
  if (existing) {
    if (existing.type !== 'app' || existing.appId !== GOOGLE_DRIVE_APP_ID || existing.participantStaffId !== staffId) {
      existing.type = 'app';
      existing.appId = GOOGLE_DRIVE_APP_ID;
      existing.participantStaffId = staffId;
      existing.memberIds = [staffId];
    }
    return { conv: existing, created: false };
  }

  const createdConv: MosChatConversation = {
    id: convId,
    type: 'app',
    appId: GOOGLE_DRIVE_APP_ID,
    name: 'Google Drive',
    subtitle: 'Thông báo chia sẻ, duyệt quyền & bình luận Google Drive',
    roleTag: 'App',
    color: '#0f9d58',
    participantStaffId: staffId,
    memberIds: [staffId],
    unreadCount: 0,
    messages: [],
    updatedAt: new Date().toISOString(),
  };
  conversations.push(createdConv);
  return { conv: createdConv, created: true };
}

function buildDriveMessageText(event: ParsedGoogleDriveEmailEvent): string {
  const actorLabel = event.actorEmail ? `${event.actorName} (${event.actorEmail})` : event.actorName;
  if (event.eventType === 'ACCESS_REQUEST') {
    const roleLabel =
      event.requestedRole === 'writer' ? 'Editor' : event.requestedRole === 'commenter' ? 'Commenter' : 'Viewer';
    return `${actorLabel} đã xin quyền ${roleLabel} trên ${event.fileName}`;
  }
  if (event.eventType === 'COMMENT_MENTION') {
    return event.isActionItem
      ? `${actorLabel} đã giao mục hành động cho bạn trên ${event.fileName}`
      : `${actorLabel} đã bình luận / nhắc đến bạn trên ${event.fileName}`;
  }
  return `${actorLabel} đã chia sẻ ${event.fileName} với bạn`;
}

async function persistParsedDriveEvents(params: {
  fastify: FastifyInstance;
  account: SafeAny;
  events: ParsedGoogleDriveEmailEvent[];
  markReadOnInsert: boolean;
  accessToken: string;
  fetchImpl?: typeof fetch;
}): Promise<number> {
  const { fastify, account, events, markReadOnInsert, accessToken, fetchImpl = fetch } = params;
  if (events.length === 0) return 0;

  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm?.crmChatGoogleDriveEventIndex) return 0;

  const staffId = Number(account.staffId);
  // Dedupe within batch first (scoped per staffId so multiple staff can receive the same shared file/comment)
  const seenKeys = new Set<string>();
  const uniqueBatch: Array<ParsedGoogleDriveEmailEvent & { scopedDedupeKey: string }> = [];
  for (const ev of events) {
    const scopedKey = scopeDriveEventDedupeKeyForStaff(staffId, ev.dedupeKey);
    if (seenKeys.has(scopedKey)) continue;
    seenKeys.add(scopedKey);
    uniqueBatch.push({ ...ev, scopedDedupeKey: scopedKey });
  }

  const candidateKeys = Array.from(new Set(uniqueBatch.flatMap((e) => [e.scopedDedupeKey, e.dedupeKey])));
  const existingRows = await crm.crmChatGoogleDriveEventIndex.findMany({
    where: { staffId, dedupeKey: { in: candidateKeys } },
    select: { dedupeKey: true },
  });
  const existingKeySet = new Set<string>(existingRows.map((r: { dedupeKey: string }) => r.dedupeKey));
  const freshEvents = uniqueBatch.filter(
    (e) => !existingKeySet.has(e.scopedDedupeKey) && !existingKeySet.has(e.dedupeKey)
  );
  if (freshEvents.length === 0) return 0;

  // Enrich metadata best-effort (bounded to avoid slow syncs)
  const metadataByFileId = new Map<string, DriveFileMetadata>();
  const fileIdsToEnrich = Array.from(new Set(freshEvents.map((e) => e.fileId))).slice(0, 15);
  await Promise.all(
    fileIdsToEnrich.map(async (fid) => {
      const meta = await fetchDriveFileMetadata(accessToken, fid, fetchImpl);
      if (meta) metadataByFileId.set(fid, meta);
    })
  );

  // Sort chronologically so chat feed order matches history
  freshEvents.sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());

  const convId = buildGoogleDriveAppConversationId(staffId);
  const insertedMessages: MosChatMessage[] = [];
  let touchedConvSnapshot: MosChatConversation | null = null;

  await withChatMutationLock(async () => {
    const state = await loadChatState(fastify);
    const { conv } = ensureGoogleDriveAppConversation(staffId, state.conversations);

    for (const ev of freshEvents) {
      const meta = metadataByFileId.get(ev.fileId);
      const resolvedName = meta?.name || ev.fileName;
      const resolvedMime = meta?.mimeType || null;
      const resolvedLink = meta?.webViewLink || ev.webViewLink;
      const resolvedIcon = inferDriveIconKind(resolvedMime, resolvedLink);
      const messageId = `msg-gdrive-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      const initialActionStatus = ev.eventType === 'ACCESS_REQUEST' ? 'PENDING' : 'INFO';

      let createdIndexRow: { id: number };
      try {
        createdIndexRow = await crm.crmChatGoogleDriveEventIndex.create({
          data: {
            staffId,
            accountId: Number(account.id),
            dedupeKey: ev.scopedDedupeKey,
            eventType: ev.eventType,
            conversationId: convId,
            messageId,
            fileId: ev.fileId,
            fileName: resolvedName.slice(0, 500),
            mimeType: resolvedMime ? resolvedMime.slice(0, 191) : null,
            requesterEmail: ev.actorEmail ? ev.actorEmail.slice(0, 191) : null,
            requestedRole: ev.requestedRole ?? null,
            commentId: ev.commentId ?? null,
            actionStatus: initialActionStatus,
            eventOccurredAt: new Date(ev.occurredAt),
          },
        });
      } catch {
        // Unique constraint race — already indexed
        continue;
      }

      const driveEvent: MosChatGoogleDriveEventCard = {
        eventIndexId: createdIndexRow.id,
        eventType: ev.eventType,
        accountId: Number(account.id),
        accountEmail: String(account.googleEmail),
        file: {
          id: ev.fileId,
          name: resolvedName,
          mimeType: resolvedMime,
          webViewLink: resolvedLink,
          iconKind: resolvedIcon,
        },
        actor: {
          name: ev.actorName,
          email: ev.actorEmail,
        },
        summaryText: buildDriveMessageText({ ...ev, fileName: resolvedName }),
        eventOccurredAt: ev.occurredAt,
        accessRequest:
          ev.eventType === 'ACCESS_REQUEST'
            ? {
                requestedRole: ev.requestedRole || 'reader',
                status: 'PENDING',
              }
            : null,
        comment:
          ev.eventType === 'COMMENT_MENTION'
            ? {
                commentId: ev.commentId ?? null,
                quotedText: ev.quotedText ?? null,
                body: ev.commentBody || '',
                isActionItem: Boolean(ev.isActionItem),
                resolved: false,
                replies: [],
              }
            : null,
      };

      const msg: MosChatMessage = {
        id: messageId,
        conversationId: convId,
        senderId: GOOGLE_DRIVE_BOT_SENDER_ID,
        senderName: 'Google Drive',
        senderRole: 'App',
        senderAvatar: null,
        roleColor: '#0f9d58',
        text: driveEvent.summaryText,
        timeLabel: formatTimeLabel(new Date(ev.occurredAt)),
        createdAt: ev.occurredAt,
        driveEvent,
        thread: [],
      };
      conv.messages.push(msg);
      conv.updatedAt = ev.occurredAt;
      insertedMessages.push(msg);
    }

    if (insertedMessages.length > 0) {
      touchedConvSnapshot = conv;
      await saveConversations(fastify, state.conversations, {
        touchedMessagesWithThreads: insertedMessages.map((m) => ({
          conversation: conv,
          message: m,
        })),
      });

      if (markReadOnInsert) {
        const staffDirectory = await loadStaffDirectoryCached(fastify);
        const prefKey = resolveUserPrefKey({ id: staffId } as SafeAny, staffDirectory);
        const currentPrefs = state.userPrefsByUserKey[prefKey] || buildDefaultUserSidebarPrefs();
        const latestMsg = conv.messages[conv.messages.length - 1];
        await saveUserSidebarPrefs(fastify, prefKey, {
          ...currentPrefs,
          readMessageCountByConv: {
            ...(currentPrefs.readMessageCountByConv || {}),
            [convId]: conv.messages.length,
          },
          readAtByConv: {
            ...(currentPrefs.readAtByConv || {}),
            [convId]: new Date().toISOString(),
          },
          ...(latestMsg
            ? {
                lastReadMessageIdByConv: {
                  ...(currentPrefs.lastReadMessageIdByConv || {}),
                  [convId]: latestMsg.id,
                },
              }
            : {}),
        });
      }
    }
  });

  if (insertedMessages.length > 0 && touchedConvSnapshot) {
    for (const msg of insertedMessages) {
      chatRealtimeHub.publish({
        type: 'MESSAGE_CREATED',
        conversationId: convId,
        actorStaffId: GOOGLE_DRIVE_BOT_SENDER_ID,
        targetStaffIds: [staffId],
        payload: {
          conversation: touchedConvSnapshot,
          message: msg,
        },
      });
    }

    if (!markReadOnInsert) {
      const state = await loadChatState(fastify);
      const staffDirectory = await loadStaffDirectoryCached(fastify);
      const prefKey = resolveUserPrefKey({ id: staffId } as SafeAny, staffDirectory);
      const prefs = state.userPrefsByUserKey[prefKey];
      const override = prefs?.channelNotificationOverrides?.[convId];
      const isMuted = Boolean(prefs?.mutedIds?.includes(convId)) || override === 'MUTED';
      if (!isMuted) {
        const latest = insertedMessages[insertedMessages.length - 1];
        await sendWebPushToStaffIds(fastify, [String(staffId)], {
          title: 'Google Drive',
          body: latest.text,
          icon: '/apple-touch-icon.png',
          badge: '/icon-192.png',
          tag: `mos-chat-gdrive-${latest.id}`,
          renotify: true,
          data: {
            type: 'CHAT_DM',
            conversationId: convId,
            messageId: latest.id,
            url: `/chat?convId=${encodeURIComponent(convId)}&msgId=${encodeURIComponent(latest.id)}`,
          },
        }).catch(() => {});
      }
    }
  }

  return insertedMessages.length;
}

/**
 * Runs 7-day / max 30-item initial backfill when a user connects a Google account.
 * Marks imported messages as read (`markReadOnInsert = true`) so no notification storm fires.
 */
export async function runInitialBackfillForAccount(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<{ importedCount: number }> {
  const accessToken = await getValidAccessToken(fastify, account, fetchImpl);
  const sinceIso = new Date(Date.now() - INITIAL_BACKFILL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [gmailMsgIds, driveFiles] = await Promise.all([
    fetchGmailMessageIdsFromQuery(
      accessToken,
      `newer_than:${INITIAL_BACKFILL_DAYS}d (from:drive-shares-dm-noreply@google.com OR from:drive-shares-noreply@google.com OR from:comments-noreply@docs.google.com)`,
      25,
      fetchImpl
    ),
    fetchRecentDriveSharedFiles(accessToken, sinceIso, fetchImpl),
  ]);

  const gmailMessages = await Promise.all(
    gmailMsgIds.slice(0, 25).map((id) => fetchGmailFullMessage(accessToken, id, fetchImpl))
  );
  const parsedFromGmail = gmailMessages
    .filter(Boolean)
    .map((msg) => parseGmailMessageToDriveEvent(msg))
    .filter((ev): ev is ParsedGoogleDriveEmailEvent => Boolean(ev));

  const combined = [...parsedFromGmail, ...driveFiles]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, INITIAL_BACKFILL_MAX_ITEMS);

  const importedCount = await persistParsedDriveEvents({
    fastify,
    account,
    events: combined,
    markReadOnInsert: true,
    accessToken,
    fetchImpl,
  });

  const cursors = await fetchCursors(accessToken, fetchImpl);
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (crm?.crmChatGoogleDriveAccount) {
    await crm.crmChatGoogleDriveAccount
      .update({
        where: { id: account.id },
        data: {
          gmailHistoryId: cursors.gmailHistoryId ?? account.gmailHistoryId,
          driveStartPageToken: cursors.driveStartPageToken ?? account.driveStartPageToken,
          lastSyncedAt: new Date(),
          lastError: null,
        },
      })
      .catch(() => {});
  }

  return { importedCount };
}

/**
 * Incremental cursor-based sync (Gmail historyId + Drive startPageToken).
 * New events are pushed live via SSE + Web Push.
 */
export async function syncAccountIncremental(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<{ newEventsCount: number }> {
  if (!account || account.status === 'REVOKED') {
    return { newEventsCount: 0 };
  }

  let accessToken: string;
  try {
    accessToken = await getValidAccessToken(fastify, account, fetchImpl);
  } catch {
    return { newEventsCount: 0 };
  }

  const parsedEvents: ParsedGoogleDriveEmailEvent[] = [];
  let nextGmailHistoryId: string | null = account.gmailHistoryId ? String(account.gmailHistoryId) : null;
  let nextDriveToken: string | null = account.driveStartPageToken ? String(account.driveStartPageToken) : null;

  // 1. Gmail incremental history
  if (nextGmailHistoryId) {
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/history');
    url.searchParams.set('startHistoryId', nextGmailHistoryId);
    url.searchParams.set('historyTypes', 'messageAdded');
    const histRes = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);

    if (histRes?.status === 404) {
      // History cursor expired; reset cursor & scan last 1 day
      const recentIds = await fetchGmailMessageIdsFromQuery(
        accessToken,
        'newer_than:1d (from:drive-shares-dm-noreply@google.com OR from:drive-shares-noreply@google.com OR from:comments-noreply@docs.google.com)',
        15,
        fetchImpl
      );
      const msgs = await Promise.all(recentIds.map((id) => fetchGmailFullMessage(accessToken, id, fetchImpl)));
      for (const m of msgs) {
        const parsed = m ? parseGmailMessageToDriveEvent(m) : null;
        if (parsed) parsedEvents.push(parsed);
      }
      const freshCursors = await fetchCursors(accessToken, fetchImpl);
      if (freshCursors.gmailHistoryId) nextGmailHistoryId = freshCursors.gmailHistoryId;
    } else if (histRes?.ok) {
      const histData = (await histRes.json().catch(() => ({}))) as SafeAny;
      if (histData.historyId) nextGmailHistoryId = String(histData.historyId);
      const addedIds = new Set<string>();
      for (const h of histData.history || []) {
        for (const item of h.messagesAdded || []) {
          if (item.message?.id) addedIds.add(String(item.message.id));
        }
      }
      const msgs = await Promise.all(
        Array.from(addedIds)
          .slice(0, 20)
          .map((id) => fetchGmailFullMessage(accessToken, id, fetchImpl))
      );
      for (const m of msgs) {
        const parsed = m ? parseGmailMessageToDriveEvent(m) : null;
        if (parsed) parsedEvents.push(parsed);
      }
    } else if (histRes?.status === 401) {
      await markAccountNeedsReconnect(fastify, account.id, 'Phiên Gmail bị từ chối (401).');
    }
  } else {
    const freshCursors = await fetchCursors(accessToken, fetchImpl);
    nextGmailHistoryId = freshCursors.gmailHistoryId;
  }

  // 2. Drive incremental changes (catches silent shares where Notify was unchecked)
  if (nextDriveToken) {
    const url = new URL('https://www.googleapis.com/drive/v3/changes');
    url.searchParams.set('pageToken', nextDriveToken);
    url.searchParams.set('includeItemsFromAllDrives', 'true');
    url.searchParams.set('supportsAllDrives', 'true');
    url.searchParams.set(
      'fields',
      'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,name,mimeType,webViewLink,sharedWithMeTime,trashed,sharingUser(displayName,emailAddress,photoLink)))'
    );
    const chRes = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (chRes?.ok) {
      const chData = (await chRes.json().catch(() => ({}))) as SafeAny;
      if (chData.newStartPageToken) nextDriveToken = String(chData.newStartPageToken);
      else if (chData.nextPageToken) nextDriveToken = String(chData.nextPageToken);

      for (const ch of chData.changes || []) {
        const f = ch.file;
        if (ch.removed || !f || f.trashed || !f.sharedWithMeTime) continue;
        const occurredAt = new Date(f.sharedWithMeTime).toISOString();
        // Only treat recent sharedWithMe changes as new share notifications
        if (Date.now() - new Date(occurredAt).getTime() > 48 * 60 * 60 * 1000) continue;
        const actorEmail = f.sharingUser?.emailAddress ? String(f.sharingUser.emailAddress).toLowerCase() : null;
        const actorName = String(f.sharingUser?.displayName || actorEmail?.split('@')[0] || 'Người dùng Google');
        const webViewLink = String(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`);
        parsedEvents.push({
          gmailMessageId: `drive-change-${f.id}`,
          eventType: 'FILE_SHARED',
          dedupeKey: buildDriveEventDedupeKey({
            eventType: 'FILE_SHARED',
            fileId: String(f.id),
            actorEmail,
            occurredAtIso: occurredAt,
          }),
          fileId: String(f.id),
          fileName: String(f.name || 'Tệp Google Drive'),
          webViewLink,
          iconKind: inferDriveIconKind(f.mimeType, webViewLink),
          actorName,
          actorEmail,
          occurredAt,
        });
      }
    }
  } else {
    const freshCursors = await fetchCursors(accessToken, fetchImpl);
    nextDriveToken = freshCursors.driveStartPageToken;
  }

  const newEventsCount = await persistParsedDriveEvents({
    fastify,
    account,
    events: parsedEvents,
    markReadOnInsert: false,
    accessToken,
    fetchImpl,
  });

  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (crm?.crmChatGoogleDriveAccount) {
    await crm.crmChatGoogleDriveAccount
      .update({
        where: { id: account.id },
        data: {
          gmailHistoryId: nextGmailHistoryId,
          driveStartPageToken: nextDriveToken,
          lastSyncedAt: new Date(),
        },
      })
      .catch(() => {});
  }

  return { newEventsCount };
}
