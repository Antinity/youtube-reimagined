import { describe, expect, it } from 'vitest';
import { buildFilter, buildTransform, buildVideoRule, cinemaActive, readFilterSettings, rotationScale } from './video-filters.ts';

const neutral = { brightness: 100, contrast: 100, saturation: 100, hue: 0 };

describe('buildFilter', () => {
  it('is empty when every value is neutral', () => expect(buildFilter(neutral)).toBe(''));
  it('lists only changed filters', () => {
    expect(buildFilter({ ...neutral, brightness: 120, hue: -30 })).toBe('brightness(1.2) hue-rotate(-30deg)');
    expect(buildFilter({ ...neutral, saturation: 0 })).toBe('saturate(0)');
  });
});

describe('rotationScale', () => {
  const box = { width: 1280, height: 720 };
  it('keeps the size for 0 and 180 degrees', () => {
    expect(rotationScale(0, box, box)).toBe(1);
    expect(rotationScale(180, box, box)).toBe(1);
  });
  it('shrinks a landscape video turned a quarter so it fits', () => {
    expect(rotationScale(90, box, box)).toBe(0.5625);
    expect(rotationScale(270, box, box)).toBe(0.5625);
  });
  it('guards against empty boxes', () => expect(rotationScale(90, { width: 0, height: 0 }, box)).toBe(1));
});

describe('buildTransform', () => {
  it('is empty by default', () => expect(buildTransform({ rotate: 0, mirror: false }, 1)).toBe(''));
  it('orders mirror, rotation, then scale', () => {
    expect(buildTransform({ rotate: 90, mirror: true }, 0.5)).toBe('scaleX(-1) rotate(90deg) scale(0.5)');
    expect(buildTransform({ rotate: 180, mirror: false }, 0.5)).toBe('rotate(180deg)');
  });
});

describe('buildVideoRule', () => {
  it('returns nothing without declarations', () => expect(buildVideoRule('', '')).toBe(''));
  it('emits important declarations', () => expect(buildVideoRule('contrast(2)', '')).toContain('filter: contrast(2) !important;'));
});

describe('readFilterSettings', () => {
  it('clamps and falls back', () => {
    const s = readFilterSettings({ brightness: 500, hue: 'x', rotate: '90', mirror: true });
    expect(s).toMatchObject({ brightness: 200, hue: 0, rotate: 90, mirror: true, cinema: false });
    expect(readFilterSettings({ rotate: '45' }).rotate).toBe(0);
  });
});

describe('cinemaActive', () => {
  const base = { enabled: true, playing: true, fadeWhenPaused: true, fullscreen: false, onScreen: true, floating: false };
  it('dims while playing', () => expect(cinemaActive(base)).toBe(true));
  it('fades when paused only if asked', () => {
    expect(cinemaActive({ ...base, playing: false })).toBe(false);
    expect(cinemaActive({ ...base, playing: false, fadeWhenPaused: false })).toBe(true);
  });
  it('stays off in fullscreen, off screen, or when floating', () => {
    expect(cinemaActive({ ...base, fullscreen: true })).toBe(false);
    expect(cinemaActive({ ...base, onScreen: false })).toBe(false);
    expect(cinemaActive({ ...base, floating: true })).toBe(false);
  });
});
