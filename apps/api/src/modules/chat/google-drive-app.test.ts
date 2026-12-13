import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyInstance } from 'fastify';
import type { MosChatAccessConfig, MosChatConversation, MosChatStaffMember } from '@mos-lab/shared';
import { canUserAccessConversation, evaluateCanUserAccessGoogleDriveApp } from './chat-access.service.js';
import { resetChatStateStoreForTests } from './chat-state-store.js';
import {
  buildGoogleDriveOAuthUrl,
  decryptDriveToken,
  encryptDriveToken,
  findConflictingDriveAccountOwner,
  formatGoogleDriveOAuthError,
  getGoogleDriveClientId,
  getGoogleDriveClientSecret,
  getMissingGoogleDriveScopes,
  isGoogleDriveOAuthConfigured,
  signOAuthStateToken,
  verifyOAuthStateToken,
} from './google-drive-app/drive-oauth.service.js';
import { scopeDriveEventDedupeKeyForStaff } from './google-drive-app/drive-sync.service.js';
import {
  buildDriveEventDedupeKey,
  parseGmailMessageToDriveEvent,
} from './google-drive-app/drive-email-parser.service.js';
import { handleAccessDecision, handleCommentReply } from './google-drive-app/drive-actions.service.js';

function encodeBase64Url(str: string): string {
  return Buffer.from(str, 'utf8').toString('base64url');
}

describe('Google Drive App — OAuth Crypto & State', () => {
  it('encrypts and decrypts tokens round-trip using AES-256-GCM', () => {
    const raw = 'ya29.a0AfH6SM_test_refresh_token_12345';
    const enc = encryptDriveToken(raw);
    assert.notEqual(enc, raw);
    assert.equal(enc.split('.').length, 3);
    assert.equal(decryptDriveToken(enc), raw);
  });

  it('signs, verifies, and rejects expired or tampered OAuth state tokens', () => {
    const nowSec = 1_760_000_000;
    const token = signOAuthStateToken({
      kind: 'CHAT_GOOGLE_DRIVE_OAUTH',
      staffId: 7,
      nonce: 'abc123',
      codeVerifier: 'verifier_xyz',
      origin: 'http://localhost:4100',
      redirectUri: 'http://localhost:4101/api/chat/apps/google-drive/oauth/callback',
      exp: nowSec + 600,
    });

    const valid = verifyOAuthStateToken(token, nowSec * 1000 + 10_000);
    assert.ok(valid);
    assert.equal(valid.staffId, 7);

    const expired = verifyOAuthStateToken(token, (nowSec + 601) * 1000);
    assert.equal(expired, null);

    const tampered = verifyOAuthStateToken(`${token}x`, nowSec * 1000);
    assert.equal(tampered, null);
  });
});

