import type { FastifyInstance } from 'fastify';
import {
  canManageFmMapsAdmin,
  type FmMapsGbpLocationCandidate,
  type FmMapsGbpOAuthStatus,
  type SaveFmMapsGbpOAuthConfigRequest,
  type SafeAny,
} from '@mos-lab/shared';
import { decrypt, encrypt } from '../../utils/crypto.js';
import { FmMapsError, type FmMapsActor } from './fm-maps.guards.js';

const GBP_OAUTH_CRM_CONFIG_KEY = 'fm_maps_gbp_oauth';
const GBP_OAUTH_SCOPE = 'https://www.googleapis.com/auth/business.manage openid email';
const DEFAULT_API_ORIGIN = 'https://api.lab.masteros.app';
const DEFAULT_WEB_ORIGIN = 'https://lab.masteros.app';

interface StoredGbpOAuthPayload {
  clientId?: string | null;
  encryptedClientSecret?: string | null;
  encryptedRefreshToken?: string | null;
  encryptedAccessToken?: string | null;
  accessTokenExpiresAt?: string | null;
  connectedEmail?: string | null;
  connectedAt?: string | null;
  connectedBy?: string | null;
}

interface GbpOAuthStatePayload {
  purpose?: string;
  actorId?: number;
  actorName?: string;
  returnOrigin?: string;
  redirectUri?: string;
}

export function stripGbpResourceId(raw: string | null | undefined, prefix: 'accounts' | 'locations'): string {
  const trimmed = String(raw || '')
    .trim()
    .replace(/\/+$/, '');
  if (!trimmed) return '';
  if (prefix === 'locations') {
    const idx = trimmed.lastIndexOf('/locations/');
    if (idx !== -1) {
      return trimmed.slice(idx + '/locations/'.length).replace(/^\/+|\/+$/g, '');
    }
  }
  const lead = `${prefix}/`;
  return trimmed.startsWith(lead) ? trimmed.slice(lead.length).replace(/^\/+|\/+$/g, '') : trimmed;
}

export function resolveGbpRedirectUri(apiOrigin?: string): string {
  const envUri = process.env.GBP_OAUTH_REDIRECT_URI?.trim();
  if (envUri) return envUri;
  const origin = String(apiOrigin || DEFAULT_API_ORIGIN)
    .trim()
    .replace(/\/+$/, '');
  return `${origin}/api/fm-maps/gbp/oauth/callback`;
}

function sanitizeReturnOrigin(raw?: string | null): string {
  const value = String(raw || '').trim();
  if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(value)) {
    return value;
  }
  return DEFAULT_WEB_ORIGIN;
}

function maskClientId(clientId: string | null): string | null {
  if (!clientId) return null;
  if (clientId.length <= 16) return `${clientId.slice(0, 4)}...`;
  return `${clientId.slice(0, 10)}...${clientId.slice(-12)}`;
}

function safeDecrypt(cipherText: string | null | undefined): string | null {
  if (!cipherText) return null;
  try {
    return decrypt(cipherText);
  } catch {
    return null;
  }
}

async function readStoredGbpOAuth(fastify: FastifyInstance): Promise<StoredGbpOAuthPayload> {
  const finder = (fastify.prisma?.crm as SafeAny)?.crmConfig?.findUnique;
  if (typeof finder !== 'function') return {};
  try {
    const row = await finder({ where: { key: GBP_OAUTH_CRM_CONFIG_KEY } });
    if (!row?.value) return {};
    const parsed = JSON.parse(String(row.value));
    return parsed && typeof parsed === 'object' ? (parsed as StoredGbpOAuthPayload) : {};
  } catch {
    return {};
  }
}

async function writeStoredGbpOAuth(fastify: FastifyInstance, payload: StoredGbpOAuthPayload): Promise<void> {
  const upserter = (fastify.prisma?.crm as SafeAny)?.crmConfig?.upsert;
  if (typeof upserter !== 'function') {
    throw new FmMapsError('CRM database chưa hỗ trợ lưu cấu hình CrmConfig.', 500);
  }
  await upserter({
    where: { key: GBP_OAUTH_CRM_CONFIG_KEY },
    update: { value: JSON.stringify(payload) },
    create: { key: GBP_OAUTH_CRM_CONFIG_KEY, value: JSON.stringify(payload) },
  });
}

