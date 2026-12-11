import assert from 'node:assert/strict';
import test from 'node:test';
import { detectCheckpointOrCaptcha } from './browser-guard.js';
import { extractFacebookGroupSearchItems, extractThreadsSearchItems } from './discovery.crawler.js';
import { extractThreadsPostsFromRaw } from './threads.crawler.js';
import { parseRssFeedXml } from './web-rss.crawler.js';
import { mapYouTubeCommentsToIngestItems } from './youtube.crawler.js';

test('detectCheckpointOrCaptcha immediately pauses on Facebook checkpoint, login wall, and TikTok CAPTCHA', () => {
  const fbCheckpoint = detectCheckpointOrCaptcha({
    url: 'https://www.facebook.com/checkpoint/?next=123',
    title: 'Facebook',
    bodyText: 'Kiểm tra bảo mật tài khoản',
    platform: 'FACEBOOK',
  });
  assert.equal(fbCheckpoint.blocked, true);
  assert.equal(fbCheckpoint.status, 'CHECKPOINT_PAUSED');

  const fbLogin = detectCheckpointOrCaptcha({
    url: 'https://www.facebook.com/login/',
    title: 'Log in to Facebook',
    bodyText: 'Log in to Facebook',
    platform: 'FACEBOOK',
  });
  assert.equal(fbLogin.blocked, true);
  assert.equal(fbLogin.status, 'EXPIRED');

  const tiktokCaptcha = detectCheckpointOrCaptcha({
    url: 'https://www.tiktok.com/search?q=hoc+noi+mi',
    title: 'TikTok',
    bodyText: 'Drag the puzzle piece to verify you are human',
    platform: 'TIKTOK',
  });
  assert.equal(tiktokCaptcha.blocked, true);
  assert.equal(tiktokCaptcha.status, 'CHECKPOINT_PAUSED');

  const healthyFb = detectCheckpointOrCaptcha({
    url: 'https://www.facebook.com/groups/hoinoimivietnam',
    title: 'Hội Nối Mi Việt Nam',
    bodyText: 'Mọi người cho hỏi học nối mi ở đâu uy tín ạ?',
    platform: 'FACEBOOK',
  });
  assert.equal(healthyFb.blocked, false);
  assert.equal(healthyFb.status, 'HEALTHY');
});

