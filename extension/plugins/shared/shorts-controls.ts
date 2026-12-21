import styles from './shorts-controls.css?inline';

export type EndAction = 'loop' | 'pause' | 'next';

export interface ShortsSettings {
  bar: boolean;
  color: string;
  onEnd: EndAction;
}

const nearEnd = 0.2;
const nextSelector = '#navigation-button-down button, #navigation-button-down, button[aria-label="Next video"], button[aria-label="Next"]';

/** Decides what to do on a frame: re-arm the end guard, stop the loop, or leave the video alone. */
export function endStep(state: { time: number; duration: number; armed: boolean; action: EndAction }): 'trigger' | 'arm' | 'none' {
  const { time, duration, armed, action } = state;
  if (!(duration > 1) || !Number.isFinite(duration)) return 'none';
  if (time < duration - 1) return armed ? 'none' : 'arm';
  return armed && action !== 'loop' && time >= duration - nearEnd ? 'trigger' : 'none';
}

function advance() {
  const button = document.querySelector<HTMLElement>(nextSelector);
  if (button) {
    button.click();
    return;
  }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, bubbles: true }));
}

export function mountShortsControls(initial: ShortsSettings) {
  let settings = initial;
  let player: HTMLElement | undefined;
  let video: HTMLVideoElement | undefined;
  let armed = true;
  let frame = 0;
  let restoreLoop: boolean | undefined;
  let controller: AbortController | undefined;

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const bar = document.createElement('div');
  bar.className = 'yr-sc-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-label', 'Seek');
  const track = document.createElement('div');
  track.className = 'yr-sc-track';
  const fill = document.createElement('div');
  fill.className = 'yr-sc-fill';
  track.append(fill);
  bar.append(track);
  bar.style.setProperty('--yr-sc-color', settings.color);

  function mountBar() {
    const host = document.fullscreenElement ?? document.body ?? document.documentElement;
    if (bar.parentNode !== host) host.append(bar);
  }

  function seekTo(event: PointerEvent) {
    if (!video || !(video.duration > 0)) return;
    const rect = bar.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
    video.currentTime = fraction * video.duration;
    armed = fraction < 1 - 1 / video.duration;
  }

  const swallow = (event: Event) => event.stopPropagation();
  bar.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    bar.setPointerCapture(event.pointerId);
    bar.toggleAttribute('data-yr-sc-dragging', true);
    seekTo(event);
  });
  bar.addEventListener('pointermove', (event) => {
    if (bar.hasPointerCapture(event.pointerId)) seekTo(event);
  });
  const release = (event: PointerEvent) => {
    if (bar.hasPointerCapture(event.pointerId)) bar.releasePointerCapture(event.pointerId);
    bar.removeAttribute('data-yr-sc-dragging');
  };
  bar.addEventListener('pointerup', release);
  bar.addEventListener('pointercancel', release);
  for (const type of ['click', 'dblclick', 'wheel', 'touchstart']) bar.addEventListener(type, swallow, { passive: true });

  function layout() {
    if (!player || !video || !settings.bar) {
      bar.hidden = true;
      return;
    }
    const rect = (video.getBoundingClientRect().width ? video : player).getBoundingClientRect();
    const visible = rect.width > 0 && rect.bottom > 0 && rect.top < innerHeight;
    bar.hidden = !visible;
    if (!visible) return;
    mountBar();
    bar.style.insetInlineStart = `${rect.left}px`;
    bar.style.insetBlockStart = `${rect.bottom - 16}px`;
    bar.style.inlineSize = `${rect.width}px`;
    const fraction = video.duration > 0 ? Math.min(1, video.currentTime / video.duration) : 0;
    fill.style.inlineSize = `${fraction * 100}%`;
    bar.setAttribute('aria-valuenow', String(Math.round(fraction * 100)));
  }

  function tick() {
    if (!video) return;
    layout();
    if (settings.onEnd === 'loop') {
      if (restoreLoop !== undefined) {
        video.loop = restoreLoop;
        restoreLoop = undefined;
      }
      armed = true;
      return;
    }
    // YouTube loops Shorts with the native loop flag, so clear it while the plugin handles the end.
    if (video.loop) {
      restoreLoop ??= true;
      video.loop = false;
    }
    const step = endStep({ time: video.currentTime, duration: video.duration, armed, action: settings.onEnd });
    if (step === 'arm') armed = true;
    if (step !== 'trigger') return;
    armed = false;
    if (settings.onEnd === 'pause') video.pause();
    else advance();
  }

  function loop() {
    frame = requestAnimationFrame(loop);
    tick();
  }

  function detach() {
    cancelAnimationFrame(frame);
    frame = 0;
    controller?.abort();
    controller = undefined;
    if (video && restoreLoop !== undefined) video.loop = restoreLoop;
    restoreLoop = undefined;
    video = undefined;
    player = undefined;
    bar.hidden = true;
    bar.remove();
  }

  return {
    attach(nextPlayer: HTMLElement, nextVideo: HTMLVideoElement) {
      if (video === nextVideo && player === nextPlayer) return;
      detach();
      player = nextPlayer;
      video = nextVideo;
      armed = true;
      controller = new AbortController();
      const options = { signal: controller.signal };
      // Pressing play on a finished Short restarts it instead of stopping again at once.
      nextVideo.addEventListener('play', () => {
        if (settings.onEnd !== 'loop' && nextVideo.duration > 1 && nextVideo.duration - nextVideo.currentTime < 0.5) {
          nextVideo.currentTime = 0;
          armed = true;
        }
      }, options);
      nextVideo.addEventListener('ended', () => {
        if (settings.onEnd === 'next' && armed) {
          armed = false;
          advance();
        }
      }, options);
      nextVideo.addEventListener('timeupdate', tick, options);
      document.addEventListener('fullscreenchange', () => {
        if (bar.isConnected) mountBar();
      }, options);
      frame = requestAnimationFrame(loop);
    },
    detach,
    update(next: ShortsSettings) {
      settings = next;
      bar.style.setProperty('--yr-sc-color', settings.color);
      tick();
      layout();
    },
    dispose() {
      detach();
      style.remove();
    },
  };
}
