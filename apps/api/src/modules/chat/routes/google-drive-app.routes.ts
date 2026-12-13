import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type {
  ListMosChatGoogleDriveAccountsResponse,
  SafeAny,
  StartMosChatGoogleDriveOAuthRequest,
  SubmitMosChatGoogleDriveAccessDecisionRequest,
  SubmitMosChatGoogleDriveCommentReplyRequest,
  SyncMosChatGoogleDriveRequest,
} from '@mos-lab/shared';
import { requireAuth, type JwtUserPayload } from '../../../middlewares/auth.js';
import { evaluateCanUserAccessGoogleDriveApp, resolveUserStaffId } from '../chat-access.service.js';
import { loadStaffDirectoryCached } from '../chat-staff-directory.service.js';
import { loadChatState, saveConversations } from '../chat-state-store.js';
import { withChatMutationLock } from '../chat-repository.service.js';
import {
  GoogleDriveActionError,
  handleAccessDecision,
  handleCommentReply,
} from '../google-drive-app/drive-actions.service.js';
import {
  buildGoogleDriveOAuthUrl,
  decryptDriveToken,
  encryptDriveToken,
  exchangeCodeForTokens,
  fetchGoogleUserProfile,
  findConflictingDriveAccountOwner,
  formatAccountSummary,
  formatGoogleDriveOAuthError,
  getGoogleDriveRedirectUri,
  getGoogleDriveWorkspaceDomain,
  isGoogleDriveOAuthConfigured,
  isPersonalGoogleDriveOAuthConfigured,
  isWorkspaceGoogleDriveOAuthConfigured,
  revokeGoogleTokenBestEffort,
  verifyOAuthStateToken,
} from '../google-drive-app/drive-oauth.service.js';
import { ensureGoogleDriveAppTables } from '../google-drive-app/drive-schema.helper.js';
import {
  buildGoogleDriveAppConversationId,
  ensureGoogleDriveAppConversation,
  runInitialBackfillForAccount,
  syncAccountIncremental,
} from '../google-drive-app/drive-sync.service.js';
import {
  isRealtimePushConfigured,
  registerDriveWatch,
  registerGmailWatch,
  startGoogleDriveSyncScheduler,
  stopDriveWatch,
} from '../google-drive-app/drive-watch.service.js';

function sanitizeOriginUrl(raw?: string): string {
  const fallback = String(process.env.CORS_ORIGIN || 'http://localhost:4100')
    .split(',')[0]
    .trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // ignore invalid origin
  }
  return fallback;
}

function renderOAuthCallbackHtml(params: {
  ok: boolean;
  email?: string;
  errorMessage?: string;
  targetOrigin: string;
  redirectUrl: string;
}): string {
  const safePayload = JSON.stringify({
    type: 'MOS_CHAT_GOOGLE_DRIVE_CONNECTED',
    ok: params.ok,
    email: params.email || null,
    error: params.errorMessage || null,
  });
  const safeOrigin = JSON.stringify(params.targetOrigin);
  const safeRedirect = JSON.stringify(params.redirectUrl);
  const titleText = params.ok ? 'Kết nối Google Drive thành công' : 'Không thể kết nối Google Drive';
  const bodyText = params.ok
    ? `Đã kết nối tài khoản ${params.email || 'Google'} với mOS Chat. Cửa sổ này sẽ tự động đóng lại.`
    : params.errorMessage || 'Đã xảy ra lỗi khi xác thực với Google.';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${titleText}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 28px 32px; max-width: 440px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
    h2 { margin: 0 0 10px; font-size: 18px; color: ${params.ok ? '#34d399' : '#f87171'}; }
    p { margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #cbd5e1; }
    a { display: inline-block; padding: 9px 18px; border-radius: 8px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 600; font-size: 13px; }
  </style>
</head>
<body>
  <div class="card">
    <h2>${titleText}</h2>
    <p>${bodyText.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
    <a href=${safeRedirect}>Quay lại mOS Chat</a>
  </div>
  <script>
    (function () {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${safePayload}, ${safeOrigin});
          setTimeout(function () { window.close(); }, 600);
          return;
        }
      } catch (e) {}
      setTimeout(function () { window.location.replace(${safeRedirect}); }, 1200);
    })();
  </script>
