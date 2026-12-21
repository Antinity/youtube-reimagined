import { describe, expect, it } from 'vitest';
import { clampSpeed, formatSpeed, parseSpeeds, sameSpeed } from './playback-speed-core';

describe('playback speed helpers', () => {
  it('parses, sorts, and de-duplicates preset lists', () => {
    expect(parseSpeeds('2, 1.25 1 ,1.5x, 1.5')).toEqual([1, 1.25, 1.5, 2]);
  });

  it('drops values outside the supported range and junk', () => {
    expect(parseSpeeds('0.1, 5, abc, , 3')).toEqual([3]);
    expect(parseSpeeds('')).toEqual([]);
  });

  it('limits the number of presets', () => {
    expect(parseSpeeds('0.25 0.5 0.75 1 1.25 1.5 1.75 2 2.5 3')).toHaveLength(8);
  });

  it('clamps and rounds speeds', () => {
    expect(clampSpeed(9)).toBe(4);
    expect(clampSpeed(0)).toBe(0.25);
    expect(clampSpeed(1.2345)).toBe(1.23);
    expect(clampSpeed(Number.NaN, 1.5)).toBe(1.5);
  });

  it('formats and compares speeds', () => {
    expect(formatSpeed(1.5)).toBe('1.5×');
    expect(formatSpeed(1)).toBe('1×');
    expect(sameSpeed(1.25, 1.2500001)).toBe(true);
    expect(sameSpeed(1, 1.25)).toBe(false);
  });
});
