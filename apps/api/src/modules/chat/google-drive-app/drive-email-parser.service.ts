import type {
  MosChatGoogleDriveEventType,
  MosChatGoogleDriveFileIconKind,
  MosChatGoogleDriveRole,
  SafeAny,
} from '@mos-lab/shared';

export interface ParsedGoogleDriveEmailEvent {
  gmailMessageId: string;
  eventType: MosChatGoogleDriveEventType;
  dedupeKey: string;
  fileId: string;
  fileName: string;
  webViewLink: string;
  iconKind: MosChatGoogleDriveFileIconKind;
  actorName: string;
  actorEmail: string | null;
  requestedRole?: MosChatGoogleDriveRole;
  commentId?: string | null;
  quotedText?: string | null;
  commentBody?: string | null;
  isActionItem?: boolean;
  occurredAt: string;
}

export function inferDriveIconKind(mimeType?: string | null, url?: string | null): MosChatGoogleDriveFileIconKind {
  const mime = String(mimeType || '').toLowerCase();
  const link = String(url || '').toLowerCase();
  if (mime.includes('spreadsheet') || mime.includes('excel') || link.includes('/spreadsheets/')) return 'sheet';
  if (mime.includes('document') || mime.includes('wordprocessing') || link.includes('/document/')) return 'doc';
  if (mime.includes('presentation') || mime.includes('powerpoint') || link.includes('/presentation/')) return 'slide';
  if (mime.includes('folder') || link.includes('/folders/')) return 'folder';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return 'other';
}

export function extractGoogleFileIdFromUrls(
  text: string
): { fileId: string; url: string; commentId: string | null } | null {
  const urlMatches = text.match(/https?:\/\/(?:docs|drive)\.google\.com\/[^\s"'<>)\]]+/gi) || [];
  let bestFileId = '';
  let bestUrl = '';
  let bestCommentId: string | null = null;

  for (const rawUrl of urlMatches) {
    const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
    let parsed: URL | null = null;
    try {
      parsed = new URL(cleanUrl);
    } catch {
      continue;
    }

    const discoParam = parsed.searchParams.get('disco') || parsed.searchParams.get('commentId');
    if (discoParam && !bestCommentId) {
      bestCommentId = discoParam;
    }

    const pathMatch =
      parsed.pathname.match(/\/(?:spreadsheets|document|presentation|file)\/d\/([a-zA-Z0-9_-]{10,})/) ||
      parsed.pathname.match(/\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]{10,})/);
    const queryId = parsed.searchParams.get('id');
    const candidateId = pathMatch?.[1] || (queryId && /^[a-zA-Z0-9_-]{10,}$/.test(queryId) ? queryId : '');

    if (candidateId) {
      bestFileId = candidateId;
      bestUrl = cleanUrl;
      if (discoParam) break;
    }
  }

  if (!bestFileId) return null;
  return { fileId: bestFileId, url: bestUrl, commentId: bestCommentId };
}

export function decodeBase64Url(input?: string | null): string {
  if (!input) return '';
  try {
    return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  } catch {
    return '';
  }
}

export function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractGmailBodies(payload: SafeAny): { plainText: string; htmlText: string } {
  let plainText = '';
  let htmlText = '';

  const walk = (part: SafeAny) => {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (mime === 'text/plain' && !plainText) plainText = decoded;
      if (mime === 'text/html' && !htmlText) htmlText = decoded;
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);

  if (!plainText && htmlText) {
    plainText = stripHtmlToPlainText(htmlText);
  }
  return { plainText, htmlText };
}

