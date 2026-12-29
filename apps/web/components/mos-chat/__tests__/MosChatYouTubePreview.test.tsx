import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { extractYouTubeVideos } from '../utils/youtubeLinks';
import { MosChatYouTubePreview } from '../components/MosChatYouTubePreview';

vi.mock('../../../lib/api-client', async () => {
  const { getYouTubeMetadata } = await import('../../../lib/api/youtube.api');
  return { apiClient: { chat: { getYouTubeMetadata } } };
});

const shorts = 'https://youtube.com/shorts/Jr8owH7sMbM?si=abc';
const regular = 'https://www.youtube.com/watch?v=2MBGaY-Y7ZA&t=1m5s';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('mOS Chat YouTube previews', () => {
  it('keeps the first link per video, including Shorts, timestamps, markdown and HTML', () => {
    expect(extractYouTubeVideos(`Xem ${shorts}, [xem tiếp](${regular}) https://youtu.be/Jr8owH7sMbM`)).toMatchObject([
      { id: 'Jr8owH7sMbM', shorts: true, start: 0 },
      { id: '2MBGaY-Y7ZA', shorts: false, start: 65 },
    ]);
    expect(
      extractYouTubeVideos('<a href="https://m.youtube.com/watch?list=abc&amp;v=Jr8owH7sMbM">video</a>')
    ).toMatchObject([{ id: 'Jr8owH7sMbM', shorts: false, start: 0 }]);
    expect(extractYouTubeVideos('https://youtu.be/2MBGaY-Y7ZA?t=30.')[0]?.start).toBe(30);
  });

  it('ignores non-video paths, invalid IDs and unrelated hosts', () => {
    expect(
      extractYouTubeVideos(
        [
          'https://youtube.com/@channel',
          'https://youtu.be/short',
          'https://youtu.be/Jr8owH7sMbMmore',
          'https://youtube.com.evil.test/watch?v=Jr8owH7sMbM',
          'https://example.org/?url=' + shorts,
          'https://youtube.com@other.test/shorts/Jr8owH7sMbM',
        ].join(' ')
      )
    ).toEqual([]);
  });

  it('loads public details once, opens inline on demand and stops on close or edit', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        title: 'Video QA',
        author_name: 'Kênh QA',
        html: '<iframe src="https://example.org"></iframe>',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const tap = vi.fn();
    const { container, rerender } = render(
      <div onClick={tap} onTouchStart={tap} onDoubleClick={tap}>
        <MosChatYouTubePreview message={{ id: 'a', text: shorts }}>{shorts}</MosChatYouTubePreview>
        <MosChatYouTubePreview message={{ id: 'b', text: 'Xem ' + shorts }}>Xem {shorts}</MosChatYouTubePreview>
      </div>
    );
    const [play] = await screen.findAllByRole('button', { name: 'Phát Video QA' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(shorts)).toBeNull();
    expect(screen.getByText('Xem ' + shorts)).toBeTruthy();
    expect(screen.getAllByRole('link')[0].getAttribute('href')).toBe(shorts);
    expect(fetchMock.mock.calls[0][0]).not.toContain('si=');
    expect(screen.getAllByText('Kênh QA · YouTube Shorts')).toHaveLength(2);
    expect(play.querySelector('img')?.src).toBe('https://i.ytimg.com/vi/Jr8owH7sMbM/hqdefault.jpg');
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.touchStart(play);
    fireEvent.doubleClick(play);
    fireEvent.click(play);
    expect(tap).not.toHaveBeenCalled();
    expect(container.querySelector('iframe')?.src).toBe(
      'https://www.youtube-nocookie.com/embed/Jr8owH7sMbM?autoplay=1&playsinline=1'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Đóng trình phát' }));
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Phát Video QA' })[0]);
    rerender(
      <div>
        <MosChatYouTubePreview message={{ id: 'a', text: shorts, isDeleted: true }}>Đã xoá</MosChatYouTubePreview>
      </div>
    );
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('keeps the external link and playback when metadata and image fail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const { container } = render(
      <MosChatYouTubePreview message={{ id: 'a', text: regular }}>{regular}</MosChatYouTubePreview>
    );
    fireEvent.error(container.querySelector('img')!);
    expect(screen.getByRole('link').getAttribute('href')).toBe(regular);
    fireEvent.click(screen.getByRole('button', { name: 'Phát YouTube' }));
    expect(container.querySelector('iframe')?.src).toContain('&start=65');
  });
});
