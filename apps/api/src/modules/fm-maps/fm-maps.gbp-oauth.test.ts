import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildGbpOAuthStartUrl,
  disconnectGbpOAuth,
  getGbpOAuthPublicStatus,
  listGbpAccountsAndLocations,
  resolveValidGbpAccessToken,
  saveGbpOAuthConfig,
  stripGbpResourceId,
} from './fm-maps.gbp-oauth.js';
import { GbpOAuthSyncAdapter } from './fm-maps.sync-adapter.js';
import { FmMapsError } from './fm-maps.guards.js';
import { encrypt } from '../../utils/crypto.js';

function createOAuthMockFastify(initialStored?: Record<string, unknown>) {
  let storedValue: string | null = initialStored ? JSON.stringify(initialStored) : null;
  const jwtTokens: Record<string, unknown> = {};

  const fastify: any = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: any) =>
            where.key === 'fm_maps_gbp_oauth' && storedValue ? { value: storedValue } : null,
          upsert: async ({ update, create }: any) => {
            storedValue = storedValue ? update.value : create.value;
            return { value: storedValue };
          },
        },
      },
    },
    jwt: {
      sign: (payload: unknown) => {
        jwtTokens['mock_state'] = payload;
        return 'mock_state';
      },
      verify: (token: string) => jwtTokens[token],
    },
  };

  return {
    fastify,
    getStoredJson: () => (storedValue ? JSON.parse(storedValue) : null),
  };
}

