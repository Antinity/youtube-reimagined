import styles from './playlist-duration.css?inline';

/** Reads a duration badge such as "6:17" or "1:02:03" into seconds. Live and upcoming badges have no length. */
export function parseDuration(text: string | null | undefined) {
  const match = /(?:^|\s)(\d{1,3}(?::\d{2}){1,2})(?:\s|$)/.exec(text?.trim() ?? '');
  if (!match) return undefined;
  return match[1]!.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/** "4h 05m", "12m 30s", "45s". */
export function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export interface PlaylistTotals {
  total: number;
  counted: number;
}

/** Sums known lengths. Items without one (private, deleted, live) are skipped and not counted. */
export function sumDurations(durations: readonly (number | undefined)[]): PlaylistTotals {
  let total = 0;
  let counted = 0;
  for (const duration of durations) {
    if (duration === undefined) continue;
    total += duration;
    counted++;
  }
  return { total, counted };
}

/** What is left from the current item: the rest of the current video plus every later one. */
export function remainingFrom(durations: readonly (number | undefined)[], current: number, elapsed: number) {
  if (current < 0) return sumDurations(durations);
  const later = sumDurations(durations.slice(current + 1));
  const length = durations[current];
  if (length === undefined) return later;
  return { total: later.total + Math.max(0, length - elapsed), counted: later.counted + 1 };
}

function itemDuration(item: Element) {
  const badges = item.querySelectorAll('badge-shape, ytd-thumbnail-overlay-time-status-renderer #text');
  for (const badge of badges) {
    const seconds = parseDuration(badge.textContent);
    if (seconds !== undefined) return seconds;
  }
  return undefined;
}

export interface PlaylistDurationSettings {
  page: boolean;
  panel: boolean;
  speed: boolean;
}

function label(text: string) {
  const node = document.createElement('span');
  node.className = 'yr-pd-label';
  node.textContent = text;
  return node;
}

export function mountPlaylistDuration(initial: PlaylistDurationSettings) {
  let settings = initial;
  let frame = 0;
  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const pageLabels: HTMLElement[] = [];
  const panelLabel = label('');
  panelLabel.classList.add('yr-pd-panel');

  function speed() {
    const video = document.querySelector<HTMLVideoElement>('#movie_player video');
    const rate = video?.playbackRate ?? 1;
    return settings.speed && Number.isFinite(rate) && rate > 0 ? rate : 1;
  }

  function describe({ total, counted }: PlaylistTotals, items: number, suffix: string, rate = 1) {
    if (!counted) return '';
    const partial = counted < items ? ` (${counted} of ${items} videos)` : '';
    const atSpeed = rate !== 1 ? ` at ${rate}×` : '';
    return `${formatDuration(total / rate)}${suffix}${atSpeed}${partial}`;
  }

  function updatePage() {
    const browse = location.pathname === '/playlist'
      ? document.querySelector('ytd-browse[page-subtype="playlist"]:not([hidden])')
      : null;
    const rows = settings.page && browse
      ? [...browse.querySelectorAll('yt-page-header-renderer yt-content-metadata-view-model')].map((model) => model.lastElementChild)
        .filter((row): row is HTMLElement => row instanceof HTMLElement && !row.classList.contains('yr-pd-label'))
      : [];
    const items = browse ? [...browse.querySelectorAll('ytd-playlist-video-list-renderer ytd-playlist-video-renderer, yt-section-list-renderer yt-lockup-view-model, ytd-item-section-renderer yt-lockup-view-model')] : [];
    const text = rows.length && items.length ? describe(sumDurations(items.map(itemDuration)), items.length, ' total') : '';
    // One label per header row: YouTube keeps a wide and a narrow copy of the header and shows one.
    while (pageLabels.length > (text ? rows.length : 0)) pageLabels.pop()!.remove();
    rows.forEach((row, index) => {
      if (!text) return;
      const node = pageLabels[index] ?? (pageLabels[index] = label(''));
      if (node.textContent !== text) node.textContent = text;
      if (node.previousElementSibling !== row) row.after(node);
    });
  }

  function updatePanel() {
    const panel = location.pathname === '/watch' && settings.panel
      ? document.querySelector('ytd-watch-flexy ytd-playlist-panel-renderer#playlist:not([hidden]), ytd-watch-flexy ytd-playlist-panel-renderer:not([hidden])')
      : null;
    // YouTube keeps a hidden copy of the "3 / 55" position next to the visible one.
    const anchor = panel?.querySelector('.index-message:not([hidden])');
    const items = panel ? [...panel.querySelectorAll('#items ytd-playlist-panel-video-renderer, ytd-playlist-panel-video-renderer')] : [];
    if (!anchor || !items.length) {
      panelLabel.remove();
      return;
    }
    const current = items.findIndex((item) => item.hasAttribute('selected'));
    const video = document.querySelector<HTMLVideoElement>('#movie_player video');
    const remaining = remainingFrom(items.map(itemDuration), current, video?.currentTime ?? 0);
    const text = describe(remaining, current < 0 ? items.length : items.length - current, ' left', speed());
    if (!text) {
      panelLabel.remove();
      return;
    }
    if (panelLabel.textContent !== text) panelLabel.textContent = text;
    if (anchor.nextElementSibling !== panelLabel) anchor.after(panelLabel);
  }

  function update() {
    frame = 0;
    updatePage();
    updatePanel();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  const observer = new MutationObserver((mutations) => {
    // Our own label edits must not schedule another pass.
    if (mutations.some(({ target }) => !(target instanceof Element && target.classList.contains('yr-pd-label')))) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['selected', 'hidden'] });
  // The time left changes as the video plays; once every few seconds is plenty.
  const ticker = window.setInterval(() => {
    if (settings.panel && location.pathname === '/watch' && document.visibilityState === 'visible') schedule();
  }, 5000);
  const listeners = new AbortController();
  document.addEventListener('ratechange', schedule, { capture: true, signal: listeners.signal });
  schedule();

  return {
    navigate: schedule,
    update(next: PlaylistDurationSettings) {
      settings = next;
      schedule();
    },
    dispose() {
      observer.disconnect();
      listeners.abort();
      window.clearInterval(ticker);
      cancelAnimationFrame(frame);
      for (const node of pageLabels) node.remove();
      panelLabel.remove();
      style.remove();
    },
  };
}
