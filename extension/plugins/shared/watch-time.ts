import { browser } from 'wxt/browser';
import styles from './watch-time.css?inline';

export interface WatchTimeSettings {
  badge: boolean;
  limit: number;
  breakEvery: number;
}

// Kept outside the `plugin:` prefix so resetting preferences keeps the history. Each tab writes its own key
// (`watch-time:<day>:<tab>`), so tabs never overwrite each other's counts.
export const storagePrefix = 'watch-time:';
const keepDays = 14;
const flushSeconds = 15;
const snoozeSeconds = 15 * 60;

/** The local calendar day, such as "2026-12-05". */
export function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseKey(key: string) {
  const match = /^watch-time:(\d{4}-\d{2}-\d{2}):([\w-]+)$/.exec(key);
  return match ? { day: match[1]!, tab: match[2]! } : undefined;
}

/** Days older than the history window, given today's day key. */
export function isExpired(day: string, today: string) {
  const age = (Date.parse(today) - Date.parse(day)) / 86_400_000;
  return !(age >= 0 && age < keepDays);
}

/** "2h 05m" or "12m". */
export function formatWatched(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

export function readWatchSettings(values: Readonly<Record<string, unknown>>): WatchTimeSettings {
  const minutes = (value: unknown, max: number) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
  };
  return { badge: values.badge !== false, limit: minutes(values.limit, 1440), breakEvery: minutes(values.breakEvery, 600) };
}

