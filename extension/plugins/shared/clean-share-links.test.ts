import { describe, expect, it } from 'vitest';
import { cleanLink } from './clean-share-links.ts';

describe('cleanLink', () => {
  it('removes share tracking and keeps the useful parameters', () => {
    expect(cleanLink('https://youtu.be/jNQXAC9IVRw?si=y2rfrHY6CkW0gB3i')).toBe('https://youtu.be/jNQXAC9IVRw');
    expect(cleanLink('https://youtu.be/jNQXAC9IVRw?si=abc&t=17')).toBe('https://youtu.be/jNQXAC9IVRw?t=17');
    expect(cleanLink('https://www.youtube.com/watch?v=WbM7GP7QoEM&list=UULF1&pp=0gcJ&feature=shared'))
      .toBe('https://www.youtube.com/watch?v=WbM7GP7QoEM&list=UULF1');
  });

  it('leaves other text and other sites alone', () => {
    expect(cleanLink('hello world')).toBe('hello world');
    expect(cleanLink('https://example.com/?si=1')).toBe('https://example.com/?si=1');
    expect(cleanLink('https://youtu.be/jNQXAC9IVRw?t=5')).toBe('https://youtu.be/jNQXAC9IVRw?t=5');
  });
});
