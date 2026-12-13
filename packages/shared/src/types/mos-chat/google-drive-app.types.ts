export type MosChatGoogleDriveEventType = 'FILE_SHARED' | 'ACCESS_REQUEST' | 'COMMENT_MENTION';

export type MosChatGoogleDriveFileIconKind = 'sheet' | 'doc' | 'slide' | 'folder' | 'pdf' | 'image' | 'video' | 'other';

export type MosChatGoogleDriveRole = 'reader' | 'commenter' | 'writer';

export type MosChatGoogleDriveActionStatus = 'PENDING' | 'APPROVED' | 'DECLINED' | 'REPLIED' | 'RESOLVED' | 'INFO';

export type MosChatGoogleDriveAccountStatus = 'ACTIVE' | 'NEEDS_RECONNECT' | 'REVOKED';

export type MosChatGoogleDriveOAuthMode = 'workspace' | 'personal';

export interface MosChatGoogleDriveAccountSummary {
  id: number;
  googleEmail: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  status: MosChatGoogleDriveAccountStatus;
  oauthClientMode?: MosChatGoogleDriveOAuthMode;
  missingRequiredScopes?: string[];
  lastError?: string | null;
  connectedAt: string;
  lastSyncedAt?: string | null;
  gmailWatchActive: boolean;
  driveWatchActive: boolean;
}

export interface MosChatGoogleDriveCommentReplyItem {
  id?: string | null;
  authorName: string;
  authorEmail?: string | null;
  content: string;
  createdAt: string;
}

export interface MosChatGoogleDriveEventCard {
  eventIndexId: number;
  eventType: MosChatGoogleDriveEventType;
  accountId: number;
  accountEmail: string;
  file: {
    id: string;
    name: string;
    mimeType?: string | null;
    webViewLink: string;
    iconKind: MosChatGoogleDriveFileIconKind;
  };
  actor: {
    name: string;
    email?: string | null;
    avatarUrl?: string | null;
  };
  summaryText: string;
  eventOccurredAt: string;
  accessRequest?: {
    requestedRole: MosChatGoogleDriveRole;
    status: MosChatGoogleDriveActionStatus;
    grantedRole?: MosChatGoogleDriveRole | null;
    notifySent?: boolean;
    messageSent?: string | null;
    actedAt?: string | null;
  } | null;
  comment?: {
    commentId?: string | null;
    quotedText?: string | null;
    body: string;
    isActionItem?: boolean;
    resolved?: boolean;
    replies?: MosChatGoogleDriveCommentReplyItem[];
  } | null;
}

export interface ListMosChatGoogleDriveAccountsResponse {
  success: boolean;
  oauthConfigured: boolean;
  workspaceOAuthConfigured?: boolean;
  personalOAuthConfigured?: boolean;
  workspaceDomain?: string;
  realtimePushConfigured: boolean;
  accounts: MosChatGoogleDriveAccountSummary[];
}

export interface StartMosChatGoogleDriveOAuthRequest {
  origin?: string;
  mode?: MosChatGoogleDriveOAuthMode;
}

export interface StartMosChatGoogleDriveOAuthResponse {
  success: boolean;
  authUrl: string;
}

export interface SyncMosChatGoogleDriveRequest {
  accountId?: number;
}

export interface SyncMosChatGoogleDriveResponse {
  success: boolean;
  syncedAccounts: number;
  newEventsCount: number;
  accounts: MosChatGoogleDriveAccountSummary[];
}

export interface SubmitMosChatGoogleDriveAccessDecisionRequest {
  decision: 'SHARE' | 'DECLINE';
  role?: MosChatGoogleDriveRole;
  notify?: boolean;
  message?: string;
}

export interface SubmitMosChatGoogleDriveCommentReplyRequest {
  content: string;
  resolve?: boolean;
}

export interface MosChatGoogleDriveEventActionResponse {
  success: boolean;
  eventIndexId: number;
  driveEvent: MosChatGoogleDriveEventCard;
  message?: unknown;
}
