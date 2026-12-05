import { describe, expect, it } from 'vitest';
import { frameUrl } from './thumbnail-frames.ts';

describe('frameUrl', () => {
  it('maps custom thumbnails to a video frame', () => {
    expect(frameUrl('https://i.ytimg.com/vi/_Jm620Z6wyo/hq720_custom_2.jpg?sqp=abc&rs=def', 'middle'))
      .toBe('https://i.ytimg.com/vi/_Jm620Z6wyo/hq2.jpg');
    expect(frameUrl('https://i.ytimg.com/vi/fEjvSbI_PT4/hq720.jpg?sqp=x', 'start')).toBe('https://i.ytimg.com/vi/fEjvSbI_PT4/hq1.jpg');
    expect(frameUrl('https://i.ytimg.com/vi_webp/fEjvSbI_PT4/mqdefault.webp', 'end')).toBe('https://i.ytimg.com/vi/fEjvSbI_PT4/hq3.jpg');
  });

  it('leaves frames, live thumbnails, and other images alone', () => {
    for (const src of [
      'https://i.ytimg.com/vi/fEjvSbI_PT4/hq2.jpg',
      'https://i.ytimg.com/vi/fEjvSbI_PT4/hqdefault_live.jpg',
      'https://i.ytimg.com/vi/fEjvSbI_PT4/oardefault.jpg',
      'https://yt3.ggpht.com/avatar.jpg',
    ]) expect(frameUrl(src, 'middle')).toBeUndefined();
  });
});