describe('Google Drive App — Email Parser (EN & VI)', () => {
  it('parses English Access Request email from drive-shares-dm-noreply@google.com', () => {
    const bodyText = [
      'Thành Trung Lam (trunglam2801@gmail.com) asked to be a viewer on [VO] CS DASHBOARD.',
      'Open: https://docs.google.com/spreadsheets/d/1SheetAccessReqABC123456/edit?usp=sharing',
    ].join('\n');

    const parsed = parseGmailMessageToDriveEvent({
      id: 'gmail-msg-101',
      internalDate: String(Date.parse('2026-05-18T06:47:00.000Z')),
      payload: {
        headers: [
          { name: 'From', value: 'Google Drive <drive-shares-dm-noreply@google.com>' },
          { name: 'Reply-To', value: 'trunglam2801@gmail.com' },
          { name: 'Subject', value: 'Share request for [VO] CS DASHBOARD' },
          { name: 'Date', value: 'Mon, 18 May 2026 13:47:00 +0700' },
        ],
        mimeType: 'text/plain',
        body: { data: encodeBase64Url(bodyText) },
      },
    });

    assert.ok(parsed);
    assert.equal(parsed.eventType, 'ACCESS_REQUEST');
    assert.equal(parsed.fileId, '1SheetAccessReqABC123456');
    assert.equal(parsed.fileName, '[VO] CS DASHBOARD');
    assert.equal(parsed.actorName, 'Thành Trung Lam');
    assert.equal(parsed.actorEmail, 'trunglam2801@gmail.com');
    assert.equal(parsed.requestedRole, 'reader');
    assert.equal(parsed.iconKind, 'sheet');
  });

  it('parses Vietnamese File Shared email and produces consistent dedupeKey', () => {
    const bodyText = [
      'Nguyên Bùi (nguyenbui.010201@gmail.com) đã chia sẻ một bảng tính với bạn.',
      'https://docs.google.com/spreadsheets/d/1SharedQuyCheWings12345/edit',
    ].join('\n');

    const parsed = parseGmailMessageToDriveEvent({
      id: 'gmail-msg-102',
      internalDate: String(Date.parse('2026-05-19T01:09:00.000Z')),
      payload: {
        headers: [
          { name: 'From', value: 'Nguyên Bùi (via Google Drive) <drive-shares-dm-noreply@google.com>' },
          { name: 'Reply-To', value: 'nguyenbui.010201@gmail.com' },
          { name: 'Subject', value: 'Mục được chia sẻ với bạn: Quy chế Wings 2026' },
          { name: 'Date', value: 'Tue, 19 May 2026 08:09:00 +0700' },
        ],
        mimeType: 'text/plain',
        body: { data: encodeBase64Url(bodyText) },
      },
    });

    assert.ok(parsed);
    assert.equal(parsed.eventType, 'FILE_SHARED');
    assert.equal(parsed.fileId, '1SharedQuyCheWings12345');
    assert.equal(parsed.actorEmail, 'nguyenbui.010201@gmail.com');
    assert.equal(
      parsed.dedupeKey,
      buildDriveEventDedupeKey({
        eventType: 'FILE_SHARED',
        fileId: '1SharedQuyCheWings12345',
        actorEmail: 'nguyenbui.010201@gmail.com',
        occurredAtIso: parsed.occurredAt,
      })
    );
  });

  it('parses Comment / @mention email with disco commentId and action item flag', () => {
    const bodyText = [
      'Assigned to you',
      '@danny.do@wingslashes.com Anh kiểm tra lại dòng doanh thu tháng này giúp em nhé.',
      'https://docs.google.com/document/d/1DocCommentSample7890/edit?disco=AAAABComment99',
    ].join('\n');

    const parsed = parseGmailMessageToDriveEvent({
      id: 'gmail-msg-103',
      internalDate: String(Date.parse('2026-05-20T04:00:00.000Z')),
      payload: {
        headers: [
          { name: 'From', value: 'Hong Bui (Google Docs) <comments-noreply@docs.google.com>' },
          { name: 'Reply-To', value: 'hong.bui@wingslashes.com' },
          { name: 'Subject', value: 'Kế hoạch Q2' },
          { name: 'Date', value: 'Wed, 20 May 2026 11:00:00 +0700' },
        ],
        mimeType: 'text/plain',
        body: { data: encodeBase64Url(bodyText) },
      },
    });

    assert.ok(parsed);
    assert.equal(parsed.eventType, 'COMMENT_MENTION');
    assert.equal(parsed.fileId, '1DocCommentSample7890');
    assert.equal(parsed.commentId, 'AAAABComment99');
    assert.equal(parsed.isActionItem, true);
    assert.equal(parsed.actorEmail, 'hong.bui@wingslashes.com');
    assert.equal(parsed.iconKind, 'doc');
  });
});

