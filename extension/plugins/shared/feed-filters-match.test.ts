import { describe, expect, it } from 'vitest';
import {
  buildChannelMatcher, buildKeywordMatcher, channelFromHref, channelKey, mergeChannels,
  parseWidthPercent, splitList, withChannel, withoutChannel,
} from './feed-filters-match';

describe('splitList', () => {
  it('splits commas and lines, trims, and removes repeats', () => {
    expect(splitList('A, b\n\nB ,  c\r\n')).toEqual(['A', 'b', 'c']);
  });
});

describe('channel matching', () => {
  it('normalizes names, handles, and URLs', () => {
    expect(channelKey('@SomeChannel')).toBe('somechannel');
    expect(channelKey('https://www.youtube.com/@SomeChannel/videos')).toBe('somechannel');
    expect(channelKey('  Some   Channel ')).toBe('some channel');
  });

  it('matches any identifier case-insensitively and exactly', () => {
    const match = buildChannelMatcher(['@Foo', 'Bar Baz']);
    expect(match(['Foo Fighters', '@foo'])).toBe(true);
    expect(match(['bar baz'])).toBe(true);
    expect(match(['Foo Fighters'])).toBe(false);
    expect(buildChannelMatcher([])(['x'])).toBe(false);
  });

  it('adds, removes, and merges entries', () => {
    expect(withChannel(['@a'], 'A')).toEqual(['@a']);
    expect(withChannel(['@a'], '@b')).toEqual(['@a', '@b']);
    expect(withoutChannel(['@a', '@b'], 'B')).toEqual(['@a']);
    expect(mergeChannels('x, y', ['@x', 'z'])).toEqual(['x', 'y', '@x', 'z']);
  });

  it('reads channels from links', () => {
    expect(channelFromHref('/@Name')).toBe('@Name');
    expect(channelFromHref('https://www.youtube.com/channel/UCabc_123')).toBe('UCabc_123');
    expect(channelFromHref('/watch?v=abc')).toBeUndefined();
  });
});

describe('keyword matching', () => {
  it('matches whole words only', () => {
    const match = buildKeywordMatcher('cat, big dog');
    expect(match('The CAT sat')).toBe(true);
    expect(match('Concatenate')).toBe(false);
    expect(match('a big   dog!')).toBe(true);
    expect(match('bigdog')).toBe(false);
  });

  it('treats punctuation in keywords literally', () => {
    expect(buildKeywordMatcher('c++')('Learn C++ today')).toBe(true);
    expect(buildKeywordMatcher('a.b')('axb')).toBe(false);
  });

  it('supports simple regex entries and ignores unsafe or invalid ones', () => {
    expect(buildKeywordMatcher('/part \\d+/')('Part 12')).toBe(true);
    expect(buildKeywordMatcher('/(a+)+$/')('aaaa')).toBe(false);
    expect(buildKeywordMatcher('/[/')('x')).toBe(false);
    expect(buildKeywordMatcher('')('anything')).toBe(false);
  });
});

describe('parseWidthPercent', () => {
  it('reads inline widths', () => {
    expect(parseWidthPercent('width: 87.5%;')).toBe(87.5);
    expect(parseWidthPercent('42%')).toBe(42);
    expect(parseWidthPercent('width: 120%')).toBe(100);
    expect(parseWidthPercent('width: 10px')).toBeUndefined();
    expect(parseWidthPercent(null)).toBeUndefined();
  });
});