test('parseRssFeedXml extracts lash questions and filters out unrelated items', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel>
    <item>
      <title><![CDATA[Hỏi kinh nghiệm học nối mi cho người mới bắt đầu]]></title>
      <link>https://example.com/bai-viet-1</link>
      <description><![CDATA[Mình muốn hỏi học nối mi mất bao lâu?]]></description>
      <pubDate>Thu, 10 Dec 2026 02:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Công thức nấu phở bò gia truyền</title>
      <link>https://example.com/pho-bo</link>
      <description>Hầm xương 8 tiếng.</description>
    </item>
  </channel></rss>`;

  const items = parseRssFeedXml({
    xml,
    source: { id: 1, platform: 'BLOG', keywords: ['học nối mi', 'keo nối mi'] },
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].platform, 'BLOG');
  assert.equal(items[0].postUrl, 'https://example.com/bai-viet-1');
  assert.ok(items[0].externalPostId.startsWith('web-'));
});

test('mapYouTubeCommentsToIngestItems keeps lash questions and ignores short noise', () => {
  const items = mapYouTubeCommentsToIngestItems({
    sourceId: 3,
    videoId: 'abc123xyz',
    videoTitle: 'Hướng dẫn nối mi Classic',
    keywords: ['học nối mi', 'keo'],
    threads: [
      {
        id: 'c1',
        snippet: {
          topLevelComment: {
            id: 'c1',
            snippet: {
              textOriginal: 'Cô ơi cho em hỏi học nối mi cấp tốc đi Mỹ mất bao lâu ạ?',
              authorDisplayName: 'Lan Anh',
              publishedAt: '2026-12-10T01:00:00Z',
            },
          },
        },
      },
      {
        id: 'c2',
        snippet: {
          topLevelComment: {
            id: 'c2',
            snippet: { textOriginal: 'Hay quá' },
          },
        },
      },
    ],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].externalPostId, 'yt-c1');
  assert.equal(items[0].postUrl, 'https://www.youtube.com/watch?v=abc123xyz&lc=c1');
});

test('extractFacebookGroupSearchItems filters notifications and normalizes real FB Group URLs', () => {
  const results = extractFacebookGroupSearchItems({
    keywords: ['học nối mi'],
    limit: 5,
    rawLinks: [
      {
        href: 'https://www.facebook.com/groups/1582259788496089/',
        text: 'UnreadHân Hân mentioned you in a comment in Wings Family.3w',
      },
      { href: 'https://www.facebook.com/groups/feed/', text: 'Groups Feed' },
      { href: 'https://www.facebook.com/groups/1393224022073618/?ref=search', text: 'Học Nghề Nối Mi chuyên nghiệp' },
      { href: 'https://www.facebook.com/groups/1393224022073618/posts/999', text: 'Học Nghề Nối Mi chuyên nghiệp' },
    ],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].targetUrlOrQuery, 'https://www.facebook.com/groups/1393224022073618');
  assert.equal(results[0].name, 'FB Group · Học Nghề Nối Mi chuyên nghiệp');
});

test('detectCheckpointOrCaptcha handles Threads challenge and login gates while allowing search pages', () => {
  const challenge = detectCheckpointOrCaptcha({
    url: 'https://www.threads.com/challenge/',
    title: 'Threads',
    bodyText: 'Security check',
    platform: 'THREADS',
  });
  assert.equal(challenge.blocked, true);
  assert.equal(challenge.status, 'CHECKPOINT_PAUSED');

  const expired = detectCheckpointOrCaptcha({
    url: 'https://www.threads.com/accounts/login/',
    title: 'Log in • Threads',
    bodyText: 'Continue with Instagram',
    platform: 'THREADS',
  });
  assert.equal(expired.blocked, true);
  assert.equal(expired.status, 'EXPIRED');

  const healthy = detectCheckpointOrCaptcha({
    url: 'https://www.threads.com/search?q=h%E1%BB%8Dc+n%E1%BB%91i+mi&serp_type=default',
    title: 'học nối mi • Threads',
    bodyText: 'Mọi người ơi học nối mi ở đâu uy tín ạ? Log in with Instagram',
    platform: 'THREADS',
  });
  assert.equal(healthy.blocked, false);
  assert.equal(healthy.status, 'HEALTHY');
});

test('extractThreadsSearchItems normalizes threads.net/com profiles, deduplicates handles, and skips non-profile links', () => {
  const results = extractThreadsSearchItems({
    keywords: ['học nối mi'],
    limit: 5,
    rawLinks: [
      { href: 'https://www.threads.com/login', text: 'Log in' },
      { href: 'https://www.threads.net/@linh.lashdiary/post/C9xyz', text: 'Linh Lash Diary' },
      { href: 'https://www.threads.com/@linh.lashdiary', text: 'Linh Lash Diary' },
      { href: 'https://www.threads.com/@wings.lashes?xmt=AQ', text: 'Wings Academy' },
    ],
  });

  assert.equal(results.length, 2);
  assert.equal(results[0].platform, 'THREADS');
  assert.equal(results[0].sourceType, 'THREADS_KEYWORD');
  assert.equal(results[0].targetUrlOrQuery, 'https://www.threads.com/@linh.lashdiary');
  assert.equal(results[1].targetUrlOrQuery, 'https://www.threads.com/@wings.lashes');
});

test('extractThreadsPostsFromRaw canonicalizes post URLs, extracts handles, and filters short/unrelated posts', () => {
  const items = extractThreadsPostsFromRaw({
    sourceId: 9,
    keywords: ['học nối mi', 'keo nối mi'],
    rawPosts: [
      {
        postUrl: 'https://www.threads.net/@linh.lashdiary/post/C9abc123?xmt=AQF',
        text: 'Mọi người cho em hỏi học nối mi cấp tốc ở đâu ổn ạ?',
        authorName: 'Linh Lash',
      },
      {
        postUrl: 'https://www.threads.com/@linh.lashdiary/post/C9abc123',
        text: 'Mọi người cho em hỏi học nối mi cấp tốc ở đâu ổn ạ?',
      },
      {
        postUrl: 'https://www.threads.com/@food/post/C9food',
        text: 'Hôm nay đi ăn bún bò huế ngon quá trời luôn mọi người ơi.',
      },
      {
        postUrl: 'https://www.threads.com/@short/post/C9short',
        text: 'Nối mi đẹp',
      },
    ],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].platform, 'THREADS');
  assert.equal(items[0].postUrl, 'https://www.threads.com/@linh.lashdiary/post/C9abc123');
  assert.equal(items[0].authorHandle, '@linh.lashdiary');
  assert.equal(items[0].authorProfileUrl, 'https://www.threads.com/@linh.lashdiary');
  assert.ok(items[0].externalPostId.startsWith('th-'));
});
