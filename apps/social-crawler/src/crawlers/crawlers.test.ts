import assert from 'node:assert/strict';
import test from 'node:test';
import { detectCheckpointOrCaptcha } from './browser-guard.js';
import { extractFacebookGroupSearchItems } from './discovery.crawler.js';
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
