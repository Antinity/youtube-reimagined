import { describe, expect, it } from 'vitest';
import { boostGain, needsGraph, readBoostSettings } from './volume-booster.ts';

describe('readBoostSettings', () => {
  it('defaults and clamps', () => {
    expect(readBoostSettings({})).toEqual({ boost: 100, normalize: false });
    expect(readBoostSettings({ boost: 900, normalize: true })).toEqual({ boost: 400, normalize: true });
    expect(readBoostSettings({ boost: 20 }).boost).toBe(100);
    expect(readBoostSettings({ boost: 'x' }).boost).toBe(100);
  });
});

describe('needsGraph', () => {
  it('stays off at 100% without normalization', () => expect(needsGraph({ boost: 100, normalize: false })).toBe(false));
  it('turns on for a boost or normalization', () => {
    expect(needsGraph({ boost: 150, normalize: false })).toBe(true);
    expect(needsGraph({ boost: 100, normalize: true })).toBe(true);
  });
});

describe('boostGain', () => {
  it('converts percent to a multiplier', () => {
    expect(boostGain({ boost: 100, normalize: false })).toBe(1);
    expect(boostGain({ boost: 250, normalize: false })).toBe(2.5);
  });
});