/** A per-tab ID that survives reloads of the same tab, so one tab does not leave a key per page load. */
function tabId() {
  const key = 'yr-watch-time-tab';
  try {
    const saved = sessionStorage.getItem(key);
    if (saved && /^[\w-]+$/.test(saved)) return saved;
    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

function playingVideo() {
  const video = document.querySelector<HTMLVideoElement>('#movie_player video, #shorts-player video');
  return video && !video.paused && !video.ended && video.readyState > 2 ? video : undefined;
}

export function mountWatchTime(initial: WatchTimeSettings) {
  let settings = initial;
  let disposed = false;
  const tab = tabId();
  let today = dayKey(new Date());
  // Seconds saved today, per tab key, and seconds this tab has counted since its last save.
  const saved = new Map<string, number>();
  let unsaved = 0;
  let mine = 0;
  let sinceBreak = 0;
  let nextLimitAt = 0;
  // Until today's saved counts are read, a save could overwrite this tab's count from before a reload.
  let loaded = false;
  const live = () => !disposed && Boolean(browser.runtime?.id);

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const badge = document.createElement('div');
  badge.className = 'yr-wt-badge';
  badge.title = 'Time spent watching YouTube today';
  badge.setAttribute('role', 'status');

  const notice = document.createElement('div');
  notice.className = 'yr-wt-notice';
  notice.setAttribute('role', 'alertdialog');
  const message = document.createElement('p');
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.textContent = 'Keep watching';
  notice.append(message, resume);
  for (const type of ['click', 'dblclick', 'keydown', 'keyup', 'contextmenu']) notice.addEventListener(type, (event) => event.stopPropagation());
  resume.addEventListener('click', () => {
    notice.remove();
    document.querySelector<HTMLVideoElement>('#movie_player video, #shorts-player video')?.play().catch(() => undefined);
  });

  const myKey = () => `${storagePrefix}${today}:${tab}`;

  function total() {
    let sum = unsaved;
    for (const seconds of saved.values()) sum += seconds;
    return sum;
  }

  function render() {
    const host = document.querySelector('ytd-masthead #end');
    if (!settings.badge || !host) {
      badge.remove();
      return;
    }
    const text = formatWatched(total());
    if (badge.textContent !== text) badge.textContent = text;
    if (host.firstElementChild !== badge) host.prepend(badge);
  }

  function interrupt(text: string) {
    const video = playingVideo();
    const player = video?.closest<HTMLElement>('.html5-video-player');
    if (!video || !player) return;
    video.pause();
    message.textContent = text;
    player.append(notice);
    resume.focus({ preventScroll: true });
  }

  async function flush() {
    if (!unsaved || !loaded || !live()) return;
    mine += unsaved;
    saved.set(myKey(), mine);
    unsaved = 0;
    try {
      await browser.storage.local.set({ [myKey()]: mine });
    } catch {
      // The extension was reloaded; this tab stops counting.
    }
  }

  function rollOver() {
    const now = dayKey(new Date());
    if (now === today) return;
    void flush();
    today = now;
    saved.clear();
    mine = 0;
    nextLimitAt = 0;
  }

  // Time is counted between marks while a video plays. Play and pause events set marks, so throttled timers in
  // background tabs lose nothing; a gap longer than a minute (the computer slept) counts as a minute at most.
  let mark = performance.now();
  let counting = false;

  function settle(playing: boolean) {
    const now = performance.now();
    const elapsed = Math.min(65, (now - mark) / 1000);
    mark = now;
    if (counting && !notice.isConnected) {
      unsaved += elapsed;
      sinceBreak += elapsed;
    }
    counting = playing;
  }

  function tick() {
    rollOver();
    const video = playingVideo();
    settle(Boolean(video));
    if (video && !notice.isConnected) {
      if (unsaved >= flushSeconds) void flush();
      const watched = total();
      if (settings.limit && watched >= Math.max(settings.limit * 60, nextLimitAt)) {
        nextLimitAt = watched + snoozeSeconds;
        interrupt(`You’ve watched ${formatWatched(watched)} today, past your daily limit of ${formatWatched(settings.limit * 60)}.`);
      } else if (settings.breakEvery && sinceBreak >= settings.breakEvery * 60) {
        sinceBreak = 0;
        interrupt(`Time for a break? You’ve been watching for ${formatWatched(settings.breakEvery * 60)}.`);
      }
    }
    render();
  }

  function load(all: Record<string, unknown>) {
    const expired: string[] = [];
    for (const [key, value] of Object.entries(all)) {
      const parsed = parseKey(key);
      if (!parsed) continue;
      if (isExpired(parsed.day, today)) expired.push(key);
      else if (parsed.day === today && typeof value === 'number' && value >= 0) saved.set(key, value);
    }
    mine = Math.max(mine, saved.get(myKey()) ?? 0);
    loaded = true;
    if (expired.length && live()) browser.storage.local.remove(expired).catch(() => undefined);
    render();
  }

  browser.storage.local.get(null).then((all) => {
    if (!disposed) load(all);
  }).catch(() => undefined);

  const onStorage: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
    for (const [key, change] of Object.entries(changes)) {
      const parsed = parseKey(key);
      if (!parsed || parsed.day !== today || key === myKey()) continue;
      if (typeof change.newValue === 'number') saved.set(key, change.newValue);
      else saved.delete(key);
    }
    render();
  };
  const storageChanges = browser.storage.local.onChanged;
  storageChanges.addListener(onStorage);

  const timer = window.setInterval(tick, 1000);
  const listeners = new AbortController();
  for (const type of ['playing', 'pause', 'ended', 'waiting', 'emptied']) {
    document.addEventListener(type, (event) => {
      if (event.target instanceof HTMLVideoElement && event.target.closest('#movie_player, #shorts-player')) settle(Boolean(playingVideo()));
    }, { capture: true, signal: listeners.signal });
  }
  const save = () => {
    settle(Boolean(playingVideo()));
    void flush();
  };
  window.addEventListener('pagehide', save, { signal: listeners.signal });
  document.addEventListener('visibilitychange', save, { signal: listeners.signal });
  render();

  return {
    navigate: render,
    update(next: WatchTimeSettings) {
      settings = next;
      if (!settings.limit) nextLimitAt = 0;
      if (!settings.breakEvery) sinceBreak = 0;
      render();
    },
    dispose() {
      settle(false);
      void flush();
      disposed = true;
      window.clearInterval(timer);
      listeners.abort();
      storageChanges.removeListener(onStorage);
      badge.remove();
      notice.remove();
      style.remove();
    },
  };
}
