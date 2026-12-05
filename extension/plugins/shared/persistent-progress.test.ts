import { describe, expect, it } from 'vitest';
import { bufferedFraction, playedFraction, readProgressSettings } from './persistent-progress.ts';

const ranges = (...pairs: [number, number][]) => ({
  length: pairs.length, start: (i: number) => pairs[i]![0], end: (i: number) => pairs[i]![1],
});

describe('readProgressSettings', () => {
  it('defaults and clamps', () => {
    expect(readProgressSettings({})).toEqual({ height: 3, color: '#ff0033', buffered: true });
    expect(readProgressSettings({ height: 20, color: '#00ff00', buffered: false })).toEqual({ height: 8, color: '#00ff00', buffered: false });
    expect(readProgressSettings({ height: 0, color: 'red' })).toMatchObject({ height: 1, color: '#ff0033' });
  });
});

describe('playedFraction', () => {
  it('is the share played, clamped', () => {
    expect(playedFraction(30, 120)).toBe(0.25);
    expect(playedFraction(130, 120)).toBe(1);
  });
  it('has no value for live streams or unknown length', () => {
    expect(playedFraction(5, Infinity)).toBeUndefined();
    expect(playedFraction(5, NaN)).toBeUndefined();
    expect(playedFraction(5, 0)).toBeUndefined();
  });
});

describe('bufferedFraction', () => {
  it('uses the range around the playhead', () => {
    expect(bufferedFraction(ranges([0, 10], [50, 80]), 60, 100)).toBe(0.8);
    expect(bufferedFraction(ranges([0, 10], [50, 80]), 5, 100)).toBe(0.1);
  });
  it('is empty when nothing around the playhead is loaded', () => {
    expect(bufferedFraction(ranges([0, 10]), 30, 100)).toBe(0);
    expect(bufferedFraction(ranges(), 0, 100)).toBe(0);
  });
});
