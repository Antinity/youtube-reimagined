import { describe, expect, it } from 'vitest';
import { formatLeft, realTimeLeft } from './end-time.ts';

describe('realTimeLeft', () => {
  it('divides the rest of the video by the speed', () => {
    expect(realTimeLeft(60, 360, 1)).toBe(300);
    expect(realTimeLeft(60, 360, 2)).toBe(150);
  });
  it('has no end for live or unknown lengths', () => {
    expect(realTimeLeft(10, Infinity, 1)).toBeUndefined();
    expect(realTimeLeft(10, NaN, 1)).toBeUndefined();
    expect(realTimeLeft(10, 100, 0)).toBeUndefined();
  });
});

describe('formatLeft', () => {
  it('formats like the player', () => {
    expect(formatLeft(245)).toBe('-4:05');
    expect(formatLeft(3729.2)).toBe('-1:02:10');
  });
});
