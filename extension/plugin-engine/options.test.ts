import { describe, expect, it } from 'vitest';
import { isValidOptionValue } from './options.ts';
import type { PluginOption } from './schema';

const opt = (o: object) => ({ label: 'L', default: undefined, ...o }) as unknown as PluginOption;

describe('isValidOptionValue', () => {
  it('validates boolean and string', () => {
    expect(isValidOptionValue(opt({ type: 'boolean' }), false)).toBe(true);
    expect(isValidOptionValue(opt({ type: 'boolean' }), 'true')).toBe(false);
    expect(isValidOptionValue(opt({ type: 'string' }), '')).toBe(true);
    expect(isValidOptionValue(opt({ type: 'string' }), 1)).toBe(false);
  });

  it('validates shortcut and color', () => {
    expect(isValidOptionValue(opt({ type: 'shortcut' }), 'Ctrl+K')).toBe(true);
    expect(isValidOptionValue(opt({ type: 'shortcut' }), 'K+Ctrl')).toBe(false);
    expect(isValidOptionValue(opt({ type: 'color' }), '#AbC123')).toBe(true);
    expect(isValidOptionValue(opt({ type: 'color' }), '#abc')).toBe(false);
    expect(isValidOptionValue(opt({ type: 'color' }), 'red')).toBe(false);
  });

  it('validates select against declared choice keys', () => {
    const select = opt({ type: 'select', choices: { a: 'A', b: 'B' } });
    expect(isValidOptionValue(select, 'a')).toBe(true);
    expect(isValidOptionValue(select, 'c')).toBe(false);
    expect(isValidOptionValue(select, 'toString')).toBe(false);
    expect(isValidOptionValue(opt({ type: 'select' }), 'a')).toBe(false);
  });

  it('validates number bounds, step and integer', () => {
    const number = opt({ type: 'number', min: 0, max: 10, step: 0.5, integer: false });
    expect(isValidOptionValue(number, 2.5)).toBe(true);
    expect(isValidOptionValue(number, 2.3)).toBe(false);
    expect(isValidOptionValue(number, 11)).toBe(false);
    expect(isValidOptionValue(number, -1)).toBe(false);
    expect(isValidOptionValue(number, NaN)).toBe(false);
    expect(isValidOptionValue(number, '2')).toBe(false);
    expect(isValidOptionValue(opt({ type: 'number', integer: true }), 1.5)).toBe(false);
    expect(isValidOptionValue(opt({ type: 'number' }), 1.5)).toBe(true);
  });

  it('validates range, which needs finite bounds and defaults to step 1', () => {
    const range = opt({ type: 'range', min: 0, max: 5 });
    expect(isValidOptionValue(range, 3)).toBe(true);
    expect(isValidOptionValue(range, 3.5)).toBe(false);
    expect(isValidOptionValue(opt({ type: 'range', min: 0 }), 1)).toBe(false);
  });

  it('rejects unknown types', () => {
    expect(isValidOptionValue(opt({ type: 'weird' }), 1)).toBe(false);
  });
});
