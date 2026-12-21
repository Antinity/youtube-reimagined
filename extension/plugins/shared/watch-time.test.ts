import { describe, expect, it } from 'vitest';
import { dayKey, formatWatched, isExpired, parseKey, readWatchSettings } from './watch-time.ts';

describe('watch time keys', () => {
  it('uses the local calendar day', () => expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
  it('parses only its own keys', () => {
    expect(parseKey('watch-time:2026-12-05:abc-123')).toEqual({ day: '2026-12-05', tab: 'abc-123' });
    expect(parseKey('watch-time:2026-12-05')).toBeUndefined();
    expect(parseKey('plugin:watch-time:setting:limit')).toBeUndefined();
  });
  it('keeps two weeks of history', () => {
    expect(isExpired('2026-12-05', '2026-12-05')).toBe(false);
    expect(isExpired('2026-11-22', '2026-12-05')).toBe(false);
    expect(isExpired('2026-11-21', '2026-12-05')).toBe(true);
    expect(isExpired('2026-12-06', '2026-12-05')).toBe(true);
  });
});

describe('formatWatched', () => {
  it('shows hours and minutes', () => {
    expect(formatWatched(59)).toBe('0m');
    expect(formatWatched(12 * 60 + 30)).toBe('12m');
    expect(formatWatched(2 * 3600 + 5 * 60)).toBe('2h 05m');
  });
});

describe('readWatchSettings', () => {
  it('defaults and clamps', () => {
    expect(readWatchSettings({})).toEqual({ badge: true, limit: 0, breakEvery: 0 });
    expect(readWatchSettings({ badge: false, limit: 5000, breakEvery: -3 })).toEqual({ badge: false, limit: 1440, breakEvery: 0 });
  });
});
