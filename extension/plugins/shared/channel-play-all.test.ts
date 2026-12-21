import { describe, expect, it } from 'vitest';
import { parseChannelTab, uploadsPlaylist } from './channel-play-all.ts';

const channel = 'UCHnyfMqiRRG1u-2MsSQLbXA';

describe('parseChannelTab', () => {
  it('reads upload tabs for every channel URL form', () => {
    expect(parseChannelTab('/@veritasium/videos')).toEqual({ tab: 'videos', channelId: undefined });
    expect(parseChannelTab('/@veritasium/shorts/')).toEqual({ tab: 'shorts', channelId: undefined });
    expect(parseChannelTab(`/channel/${channel}/streams`)).toEqual({ tab: 'streams', channelId: channel });
    expect(parseChannelTab('/c/name/videos')?.tab).toBe('videos');
    expect(parseChannelTab('/user/name/videos')?.tab).toBe('videos');
  });

  it('ignores other pages and tabs', () => {
    for (const path of ['/@veritasium', '/@veritasium/playlists', '/watch', '/feed/videos', '/@a/videos/extra']) {
      expect(parseChannelTab(path)).toBeUndefined();
    }
  });
});

describe('uploadsPlaylist', () => {
  it('picks the playlist for the tab and sort order', () => {
    expect(uploadsPlaylist(channel, 'videos', 'latest')).toBe('UULFHnyfMqiRRG1u-2MsSQLbXA');
    expect(uploadsPlaylist(channel, 'videos', 'popular')).toBe('UULPHnyfMqiRRG1u-2MsSQLbXA');
    expect(uploadsPlaylist(channel, 'shorts', 'latest')).toBe('UUSHHnyfMqiRRG1u-2MsSQLbXA');
    expect(uploadsPlaylist(channel, 'shorts', 'popular')).toBe('UUPSHnyfMqiRRG1u-2MsSQLbXA');
    expect(uploadsPlaylist(channel, 'streams', 'latest')).toBe('UULVHnyfMqiRRG1u-2MsSQLbXA');
    expect(uploadsPlaylist(channel, 'streams', 'popular')).toBe('UUPVHnyfMqiRRG1u-2MsSQLbXA');
  });

  it('has no playlist for oldest first or an invalid channel ID', () => {
    expect(uploadsPlaylist(channel, 'videos', 'oldest')).toBeUndefined();
    expect(uploadsPlaylist('PL123', 'videos', 'latest')).toBeUndefined();
  });
});