describe('Google Drive App — Zero-Trust Access Guards', () => {
  const staffDirectory: MosChatStaffMember[] = [
    { id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin', teamCodes: ['CORE'] },
    { id: 2, username: 'admin2', displayName: 'Admin 2', role: 'admin', teamCodes: ['ADMIN_MANAGER'] },
    { id: 15, username: 'cc_linh', displayName: 'Linh CC', role: 'cc', teamCodes: ['CC'] },
  ];

  it('restricts Google Drive App to Admin/SuperAdmin by default and honors allowlists', () => {
    const defaultCfg: MosChatAccessConfig = {
      allowAllStaff: true,
      allowedGroupKeys: ['TEAM_CC'],
      allowedStaffIds: [],
      googleDriveAppAllowedGroupKeys: [],
      googleDriveAppAllowedStaffIds: [],
    };

    assert.equal(
      evaluateCanUserAccessGoogleDriveApp(
        { id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin' },
        staffDirectory,
        defaultCfg
      ),
      true
    );
    assert.equal(
      evaluateCanUserAccessGoogleDriveApp(
        { id: 15, username: 'cc_linh', displayName: 'Linh CC', role: 'cc' },
        staffDirectory,
        defaultCfg
      ),
      false
    );

    const grantedCfg: MosChatAccessConfig = {
      ...defaultCfg,
      googleDriveAppAllowedGroupKeys: ['TEAM_CC'],
    };
    assert.equal(
      evaluateCanUserAccessGoogleDriveApp(
        { id: 15, username: 'cc_linh', displayName: 'Linh CC', role: 'cc' },
        staffDirectory,
        grantedCfg
      ),
      true
    );
  });

  it('isolates type=app conversations strictly to their owner staffId', () => {
    const dannyDriveConv: MosChatConversation = {
      id: 'app-google-drive-1',
      type: 'app',
      appId: 'google_drive',
      name: 'Google Drive',
      color: '#0f9d58',
      participantStaffId: 1,
      memberIds: [1],
      unreadCount: 0,
      messages: [],
      updatedAt: new Date().toISOString(),
    };

    assert.equal(
      canUserAccessConversation(
        dannyDriveConv,
        { id: 1, username: 'danny', displayName: 'Danny Do', role: 'super_admin' },
        staffDirectory
      ),
      true
    );
    assert.equal(
      canUserAccessConversation(
        dannyDriveConv,
        { id: 2, username: 'admin2', displayName: 'Admin 2', role: 'admin' },
        staffDirectory
      ),
      false
    );
  });
});

describe('Google Drive App — Actions (Share / Decline / Comment Reply)', () => {
  beforeEach(() => {
    resetChatStateStoreForTests();
  });
  afterEach(() => {
    resetChatStateStoreForTests();
  });

  it('calls Drive permissions.create with matching account token on SHARE and updates state cleanly on DECLINE', async () => {
    const convId = 'app-google-drive-1';
    const msgId = 'msg-gdrive-1';
    const initialConversations: MosChatConversation[] = [
      {
        id: convId,
        type: 'app',
        appId: 'google_drive',
        name: 'Google Drive',
        color: '#0f9d58',
        participantStaffId: 1,
        memberIds: [1],
        unreadCount: 0,
        updatedAt: '2026-05-18T06:47:00.000Z',
        messages: [
          {
            id: msgId,
            conversationId: convId,
            senderId: 'app-google-drive-bot',
            senderName: 'Google Drive',
            senderRole: 'App',
            text: 'Request',
            timeLabel: '13:47',
            createdAt: '2026-05-18T06:47:00.000Z',
            driveEvent: {
              eventIndexId: 42,
              eventType: 'ACCESS_REQUEST',
              accountId: 9,
              accountEmail: 'danny@wingslashes.com',
              file: {
                id: '1SheetXYZ',
                name: '[VO] CS DASHBOARD',
                webViewLink: 'https://docs.google.com/spreadsheets/d/1SheetXYZ/edit',
                iconKind: 'sheet',
              },
              actor: { name: 'Thành Trung Lam', email: 'trunglam2801@gmail.com' },
              summaryText: 'Asked to be viewer',
              eventOccurredAt: '2026-05-18T06:47:00.000Z',
              accessRequest: { requestedRole: 'reader', status: 'PENDING' },
            },
          },
        ],
      },
    ];

    const updatedIndexCalls: Array<Record<string, unknown>> = [];
    const mockFastify = {
      log: { warn: () => {}, error: () => {} },
      prisma: {
        crm: {
          crmConfig: {
            findUnique: async ({ where }: { where: { key: string } }) => {
              if (where.key === 'mos_chat:conversations_v1') {
                return { value: JSON.stringify(initialConversations), updatedAt: new Date() };
              }
              return null;
            },
            upsert: async () => ({}),
          },
          crmChatGoogleDriveEventIndex: {
            findUnique: async () => ({
              id: 42,
              staffId: 1,
              accountId: 9,
              eventType: 'ACCESS_REQUEST',
              conversationId: convId,
              messageId: msgId,
              fileId: '1SheetXYZ',
              fileName: '[VO] CS DASHBOARD',
              requesterEmail: 'trunglam2801@gmail.com',
              requestedRole: 'reader',
            }),
            update: async ({ data }: { data: Record<string, unknown> }) => {
              updatedIndexCalls.push(data);
              return data;
            },
          },
          crmChatGoogleDriveAccount: {
            findUnique: async () => ({
              id: 9,
              staffId: 1,
              googleEmail: 'danny@wingslashes.com',
              displayName: 'Danny',
              accessTokenEnc: encryptDriveToken('mock_access_token_for_acc_9'),
              refreshTokenEnc: encryptDriveToken('mock_refresh'),
              tokenExpiresAt: new Date(Date.now() + 3600_000),
            }),
          },
        },
      },
    } as unknown as FastifyInstance;

    const capturedFetchCalls: Array<{ url: string; method?: string; body?: string; auth?: string }> = [];
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      capturedFetchCalls.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === 'string' ? init.body : undefined,
        auth: headers.Authorization,
      });
      return new Response(JSON.stringify({ id: 'perm-1' }), { status: 200 });
    }) as typeof fetch;

    const shareRes = await handleAccessDecision({
      fastify: mockFastify,
      staffId: 1,
      eventIndexId: 42,
      decision: 'SHARE',
      role: 'writer',
      notify: true,
      message: 'Welcome aboard',
      fetchImpl: mockFetch,
    });

    assert.equal(capturedFetchCalls.length, 1);
    assert.ok(capturedFetchCalls[0].url.includes('/drive/v3/files/1SheetXYZ/permissions'));
    assert.ok(capturedFetchCalls[0].url.includes('sendNotificationEmail=true'));
    assert.ok(capturedFetchCalls[0].url.includes('emailMessage=Welcome+aboard'));
    assert.equal(capturedFetchCalls[0].auth, 'Bearer mock_access_token_for_acc_9');
    assert.deepEqual(JSON.parse(capturedFetchCalls[0].body || '{}'), {
      type: 'user',
      role: 'writer',
      emailAddress: 'trunglam2801@gmail.com',
    });
    assert.equal(shareRes.driveEvent.accessRequest?.status, 'APPROVED');
    assert.equal(shareRes.driveEvent.accessRequest?.grantedRole, 'writer');

    const declineRes = await handleAccessDecision({
      fastify: mockFastify,
      staffId: 1,
      eventIndexId: 42,
      decision: 'DECLINE',
      fetchImpl: mockFetch,
    });
    // DECLINE must NOT make any external Google API call
    assert.equal(capturedFetchCalls.length, 1);
    assert.equal(declineRes.driveEvent.accessRequest?.status, 'DECLINED');
    assert.equal(updatedIndexCalls.length, 2);
  });

  it('posts comment reply and resolves comment on Google Drive', async () => {
    const convId = 'app-google-drive-1';
    const msgId = 'msg-gdrive-comment-1';
    const initialConversations: MosChatConversation[] = [
      {
        id: convId,
        type: 'app',
        appId: 'google_drive',
        name: 'Google Drive',
        color: '#0f9d58',
        participantStaffId: 1,
        memberIds: [1],
        unreadCount: 0,
        updatedAt: '2026-05-20T04:00:00.000Z',
        messages: [
          {
            id: msgId,
            conversationId: convId,
            senderId: 'app-google-drive-bot',
            senderName: 'Google Drive',
            senderRole: 'App',
            text: 'Comment',
            timeLabel: '11:00',
            createdAt: '2026-05-20T04:00:00.000Z',
            driveEvent: {
              eventIndexId: 55,
              eventType: 'COMMENT_MENTION',
              accountId: 9,
              accountEmail: 'danny@wingslashes.com',
              file: {
                id: '1DocXYZ',
                name: 'Kế hoạch Q2',
                webViewLink: 'https://docs.google.com/document/d/1DocXYZ/edit',
                iconKind: 'doc',
              },
              actor: { name: 'Hong Bui', email: 'hong.bui@wingslashes.com' },
              summaryText: 'Commented',
              eventOccurredAt: '2026-05-20T04:00:00.000Z',
              comment: { commentId: 'C123', body: 'Anh check giúp em nhé', resolved: false, replies: [] },
            },
          },
        ],
      },
    ];

    const mockFastify = {
      log: { warn: () => {}, error: () => {} },
      prisma: {
        crm: {
          crmConfig: {
            findUnique: async ({ where }: { where: { key: string } }) =>
              where.key === 'mos_chat:conversations_v1'
                ? { value: JSON.stringify(initialConversations), updatedAt: new Date() }
                : null,
            upsert: async () => ({}),
          },
          crmChatGoogleDriveEventIndex: {
            findUnique: async () => ({
              id: 55,
              staffId: 1,
              accountId: 9,
              eventType: 'COMMENT_MENTION',
              conversationId: convId,
              messageId: msgId,
              fileId: '1DocXYZ',
              fileName: 'Kế hoạch Q2',
              commentId: 'C123',
            }),
            update: async () => ({}),
          },
          crmChatGoogleDriveAccount: {
            findUnique: async () => ({
              id: 9,
              staffId: 1,
              googleEmail: 'danny@wingslashes.com',
              displayName: 'Danny',
              accessTokenEnc: encryptDriveToken('mock_access_token_for_acc_9'),
              refreshTokenEnc: encryptDriveToken('mock_refresh'),
              tokenExpiresAt: new Date(Date.now() + 3600_000),
            }),
          },
        },
      },
    } as unknown as FastifyInstance;

    let postedBody: Record<string, unknown> = {};
    const mockFetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      postedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          id: 'rep-1',
          content: 'Đã duyệt',
          createdTime: '2026-05-20T04:05:00.000Z',
          author: { displayName: 'Danny', emailAddress: 'danny@wingslashes.com' },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const res = await handleCommentReply({
      fastify: mockFastify,
      staffId: 1,
      eventIndexId: 55,
      content: 'Đã duyệt',
      resolve: true,
      fetchImpl: mockFetch,
    });

    assert.deepEqual(postedBody, { content: 'Đã duyệt', action: 'resolve' });
    assert.equal(res.driveEvent.comment?.resolved, true);
    assert.equal(res.driveEvent.comment?.replies?.length, 1);
    assert.equal(res.driveEvent.comment?.replies?.[0].content, 'Đã duyệt');
  });
});