function resolveEffectiveClientCreds(stored: StoredGbpOAuthPayload): {
  clientId: string | null;
  clientSecret: string | null;
} {
  const dbClientId = stored.clientId?.trim() || null;
  const dbSecret = safeDecrypt(stored.encryptedClientSecret);
  if (dbClientId && dbSecret) {
    return { clientId: dbClientId, clientSecret: dbSecret };
  }
  const envClientId = process.env.GOOGLE_GBP_CLIENT_ID?.trim() || null;
  const envSecret = process.env.GOOGLE_GBP_CLIENT_SECRET?.trim() || null;
  return {
    clientId: dbClientId || envClientId,
    clientSecret: dbSecret || envSecret,
  };
}

export async function getGbpOAuthPublicStatus(
  fastify: FastifyInstance,
  apiOrigin?: string
): Promise<FmMapsGbpOAuthStatus> {
  const stored = await readStoredGbpOAuth(fastify);
  const creds = resolveEffectiveClientCreds(stored);
  const dbRefresh = safeDecrypt(stored.encryptedRefreshToken);
  const envRefresh = process.env.GBP_REFRESH_TOKEN?.trim() || null;
  const envAccess = process.env.GBP_ACCESS_TOKEN?.trim() || null;

  let tokenSource: FmMapsGbpOAuthStatus['tokenSource'] = 'NONE';
  if (dbRefresh || safeDecrypt(stored.encryptedAccessToken)) {
    tokenSource = 'OAUTH_DB';
  } else if (envRefresh && creds.clientId && creds.clientSecret) {
    tokenSource = 'ENV_REFRESH';
  } else if (envAccess) {
    tokenSource = 'ENV_ACCESS';
  }

  return {
    hasClientCredentials: Boolean(creds.clientId && creds.clientSecret),
    clientId: creds.clientId,
    clientIdMasked: maskClientId(creds.clientId),
    connected: tokenSource !== 'NONE',
    connectedEmail: stored.connectedEmail || null,
    connectedAt: stored.connectedAt || null,
    connectedBy: stored.connectedBy || null,
    hasRefreshToken: Boolean(dbRefresh || envRefresh),
    tokenSource,
    redirectUri: resolveGbpRedirectUri(apiOrigin),
  };
}

export async function saveGbpOAuthConfig(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  payload: SaveFmMapsGbpOAuthConfigRequest,
  apiOrigin?: string
): Promise<FmMapsGbpOAuthStatus> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được cấu hình Google OAuth Client.', 403);
  }
  const clientId = String(payload.clientId || '').trim();
  const nextSecret = String(payload.clientSecret || '').trim();
  if (!clientId) {
    throw new FmMapsError('Vui lòng nhập Google OAuth Client ID.', 400);
  }

  const stored = await readStoredGbpOAuth(fastify);
  const existingSecret = safeDecrypt(stored.encryptedClientSecret);
  if (!nextSecret && !existingSecret) {
    throw new FmMapsError('Vui lòng nhập Google OAuth Client Secret.', 400);
  }

  await writeStoredGbpOAuth(fastify, {
    ...stored,
    clientId,
    encryptedClientSecret: nextSecret ? encrypt(nextSecret) : stored.encryptedClientSecret,
  });

  return getGbpOAuthPublicStatus(fastify, apiOrigin);
}

