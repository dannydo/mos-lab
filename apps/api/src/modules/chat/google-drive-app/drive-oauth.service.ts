import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type {
  MosChatGoogleDriveAccountStatus,
  MosChatGoogleDriveAccountSummary,
  MosChatGoogleDriveOAuthMode,
  SafeAny,
} from '@mos-lab/shared';
import { googleClientId } from '../../auth/google-identity.service.js';

export const GOOGLE_DRIVE_APP_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.readonly',
];

const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const TOKEN_REFRESH_BUFFER_MS = 2 * 60 * 1000;
let warnedMissingEncKey = false;

export interface GoogleDriveOAuthStatePayload {
  kind: 'CHAT_GOOGLE_DRIVE_OAUTH';
  staffId: number;
  nonce: string;
  codeVerifier: string;
  origin: string;
  redirectUri: string;
  clientMode?: MosChatGoogleDriveOAuthMode;
  exp: number;
}

export interface GoogleOAuthTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  id_token?: string;
}

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export function getGoogleDriveWorkspaceDomain(): string {
  return (
    String(process.env.GOOGLE_DRIVE_WORKSPACE_DOMAIN || 'wingslashes.com')
      .trim()
      .toLowerCase() || 'wingslashes.com'
  );
}

export function getGoogleDriveWorkspaceClientId(): string {
  return String(process.env.GOOGLE_DRIVE_WORKSPACE_CLIENT_ID || '').trim();
}

export function getGoogleDriveWorkspaceClientSecret(): string {
  return String(process.env.GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET || '').trim();
}

export function getGoogleDriveClientId(): string {
  return String(process.env.GOOGLE_DRIVE_CLIENT_ID || '').trim() || googleClientId();
}

export function getGoogleDriveClientSecret(): string {
  return String(process.env.GOOGLE_DRIVE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET || '').trim();
}

export function isWorkspaceGoogleDriveOAuthConfigured(): boolean {
  return Boolean(getGoogleDriveWorkspaceClientId() && getGoogleDriveWorkspaceClientSecret());
}

export function isPersonalGoogleDriveOAuthConfigured(): boolean {
  return Boolean(getGoogleDriveClientId() && getGoogleDriveClientSecret());
}

export function isGoogleDriveOAuthConfigured(): boolean {
  return isWorkspaceGoogleDriveOAuthConfigured() || isPersonalGoogleDriveOAuthConfigured();
}

export function resolveGoogleDriveOAuthMode(requested?: MosChatGoogleDriveOAuthMode): MosChatGoogleDriveOAuthMode {
  if (requested === 'workspace' || requested === 'personal') {
    return requested;
  }
  return isWorkspaceGoogleDriveOAuthConfigured() ? 'workspace' : 'personal';
}

export function getGoogleDriveOAuthCredentials(mode: MosChatGoogleDriveOAuthMode): {
  clientId: string;
  clientSecret: string;
} {
  if (mode === 'workspace') {
    return {
      clientId: getGoogleDriveWorkspaceClientId(),
      clientSecret: getGoogleDriveWorkspaceClientSecret(),
    };
  }
  return {
    clientId: getGoogleDriveClientId(),
    clientSecret: getGoogleDriveClientSecret(),
  };
}

const REQUIRED_DRIVE_APP_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/gmail.readonly',
] as const;

export function getMissingGoogleDriveScopes(scopesStr?: string | null): string[] {
  const raw = String(scopesStr || '').trim();
  if (!raw) return [];
  const granted = new Set(raw.split(/\s+/).filter(Boolean));
  return REQUIRED_DRIVE_APP_SCOPES.filter((s) => !granted.has(s));
}

export function formatGoogleDriveOAuthError(errorCode: string): string {
  const normalized = String(errorCode || '')
    .trim()
    .toLowerCase();
  if (normalized === 'access_denied') {
    return 'Google từ chối cấp quyền (access_denied). Ở chế độ External Testing, email của bạn cần được Admin thêm vào danh sách Test Users trên Google Cloud Console trước khi kết nối, hoặc bạn vừa bấm Huỷ.';
  }
  return `Google từ chối cấp quyền: ${errorCode}`;
}

export async function findConflictingDriveAccountOwner(
  fastify: FastifyInstance,
  googleEmail: string,
  staffId: number
): Promise<{ id: number; staffId: number } | null> {
  const normalizedEmail = String(googleEmail || '')
    .trim()
    .toLowerCase();
  if (!normalizedEmail) return null;
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm?.crmChatGoogleDriveAccount) return null;
  const existing = await crm.crmChatGoogleDriveAccount.findFirst({
    where: {
      googleEmail: normalizedEmail,
      staffId: { not: staffId },
    },
    select: { id: true, staffId: true },
  });
  return existing ? { id: Number(existing.id), staffId: Number(existing.staffId) } : null;
}

