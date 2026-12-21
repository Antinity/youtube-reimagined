import { youtubePlayerMatches } from '@/youtube';
import { describeTrack, pickOriginalTrack } from '@/plugins/shared/playback-behavior';

interface YouTubePlayer extends HTMLElement {
  getVideoData?(): { video_id?: string } | null;
  getAvailableQualityLevels?(): string[];
  setPlaybackQualityRange?(min: string, max: string): void;
  getVolume?(): number;
  setVolume?(level: number): void;
  isMuted?(): boolean;
  unMute?(): void;
  getAvailableAudioTracks?(): unknown[];
  getAudioTrack?(): unknown;
  setAudioTrack?(track: unknown): void;
}

const heights = new Map(Object.entries({
  tiny: 144, small: 240, medium: 360, large: 480, hd720: 720, hd1080: 1080,
  hd1440: 1440, hd2160: 2160, hd2880: 2880, hd4320: 4320, highres: 4320,
}));

export default defineContentScript({
  matches: youtubePlayerMatches,
  allFrames: true,
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    if (window !== window.top && !location.pathname.startsWith('/embed/')) return;
    const listeners = new AbortController();
    document.dispatchEvent(new Event('yr:replace-player-bridge'));
    document.addEventListener('yr:replace-player-bridge', () => listeners.abort(), { once: true });

    // This page-world script only calls local player methods. Use strings to cross Firefox worlds.
    document.addEventListener('yr:player-request', (request) => {
      const player = request.target as YouTubePlayer;
      if (!(request instanceof CustomEvent) || typeof request.detail !== 'string'
        || !(player instanceof HTMLElement) || !player.matches('.html5-video-player')) return;
      const [command, value = '', unmute] = request.detail.split(':');
      try {
        if (command === 'id') {
          const id = player.getVideoData?.()?.video_id;
          if (id) player.dispatchEvent(new CustomEvent('yr:player-response', { detail: id }));
        }
        if (command === 'get-volume' && player.getVolume && player.setVolume) {
          const volume = player.isMuted?.() ? 0 : player.getVolume();
          player.dispatchEvent(new CustomEvent('yr:player-response', { detail: String(volume) }));
        }
        if (command === 'volume' && /^(?:100|[0-9]{1,2})$/.test(value) && player.setVolume) {
          player.setVolume(Number(value));
          if (unmute === 'unmute') player.unMute?.();
          request.preventDefault();
        }
        if (command === 'original-audio' && player.getAvailableAudioTracks && player.setAudioTrack) {
          const tracks = player.getAvailableAudioTracks();
          const index = Array.isArray(tracks) ? pickOriginalTrack(tracks.map(describeTrack)) : -1;
          if (index >= 0) {
            const wanted = tracks[index];
            const current = player.getAudioTrack?.();
            const same = describeTrack(current).id !== '' && describeTrack(current).id === describeTrack(wanted).id;
            if (!same) player.setAudioTrack(wanted);
            player.dispatchEvent(new CustomEvent('yr:player-response', { detail: same ? 'ok' : 'set' }));
          }
        }
        if (command === 'quality' && player.setPlaybackQualityRange) {
          const quality = value === 'auto' ? 'auto' : closestQuality(player.getAvailableQualityLevels?.(), value);
          if (!quality) return;
          player.setPlaybackQualityRange(quality, quality);
          request.preventDefault();
        }
      } catch {
        // The element can exist before YouTube attaches its player methods.
      }
    }, { signal: listeners.signal });

    // Page data that only the page world can read. The URL of a channel opened by its handle does not
    // contain the channel ID, and YouTube leaves the canonical link stale after in-page navigation.
    document.addEventListener('yr:page-request', (request) => {
      if (!(request instanceof CustomEvent) || request.detail !== 'channel-id') return;
      try {
        const browse = document.querySelector<HTMLElement & { data?: ChannelResponse }>('ytd-browse[page-subtype="channels"]:not([hidden])');
        const id = browse?.data?.metadata?.channelMetadataRenderer?.externalId;
        if (typeof id === 'string' && /^UC[\w-]{22}$/.test(id)) {
          document.dispatchEvent(new CustomEvent('yr:page-response', { detail: id }));
        }
      } catch {
        // YouTube may not have attached the page data yet.
      }
    }, { signal: listeners.signal });
  },
});

interface ChannelResponse {
  metadata?: { channelMetadataRenderer?: { externalId?: unknown } };
}

function closestQuality(levels: string[] | undefined, requested: string) {
  const target = Number(requested);
  if ((!Number.isFinite(target) && requested !== 'highest') || !levels?.length) return;
  const known = levels.flatMap((level) => {
    const height = heights.get(level) ?? Number(/^hd(\d+)$/.exec(level)?.[1]);
    return height ? [{ level, height }] : [];
  });
  if (requested === 'highest') return known.toSorted((a, b) => b.height - a.height)[0]?.level;
  return known.toSorted((a, b) => Math.abs(a.height - target) - Math.abs(b.height - target) || a.height - b.height)[0]?.level;
}
