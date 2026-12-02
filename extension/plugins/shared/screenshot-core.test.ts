import { describe, expect, it } from 'vitest';
import { formatClock, safeFileName, screenshotFileName, titleFromDocument } from './screenshot-core';

describe('screenshot helpers', () => {
  it('formats the capture time for file names', () => {
    expect(formatClock(309.9)).toBe('05-09');
    expect(formatClock(3723)).toBe('1-02-03');
    expect(formatClock(-4)).toBe('00-00');
    expect(formatClock(Number.NaN)).toBe('00-00');
  });

  it('removes characters that are invalid in file names', () => {
    expect(safeFileName('What? A "great" video: part 1/2 <HD>.')).toBe('What A great video part 1 2 HD');
  });

  it('builds a file name from title, time, and format', () => {
    expect(screenshotFileName('My video', 65, 'png')).toBe('My video 01-05.png');
    expect(screenshotFileName('My video', 65, 'jpeg')).toBe('My video 01-05.jpg');
    expect(screenshotFileName('???', 5, 'png')).toBe('YouTube 00-05.png');
  });

  it('shortens very long titles', () => {
    expect(screenshotFileName('a'.repeat(300), 0, 'png')).toHaveLength(120 + ' 00-00.png'.length);
  });

  it('cleans up the tab title', () => {
    expect(titleFromDocument('(3) Cool song - YouTube')).toBe('Cool song');
    expect(titleFromDocument('Plain')).toBe('Plain');
  });
});