export async function buildGbpOAuthStartUrl(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  params: { returnOrigin?: string | null; apiOrigin?: string | null }
): Promise<{ authUrl: string; redirectUri: string }> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được kết nối tài khoản Google Business Profile.', 403);
  }
  const stored = await readStoredGbpOAuth(fastify);
  const creds = resolveEffectiveClientCreds(stored);
  if (!creds.clientId || !creds.clientSecret) {
    throw new FmMapsError(
      'Chưa có Google OAuth Client ID / Secret. Hãy nhập Client ID & Secret ở bên trên trước khi kết nối.',
      400
    );
  }

  const returnOrigin = sanitizeReturnOrigin(params.returnOrigin);
  const redirectUri = resolveGbpRedirectUri(params.apiOrigin || undefined);
  const state = (fastify as SafeAny).jwt.sign(
    {
      purpose: 'fm_maps_gbp_oauth',
      actorId: actor.id,
      actorName: actor.name,
      returnOrigin,
      redirectUri,
    } satisfies GbpOAuthStatePayload,
    { expiresIn: '10m' }
  );

  const authParams = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GBP_OAUTH_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });

  return {
    authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`,
    redirectUri,
  };
}

function decodeEmailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const segments = idToken.split('.');
    if (segments.length < 2) return null;
    const json = Buffer.from(segments[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as { email?: string };
    return parsed.email?.trim() || null;
  } catch {
    return null;
  }
}

export async function handleGbpOAuthCallback(
  fastify: FastifyInstance,
  query: { code?: string; state?: string; error?: string }
): Promise<{ ok: boolean; email?: string | null; returnOrigin: string; errorMessage?: string }> {
  let statePayload: GbpOAuthStatePayload;
  try {
    statePayload = (fastify as SafeAny).jwt.verify(String(query.state || '')) as GbpOAuthStatePayload;
  } catch {
    return {
      ok: false,
      returnOrigin: DEFAULT_WEB_ORIGIN,
      errorMessage: 'Phiên xác thực Google OAuth đã hết hạn hoặc không hợp lệ. Vui lòng thử bấm Kết nối lại.',
    };
  }

  if (statePayload.purpose !== 'fm_maps_gbp_oauth') {
    return {
      ok: false,
      returnOrigin: DEFAULT_WEB_ORIGIN,
      errorMessage: 'Mã state OAuth không khớp với Google Business Profile.',
    };
  }

  const returnOrigin = sanitizeReturnOrigin(statePayload.returnOrigin);
  if (query.error) {
    return {
      ok: false,
      returnOrigin,
      errorMessage: `Google từ chối cấp quyền (${query.error}).`,
    };
  }
  if (!query.code) {
    return {
      ok: false,
      returnOrigin,
      errorMessage: 'Google không trả về authorization code.',
    };
  }

  const stored = await readStoredGbpOAuth(fastify);
  const creds = resolveEffectiveClientCreds(stored);
  if (!creds.clientId || !creds.clientSecret) {
    return {
      ok: false,
      returnOrigin,
      errorMessage: 'Thiếu OAuth Client ID / Secret khi đổi mã xác thực Google.',
    };
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: query.code,
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      redirect_uri: statePayload.redirectUri || resolveGbpRedirectUri(),
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '');
    return {
      ok: false,
      returnOrigin,
      errorMessage: `Không đổi được token Google (${tokenRes.status}): ${errText.slice(0, 180)}`,
    };
  }

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
  };
  if (!tokenJson.access_token) {
    return {
      ok: false,
      returnOrigin,
      errorMessage: 'Phản hồi OAuth từ Google không có access_token.',
    };
  }

  let email = decodeEmailFromIdToken(tokenJson.id_token);
  if (!email) {
    try {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(tokenJson.access_token)}`,
        { signal: AbortSignal.timeout(5_000) }
      );
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { email?: string };
        email = info.email?.trim() || null;
      }
    } catch {
      // Optional identity metadata
    }
  }

  const expiresInSec = Math.max(60, Number(tokenJson.expires_in || 3600));
  const expiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString();
  const nextRefreshEncrypted = tokenJson.refresh_token
    ? encrypt(tokenJson.refresh_token)
    : stored.encryptedRefreshToken || null;

  await writeStoredGbpOAuth(fastify, {
    ...stored,
    encryptedRefreshToken: nextRefreshEncrypted,
    encryptedAccessToken: encrypt(tokenJson.access_token),
    accessTokenExpiresAt: expiresAt,
    connectedEmail: email || stored.connectedEmail || null,
    connectedAt: new Date().toISOString(),
    connectedBy: statePayload.actorName || `Staff #${statePayload.actorId || 0}`,
  });

  return { ok: true, email, returnOrigin };
}

export async function disconnectGbpOAuth(
  fastify: FastifyInstance,
  actor: FmMapsActor,
  options: { clearCredentials?: boolean } = {},
  apiOrigin?: string
): Promise<FmMapsGbpOAuthStatus> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được ngắt kết nối Google Business Profile.', 403);
  }
  const stored = await readStoredGbpOAuth(fastify);
  const nextPayload: StoredGbpOAuthPayload = options.clearCredentials
    ? {}
    : {
        clientId: stored.clientId || null,
        encryptedClientSecret: stored.encryptedClientSecret || null,
      };
  await writeStoredGbpOAuth(fastify, nextPayload);
  return getGbpOAuthPublicStatus(fastify, apiOrigin);
}

