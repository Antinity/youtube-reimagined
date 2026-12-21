import { describe, expect, it } from 'vitest';
import { formatTranscript, parseKeywords, transcriptFilename } from './video-details-text.ts';

describe('parseKeywords', () => {
  it('trims, drops empties, and de-duplicates case-insensitively', () => {
    expect(parseKeywords(' a,  B ,,b, c  d ')).toEqual(['a', 'B', 'c d']);
  });

  it('handles missing content', () => {
    expect(parseKeywords(null)).toEqual([]);
    expect(parseKeywords(undefined)).toEqual([]);
  });
});

describe('formatTranscript', () => {
  const segments = [
    { time: '0:00', text: 'Hello\n  world' },
    { time: '0:05', text: '   ' },
    { time: '1:02:03', text: 'Bye' },
  ];

  it('includes timestamps and skips blank segments', () => {
    expect(formatTranscript(segments, true)).toBe('[0:00] Hello world\n[1:02:03] Bye');
  });

  it('omits timestamps for plain text', () => {
    expect(formatTranscript(segments, false)).toBe('Hello world\nBye');
  });
});

describe('transcriptFilename', () => {
  it('removes characters Windows rejects', () => {
    expect(transcriptFilename('A/B: "C"?')).toBe('A B C - transcript.txt');
  });

  it('falls back when the title is empty', () => {
    expect(transcriptFilename('  ...  ')).toBe('transcript - transcript.txt');
    expect(transcriptFilename(null)).toBe('transcript - transcript.txt');
  });
});
