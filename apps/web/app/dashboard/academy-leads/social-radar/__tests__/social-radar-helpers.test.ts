import { describe, expect, it } from 'vitest';
import { getSocialSourcePreviewUrl } from '../social-radar-helpers';

describe('getSocialSourcePreviewUrl', () => {
  it('returns direct http/https URLs unchanged for Facebook Groups and RSS blogs', () => {
    expect(getSocialSourcePreviewUrl('FACEBOOK', 'https://www.facebook.com/groups/394785104190')).toBe(
      'https://www.facebook.com/groups/394785104190'
    );
    expect(getSocialSourcePreviewUrl('THREADS', 'https://www.threads.com/@wingslashes')).toBe(
      'https://www.threads.com/@wingslashes'
    );
    expect(getSocialSourcePreviewUrl('BLOG', 'https://news.google.com/rss/search?q=hoc+noi+mi')).toBe(
      'https://news.google.com/rss/search?q=hoc+noi+mi'
    );
  });

  it('builds platform search preview URLs for keyword queries', () => {
    expect(getSocialSourcePreviewUrl('FACEBOOK', 'học nối mi')).toBe(
      'https://www.facebook.com/search/groups/?q=h%E1%BB%8Dc%20n%E1%BB%91i%20mi'
    );
    expect(getSocialSourcePreviewUrl('TIKTOK', 'học nối mi tìm chỗ học')).toBe(
      'https://www.tiktok.com/search?q=h%E1%BB%8Dc%20n%E1%BB%91i%20mi%20t%C3%ACm%20ch%E1%BB%97%20h%E1%BB%8Dc'
    );
    expect(getSocialSourcePreviewUrl('THREADS', 'học nối mi')).toBe(
      'https://www.threads.com/search?q=h%E1%BB%8Dc%20n%E1%BB%91i%20mi&serp_type=default'
    );
    expect(getSocialSourcePreviewUrl('YOUTUBE', 'hoc noi mi classic')).toBe(
      'https://www.youtube.com/results?search_query=hoc%20noi%20mi%20classic'
    );
    expect(getSocialSourcePreviewUrl('WEBSITE', 'site:webtretho.com OR site:reddit.com "học nối mi"')).toContain(
      'https://www.google.com/search?q='
    );
    expect(getSocialSourcePreviewUrl('BLOG', 'học nối mi')).toContain('https://news.google.com/search?q=');
  });

  it('rejects empty inputs and unsafe URI schemes', () => {
    expect(getSocialSourcePreviewUrl('FACEBOOK', '')).toBeNull();
    expect(getSocialSourcePreviewUrl('FACEBOOK', '   ')).toBeNull();
    expect(getSocialSourcePreviewUrl('WEBSITE', 'javascript:alert(1)')).toBeNull();
    expect(getSocialSourcePreviewUrl('BLOG', 'data:text/html,<h1>x</h1>')).toBeNull();
  });
});
