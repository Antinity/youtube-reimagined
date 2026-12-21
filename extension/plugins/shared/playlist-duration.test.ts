import { describe, expect, it } from 'vitest';
import { formatDuration, parseDuration, remainingFrom, sumDurations } from './playlist-duration.ts';

describe('parseDuration', () => {
  it('reads minute and hour badges', () => {
    expect(parseDuration('6:17')).toBe(377);
    expect(parseDuration('  1:02:03 \n 1:02:03')).toBe(3723);
  });
  it('has no length for other badges', () => {
    for (const text of ['LIVE', 'Upcoming', '', null, '4K', '12:3']) expect(parseDuration(text)).toBeUndefined();
  });
});

describe('formatDuration', () => {
  it('uses the largest useful units', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(750)).toBe('12m 30s');
    expect(formatDuration(4 * 3600 + 5 * 60 + 20)).toBe('4h 05m');
  });
});

describe('sums', () => {
  const lengths = [100, undefined, 200, 300];
  it('skips items without a length', () => expect(sumDurations(lengths)).toEqual({ total: 600, counted: 3 }));
  it('counts what is left from the current video', () => {
    expect(remainingFrom(lengths, 2, 50)).toEqual({ total: 450, counted: 2 });
    expect(remainingFrom(lengths, 1, 10)).toEqual({ total: 500, counted: 2 });
    expect(remainingFrom(lengths, -1, 0)).toEqual({ total: 600, counted: 3 });
  });
});
