import { describe, expect, it } from 'vitest';
import { isValidShortcut, shortcutFromEvent } from './shortcut.ts';

const press = (code: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) =>
  shortcutFromEvent({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe('shortcutFromEvent', () => {
  it('maps letters, digits, F-keys, named keys and punctuation from the physical code', () => {
    expect(press('KeyB')).toBe('B');
    expect(press('Digit7')).toBe('7');
    expect(press('F12')).toBe('F12');
    expect(press('ArrowLeft')).toBe('ArrowLeft');
    expect(press('Slash')).toBe('/');
    expect(press('Backquote')).toBe('`');
  });

  it('orders modifiers Ctrl, Alt, Shift, Meta', () => {
    expect(press('KeyB', { metaKey: true, shiftKey: true, altKey: true, ctrlKey: true })).toBe('Ctrl+Alt+Shift+Meta+B');
    expect(press('KeyB', { shiftKey: true, ctrlKey: true })).toBe('Ctrl+Shift+B');
  });

  it('returns undefined for modifier-only and unsupported keys', () => {
    expect(press('ShiftLeft', { shiftKey: true })).toBeUndefined();
    expect(press('ControlLeft', { ctrlKey: true })).toBeUndefined();
    expect(press('F25')).toBeUndefined();
    expect(press('Escape')).toBeUndefined();
    expect(press('toString')).toBeUndefined();
  });
});

describe('isValidShortcut', () => {
  it('accepts the empty string and well-formed shortcuts', () => {
    expect(isValidShortcut('')).toBe(true);
    expect(isValidShortcut('B')).toBe(true);
    expect(isValidShortcut('Ctrl+Alt+B')).toBe(true);
    expect(isValidShortcut('Ctrl+Alt+Shift+Meta+F24')).toBe(true);
    expect(isValidShortcut('Shift+/')).toBe(true);
  });

  it('rejects wrong modifier order, repeats, and unknown keys', () => {
    expect(isValidShortcut('Alt+Ctrl+B')).toBe(false);
    expect(isValidShortcut('Ctrl+Ctrl+B')).toBe(false);
    expect(isValidShortcut('Ctrl+')).toBe(false);
    expect(isValidShortcut('Ctrl')).toBe(false);
    expect(isValidShortcut('b')).toBe(false);
    expect(isValidShortcut('F25')).toBe(false);
    expect(isValidShortcut('Ctrl+Escape')).toBe(false);
  });

  it('rejects non-strings', () => {
    for (const value of [undefined, null, 5, true, {}, ['B']]) expect(isValidShortcut(value)).toBe(false);
  });
});
