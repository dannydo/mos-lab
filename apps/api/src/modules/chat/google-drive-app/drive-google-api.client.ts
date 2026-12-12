import type { SafeAny } from '@mos-lab/shared';
import {
  buildDriveEventDedupeKey,
  inferDriveIconKind,
  type ParsedGoogleDriveEmailEvent,
} from './drive-email-parser.service.js';

export interface DriveFileMetadata {
  id: string;
  name?: string;
  mimeType?: string;
  webViewLink?: string;
}

export async function fetchDriveFileMetadata(
  accessToken: string,
  fileId: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveFileMetadata | null> {
  try {
    const res = await fetchImpl(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,webViewLink&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(5_000),
      }
    );
    if (!res.ok) return null;
    return (await res.json()) as DriveFileMetadata;
  } catch {
    return null;
  }
}

export async function fetchGmailMessageIdsFromQuery(
  accessToken: string,
  q: string,
  maxResults: number,
  fetchImpl: typeof fetch = fetch
): Promise<string[]> {
  const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
  url.searchParams.set('q', q);
  url.searchParams.set('maxResults', String(maxResults));
  const res = await fetchImpl(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { messages?: Array<{ id: string }> };
  return (data.messages || []).map((m) => m.id).filter(Boolean);
}

export async function fetchGmailFullMessage(
  accessToken: string,
  msgId: string,
  fetchImpl: typeof fetch = fetch
): Promise<SafeAny | null> {
  const res = await fetchImpl(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}?format=full`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

export async function fetchRecentDriveSharedFiles(
  accessToken: string,
  sinceIso: string,
  fetchImpl: typeof fetch = fetch
): Promise<ParsedGoogleDriveEmailEvent[]> {
  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', 'sharedWithMe = true and trashed = false');
  url.searchParams.set(
    'fields',
    'files(id,name,mimeType,webViewLink,sharedWithMeTime,sharingUser(displayName,emailAddress,photoLink))'
  );
  url.searchParams.set('orderBy', 'sharedWithMeTime desc');
  url.searchParams.set('pageSize', '20');
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set('includeItemsFromAllDrives', 'true');

  const res = await fetchImpl(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { files?: SafeAny[] };
  const sinceMs = new Date(sinceIso).getTime();
  const out: ParsedGoogleDriveEmailEvent[] = [];
  for (const file of data.files || []) {
    const sharedTime = file.sharedWithMeTime ? new Date(file.sharedWithMeTime) : null;
    if (sharedTime && !Number.isNaN(sharedTime.getTime()) && sharedTime.getTime() < sinceMs) {
      continue;
    }
    const occurredAt =
      sharedTime && !Number.isNaN(sharedTime.getTime()) ? sharedTime.toISOString() : new Date().toISOString();
    const actorEmail = file.sharingUser?.emailAddress ? String(file.sharingUser.emailAddress).toLowerCase() : null;
    const actorName = String(file.sharingUser?.displayName || actorEmail?.split('@')[0] || 'Người dùng Google');
    const webViewLink = String(file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`);
    out.push({
      gmailMessageId: `drive-file-${file.id}`,
      eventType: 'FILE_SHARED',
      dedupeKey: buildDriveEventDedupeKey({
        eventType: 'FILE_SHARED',
        fileId: String(file.id),
        actorEmail,
        occurredAtIso: occurredAt,
      }),
      fileId: String(file.id),
      fileName: String(file.name || 'Tệp Google Drive'),
      webViewLink,
      iconKind: inferDriveIconKind(file.mimeType, webViewLink),
      actorName,
      actorEmail,
      occurredAt,
    });
  }
  return out;
}

export async function fetchCursors(accessToken: string, fetchImpl: typeof fetch = fetch) {
  const [gmailProfileRes, driveTokenRes] = await Promise.all([
    fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null),
    fetchImpl('https://www.googleapis.com/drive/v3/changes/startPageToken?supportsAllDrives=true', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null),
  ]);
  const gmailData = gmailProfileRes?.ok ? ((await gmailProfileRes.json().catch(() => ({}))) as SafeAny) : {};
  const driveData = driveTokenRes?.ok ? ((await driveTokenRes.json().catch(() => ({}))) as SafeAny) : {};
  return {
    gmailHistoryId: gmailData.historyId ? String(gmailData.historyId) : null,
    driveStartPageToken: driveData.startPageToken ? String(driveData.startPageToken) : null,
  };
}
