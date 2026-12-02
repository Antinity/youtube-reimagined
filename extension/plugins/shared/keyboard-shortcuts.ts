import type { PluginContext } from '@/plugin-engine';
import { shortcutFromEvent } from '@/plugin-engine/shortcut';

export const minSpeed = 0.25;
export const maxSpeed = 4;
export const frameSeconds = 1 / 30;

export const actionIds = ['speedUp', 'speedDown', 'resetSpeed', 'theater', 'captions',
  'frameForward', 'frameBack', 'seekForward', 'seekBack', 'focusPlayer'] as const;
export type ShortcutAction = (typeof actionIds)[number];

/** Keeps a playback rate within YouTube's supported range, rounded to avoid float drift. */
export function clampSpeed(rate: number) {
  if (!Number.isFinite(rate)) return 1;
  return Math.max(minSpeed, Math.min(maxSpeed, Math.round(rate * 1000) / 1000));
}

/** Returns the rate after moving by `step` in the given direction; invalid steps fall back to 0.25. */
export function stepSpeed(rate: number, step: unknown, direction: 1 | -1) {
  const size = Number(step);
  return clampSpeed(rate + direction * (Number.isFinite(size) && size > 0 ? size : 0.25));
}

/** Returns a playback position moved by `seconds`, kept inside the media. */
export function seekTarget(current: number, seconds: number, duration: number) {
  const end = Number.isFinite(duration) ? duration : Infinity;
  return Math.max(0, Math.min(end, current + seconds));
}

/** Maps each stored shortcut to its action; the first action wins when two share a shortcut. */
export function bindingMap(settings: Record<string, unknown>) {
  const map = new Map<string, ShortcutAction>();
  for (const action of actionIds) {
    const shortcut = settings[action];
    if (typeof shortcut === 'string' && shortcut && !map.has(shortcut)) map.set(shortcut, action);
  }
  return map;
}

function isEditable(target: EventTarget | undefined | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

function findPlayer() {
  const players = document.querySelectorAll<HTMLElement>('#movie_player.html5-video-player, #player .html5-video-player');
  return Array.from(players).find((player) => player.getClientRects().length) ?? players[0] ?? null;
}

export function watchPlayerShortcuts(
  settingsRef: { current: Record<string, unknown> },
  onCleanup: PluginContext['onCleanup'],
) {
  const controller = new AbortController();
  const hud = document.createElement('div');
  const label = document.createElement('div');
  const bezel = document.createElement('div');
  hud.className = 'ytp-bezel-text-wrapper';
  hud.style.cssText = 'pointer-events: none; display: block; z-index: 61; animation: none; opacity: 1';
  hud.setAttribute('role', 'status');
  label.className = 'ytp-bezel-text';
  bezel.className = 'yr-shortcut-hud';
  hud.append(label);
  bezel.append(hud);
  let timer = 0;

  function show(player: HTMLElement, text: string) {
    label.textContent = text;
    if (bezel.parentElement !== player) player.append(bezel);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => bezel.remove(), 800);
  }

  function run(action: ShortcutAction, player: HTMLElement, video: HTMLVideoElement) {
    const settings = settingsRef.current;
    switch (action) {
      case 'speedUp':
      case 'speedDown': {
        video.playbackRate = stepSpeed(video.playbackRate, settings.speedStep, action === 'speedUp' ? 1 : -1);
        show(player, `${video.playbackRate}×`);
        return true;
      }
      case 'resetSpeed':
        video.playbackRate = 1;
        show(player, '1×');
        return true;
      case 'theater': {
        const button = player.closest('ytd-watch-flexy')?.querySelector<HTMLElement>('.ytp-size-button')
          ?? player.querySelector<HTMLElement>('.ytp-size-button');
        if (!button) return false;
        button.click();
        return true;
      }
      case 'captions': {
        const button = player.querySelector<HTMLElement>('.ytp-subtitles-button');
        if (!button) return false;
        button.click();
        return true;
      }
      case 'frameForward':
      case 'frameBack': {
        if (!video.paused) return false;
        const direction = action === 'frameForward' ? 1 : -1;
        video.currentTime = seekTarget(video.currentTime, direction * frameSeconds, video.duration);
        return true;
      }
      case 'seekForward':
      case 'seekBack': {
        const amount = Number(settings.seekSeconds);
        const seconds = (Number.isFinite(amount) && amount > 0 ? amount : 10) * (action === 'seekForward' ? 1 : -1);
        video.currentTime = seekTarget(video.currentTime, seconds, video.duration);
        show(player, `${seconds > 0 ? '+' : '−'}${Math.abs(seconds)}s`);
        return true;
      }
      case 'focusPlayer':
        player.focus();
        return document.activeElement === player || player.contains(document.activeElement);
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || isEditable(event.composedPath()[0])) return;
    const shortcut = shortcutFromEvent(event);
    if (!shortcut) return;
    const action = bindingMap(settingsRef.current).get(shortcut);
    if (!action) return;
    const player = findPlayer();
    const video = player?.querySelector('video');
    if (!player || !video || player.closest('ytd-video-preview, #video-preview, ytm-inline-preview-player')) return;
    if (run(action, player, video)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true, signal: controller.signal });

  onCleanup(() => {
    controller.abort();
    window.clearTimeout(timer);
    bezel.remove();
  });
}
