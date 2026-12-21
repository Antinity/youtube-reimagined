import { describe, expect, it } from 'vitest';
import { maxBookmarks, maxNoteLength, readBookmarks } from './timeline-bookmarks-store.ts';

const item = (id: string, time: number, extra: object = {}) => ({ id, time, note: '', created: 1, ...extra });

describe('readBookmarks', () => {
  it('returns an empty list for non-arrays', () => {
    for (const value of [undefined, null, 'x', 3, {}]) expect(readBookmarks(value)).toEqual([]);
  });

  it('drops malformed items and duplicate ids, keeping the first', () => {
    const result = readBookmarks([
      null, 'x', { time: 1 }, item('a', -1), item('b', NaN), item('c', Infinity), { id: 5, time: 1 },
      item('d', 10, { note: 'first' }), item('d', 20, { note: 'second' }),
    ]);
    expect(result).toEqual([{ id: 'd', time: 10, note: 'first', created: 1 }]);
  });

  it('floors time, truncates notes, and defaults missing note and created', () => {
    const [bookmark] = readBookmarks([{ id: 'a', time: 12.9, note: 'x'.repeat(maxNoteLength + 30), created: 'bad' }]);
    expect(bookmark).toEqual({ id: 'a', time: 12, note: 'x'.repeat(maxNoteLength), created: 0 });
    expect(readBookmarks([{ id: 'b', time: 1, note: 4 }])[0]!.note).toBe('');
  });

  it('sorts by time, then by created', () => {
    const ids = readBookmarks([item('late', 30), item('b', 5, { created: 9 }), item('a', 5, { created: 2 })]).map((b) => b.id);
    expect(ids).toEqual(['a', 'b', 'late']);
  });

  it('keeps only the earliest maxBookmarks entries', () => {
    const many = Array.from({ length: maxBookmarks + 10 }, (_, i) => item(`id${i}`, maxBookmarks + 10 - i));
    const result = readBookmarks(many);
    expect(result).toHaveLength(maxBookmarks);
    expect(result[0]!.time).toBe(1);
    expect(result.at(-1)!.time).toBe(maxBookmarks);
  });
});
