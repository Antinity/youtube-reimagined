import { describe, expect, it } from 'vitest';
import { bindingMap, clampSpeed, seekTarget, stepSpeed } from './keyboard-shortcuts.ts';

describe('speed helpers', () => {
  it('clamps to 0.25-4 and rounds', () => {
    expect(clampSpeed(0.1)).toBe(0.25);
    expect(clampSpeed(9)).toBe(4);
    expect(clampSpeed(1.00004)).toBe(1);
    expect(clampSpeed(NaN)).toBe(1);
  });

  it('steps with a fallback for bad steps', () => {
    expect(stepSpeed(1, 0.25, 1)).toBe(1.25);
    expect(stepSpeed(0.25, 0.25, -1)).toBe(0.25);
    expect(stepSpeed(1, 'x', 1)).toBe(1.25);
    expect(stepSpeed(3.9, 0.5, 1)).toBe(4);
  });
});

describe('seekTarget', () => {
  it('stays within the media', () => {
    expect(seekTarget(3, -10, 100)).toBe(0);
    expect(seekTarget(95, 10, 100)).toBe(100);
    expect(seekTarget(5, 10, NaN)).toBe(15);
  });
});

describe('bindingMap', () => {
  it('ignores empty values and keeps the first duplicate', () => {
    const map = bindingMap({ speedUp: 'Shift+Period', speedDown: '', theater: 'Shift+Period', captions: 4 });
    expect([...map]).toEqual([['Shift+Period', 'speedUp']]);
  });
});
