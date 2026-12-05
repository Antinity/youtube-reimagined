import styles from './end-time.css?inline';

export interface EndTimeSettings {
  end: boolean;
  remaining: boolean;
}

/** Seconds of real time left at the given speed, or undefined when the video has no fixed end. */
export function realTimeLeft(currentTime: number, duration: number, rate: number) {
  if (!Number.isFinite(duration) || duration <= 0 || !(rate > 0)) return undefined;
  return Math.max(0, duration - currentTime) / rate;
}

/** "-4:05" or "-1:02:09". */
export function formatLeft(seconds: number) {
  const total = Math.ceil(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `-${h}:${String(m).padStart(2, '0')}:${s}` : `-${m}:${s}`;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export function mountEndTime(initial: EndTimeSettings) {
  let settings = initial;
  let player: HTMLElement | undefined;
  let video: HTMLVideoElement | undefined;
  let media: AbortController | undefined;

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const label = document.createElement('span');
  label.className = 'yr-et-label';

  function render() {
    if (!player || !video) return;
    // Live streams report the length of their rewind window, not an end.
    const left = player.matches('.ad-showing, .ad-interrupting') || player.querySelector('.ytp-time-display.ytp-live')
      ? undefined
      : realTimeLeft(video.currentTime, video.duration, video.playbackRate);
    const parts: string[] = [];
    if (left !== undefined && settings.remaining && video.playbackRate !== 1) parts.push(`${formatLeft(left)} at ${video.playbackRate}×`);
    if (left !== undefined && settings.end) parts.push(`ends ${clock.format(Date.now() + left * 1000)}`);
    const text = parts.join(' · ');
    if (label.textContent !== text) label.textContent = text;
    label.hidden = !text;
    const host = player.querySelector('.ytp-time-display .ytp-time-wrapper') ?? player.querySelector('.ytp-time-display');
    if (host && label.parentElement !== host) host.append(label);
  }

  function detach() {
    media?.abort();
    media = undefined;
    player = undefined;
    video = undefined;
    label.remove();
  }

  return {
    attach(nextPlayer: HTMLElement, nextVideo: HTMLVideoElement) {
      if (player !== nextPlayer || video !== nextVideo) {
        detach();
        player = nextPlayer;
        video = nextVideo;
        media = new AbortController();
        for (const type of ['timeupdate', 'ratechange', 'durationchange', 'seeked', 'pause', 'play']) {
          nextVideo.addEventListener(type, render, { signal: media.signal });
        }
      }
      render();
      return label.isConnected;
    },
    detach,
    update(next: EndTimeSettings) {
      settings = next;
      render();
    },
    dispose() {
      detach();
      style.remove();
    },
  };
}