describe('Google Drive App — Isolation, 1-to-1 Lock & Per-Staff Dedupe', () => {
  it('prefers dedicated GOOGLE_DRIVE_CLIENT_* env vars and falls back to GOOGLE_CLIENT_*', () => {
    const prevDriveId = process.env.GOOGLE_DRIVE_CLIENT_ID;
    const prevDriveSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
    const prevGoogleId = process.env.GOOGLE_CLIENT_ID;
    const prevGoogleSecret = process.env.GOOGLE_CLIENT_SECRET;
    try {
      delete process.env.GOOGLE_DRIVE_CLIENT_ID;
      delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
      process.env.GOOGLE_CLIENT_ID = 'shared-client-id';
      delete process.env.GOOGLE_CLIENT_SECRET;
      assert.equal(isGoogleDriveOAuthConfigured(), false);

      process.env.GOOGLE_CLIENT_SECRET = 'shared-client-secret';
      assert.equal(getGoogleDriveClientId(), 'shared-client-id');
      assert.equal(getGoogleDriveClientSecret(), 'shared-client-secret');
      assert.equal(isGoogleDriveOAuthConfigured(), true);

      process.env.GOOGLE_DRIVE_CLIENT_ID = 'isolated-drive-id';
      process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'isolated-drive-secret';
      assert.equal(getGoogleDriveClientId(), 'isolated-drive-id');
      assert.equal(getGoogleDriveClientSecret(), 'isolated-drive-secret');
      assert.equal(isGoogleDriveOAuthConfigured(), true);
    } finally {
      if (prevDriveId === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_ID;
      else process.env.GOOGLE_DRIVE_CLIENT_ID = prevDriveId;
      if (prevDriveSecret === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
      else process.env.GOOGLE_DRIVE_CLIENT_SECRET = prevDriveSecret;
      if (prevGoogleId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleId;
      if (prevGoogleSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
      else process.env.GOOGLE_CLIENT_SECRET = prevGoogleSecret;
    }
  });

  it('formats access_denied OAuth errors with External Testing Test Users guidance', () => {
    const msg = formatGoogleDriveOAuthError('access_denied');
    assert.ok(msg.includes('Test Users'));
    assert.ok(formatGoogleDriveOAuthError('server_error').includes('server_error'));
  });

  it('detects 1-to-1 email conflict only when another staffId owns the Google email', async () => {
    let capturedWhere: Record<string, unknown> | null = null;
    const makeFastify = (row: { id: number; staffId: number } | null) =>
      ({
        prisma: {
          crm: {
            crmChatGoogleDriveAccount: {
              findFirst: async (args: { where: Record<string, unknown> }) => {
                capturedWhere = args.where;
                return row;
              },
            },
          },
        },
      }) as unknown as FastifyInstance;

    const conflict = await findConflictingDriveAccountOwner(
      makeFastify({ id: 12, staffId: 9 }),
      '  Danny@WingsLashes.com ',
      1
    );
    assert.deepEqual(conflict, { id: 12, staffId: 9 });
    assert.deepEqual(capturedWhere, {
      googleEmail: 'danny@wingslashes.com',
      staffId: { not: 1 },
    });

    const ok = await findConflictingDriveAccountOwner(makeFastify(null), 'danny@wingslashes.com', 1);
    assert.equal(ok, null);
  });

  it('scopes dedupeKey per staffId, stays idempotent, and enforces max 190 chars', () => {
    const rawKey = 'share:file-123:sender@wingslashes.com:2026-12-13';
    const k1 = scopeDriveEventDedupeKeyForStaff(1, rawKey);
    const k2 = scopeDriveEventDedupeKeyForStaff(2, rawKey);
    assert.notEqual(k1, k2);
    assert.equal(k1, `s1:${rawKey}`);
    assert.equal(scopeDriveEventDedupeKeyForStaff(1, k1), k1);

    const longKey = `share:${'a'.repeat(220)}`;
    assert.equal(scopeDriveEventDedupeKeyForStaff(42, longKey).length, 190);
  });

  it('builds Hybrid Dual-OAuth URLs with hd=wingslashes.com for workspace vs personal mode', () => {
    const keys = [
      'GOOGLE_DRIVE_WORKSPACE_CLIENT_ID',
      'GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET',
      'GOOGLE_DRIVE_WORKSPACE_DOMAIN',
      'GOOGLE_DRIVE_CLIENT_ID',
      'GOOGLE_DRIVE_CLIENT_SECRET',
    ] as const;
    const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    try {
      process.env.GOOGLE_DRIVE_WORKSPACE_CLIENT_ID = 'ws-client-id';
      process.env.GOOGLE_DRIVE_WORKSPACE_CLIENT_SECRET = 'ws-client-secret';
      process.env.GOOGLE_DRIVE_WORKSPACE_DOMAIN = 'wingslashes.com';
      process.env.GOOGLE_DRIVE_CLIENT_ID = 'personal-client-id';
      process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'personal-client-secret';

      const base = { staffId: 1, origin: 'https://lab.masteros.app', redirectUri: 'https://api.lab.masteros.app/cb' };
      const ws = buildGoogleDriveOAuthUrl({ ...base, mode: 'workspace' });
      const wsUrl = new URL(ws.authUrl);
      assert.equal(wsUrl.searchParams.get('client_id'), 'ws-client-id');
      assert.equal(wsUrl.searchParams.get('hd'), 'wingslashes.com');
      assert.equal(verifyOAuthStateToken(ws.state)?.clientMode, 'workspace');

      const personal = buildGoogleDriveOAuthUrl({ ...base, mode: 'personal' });
      const pUrl = new URL(personal.authUrl);
      assert.equal(pUrl.searchParams.get('client_id'), 'personal-client-id');
      assert.equal(pUrl.searchParams.get('hd'), null);
      assert.equal(verifyOAuthStateToken(personal.state)?.clientMode, 'personal');
    } finally {
      for (const k of keys) {
        if (prev[k] === undefined) delete process.env[k];
        else process.env[k] = prev[k];
      }
    }
  });

  it('detects missing required Drive or Gmail scopes', () => {
    assert.deepEqual(getMissingGoogleDriveScopes('openid email https://www.googleapis.com/auth/drive'), [
      'https://www.googleapis.com/auth/gmail.readonly',
    ]);
    assert.deepEqual(
      getMissingGoogleDriveScopes(
        'openid email https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/gmail.readonly'
      ),
      []
    );
  });
});
