import { browser } from 'wxt/browser';

export interface TabPlaybackSettings {
  pauseOthers: boolean;
  pauseHidden: boolean;
  resumeVisible: boolean;
}

// Kept outside the `plugin:` prefix: it is a short-lived signal between tabs, not a setting.
export const playingKey = 'tab-playback:playing';

/**
 * Only the main watch player, its miniplayer, and the Shorts player count as "a video you are watching".
 * Feed hover previews and channel trailers use other player IDs, so they never pause another tab.
 */
const mainPlayerIds = new Set(['movie_player', 'shorts-player']);

export function isMainVideo(target: EventTarget | null): target is HTMLVideoElement {
  if (!(target instanceof HTMLVideoElement)) return false;
  const player = target.closest('.html5-video-player');
  return Boolean(player && mainPlayerIds.has(player.id));
}

/** Reads the signal another tab wrote. Returns its tab token, or undefined when the value is not ours. */
export function signalTab(value: unknown) {
  if (!value || typeof value !== 'object') return undefined;
  const { tab } = value as Record<string, unknown>;
  return typeof tab === 'string' && tab ? tab : undefined;
}

function playingVideos() {
  return [...document.querySelectorAll('video')].filter((video) => isMainVideo(video) && !video.paused && !video.ended);
}

export function mountTabPlayback(initial: TabPlaybackSettings) {
  let settings = initial;
  let disposed = false;
  const token = crypto.randomUUID();
  // Videos this plugin paused because the tab was hidden, so only those are resumed.
  const pausedWhileHidden = new Set<HTMLVideoElement>();
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const live = () => !disposed && Boolean(browser.runtime?.id);

  document.addEventListener('playing', (event) => {
    if (!settings.pauseOthers || !isMainVideo(event.target) || document.visibilityState === 'hidden' || !live()) return;
    browser.storage.local.set({ [playingKey]: { tab: token, at: Date.now() } }).catch(() => undefined);
  }, options);

  // A video the user starts again while the tab is visible is theirs to control.
  document.addEventListener('play', (event) => {
    if (document.visibilityState === 'visible' && event.target instanceof HTMLVideoElement) {
      pausedWhileHidden.delete(event.target);
    }
  }, options);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (!settings.pauseHidden) return;
      for (const video of playingVideos()) {
        // A picture-in-picture window stays on screen while the tab is in the background.
        if (document.pictureInPictureElement === video) continue;
        video.pause();
        pausedWhileHidden.add(video);
      }
      return;
    }
    const resume = settings.pauseHidden && settings.resumeVisible;
    for (const video of pausedWhileHidden) {
      if (resume && video.isConnected && video.paused && !video.ended) video.play().catch(() => undefined);
    }
    pausedWhileHidden.clear();
  }, options);

  const onStorage: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
    const change = changes[playingKey];
    if (!change || !settings.pauseOthers) return;
    const tab = signalTab(change.newValue);
    if (!tab || tab === token) return;
    for (const video of playingVideos()) video.pause();
  };
  const storageChanges = browser.storage.local.onChanged;
  storageChanges.addListener(onStorage);

  return {
    update(next: TabPlaybackSettings) {
      settings = next;
      if (!settings.pauseHidden) pausedWhileHidden.clear();
    },
    dispose() {
      disposed = true;
      listeners.abort();
      pausedWhileHidden.clear();
      storageChanges.removeListener(onStorage);
    },
  };
}
