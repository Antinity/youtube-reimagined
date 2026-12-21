import { describe, expect, it } from 'vitest';
import { bookmarkUrl, collectVideos, filterVideos, formatTime, toJson, toMarkdown } from './bookmarks-data';

const mark = (id: string, time: number, note = '', created = 1) => ({ id, time, note, created });

describe('formatTime', () => {
  it('formats h:mm:ss', () => {
    expect(formatTime(0)).toBe('0:00:00');
    expect(formatTime(65.9)).toBe('0:01:05');
    expect(formatTime(3725)).toBe('1:02:05');
  });
});

describe('collectVideos', () => {
  const all = {
    'timeline-bookmarks:aaaaaaaaaaa': [mark('1', 5, 'old', 10)],
    'timeline-bookmarks:bbbbbbbbbbb': [mark('2', 9, 'new', 50), mark('3', 1, '', 20)],
    'timeline-bookmarks:bad id': [mark('4', 1)],
    'timeline-bookmarks:ccccccccccc': [],
    'plugin:other': [mark('5', 1)],
  };

  it('groups by video, newest-updated first, ignoring other keys', () => {
    const videos = collectVideos(all);
    expect(videos.map(({ videoId }) => videoId)).toEqual(['bbbbbbbbbbb', 'aaaaaaaaaaa']);
    expect(videos[0]!.bookmarks.map(({ time }) => time)).toEqual([1, 9]);
    expect(videos[0]!.updated).toBe(50);
  });
});

describe('filterVideos', () => {
  const videos = collectVideos({
    'timeline-bookmarks:aaaaaaaaaaa': [mark('1', 5, 'Intro'), mark('2', 8, 'Outro')],
    'timeline-bookmarks:bbbbbbbbbbb': [mark('3', 9, 'intro again')],
  });

  it('matches notes case-insensitively and keeps only matching bookmarks', () => {
    const result = filterVideos(videos, ' INTRO ');
    expect(result.map(({ videoId, bookmarks }) => [videoId, bookmarks.length])).toEqual([['aaaaaaaaaaa', 1], ['bbbbbbbbbbb', 1]]);
  });

  it('matches a video ID and keeps all its bookmarks', () => {
    const [video] = filterVideos(videos, 'aaaaaaaa');
    expect(video!.bookmarks).toHaveLength(2);
  });

  it('returns everything for an empty query and nothing for no match', () => {
    expect(filterVideos(videos, '')).toHaveLength(2);
    expect(filterVideos(videos, 'zzz')).toEqual([]);
  });
});

describe('exports', () => {
  const videos = collectVideos({ 'timeline-bookmarks:aaaaaaaaaaa': [mark('1', 65, 'Start'), mark('2', 3725)] });

  it('builds timestamped URLs', () => {
    expect(bookmarkUrl('aaaaaaaaaaa', 65.4)).toBe('https://www.youtube.com/watch?v=aaaaaaaaaaa&t=65s');
  });

  it('formats Markdown', () => {
    expect(toMarkdown(videos)).toBe([
      '# Timeline bookmarks',
      '',
      '## https://www.youtube.com/watch?v=aaaaaaaaaaa',
      '',
      '- [0:01:05](https://www.youtube.com/watch?v=aaaaaaaaaaa&t=65s) Start',
      '- [1:02:05](https://www.youtube.com/watch?v=aaaaaaaaaaa&t=3725s)',
      '',
    ].join('\n'));
  });

  it('formats JSON keyed by video ID', () => {
    expect(JSON.parse(toJson(videos))).toEqual({ aaaaaaaaaaa: videos[0]!.bookmarks });
  });
});
