import type { PluginContext } from '@/plugin-engine';
import styles from './video-filters.css?inline';

export type Rotation = 0 | 90 | 180 | 270;

export interface FilterSettings {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  rotate: Rotation;
  mirror: boolean;
  cinema: boolean;
  dim: number;
  fadeWhenPaused: boolean;
}

interface Size {
  width: number;
  height: number;
}

const videoAttribute = 'data-yr-vf';

function number(value: unknown, fallback: number, min: number, max: number) {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export function readFilterSettings(values: Readonly<Record<string, unknown>>): FilterSettings {
  const rotate = Number(values.rotate);
  return {
    brightness: number(values.brightness, 100, 0, 200),
    contrast: number(values.contrast, 100, 0, 200),
    saturation: number(values.saturation, 100, 0, 200),
    hue: number(values.hue, 0, -180, 180),
    rotate: rotate === 90 || rotate === 180 || rotate === 270 ? rotate : 0,
    mirror: values.mirror === true,
    cinema: values.cinema === true,
    dim: number(values.dim, 70, 0, 100),
    fadeWhenPaused: values.fadeWhenPaused === true,
  };
}

/** Returns an empty string when every filter is neutral. */
export function buildFilter(s: Pick<FilterSettings, 'brightness' | 'contrast' | 'saturation' | 'hue'>) {
  const parts: string[] = [];
  if (s.brightness !== 100) parts.push(`brightness(${s.brightness / 100})`);
  if (s.contrast !== 100) parts.push(`contrast(${s.contrast / 100})`);
  if (s.saturation !== 100) parts.push(`saturate(${s.saturation / 100})`);
  if (s.hue !== 0) parts.push(`hue-rotate(${s.hue}deg)`);
  return parts.join(' ');
}

/** Scale that keeps a quarter-turned video inside its player. Other angles keep their size. */
export function rotationScale(rotate: Rotation, video: Size, container: Size) {
  if ((rotate !== 90 && rotate !== 270) || video.width <= 0 || video.height <= 0
    || container.width <= 0 || container.height <= 0) return 1;
  const scale = Math.min(container.width / video.height, container.height / video.width);
  return Math.round(scale * 10000) / 10000;
}

/** The mirror is listed first so it flips the screen horizontally whatever the rotation. */
export function buildTransform(s: Pick<FilterSettings, 'rotate' | 'mirror'>, scale: number) {
  const parts: string[] = [];
  if (s.mirror) parts.push('scaleX(-1)');
  if (s.rotate) parts.push(`rotate(${s.rotate}deg)`);
  if ((s.rotate === 90 || s.rotate === 270) && scale !== 1) parts.push(`scale(${scale})`);
  return parts.join(' ');
}

export function buildVideoRule(filter: string, transform: string) {
  const declarations = [filter && `filter: ${filter} !important;`, transform && `transform: ${transform} !important;`]
    .filter(Boolean).join(' ');
  return declarations ? `video[${videoAttribute}] { ${declarations} }` : '';
}

export function cinemaActive(state: {
  enabled: boolean; playing: boolean; fadeWhenPaused: boolean; fullscreen: boolean; onScreen: boolean; floating: boolean;
}) {
  return state.enabled && state.onScreen && !state.fullscreen && !state.floating && (state.playing || !state.fadeWhenPaused);
}

export function mountVideoFilters(onCleanup: PluginContext['onCleanup'], initial: Readonly<Record<string, unknown>>) {
  let settings = readFilterSettings(initial);
  const style = document.createElement('style');
  (document.head ?? document.documentElement).append(style);

  let player: HTMLElement | null = null;
  let video: HTMLVideoElement | null = null;
  let overlay: HTMLDivElement | null = null;
  let attachment: AbortController | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let frame = 0;

  const page = new AbortController();

  function scheduleRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function updateCinema() {
    if (!settings.cinema || !player || !video) {
      overlay?.remove();
      overlay = null;
      return;
    }
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'yr-vf-cinema';
      overlay.setAttribute('aria-hidden', 'true');
    }
    if (!overlay.isConnected) (document.body ?? document.documentElement).append(overlay);
    const rect = player.getBoundingClientRect();
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.style.setProperty('--yr-vf-dim', String(settings.dim / 100));
    const onScreen = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight
      && rect.right > 0 && rect.left < innerWidth;
    overlay.toggleAttribute('data-yr-active', cinemaActive({
      enabled: true, onScreen, fadeWhenPaused: settings.fadeWhenPaused,
      playing: !video.paused && !video.ended,
      fullscreen: Boolean(document.fullscreenElement) || player.classList.contains('ytp-fullscreen'),
      floating: Boolean(player.closest('[data-yr-mp-floating]')),
    }));
  }

  function render() {
    frame = 0;
    const scale = video && player
      ? rotationScale(settings.rotate, { width: video.offsetWidth, height: video.offsetHeight },
        { width: player.clientWidth, height: player.clientHeight })
      : 1;
    style.textContent = styles + (video ? buildVideoRule(buildFilter(settings), buildTransform(settings, scale)) : '');
    updateCinema();
  }

  function detach() {
    attachment?.abort();
    attachment = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    video?.removeAttribute(videoAttribute);
    video = null;
    player = null;
    overlay?.remove();
    overlay = null;
    render();
  }

  function attach(nextPlayer: HTMLElement, nextVideo: HTMLVideoElement) {
    if (video === nextVideo && player === nextPlayer) {
      scheduleRender();
      return;
    }
    detach();
    player = nextPlayer;
    video = nextVideo;
    video.setAttribute(videoAttribute, '');
    attachment = new AbortController();
    for (const event of ['play', 'pause', 'ended', 'emptied']) {
      video.addEventListener(event, scheduleRender, { signal: attachment.signal });
    }
    resizeObserver = new ResizeObserver(scheduleRender);
    resizeObserver.observe(video);
    resizeObserver.observe(player);
    render();
  }

  window.addEventListener('scroll', scheduleRender, { capture: true, passive: true, signal: page.signal });
  window.addEventListener('resize', scheduleRender, { signal: page.signal });
  document.addEventListener('fullscreenchange', scheduleRender, { signal: page.signal });

  onCleanup(() => {
    page.abort();
    cancelAnimationFrame(frame);
    detach();
    style.remove();
  });

  return {
    attach,
    update(values: Readonly<Record<string, unknown>>) {
      settings = readFilterSettings(values);
      render();
    },
    navigate(url: URL) {
      if (url.pathname !== '/watch' && !url.pathname.startsWith('/embed/')) detach();
    },
  };
}
