import { describe, expect, it } from 'vitest';
import { parsePerformanceFlags, serializePerformanceFlags, shouldRejectType } from './performance-mode.ts';

describe('parsePerformanceFlags', () => {
  it('ignores absent, malformed, and all-off values', () => {
    for (const raw of [null, undefined, '', 'nope', '5', 'null', '{}', '{"fps30":false,"h264":false}', '{"fps30":"true"}']) {
      expect(parsePerformanceFlags(raw)).toBeUndefined();
    }
  });
  it('round-trips flags', () => {
    expect(parsePerformanceFlags(serializePerformanceFlags({ fps30: true, h264: false }))).toEqual({ fps30: true, h264: false });
  });
});

describe('shouldRejectType', () => {
  const both = { fps30: true, h264: true };
  it('rejects VP9 and AV1 only with h264', () => {
    for (const type of ['video/webm; codecs="vp9"', 'video/webm; codecs="vp09.00.40.08"', 'video/mp4; codecs="av01.0.08M.08"']) {
      expect(shouldRejectType(type, both)).toBe(true);
      expect(shouldRejectType(type, { fps30: true, h264: false })).toBe(false);
    }
    expect(shouldRejectType('video/mp4; codecs="avc1.640028"', both)).toBe(false);
    expect(shouldRejectType('audio/webm; codecs="opus"', both)).toBe(false);
  });
  it('rejects framerates above 30 only with fps30', () => {
    expect(shouldRejectType('video/mp4; codecs="avc1.640028"; framerate=60', both)).toBe(true);
    expect(shouldRejectType('video/mp4; codecs="avc1.640028"; framerate=30', both)).toBe(false);
    expect(shouldRejectType('video/mp4; codecs="avc1.640028"; framerate=60', { fps30: false, h264: true })).toBe(false);
    expect(shouldRejectType('video/mp4; codecs="avc1.640028"', both, 60)).toBe(true);
  });
});
