import type { PluginContext } from '@/plugin-engine';
import styles from './mini-player.css?inline';

export type MiniPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface MiniSettings {
  position: MiniPosition;
  size: number;
}

export interface FloatState {
  onWatch: boolean;
  scrolledPast: boolean;
  dismissed: boolean;
  theater: boolean;
  fullscreen: boolean;
  nativeMiniplayer: boolean;
  pictureInPicture: boolean;
}

const positions: readonly MiniPosition[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const margin = 20;
const mastheadHeight = 56;
const floatAttribute = 'data-yr-mp-floating';
const positionAttribute = 'data-yr-mp-position';

export function readMiniSettings(values: Readonly<Record<string, unknown>>): MiniSettings {
  const size = Number(values.size);
  return {
    position: positions.find((position) => position === values.position) ?? 'bottom-right',
    size: Number.isFinite(size) ? Math.min(640, Math.max(240, size)) : 400,
  };
}

export function clampAspect(aspect: number) {
  return Number.isFinite(aspect) && aspect >= 0.4 && aspect <= 2.4 ? aspect : 16 / 9;
}

export function floatSize(width: number, aspect: number) {
  const safe = clampAspect(aspect);
  return { width: Math.round(width), height: Math.round(width / safe) };
}

export function shouldFloat(s: FloatState) {
  return s.onWatch && s.scrolledPast && !s.dismissed && !s.theater && !s.fullscreen
    && !s.nativeMiniplayer && !s.pictureInPicture;
}

export function mountMiniPlayer(onCleanup: PluginContext['onCleanup'], initial: Readonly<Record<string, unknown>>) {
  let settings = readMiniSettings(initial);
  const style = document.createElement('style');
  (document.head ?? document.documentElement).append(style);

  let ytdPlayer: HTMLElement | null = null;
  let host: HTMLElement | null = null;
  let onWatch = location.pathname === '/watch';
  let videoId = new URL(location.href).searchParams.get('v');
  let scrolledPast = false;
  let dismissed = false;
  let frame = 0;
  let aspect = 16 / 9;

  // Present while floating.
  let button: HTMLButtonElement | null = null;
  let hostResize: ResizeObserver | null = null;
  let savedHeight: { value: string; priority: string } | null = null;
  let lastWidth = 0;

  const page = new AbortController();
  const intersection = new IntersectionObserver((entries) => {
    const entry = entries.at(-1);
    if (!entry) return;
    scrolledPast = !entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? mastheadHeight);
    if (entry.isIntersecting) dismissed = false;
    schedule();
  }, { rootMargin: `-${mastheadHeight}px 0px 0px 0px` });
  const attributes = new MutationObserver(schedule);

  function schedule() {
    if (!frame) frame = requestAnimationFrame(evaluate);
  }

  function renderStyle() {
    const { width, height } = floatSize(settings.size, aspect);
    style.textContent = `${styles}\n:root { --yr-mp-width: ${width}px; --yr-mp-height: ${height}px; --yr-mp-margin: ${margin}px; }`;
  }

  // YouTube lays the video out on window resize, so nudge it after the player's box changes.
  function relayout() {
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  function isFloating() {
    return ytdPlayer?.hasAttribute(floatAttribute) === true;
  }

  function float() {
    if (!ytdPlayer || !host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    aspect = clampAspect(rect.width / rect.height);
    renderStyle();

    // The host keeps its height so the page below does not jump while the player is out of flow.
    savedHeight = { value: host.style.getPropertyValue('height'), priority: host.style.getPropertyPriority('height') };
    host.style.setProperty('height', `${rect.height}px`, 'important');
    lastWidth = rect.width;
    hostResize = new ResizeObserver(() => {
      if (!host) return;
      const width = host.getBoundingClientRect().width;
      if (width <= 0 || Math.abs(width - lastWidth) < 1) return;
      lastWidth = width;
      host.style.setProperty('height', `${width / aspect}px`, 'important');
    });
    hostResize.observe(host);

    button = document.createElement('button');
    button.type = 'button';
    button.className = 'yr-mp-close';
    button.textContent = '×';
    button.title = 'Close mini player';
    button.setAttribute('aria-label', 'Close mini player');
    button.setAttribute(positionAttribute, settings.position);
    button.addEventListener('click', () => {
      dismissed = true;
      evaluate();
    });
    (document.body ?? document.documentElement).append(button);

    ytdPlayer.setAttribute(positionAttribute, settings.position);
    ytdPlayer.setAttribute(floatAttribute, '');
    relayout();
  }

  function unfloat() {
    const wasFloating = isFloating();
    hostResize?.disconnect();
    hostResize = null;
    button?.remove();
    button = null;
    ytdPlayer?.removeAttribute(floatAttribute);
    ytdPlayer?.removeAttribute(positionAttribute);
    if (savedHeight && host) {
      host.style.removeProperty('height');
      if (savedHeight.value) host.style.setProperty('height', savedHeight.value, savedHeight.priority);
    }
    savedHeight = null;
    if (wasFloating) relayout();
  }

  function evaluate() {
    frame = 0;
    // YouTube moves the player between containers (theater, native miniplayer). Start over when it does.
    if (ytdPlayer && ytdPlayer.parentElement !== host) {
      unfloat();
      retarget(ytdPlayer);
    }
    const state: FloatState = {
      onWatch, scrolledPast, dismissed,
      theater: document.querySelector('ytd-watch-flexy')?.hasAttribute('theater') === true,
      fullscreen: Boolean(document.fullscreenElement)
        || document.querySelector('ytd-watch-flexy')?.hasAttribute('fullscreen') === true
        || ytdPlayer?.querySelector('.ytp-fullscreen') != null,
      nativeMiniplayer: document.querySelector('ytd-miniplayer[active], ytd-app[miniplayer-is-active]') != null
        || ytdPlayer?.closest('ytd-miniplayer') != null,
      pictureInPicture: document.pictureInPictureElement != null && ytdPlayer?.contains(document.pictureInPictureElement) === true,
    };
    const want = shouldFloat(state);
    if (want && !isFloating()) float();
    else if (!want && isFloating()) unfloat();
    else if (want && ytdPlayer?.getAttribute(positionAttribute) !== settings.position) {
      ytdPlayer?.setAttribute(positionAttribute, settings.position);
      button?.setAttribute(positionAttribute, settings.position);
    }
  }

  function retarget(next: HTMLElement | null) {
    intersection.disconnect();
    ytdPlayer = next;
    host = next?.parentElement ?? null;
    scrolledPast = false;
    if (host) intersection.observe(host);
  }

  /** Called with YouTube's `#movie_player` whenever the page reports it. */
  function attach(player: HTMLElement) {
    const next = player.closest<HTMLElement>('ytd-player');
    if (next === ytdPlayer && next?.parentElement === host) return;
    unfloat();
    retarget(next);
    schedule();
  }

  attributes.observe(document.documentElement, {
    subtree: true, attributes: true, attributeFilter: ['theater', 'fullscreen', 'miniplayer-is-active', 'active', 'hidden'],
  });
  document.addEventListener('fullscreenchange', schedule, { signal: page.signal });
  document.addEventListener('enterpictureinpicture', schedule, { capture: true, signal: page.signal });
  document.addEventListener('leavepictureinpicture', schedule, { capture: true, signal: page.signal });

  onCleanup(() => {
    page.abort();
    cancelAnimationFrame(frame);
    intersection.disconnect();
    attributes.disconnect();
    unfloat();
    style.remove();
  });

  renderStyle();

  return {
    attach,
    update(values: Readonly<Record<string, unknown>>) {
      settings = readMiniSettings(values);
      renderStyle();
      schedule();
    },
    navigate(url: URL) {
      onWatch = url.pathname === '/watch';
      const nextId = url.searchParams.get('v');
      if (nextId !== videoId) dismissed = false;
      videoId = nextId;
      if (!onWatch) {
        unfloat();
        scrolledPast = false;
      }
      schedule();
    },
  };
}