describe('fm-maps GBP OAuth & auto-refresh adapter', () => {
  it('strips accounts/ and locations/ resource prefixes cleanly', () => {
    assert.equal(stripGbpResourceId('accounts/10928374', 'accounts'), '10928374');
    assert.equal(stripGbpResourceId('10928374/', 'accounts'), '10928374');
    assert.equal(stripGbpResourceId('accounts/10928374/locations/998877/', 'locations'), '998877');
    assert.equal(stripGbpResourceId('locations/998877', 'locations'), '998877');
    assert.equal(stripGbpResourceId('998877', 'locations'), '998877');
  });

  it('encrypts OAuth client secret, masks clientId, and blocks non-admin writes', async () => {
    const { fastify, getStoredJson } = createOAuthMockFastify();
    const nonAdmin = { id: 101, name: 'FM Lan', role: 'cv' };
    const admin = { id: 1, name: 'Danny', role: 'super_admin' };

    await assert.rejects(
      () => saveGbpOAuthConfig(fastify, nonAdmin, { clientId: 'cid-123456', clientSecret: 'sec-xyz' }),
      (err: unknown) => err instanceof FmMapsError && err.statusCode === 403
    );

    const status = await saveGbpOAuthConfig(
      fastify,
      admin,
      { clientId: '1234567890-abcdef.apps.googleusercontent.com', clientSecret: 'GOCSPX-top-secret' },
      'https://api.lab.masteros.app'
    );

    assert.equal(status.hasClientCredentials, true);
    assert.equal(status.connected, false);
    assert.equal(status.redirectUri, 'https://api.lab.masteros.app/api/fm-maps/gbp/oauth/callback');
    assert.ok(getStoredJson().encryptedClientSecret);
    assert.notEqual(getStoredJson().encryptedClientSecret, 'GOCSPX-top-secret');

    const { authUrl } = await buildGbpOAuthStartUrl(fastify, admin, {
      returnOrigin: 'https://lab.masteros.app',
      apiOrigin: 'https://api.lab.masteros.app',
    });
    assert.ok(authUrl.includes('access_type=offline'));
    assert.ok(authUrl.includes('prompt=consent'));
    assert.ok(authUrl.includes('business.manage'));
  });

  it('auto-refreshes expired access token via encrypted refresh_token and loads GBP locations', async () => {
    const { fastify } = createOAuthMockFastify({
      clientId: 'client-id-12345',
      encryptedClientSecret: encrypt('secret-12345'),
      encryptedRefreshToken: encrypt('refresh-token-12345'),
      encryptedAccessToken: encrypt('stale-access-token'),
      accessTokenExpiresAt: new Date(Date.now() - 60_000).toISOString(),
      connectedEmail: 'owner@wingslashes.com',
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input);
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'fresh-access-999', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('/v1/accounts') && !url.includes('/locations')) {
        return new Response(
          JSON.stringify({ accounts: [{ name: 'accounts/111222', accountName: 'Wings Lashes Official' }] }),
          { status: 200 }
        );
      }
      if (url.includes('/locations?')) {
        return new Response(
          JSON.stringify({
            locations: [
              {
                name: 'accounts/111222/locations/333444',
                title: 'Wings Lashes - Đề Thám',
                storeCode: 'DT',
                metadata: { placeId: 'ChIJ_DT_REAL', newReviewUri: 'https://g.page/r/wings-dt/review' },
                storefrontAddress: { addressLines: ['185/22 Phạm Ngũ Lão'], locality: 'Quận 1' },
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v4/accounts/111222/locations/333444/reviews')) {
        return new Response(
          JSON.stringify({
            reviews: [
              {
                reviewId: 'rev-ext-1',
                starRating: 'FIVE',
                reviewer: { displayName: 'Chị Hương' },
                comment: 'Đẹp xuất sắc',
                createTime: '2026-12-02T03:00:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      const tokenResult = await resolveValidGbpAccessToken(fastify);
      assert.equal(tokenResult.token, 'fresh-access-999');
      assert.equal(tokenResult.source, 'OAUTH_DB');

      const locations = await listGbpAccountsAndLocations(fastify, { id: 1, name: 'Danny', role: 'super_admin' });
      assert.equal(locations.length, 1);
      assert.equal(locations[0].accountId, '111222');
      assert.equal(locations[0].locationId, '333444');
      assert.equal(locations[0].placeId, 'ChIJ_DT_REAL');

      const adapter = new GbpOAuthSyncAdapter();
      const fetched = await adapter.fetchReviews(
        {
          branchCode: 'dt',
          storeId: 6,
          storeName: 'Đề Thám',
          googlePlaceId: 'ChIJ_DT_REAL',
          googleReviewUrl: 'https://g.page/r/wings-dt/review',
          gbpAccountId: 'accounts/111222',
          gbpLocationId: 'locations/333444',
          autoSyncEnabled: true,
          lastSyncedAt: null,
          lastSyncMessage: null,
          updatedAt: null,
          updatedBy: null,
        },
        tokenResult.token
      );
      assert.equal(fetched.configured, true);
      assert.equal(fetched.reviews.length, 1);
      assert.equal(fetched.reviews[0].reviewerName, 'Chị Hương');
      assert.equal(fetched.reviews[0].rating, 5);

      const disconnected = await disconnectGbpOAuth(fastify, { id: 1, name: 'Danny', role: 'super_admin' });
      assert.equal(disconnected.connected, false);
      assert.equal(disconnected.hasClientCredentials, true);
      const statusAfter = await getGbpOAuthPublicStatus(fastify);
      assert.equal(statusAfter.hasRefreshToken, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('surfaces clear Vietnamese quota guidance on GBP 429 RESOURCE_EXHAUSTED', async () => {
    const { fastify } = createOAuthMockFastify({
      clientId: 'client-id-12345',
      encryptedClientSecret: encrypt('secret-12345'),
      encryptedAccessToken: encrypt('valid-access-token'),
      accessTokenExpiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }), {
        status: 429,
      })) as typeof fetch;

    try {
      await assert.rejects(
        () => listGbpAccountsAndLocations(fastify, { id: 1, name: 'Danny', role: 'super_admin' }),
        (err: unknown) => err instanceof FmMapsError && err.statusCode === 400 && err.message.includes('quota = 0')
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