export function getGoogleDriveRedirectUri(requestOrigin?: string): string {
  const configured = String(process.env.GOOGLE_DRIVE_APP_REDIRECT_URI || '').trim();
  if (configured) return configured;
  if (requestOrigin) {
    const clean = requestOrigin.replace(/\/+$/, '');
    return `${clean}/api/chat/apps/google-drive/oauth/callback`;
  }
  const port = Number(process.env.PORT || 4001);
  return `http://localhost:${port}/api/chat/apps/google-drive/oauth/callback`;
}

function getTokenEncryptionKey(): Buffer {
  const raw = String(process.env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (!warnedMissingEncKey && process.env.NODE_ENV !== 'test') {
    warnedMissingEncKey = true;
    console.warn(
      '[GoogleDriveApp] GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY is not set; deriving dev fallback from JWT_SECRET.'
    );
  }
  const fallbackSeed = String(process.env.JWT_SECRET || 'mos_lab_google_drive_dev_fallback_key_change_me');
  return crypto.createHash('sha256').update(`mos-gdrive-enc:${fallbackSeed}`).digest();
}

function getOAuthStateSecret(): string {
  return String(
    process.env.GOOGLE_DRIVE_OAUTH_STATE_SECRET ||
      process.env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY ||
      process.env.JWT_SECRET ||
      'mos_lab_google_drive_oauth_state_secret_dev'
  );
}

export function encryptDriveToken(plaintext: string): string {
  const key = getTokenEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptDriveToken(ciphertext: string): string {
  const parts = String(ciphertext || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted token');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getTokenEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
  return decrypted.toString('utf8');
}

export function signOAuthStateToken(payload: GoogleDriveOAuthStatePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getOAuthStateSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthStateToken(token: string, nowMs: number = Date.now()): GoogleDriveOAuthStatePayload | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getOAuthStateSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as GoogleDriveOAuthStatePayload;
    if (parsed.kind !== 'CHAT_GOOGLE_DRIVE_OAUTH') return null;
    if (!Number.isFinite(parsed.staffId) || parsed.staffId <= 0) return null;
    if (!parsed.exp || parsed.exp * 1000 < nowMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildGoogleDriveOAuthUrl(params: {
  staffId: number;
  redirectUri: string;
  origin: string;
  mode?: MosChatGoogleDriveOAuthMode;
}): {
  authUrl: string;
  state: string;
  mode: MosChatGoogleDriveOAuthMode;
} {
  const mode = resolveGoogleDriveOAuthMode(params.mode);
  const { clientId, clientSecret } = getGoogleDriveOAuthCredentials(mode);
  if (!clientId || !clientSecret) {
    throw new Error(
      mode === 'workspace'
        ? 'GOOGLE_DRIVE_WORKSPACE_CLIENT_ID / GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET chưa được cấu hình trên server.'
        : 'GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET (hoặc GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) chưa được cấu hình trên server.'
    );
  }

  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const nowSec = Math.floor(Date.now() / 1000);

  const statePayload: GoogleDriveOAuthStatePayload = {
    kind: 'CHAT_GOOGLE_DRIVE_OAUTH',
    staffId: params.staffId,
    nonce: crypto.randomBytes(16).toString('hex'),
    codeVerifier,
    origin: params.origin,
    redirectUri: params.redirectUri,
    clientMode: mode,
    exp: nowSec + OAUTH_STATE_TTL_SECONDS,
  };
  const state = signOAuthStateToken(statePayload);

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_DRIVE_APP_SCOPES.join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent select_account');
  url.searchParams.set('include_granted_scopes', 'true');
  if (mode === 'workspace') {
    url.searchParams.set('hd', getGoogleDriveWorkspaceDomain());
  }
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);

  return { authUrl: url.toString(), state, mode };
}

export async function exchangeCodeForTokens(params: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
  mode?: MosChatGoogleDriveOAuthMode;
  fetchImpl?: typeof fetch;
}): Promise<GoogleOAuthTokenResponse> {
  const mode: MosChatGoogleDriveOAuthMode = params.mode === 'workspace' ? 'workspace' : 'personal';
  const { clientId, clientSecret } = getGoogleDriveOAuthCredentials(mode);
  if (!clientId || !clientSecret) {
    throw new Error(
      mode === 'workspace'
        ? 'GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET chưa được cấu hình.'
        : 'GOOGLE_DRIVE_CLIENT_SECRET (hoặc GOOGLE_CLIENT_SECRET) chưa được cấu hình.'
    );
  }
  const fetchFn = params.fetchImpl || fetch;
  const body = new URLSearchParams({
    code: params.code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
    grant_type: 'authorization_code',
  });

  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as SafeAny;
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google token exchange failed (${res.status})`);
  }
  return data as GoogleOAuthTokenResponse;
}

export async function fetchGoogleUserProfile(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<GoogleUserProfile> {
  const res = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as SafeAny;
  if (!res.ok || !data.email) {
    throw new Error(`Không thể lấy thông tin tài khoản Google (${res.status})`);
  }
  return {
    sub: String(data.sub || ''),
    email: String(data.email).trim().toLowerCase(),
    name: data.name ? String(data.name) : undefined,
    picture: data.picture ? String(data.picture) : undefined,
  };
}

export async function getValidAccessToken(
  fastify: FastifyInstance,
  account: SafeAny,
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const expiresAtMs = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  if (account.accessTokenEnc && expiresAtMs > Date.now() + TOKEN_REFRESH_BUFFER_MS) {
    return decryptDriveToken(account.accessTokenEnc);
  }

  if (!account.refreshTokenEnc) {
    if (account.accessTokenEnc && expiresAtMs > Date.now()) {
      return decryptDriveToken(account.accessTokenEnc);
    }
    await markAccountNeedsReconnect(fastify, account.id, 'Refresh token không khả dụng. Vui lòng kết nối lại.');
    throw new Error('Token Google đã hết hạn. Vui lòng kết nối lại tài khoản.');
  }

  const clientMode: MosChatGoogleDriveOAuthMode = account?.oauthClientMode === 'workspace' ? 'workspace' : 'personal';
  const { clientId, clientSecret } = getGoogleDriveOAuthCredentials(clientMode);
  if (!clientId || !clientSecret) {
    throw new Error(
      clientMode === 'workspace'
        ? 'GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET chưa được cấu hình.'
        : 'GOOGLE_DRIVE_CLIENT_SECRET (hoặc GOOGLE_CLIENT_SECRET) chưa được cấu hình.'
    );
  }

  const refreshToken = decryptDriveToken(account.refreshTokenEnc);
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as SafeAny;

  if (!res.ok || !data.access_token) {
    const errText = String(data.error_description || data.error || `HTTP ${res.status}`);
    if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
      await markAccountNeedsReconnect(fastify, account.id, `Phiên Google hết hạn (${errText}). Bấm Kết nối lại.`);
    }
    throw new Error(`Không thể làm mới token Google: ${errText}`);
  }

  const nextExpiresAt = new Date(Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000);
  const nextEnc = encryptDriveToken(data.access_token);
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (crm?.crmChatGoogleDriveAccount) {
    await crm.crmChatGoogleDriveAccount
      .update({
        where: { id: account.id },
        data: {
          accessTokenEnc: nextEnc,
          tokenExpiresAt: nextExpiresAt,
          status: 'ACTIVE',
          lastError: null,
        },
      })
      .catch(() => {});
  }
  return data.access_token;
}

export async function markAccountNeedsReconnect(
  fastify: FastifyInstance,
  accountId: number,
  reason: string
): Promise<void> {
  const crm = (fastify as SafeAny)?.prisma?.crm;
  if (!crm?.crmChatGoogleDriveAccount) return;
  await crm.crmChatGoogleDriveAccount
    .update({
      where: { id: accountId },
      data: {
        status: 'NEEDS_RECONNECT',
        lastError: reason.slice(0, 500),
      },
    })
    .catch(() => {});
}

export function formatAccountSummary(row: SafeAny): MosChatGoogleDriveAccountSummary {
  const now = Date.now();
  const gmailExp = row.gmailWatchExpiration ? new Date(row.gmailWatchExpiration).getTime() : 0;
  const driveExp = row.driveWatchExpiration ? new Date(row.driveWatchExpiration).getTime() : 0;
  const oauthClientMode: MosChatGoogleDriveOAuthMode = row.oauthClientMode === 'workspace' ? 'workspace' : 'personal';
  return {
    id: Number(row.id),
    googleEmail: String(row.googleEmail || ''),
    displayName: row.displayName ?? null,
    avatarUrl: row.avatarUrl ?? null,
    status: (row.status as MosChatGoogleDriveAccountStatus) || 'ACTIVE',
    oauthClientMode,
    missingRequiredScopes: getMissingGoogleDriveScopes(row.scopes),
    lastError: row.lastError ?? null,
    connectedAt: row.connectedAt ? new Date(row.connectedAt).toISOString() : new Date().toISOString(),
    lastSyncedAt: row.lastSyncedAt ? new Date(row.lastSyncedAt).toISOString() : null,
    gmailWatchActive: gmailExp > now,
    driveWatchActive: driveExp > now,
  };
}

export async function revokeGoogleTokenBestEffort(token: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    await fetchImpl(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // best-effort revoke
  }
}