export async function resolveValidGbpAccessToken(
  fastify: FastifyInstance
): Promise<{ token: string | null; source: FmMapsGbpOAuthStatus['tokenSource'] }> {
  const stored = await readStoredGbpOAuth(fastify);
  const cachedAccess = safeDecrypt(stored.encryptedAccessToken);
  const expiresMs = stored.accessTokenExpiresAt ? Date.parse(stored.accessTokenExpiresAt) : 0;
  if (cachedAccess && Number.isFinite(expiresMs) && expiresMs > Date.now() + 60_000) {
    return { token: cachedAccess, source: 'OAUTH_DB' };
  }

  const creds = resolveEffectiveClientCreds(stored);
  const dbRefresh = safeDecrypt(stored.encryptedRefreshToken);
  const envRefresh = process.env.GBP_REFRESH_TOKEN?.trim() || null;
  const refreshToken = dbRefresh || envRefresh;
  const source: FmMapsGbpOAuthStatus['tokenSource'] = dbRefresh ? 'OAUTH_DB' : 'ENV_REFRESH';

  if (refreshToken && creds.clientId && creds.clientSecret) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (res.ok) {
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (data.access_token) {
        const expiresAt = new Date(Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000).toISOString();
        if ((fastify.prisma?.crm as SafeAny)?.crmConfig?.upsert) {
          await writeStoredGbpOAuth(fastify, {
            ...stored,
            encryptedAccessToken: encrypt(data.access_token),
            accessTokenExpiresAt: expiresAt,
          });
        }
        return { token: data.access_token, source };
      }
    }
  }

  const envAccess = process.env.GBP_ACCESS_TOKEN?.trim() || null;
  if (envAccess) {
    return { token: envAccess, source: 'ENV_ACCESS' };
  }
  return { token: null, source: 'NONE' };
}

function buildQuotaOrPermissionError(status: number, body: string): FmMapsError {
  if (status === 429 || body.includes('RESOURCE_EXHAUSTED') || body.includes('Quota exceeded')) {
    return new FmMapsError(
      'Google Cloud Project hiện có quota = 0 cho Google Business Profile API. Hãy nộp form Application for Basic API Access (support.google.com/business/contact/api_default) với Project Number để Google mở quyền đọc locations/reviews.',
      400
    );
  }
  if (status === 403 || body.includes('SERVICE_DISABLED')) {
    return new FmMapsError(
      'Google Cloud Project chưa bật My Business Account Management API / Business Information API hoặc tài khoản OAuth chưa phải Owner/Manager của Đề Thám & Estella Place.',
      400
    );
  }
  return new FmMapsError(`Google Business Profile API trả về lỗi (${status}): ${body.slice(0, 160)}`, 502);
}

function formatStorefrontAddress(addr: SafeAny): string | null {
  if (!addr || typeof addr !== 'object') return null;
  const parts = [...(Array.isArray(addr.addressLines) ? addr.addressLines : []), addr.locality, addr.administrativeArea]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

export async function listGbpAccountsAndLocations(
  fastify: FastifyInstance,
  actor: FmMapsActor
): Promise<FmMapsGbpLocationCandidate[]> {
  if (!canManageFmMapsAdmin(actor.role)) {
    throw new FmMapsError('Chỉ Admin / Super Admin mới được tải danh sách chi nhánh từ Google.', 403);
  }
  const tokenInfo = await resolveValidGbpAccessToken(fastify);
  if (!tokenInfo.token) {
    throw new FmMapsError('Chưa kết nối tài khoản Google Business Profile (OAuth).', 400);
  }

  const headers = { Authorization: `Bearer ${tokenInfo.token}` };
  const accountsRes = await fetch('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!accountsRes.ok) {
    const body = await accountsRes.text().catch(() => '');
    throw buildQuotaOrPermissionError(accountsRes.status, body);
  }

  const accountsJson = (await accountsRes.json()) as { accounts?: SafeAny[] };
  const accounts = Array.isArray(accountsJson.accounts) ? accountsJson.accounts : [];
  const results: FmMapsGbpLocationCandidate[] = [];

  for (const account of accounts) {
    const accountResource = String(account.name || '').trim();
    if (!accountResource) continue;
    const accountId = stripGbpResourceId(accountResource, 'accounts');
    const accountName = String(account.accountName || accountId);

    const locUrl = `https://mybusinessbusinessinformation.googleapis.com/v1/${accountResource}/locations?readMask=name,title,storeCode,metadata,storefrontAddress&pageSize=50`;
    const locRes = await fetch(locUrl, { headers, signal: AbortSignal.timeout(10_000) });
    if (!locRes.ok) {
      const body = await locRes.text().catch(() => '');
      throw buildQuotaOrPermissionError(locRes.status, body);
    }

    const locJson = (await locRes.json()) as { locations?: SafeAny[] };
    for (const loc of locJson.locations || []) {
      const locationId = stripGbpResourceId(String(loc.name || ''), 'locations');
      if (!locationId) continue;
      const placeId = String(loc.metadata?.placeId || '').trim() || null;
      const newReviewUri =
        String(loc.metadata?.newReviewUri || '').trim() ||
        (placeId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}` : null);

      results.push({
        accountId,
        accountName,
        locationId,
        locationTitle: String(loc.title || locationId),
        storeCode: loc.storeCode ? String(loc.storeCode) : null,
        placeId,
        newReviewUri,
        address: formatStorefrontAddress(loc.storefrontAddress),
      });
    }
  }

  return results;
}
