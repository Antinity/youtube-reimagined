import { describe, expect, it } from 'vitest';
import { signalTab } from './tab-playback.ts';

describe('signalTab', () => {
  it('reads the tab token from a signal', () => {
    expect(signalTab({ tab: 'abc', at: 1 })).toBe('abc');
  });
  it('ignores removed or malformed values', () => {
    for (const value of [undefined, null, 'abc', {}, { tab: '' }, { tab: 3 }]) expect(signalTab(value)).toBeUndefined();
  });
});