function parseNameAndEmail(raw: string): { name: string; email: string | null } {
  const trimmed = String(raw || '').trim();
  const angleMatch = trimmed.match(/^"?([^"<]+?)"?\s*<([^>\s]+@[^>\s]+)>$/);
  if (angleMatch) {
    return { name: angleMatch[1].trim(), email: angleMatch[2].trim().toLowerCase() };
  }
  const parenMatch = trimmed.match(/^([^(\n]+?)\s*\(([^)\s]+@[^)\s]+)\)/);
  if (parenMatch) {
    return { name: parenMatch[1].trim(), email: parenMatch[2].trim().toLowerCase() };
  }
  const emailOnly = trimmed.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (emailOnly) {
    const email = emailOnly[1].toLowerCase();
    const before = trimmed
      .slice(0, emailOnly.index)
      .replace(/["'<>()]/g, '')
      .trim();
    return { name: before || email.split('@')[0], email };
  }
  return { name: trimmed || 'Người dùng Google', email: null };
}

function detectRequestedRole(text: string): MosChatGoogleDriveRole {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').toLowerCase();
  if (/\b(editor|edit access|be an editor|chỉnh sửa|người chỉnh sửa)\b/.test(withoutUrls)) return 'writer';
  if (/\b(commenter|comment access|be a commenter|nhận xét|bình luận)\b/.test(withoutUrls)) return 'commenter';
  return 'reader';
}

function extractFileNameFromSubject(subject: string): string {
  return subject
    .replace(/^Share request for\s+/i, '')
    .replace(/^Yêu cầu chia sẻ cho\s+/i, '')
    .replace(/^Yêu cầu chia sẻ\s+/i, '')
    .replace(/^Request for access to\s+/i, '')
    .replace(/^Item shared with you:\s*/i, '')
    .replace(/^Mục được chia sẻ với bạn:\s*/i, '')
    .replace(/^Đã chia sẻ với bạn:\s*/i, '')
    .replace(/^["“']|["”']$/g, '')
    .trim();
}

export function buildDriveEventDedupeKey(params: {
  eventType: MosChatGoogleDriveEventType;
  fileId: string;
  gmailMessageId?: string;
  actorEmail?: string | null;
  commentId?: string | null;
  occurredAtIso?: string;
}): string {
  if (params.eventType === 'ACCESS_REQUEST') {
    const keyPart = params.gmailMessageId || `${params.fileId}:${params.actorEmail || 'unknown'}`;
    return `access_req:${keyPart}`.slice(0, 190);
  }
  if (params.eventType === 'COMMENT_MENTION') {
    const cid = params.commentId || params.gmailMessageId || Date.now().toString();
    return `comment:${params.fileId}:${cid}`.slice(0, 190);
  }
  const dayBucket = (params.occurredAtIso || new Date().toISOString()).slice(0, 10);
  const actor = (params.actorEmail || 'drive').toLowerCase();
  return `share:${params.fileId}:${actor}:${dayBucket}`.slice(0, 190);
}

/**
 * Parses a Gmail API message (`format=full`) from Google Drive / Docs notification senders
 * into a structured Drive App event. Returns null if the message is not a Drive/Docs event.
 */
export function parseGmailMessageToDriveEvent(gmailMsg: SafeAny): ParsedGoogleDriveEmailEvent | null {
  const headers: Array<{ name?: string; value?: string }> = gmailMsg?.payload?.headers || [];
  const getHeader = (name: string) =>
    headers.find((h) => String(h.name || '').toLowerCase() === name.toLowerCase())?.value || '';

  const fromHeader = getHeader('From');
  const replyToHeader = getHeader('Reply-To');
  const subject = getHeader('Subject');
  const dateHeader = getHeader('Date');
  const snippet = String(gmailMsg?.snippet || '');

  const fromLower = fromHeader.toLowerCase();
  const isDriveShareSender =
    fromLower.includes('drive-shares-dm-noreply@google.com') || fromLower.includes('drive-shares-noreply@google.com');
  const isCommentSender = fromLower.includes('comments-noreply@docs.google.com');

  if (!isDriveShareSender && !isCommentSender) {
    return null;
  }

  const { plainText, htmlText } = extractGmailBodies(gmailMsg?.payload);
  const combinedText = `${subject}\n${plainText}\n${htmlText}\n${snippet}`;
  const fileInfo = extractGoogleFileIdFromUrls(combinedText);
  if (!fileInfo) {
    return null;
  }

  const occurredDate = dateHeader ? new Date(dateHeader) : new Date(Number(gmailMsg.internalDate || Date.now()));
  const occurredAt = Number.isNaN(occurredDate.getTime()) ? new Date().toISOString() : occurredDate.toISOString();
  const gmailMessageId = String(gmailMsg.id || '');
  const iconKind = inferDriveIconKind(null, fileInfo.url);

  if (isCommentSender) {
    const actor = parseNameAndEmail(fromHeader.replace(/\s*\(Google Docs\)|\(Google Sheets\)|\(Google Slides\)/gi, ''));
    const replyActor = replyToHeader ? parseNameAndEmail(replyToHeader) : null;
    const finalEmail = actor.email && !actor.email.includes('noreply') ? actor.email : replyActor?.email || null;
    const isActionItem = /assigned\s+to\s+you|đã\s+giao\s+cho\s+bạn|action\s+item/i.test(combinedText);
    const cleanedBody = plainText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('http') && !/^(Open|Mở|Reply|Trả lời|Notification settings)/i.test(l))
      .slice(0, 6)
      .join('\n')
      .slice(0, 800);

    const fileName = extractFileNameFromSubject(subject) || 'Tài liệu Google';
    return {
      gmailMessageId,
      eventType: 'COMMENT_MENTION',
      dedupeKey: buildDriveEventDedupeKey({
        eventType: 'COMMENT_MENTION',
        fileId: fileInfo.fileId,
        gmailMessageId,
        commentId: fileInfo.commentId,
        occurredAtIso: occurredAt,
      }),
      fileId: fileInfo.fileId,
      fileName,
      webViewLink: fileInfo.url,
      iconKind,
      actorName: actor.name,
      actorEmail: finalEmail,
      commentId: fileInfo.commentId,
      commentBody: cleanedBody || snippet,
      isActionItem,
      occurredAt,
    };
  }

  // Drive Share or Access Request
  const fullBodyText = `${subject}\n${plainText || snippet}`;
  const isAccessRequest =
    /share request for|request for access|asked to be a (viewer|commenter|editor)|requested access|yêu cầu chia sẻ|đã yêu cầu quyền|xin quyền/i.test(
      fullBodyText
    );

  // Google often puts the real requester in Reply-To or in the body "(email@domain.com)"
  const bodyActorMatch =
    fullBodyText.match(
      /([^\n(<>]+?)\s*\(([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\)\s+(?:asked|requested|shared|đã yêu cầu|đã chia sẻ)/i
    ) || fullBodyText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);

  let actorName = 'Người dùng Google';
  let actorEmail: string | null = null;
  if (replyToHeader && !replyToHeader.toLowerCase().includes('noreply')) {
    const parsed = parseNameAndEmail(replyToHeader);
    actorName = parsed.name;
    actorEmail = parsed.email;
  }
  if (bodyActorMatch && bodyActorMatch.length >= 3) {
    actorName = bodyActorMatch[1].trim() || actorName;
    actorEmail = bodyActorMatch[2].trim().toLowerCase();
  } else if (!actorEmail && bodyActorMatch && bodyActorMatch[1]) {
    const candidate = bodyActorMatch[1].trim().toLowerCase();
    if (!candidate.includes('noreply@google.com')) {
      actorEmail = candidate;
      const parsed = parseNameAndEmail(fromHeader.replace(/\(via Google Drive\)/i, ''));
      if (parsed.name && !parsed.name.toLowerCase().includes('google drive')) {
        actorName = parsed.name;
      } else {
        actorName = candidate.split('@')[0];
      }
    }
  }

  const fileName = extractFileNameFromSubject(subject) || 'Tệp Google Drive';
  const eventType: MosChatGoogleDriveEventType = isAccessRequest ? 'ACCESS_REQUEST' : 'FILE_SHARED';
  const requestedRole = isAccessRequest ? detectRequestedRole(fullBodyText) : undefined;

  return {
    gmailMessageId,
    eventType,
    dedupeKey: buildDriveEventDedupeKey({
      eventType,
      fileId: fileInfo.fileId,
      gmailMessageId,
      actorEmail,
      occurredAtIso: occurredAt,
    }),
    fileId: fileInfo.fileId,
    fileName,
    webViewLink: fileInfo.url,
    iconKind,
    actorName,
    actorEmail,
    requestedRole,
    occurredAt,
  };
}