</body>
</html>`;
}

async function assertGoogleDriveAppAccess(
  fastify: FastifyInstance,
  request: SafeAny,
  reply: SafeAny
): Promise<{ staffId: number; user: JwtUserPayload } | null> {
  const user = request.user as JwtUserPayload | undefined;
  const [state, staffDirectory] = await Promise.all([loadChatState(fastify), loadStaffDirectoryCached(fastify)]);
  if (!evaluateCanUserAccessGoogleDriveApp(user, staffDirectory, state.accessConfig)) {
    reply.status(403).send({
      error: 'Forbidden',
      message: 'Bạn chưa được cấp quyền sử dụng plugin Google Drive trong mOS Chat.',
    });
    return null;
  }
  const staffId = resolveUserStaffId(user, staffDirectory);
  if (staffId <= 0 || !user) {
    reply.status(401).send({ error: 'Unauthorized', message: 'Không xác định được nhân sự.' });
    return null;
  }
  return { staffId, user };
}

export async function registerChatGoogleDriveAppRoutes(fastify: FastifyInstance) {
  let stopScheduler: (() => void) | null = null;
  fastify.addHook('onReady', async () => {
    await ensureGoogleDriveAppTables(fastify);
    stopScheduler = startGoogleDriveSyncScheduler(fastify);
  });
  fastify.addHook('onClose', async () => {
    stopScheduler?.();
    stopScheduler = null;
  });

  // GET /api/chat/apps/google-drive/accounts
  fastify.get('/chat/apps/google-drive/accounts', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
      if (!authCtx) return;
      await ensureGoogleDriveAppTables(fastify);
      const crm = (fastify as SafeAny).prisma?.crm;
      const rows = crm?.crmChatGoogleDriveAccount
        ? await crm.crmChatGoogleDriveAccount.findMany({
            where: { staffId: authCtx.staffId },
            orderBy: { connectedAt: 'asc' },
          })
        : [];

      const response: ListMosChatGoogleDriveAccountsResponse = {
        success: true,
        oauthConfigured: isGoogleDriveOAuthConfigured(),
        workspaceOAuthConfigured: isWorkspaceGoogleDriveOAuthConfigured(),
        personalOAuthConfigured: isPersonalGoogleDriveOAuthConfigured(),
        workspaceDomain: getGoogleDriveWorkspaceDomain(),
        realtimePushConfigured: isRealtimePushConfigured(),
        accounts: rows.map(formatAccountSummary),
      };
      return response;
    } catch (err: SafeAny) {
      fastify.log.error(err, 'List Google Drive accounts error');
      return reply
        .status(500)
        .send({ error: 'Internal Server Error', message: 'Không thể tải danh sách tài khoản Google Drive.' });
    }
  });

  // POST /api/chat/apps/google-drive/oauth/start
  fastify.post('/chat/apps/google-drive/oauth/start', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
      if (!authCtx) return;
      if (!isGoogleDriveOAuthConfigured()) {
        return reply.status(400).send({
          error: 'Bad Request',
          message:
            'Server chưa cấu hình GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET (hoặc GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
        });
      }
      const body = (request.body || {}) as StartMosChatGoogleDriveOAuthRequest;
      const origin = sanitizeOriginUrl(body.origin || request.headers.origin);
      const rawProto = String(request.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : request.protocol;
      const rawHost = String(request.headers['x-forwarded-host'] || request.headers.host || '')
        .split(',')[0]
        .trim();
      const host = rawHost || `localhost:${Number(process.env.PORT || 4001)}`;
      const apiOrigin = `${proto}://${host}`;
      const redirectUri = getGoogleDriveRedirectUri(apiOrigin);
      const { authUrl } = buildGoogleDriveOAuthUrl({
        staffId: authCtx.staffId,
        redirectUri,
        origin,
        mode: body.mode,
      });
      return { success: true, authUrl };
    } catch (err: SafeAny) {
      fastify.log.error(err, 'Start Google Drive OAuth error');
      return reply
        .status(400)
        .send({ error: 'Bad Request', message: err?.message || 'Không thể tạo URL kết nối Google.' });
    }
  });

  // GET /api/chat/apps/google-drive/oauth/callback (public OAuth redirect callback)
  fastify.get('/chat/apps/google-drive/oauth/callback', async (request, reply) => {
    const query = (request.query || {}) as { code?: string; state?: string; error?: string };
    const statePayload = query.state ? verifyOAuthStateToken(query.state) : null;
    const targetOrigin = sanitizeOriginUrl(statePayload?.origin);
    const redirectUrl = statePayload
      ? `${targetOrigin}/chat?convId=${encodeURIComponent(buildGoogleDriveAppConversationId(statePayload.staffId))}`
      : `${targetOrigin}/chat`;

    if (query.error) {
      return reply.type('text/html; charset=utf-8').send(
        renderOAuthCallbackHtml({
          ok: false,
          errorMessage: formatGoogleDriveOAuthError(query.error),
          targetOrigin,
          redirectUrl,
        })
      );
    }
    if (!query.code || !statePayload) {
      return reply
        .status(400)
        .type('text/html; charset=utf-8')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            errorMessage: 'Phiên xác thực OAuth không hợp lệ hoặc đã hết hạn.',
            targetOrigin,
            redirectUrl,
          })
        );
    }

    try {
      await ensureGoogleDriveAppTables(fastify);
      const clientMode = statePayload.clientMode === 'workspace' ? 'workspace' : 'personal';
      const tokens = await exchangeCodeForTokens({
        code: query.code,
        redirectUri: statePayload.redirectUri,
        codeVerifier: statePayload.codeVerifier,
        mode: clientMode,
      });
      const profile = await fetchGoogleUserProfile(tokens.access_token);
      if (clientMode === 'workspace') {
        const expectedDomain = getGoogleDriveWorkspaceDomain();
        if (!profile.email.endsWith(`@${expectedDomain}`)) {
          await revokeGoogleTokenBestEffort(tokens.refresh_token || tokens.access_token);
          return reply
            .status(400)
            .type('text/html; charset=utf-8')
            .send(
              renderOAuthCallbackHtml({
                ok: false,
                errorMessage: `Luồng kết nối công ty chỉ áp dụng cho email @${expectedDomain}. Vui lòng chọn nút "Gmail cá nhân" để gắn ${profile.email}.`,
                targetOrigin,
                redirectUrl,
              })
            );
        }
      }
      const crm = (fastify as SafeAny).prisma?.crm;
      if (!crm?.crmChatGoogleDriveAccount) {
        throw new Error('Cơ sở dữ liệu chưa sẵn sàng.');
      }

      const conflictOwner = await findConflictingDriveAccountOwner(fastify, profile.email, statePayload.staffId);
      if (conflictOwner) {
        await revokeGoogleTokenBestEffort(tokens.refresh_token || tokens.access_token);
        return reply
          .status(409)
          .type('text/html; charset=utf-8')
          .send(
            renderOAuthCallbackHtml({
              ok: false,
              errorMessage: `Email ${profile.email} hiện đã được kết nối với một tài khoản mOS khác. Mỗi email Google chỉ được gắn cho duy nhất 1 nhân sự tại một thời điểm.`,
              targetOrigin,
              redirectUrl,
            })
          );
      }

      const existing = await crm.crmChatGoogleDriveAccount.findUnique({
        where: {
          staffId_googleEmail: {
            staffId: statePayload.staffId,
            googleEmail: profile.email,
          },
        },
      });

      const accessTokenEnc = encryptDriveToken(tokens.access_token);
      const refreshTokenEnc = tokens.refresh_token
        ? encryptDriveToken(tokens.refresh_token)
        : existing?.refreshTokenEnc || null;
      const tokenExpiresAt = new Date(Date.now() + Math.max(60, Number(tokens.expires_in || 3600)) * 1000);
      const scopes = tokens.scope || '';

      const savedAccount = existing
        ? await crm.crmChatGoogleDriveAccount.update({
            where: { id: existing.id },
            data: {
              googleSub: profile.sub || existing.googleSub,
              displayName: profile.name ?? existing.displayName,
              avatarUrl: profile.picture ?? existing.avatarUrl,
              accessTokenEnc,
              refreshTokenEnc,
              tokenExpiresAt,
              scopes,
              oauthClientMode: clientMode,
              status: 'ACTIVE',
              lastError: null,
            },
          })
        : await crm.crmChatGoogleDriveAccount.create({
            data: {
              staffId: statePayload.staffId,
              googleEmail: profile.email,
              googleSub: profile.sub || null,
              displayName: profile.name ?? null,
              avatarUrl: profile.picture ?? null,
              accessTokenEnc,
              refreshTokenEnc,
              tokenExpiresAt,
              scopes,
              oauthClientMode: clientMode,
              status: 'ACTIVE',
            },
          });

      await withChatMutationLock(async () => {
        const state = await loadChatState(fastify);
        const { conv, created } = ensureGoogleDriveAppConversation(statePayload.staffId, state.conversations);
        if (created) {
          await saveConversations(fastify, state.conversations, { touchedConversation: conv });
        }
      });

      // Run initial 7-day / 30-item backfill & register watches best-effort
      await runInitialBackfillForAccount(fastify, savedAccount).catch((err) => {
        fastify.log.warn({ err, accountId: savedAccount.id }, 'Initial Google Drive backfill warning');
      });
      await Promise.all([registerGmailWatch(fastify, savedAccount), registerDriveWatch(fastify, savedAccount)]);

      return reply
        .type('text/html; charset=utf-8')
        .send(renderOAuthCallbackHtml({ ok: true, email: profile.email, targetOrigin, redirectUrl }));
    } catch (err: SafeAny) {
      fastify.log.error(err, 'Google Drive OAuth callback error');
      return reply
        .status(500)
        .type('text/html; charset=utf-8')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            errorMessage: err?.message || 'Lỗi xử lý OAuth callback.',
            targetOrigin,
            redirectUrl,
          })
        );
    }
  });

  // DELETE /api/chat/apps/google-drive/accounts/:accountId
  fastify.delete(
    '/chat/apps/google-drive/accounts/:accountId',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
        if (!authCtx) return;
        const accountId = Number((request.params as { accountId: string }).accountId);
        if (!Number.isFinite(accountId) || accountId <= 0) {
          return reply.status(400).send({ error: 'Bad Request', message: 'accountId không hợp lệ.' });
        }
        const crm = (fastify as SafeAny).prisma?.crm;
        const existing = await crm?.crmChatGoogleDriveAccount?.findUnique({ where: { id: accountId } });
        if (!existing || Number(existing.staffId) !== authCtx.staffId) {
          return reply.status(404).send({ error: 'Not Found', message: 'Không tìm thấy tài khoản Google.' });
        }

        await stopDriveWatch(fastify, existing);
        if (existing.refreshTokenEnc) {
          try {
            await revokeGoogleTokenBestEffort(decryptDriveToken(existing.refreshTokenEnc));
          } catch {
            // ignore
          }
        }
        await crm.crmChatGoogleDriveAccount.delete({ where: { id: accountId } });
        return { success: true };
      } catch (err: SafeAny) {
        fastify.log.error(err, 'Disconnect Google Drive account error');
        return reply
          .status(500)
          .send({ error: 'Internal Server Error', message: 'Không thể ngắt kết nối tài khoản Google.' });
      }
    }
  );

  // POST /api/chat/apps/google-drive/sync
  fastify.post('/chat/apps/google-drive/sync', { preHandler: [requireAuth] }, async (request, reply) => {
    try {
      const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
      if (!authCtx) return;
      await ensureGoogleDriveAppTables(fastify);
      const body = (request.body || {}) as SyncMosChatGoogleDriveRequest;
      const crm = (fastify as SafeAny).prisma?.crm;
      const where: SafeAny = { staffId: authCtx.staffId, status: 'ACTIVE' };
      if (body.accountId) where.id = Number(body.accountId);

      const accounts: SafeAny[] = crm?.crmChatGoogleDriveAccount
        ? await crm.crmChatGoogleDriveAccount.findMany({ where })
        : [];

      let newEventsCount = 0;
      for (const acc of accounts) {
        const res = await syncAccountIncremental(fastify, acc);
        newEventsCount += res.newEventsCount;
      }

      const updatedRows = crm?.crmChatGoogleDriveAccount
        ? await crm.crmChatGoogleDriveAccount.findMany({
            where: { staffId: authCtx.staffId },
            orderBy: { connectedAt: 'asc' },
          })
        : [];

      return {
        success: true,
        syncedAccounts: accounts.length,
        newEventsCount,
        accounts: updatedRows.map(formatAccountSummary),
      };
    } catch (err: SafeAny) {
      fastify.log.error(err, 'Manual Google Drive sync error');
      return reply.status(500).send({ error: 'Internal Server Error', message: 'Đồng bộ Google Drive thất bại.' });
    }
  });

  // POST /api/chat/apps/google-drive/events/:eventId/access-decision
  fastify.post(
    '/chat/apps/google-drive/events/:eventId/access-decision',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
        if (!authCtx) return;
        const eventIndexId = Number((request.params as { eventId: string }).eventId);
        if (!Number.isFinite(eventIndexId) || eventIndexId <= 0) {
          return reply.status(400).send({ error: 'Bad Request', message: 'eventId không hợp lệ.' });
        }
        const body = (request.body || {}) as SubmitMosChatGoogleDriveAccessDecisionRequest;
        if (body.decision !== 'SHARE' && body.decision !== 'DECLINE') {
          return reply.status(400).send({ error: 'Bad Request', message: 'decision phải là SHARE hoặc DECLINE.' });
        }

        const result = await handleAccessDecision({
          fastify,
          staffId: authCtx.staffId,
          eventIndexId,
          decision: body.decision,
          role: body.role,
          notify: body.notify,
          message: body.message,
        });
        return {
          success: true,
          eventIndexId,
          driveEvent: result.driveEvent,
          message: result.message,
        };
      } catch (err: SafeAny) {
        if (err instanceof GoogleDriveActionError) {
          return reply.status(err.statusCode).send({ error: 'Action Failed', message: err.message });
        }
        fastify.log.error(err, 'Google Drive access decision error');
        return reply
          .status(500)
          .send({ error: 'Internal Server Error', message: 'Không thể xử lý yêu cầu quyền truy cập.' });
      }
    }
  );

  // POST /api/chat/apps/google-drive/events/:eventId/comment-reply
  fastify.post(
    '/chat/apps/google-drive/events/:eventId/comment-reply',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      try {
        const authCtx = await assertGoogleDriveAppAccess(fastify, request, reply);
        if (!authCtx) return;
        const eventIndexId = Number((request.params as { eventId: string }).eventId);
        if (!Number.isFinite(eventIndexId) || eventIndexId <= 0) {
          return reply.status(400).send({ error: 'Bad Request', message: 'eventId không hợp lệ.' });
        }
        const body = (request.body || {}) as SubmitMosChatGoogleDriveCommentReplyRequest;
        const result = await handleCommentReply({
          fastify,
          staffId: authCtx.staffId,
          eventIndexId,
          content: body.content || '',
          resolve: Boolean(body.resolve),
        });
        return {
          success: true,
          eventIndexId,
          driveEvent: result.driveEvent,
          message: result.message,
        };
      } catch (err: SafeAny) {
        if (err instanceof GoogleDriveActionError) {
          return reply.status(err.statusCode).send({ error: 'Action Failed', message: err.message });
        }
        fastify.log.error(err, 'Google Drive comment reply error');
        return reply.status(500).send({ error: 'Internal Server Error', message: 'Không thể gửi phản hồi bình luận.' });
      }
    }
  );

  // POST /api/chat/apps/google-drive/webhooks/gmail (Pub/Sub Push endpoint)
  fastify.post('/chat/apps/google-drive/webhooks/gmail', async (request, reply) => {
    const expectedToken = String(process.env.GOOGLE_PUBSUB_VERIFY_TOKEN || '').trim();
    if (!expectedToken) {
      return reply.status(503).send({ error: 'PubSub not configured' });
    }
    const providedToken = String(((request.query || {}) as { token?: string }).token || '');
    const a = Buffer.from(providedToken);
    const b = Buffer.from(expectedToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return reply.status(403).send({ error: 'Invalid PubSub token' });
    }

    const body = (request.body || {}) as { message?: { data?: string } };
    const encoded = body?.message?.data;
    if (encoded) {
      try {
        const decoded = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as {
          emailAddress?: string;
        };
        const email = String(decoded.emailAddress || '')
          .trim()
          .toLowerCase();
        if (email) {
          const crm = (fastify as SafeAny).prisma?.crm;
          const accounts: SafeAny[] = crm?.crmChatGoogleDriveAccount
            ? await crm.crmChatGoogleDriveAccount.findMany({
                where: { googleEmail: email, status: 'ACTIVE' },
              })
            : [];
          for (const acc of accounts) {
            void syncAccountIncremental(fastify, acc).catch(() => {});
          }
        }
      } catch {
        // acknowledge malformed push to prevent Pub/Sub retry storm
      }
    }
    return reply.status(204).send();
  });

  // POST /api/chat/apps/google-drive/webhooks/drive (Drive changes.watch webhook)
  fastify.post('/chat/apps/google-drive/webhooks/drive', async (request, reply) => {
    const channelId = String(request.headers['x-goog-channel-id'] || '').trim();
    const channelToken = String(request.headers['x-goog-channel-token'] || '').trim();
    const resourceState = String(request.headers['x-goog-resource-state'] || '').trim();

    if (!channelId || !channelToken) {
      return reply.status(400).send({ error: 'Missing Drive channel headers' });
    }
    if (resourceState === 'sync') {
      return reply.status(204).send();
    }

    const crm = (fastify as SafeAny).prisma?.crm;
    const account = crm?.crmChatGoogleDriveAccount
      ? await crm.crmChatGoogleDriveAccount.findFirst({
          where: { driveChannelId: channelId, status: 'ACTIVE' },
        })
      : null;

    if (!account || !account.driveChannelToken) {
      return reply.status(404).send({ error: 'Unknown channel' });
    }

    const a = Buffer.from(channelToken);
    const b = Buffer.from(String(account.driveChannelToken));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return reply.status(403).send({ error: 'Invalid channel token' });
    }

    void syncAccountIncremental(fastify, account).catch(() => {});
    return reply.status(204).send();
  });
}
