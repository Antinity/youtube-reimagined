import { describe, expect, it } from 'vitest';
import { clampAspect, floatSize, readMiniSettings, shouldFloat } from './mini-player.ts';

const base = {
  onWatch: true, scrolledPast: true, dismissed: false, theater: false,
  fullscreen: false, nativeMiniplayer: false, pictureInPicture: false,
};

describe('shouldFloat', () => {
  it('floats once the player has scrolled past on the watch page', () => expect(shouldFloat(base)).toBe(true));
  it.each([
    ['onWatch', false], ['scrolledPast', false], ['dismissed', true], ['theater', true],
    ['fullscreen', true], ['nativeMiniplayer', true], ['pictureInPicture', true],
  ])('stays docked when %s is %s', (key, value) => {
    expect(shouldFloat({ ...base, [key]: value })).toBe(false);
  });
});

describe('floatSize', () => {
  it('keeps the player aspect ratio', () => expect(floatSize(400, 16 / 9)).toEqual({ width: 400, height: 225 }));
  it('falls back to 16:9 for unusable ratios', () => {
    expect(clampAspect(0)).toBe(16 / 9);
    expect(clampAspect(NaN)).toBe(16 / 9);
    expect(clampAspect(4)).toBe(16 / 9);
    expect(clampAspect(1)).toBe(1);
  });
});

describe('readMiniSettings', () => {
  it('validates position and clamps size', () => {
    expect(readMiniSettings({ position: 'top-left', size: 9999 })).toEqual({ position: 'top-left', size: 640 });
    expect(readMiniSettings({ position: 'middle', size: 'x' })).toEqual({ position: 'bottom-right', size: 400 });
    expect(readMiniSettings({ size: 10 }).size).toBe(240);
  });
});
