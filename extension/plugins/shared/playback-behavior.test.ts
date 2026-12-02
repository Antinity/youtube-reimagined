import { describe, expect, it } from 'vitest';
import { describeTrack, hasStartParam, isKeepPlayingDialog, pickOriginalTrack } from './playback-behavior.ts';

describe('isKeepPlayingDialog', () => {
  const base = { text: '', hasCancel: true, paused: false, onWatchPage: true };
  it('matches the known prompts', () => {
    expect(isKeepPlayingDialog({ ...base, text: 'Video paused. Continue watching?' })).toBe(true);
    expect(isKeepPlayingDialog({ ...base, text: 'Are you still watching?' })).toBe(true);
  });
  it('ignores ordinary confirmation dialogs', () => {
    expect(isKeepPlayingDialog({ ...base, text: 'Unsubscribe from this channel?', paused: true })).toBe(false);
  });
  it('falls back to a single-button dialog on a paused watch page', () => {
    expect(isKeepPlayingDialog({ ...base, text: 'x', hasCancel: false, paused: true })).toBe(true);
    expect(isKeepPlayingDialog({ ...base, text: 'x', hasCancel: false, paused: false })).toBe(false);
    expect(isKeepPlayingDialog({ ...base, text: 'x', hasCancel: false, paused: true, onWatchPage: false })).toBe(false);
  });
});

describe('hasStartParam', () => {
  it('detects start-time parameters', () => {
    expect(hasStartParam(new URLSearchParams('v=a&t=30s'))).toBe(true);
    expect(hasStartParam(new URLSearchParams('v=a&start=3'))).toBe(true);
    expect(hasStartParam(new URLSearchParams('v=a&list=b'))).toBe(false);
  });
});

describe('pickOriginalTrack', () => {
  it('needs at least two tracks', () => {
    expect(pickOriginalTrack([])).toBe(-1);
    expect(pickOriginalTrack([{ id: 'en.4', label: '' }])).toBe(-1);
  });
  it('prefers the .4 id', () => {
    expect(pickOriginalTrack([{ id: 'es-US.10', label: 'Spanish (auto-dubbed)' }, { id: 'en-US.4', label: 'English (original)' }])).toBe(1);
  });
  it('falls back to the label', () => {
    expect(pickOriginalTrack([{ id: 'a', label: 'French' }, { id: 'b', label: 'German original' }])).toBe(1);
    expect(pickOriginalTrack([{ id: 'a', label: 'French' }, { id: 'b', label: 'German' }])).toBe(-1);
  });
});

describe('describeTrack', () => {
  it('collects the id and nested strings', () => {
    expect(describeTrack({ id: 'en.4', info: { name: 'English original' }, n: 3 })).toEqual({ id: 'en.4', label: 'en.4 English original' });
    expect(describeTrack(null)).toEqual({ id: '', label: '' });
  });
});
