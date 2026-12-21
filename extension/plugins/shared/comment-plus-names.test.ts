import { describe, expect, it } from 'vitest';
import { isHandle, pickChannelName } from './comment-plus-names.ts';

describe('isHandle', () => {
  it('detects @handles only', () => {
    expect(isHandle(' @some.user-1 ')).toBe(true);
    expect(isHandle('Some User')).toBe(false);
    expect(isHandle('@')).toBe(false);
  });
});

describe('pickChannelName', () => {
  it('returns the first usable candidate', () => {
    expect(pickChannelName('@jane', [undefined, '', 'Jane Doe', 'Other'])).toBe('Jane Doe');
  });

  it('skips handles, generic labels, and strings that repeat the handle', () => {
    expect(pickChannelName('@jane', ['@jane', 'Channel avatar', 'jane', 'Go to @jane'])).toBeUndefined();
  });

  it('normalizes whitespace and rejects very long strings', () => {
    expect(pickChannelName('@a', ['  Jane \n Doe '])).toBe('Jane Doe');
    expect(pickChannelName('@a', ['x'.repeat(101)])).toBeUndefined();
  });
});
