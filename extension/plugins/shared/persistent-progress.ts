import styles from './persistent-progress.css?inline';

export interface ProgressSettings {
  height: number;
  color: string;
  buffered: boolean;
}

export function readProgressSettings(values: Readonly<Record<string, unknown>>): ProgressSettings {
  const height = Number(values.height);
  const color = String(values.color);
  return {
    height: Number.isFinite(height) ? Math.min(8, Math.max(1, Math.round(height))) : 3,
    color: /^#[\da-f]{6}$/i.test(color) ? color : '#ff0033',
    buffered: values.buffered !== false,
  };
}

/** Fraction of the media that has played, or undefined when there is no fixed length (live streams). */
export function playedFraction(time: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return undefined;
  return Math.min(1, Math.max(0, time / duration));
}

/** End of the buffered range that contains the playhead, as a fraction of the duration. */
export function bufferedFraction(ranges: { length: number; start(i: number): number; end(i: number): number },
  time: number, duration: number) {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= time + 0.5 && time <= ranges.end(i)) return Math.min(1, ranges.end(i) / duration);
  }
  return 0;
}

/** The bar is useful only while YouTube has hidden its own controls, and never over an ad. */
function controlsHidden(player: HTMLElement) {
  return player.matches('.ytp-autohide') && !player.matches('.ad-showing, .ad-interrupting');
}

export function mountPersistentProgress(initial: ProgressSettings) {
  let settings = initial;
  let player: HTMLElement | undefined;
  let video: HTMLVideoElement | undefined;
  let frame = 0;

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const bar = document.createElement('div');
  bar.className = 'yr-pp-bar';
  bar.setAttribute('aria-hidden', 'true');
  const loaded = document.createElement('div');
  loaded.className = 'yr-pp-loaded';
  const played = document.createElement('div');
  played.className = 'yr-pp-played';
  bar.append(loaded, played);

  function applyStyle() {
    bar.style.setProperty('--yr-pp-height', `${settings.height}px`);
    bar.style.setProperty('--yr-pp-color', settings.color);
    loaded.hidden = !settings.buffered;
  }
  applyStyle();

  function draw() {
    if (!player || !video) return false;
    const fraction = playedFraction(video.currentTime, video.duration);
    const visible = fraction !== undefined && controlsHidden(player);
    bar.hidden = !visible;
    if (!visible) return false;
    played.style.transform = `scaleX(${fraction})`;
    if (settings.buffered) loaded.style.transform = `scaleX(${bufferedFraction(video.buffered, video.currentTime, video.duration)})`;
    return true;
  }

  // Animate only while the bar is showing and the video moves; otherwise redraw on media events.
  function loop() {
    frame = 0;
    if (draw() && video && !video.paused) frame = requestAnimationFrame(loop);
  }

  function refresh() {
    if (!frame) frame = requestAnimationFrame(loop);
  }

  let media: AbortController | undefined;

  function detach() {
    cancelAnimationFrame(frame);
    frame = 0;
    media?.abort();
    media = undefined;
    player = undefined;
    video = undefined;
    bar.remove();
  }

  return {
    /** Called on every player class change, so showing and hiding the controls re-evaluates the bar. */
    attach(nextPlayer: HTMLElement, nextVideo: HTMLVideoElement) {
      if (player !== nextPlayer || video !== nextVideo) {
        detach();
        player = nextPlayer;
        video = nextVideo;
        media = new AbortController();
        for (const type of ['play', 'pause', 'seeked', 'timeupdate', 'progress', 'durationchange', 'emptied']) {
          nextVideo.addEventListener(type, refresh, { signal: media.signal });
        }
      }
      if (bar.parentElement !== nextPlayer) nextPlayer.append(bar);
      refresh();
    },
    detach,
    update(next: ProgressSettings) {
      settings = next;
      applyStyle();
      refresh();
    },
    dispose() {
      detach();
      style.remove();
    },
  };
}
