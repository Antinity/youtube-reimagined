import { describe, expect, it } from 'vitest';
import { effectiveRange, formatTenths, roundTime, shouldWrap, withPointA, withPointB } from './loop-repeat-core';

describe('loop and repeat helpers', () => {
  it('fills a missing end of the range', () => {
    expect(effectiveRange({}, 100)).toBeUndefined();
    expect(effectiveRange({ a: 10 }, 100)).toEqual({ start: 10, end: 100 });
    expect(effectiveRange({ b: 20 }, 100)).toEqual({ start: 0, end: 20 });
    expect(effectiveRange({ a: 10, b: 10.2 }, 100)).toBeUndefined();
  });

  it('drops B when A moves past it', () => {
    expect(withPointA({ a: 5, b: 20 }, 10)).toEqual({ a: 10, b: 20 });
    expect(withPointA({ a: 5, b: 20 }, 30)).toEqual({ a: 30, b: undefined });
  });

  it('rejects a B that is not after A', () => {
    expect(withPointB({ a: 10 }, 10.2)).toBeUndefined();
    expect(withPointB({ a: 10 }, 15)).toEqual({ a: 10, b: 15 });
    expect(withPointB({}, 15)).toEqual({ a: undefined, b: 15 });
  });

  it('wraps only just after B', () => {
    const range = { start: 10, end: 20 };
    expect(shouldWrap(19.9, range)).toBe(false);
    expect(shouldWrap(20.05, range)).toBe(true);
    expect(shouldWrap(60, range)).toBe(false);
  });

  it('rounds and formats times', () => {
    expect(roundTime(12.345)).toBe(12.3);
    expect(formatTenths(75.46)).toBe('1:15.4');
    expect(formatTenths(3725.05)).toBe('1:02:05.0');
  });
});
