import styles from './playback-speed.css?inline';
import { clampSpeed, formatSpeed, parseSpeeds, sameSpeed } from './playback-speed-core';
import { element, installStyles, observeControls, placeInControls } from './playback-tools-ui';

export interface PlaybackSpeedSettings {
  speed: number;
  remember: boolean;
  showPresets: boolean;
  presets: string;
}

interface Attachment {
  player: HTMLElement;
  video: HTMLVideoElement;
  controller: AbortController;
  stopObserving?: () => void;
}

const storageKey = 'yr-playback-speed-last';
// The last speed chosen in this tab. sessionStorage keeps it across full page loads of the same tab.
let remembered: number | undefined;
const settleWindow = 2000;
const userWindow = 1000;
const maxReasserts = 5;

function readRemembered() {
  if (remembered !== undefined) return remembered;
  try {
    const stored = Number(sessionStorage.getItem(storageKey));
    if (stored > 0) remembered = clampSpeed(stored);
  } catch { /* Storage can be unavailable. */ }
  return remembered;
}

function writeRemembered(speed: number) {
  remembered = speed;
  try {
    sessionStorage.setItem(storageKey, String(speed));
  } catch { /* Storage can be unavailable. */ }
}

export function mountPlaybackSpeed(initial: PlaybackSpeedSettings) {
  let settings = initial;
  let attachment: Attachment | undefined;
  let applied: { video: HTMLVideoElement; id: string; target: number; original: number } | undefined;
  let expected: number | undefined;
  let settleUntil = 0;
  let reasserts = 0;
  let lastInput = -Infinity;
  const lifetime = new AbortController();
  const removeStyles = installStyles(styles);
  const presets = element('div', 'yr-ps-presets');
  presets.setAttribute('role', 'group');
  presets.setAttribute('aria-label', 'Playback speed presets');

  // Tell our own changes, YouTube's resets, and the user's choices apart by looking for recent input.
  const markInput = () => { lastInput = performance.now(); };
  for (const type of ['keydown', 'pointerdown', 'wheel']) {
    document.addEventListener(type, markInput, { capture: true, passive: true, signal: lifetime.signal });
  }
  for (const type of ['click', 'dblclick', 'contextmenu', 'keyup', 'keypress']) {
    presets.addEventListener(type, (event) => event.stopPropagation());
  }

  function target() {
    const last = settings.remember ? readRemembered() : undefined;
    return last ?? clampSpeed(Number(settings.speed));
  }

  function setRate(video: HTMLVideoElement, rate: number) {
    expected = rate;
    settleUntil = performance.now() + settleWindow;
    video.playbackRate = rate;
  }

  function renderPresets() {
    const rate = attachment?.video.playbackRate ?? 1;
    presets.replaceChildren(...parseSpeeds(settings.presets).map((speed) => {
      const node = element('button', 'yr-ps-preset', formatSpeed(speed));
      node.type = 'button';
      node.dataset.speed = String(speed);
      node.title = `Play at ${formatSpeed(speed)}`;
      node.setAttribute('aria-pressed', String(sameSpeed(speed, rate)));
      node.addEventListener('click', () => {
        if (!attachment) return;
        markInput();
        attachment.video.playbackRate = speed;
      });
      return node;
    }));
  }

  function refreshPressed() {
    const rate = attachment?.video.playbackRate ?? 1;
    for (const node of presets.children) {
      if (node instanceof HTMLElement) node.setAttribute('aria-pressed', String(sameSpeed(Number(node.dataset.speed), rate)));
    }
  }

  function place() {
    if (!attachment) return;
    if (!settings.showPresets || !presets.hasChildNodes()) presets.remove();
    else placeInControls(attachment.player, presets);
  }

  function onRateChange(video: HTMLVideoElement) {
    const rate = video.playbackRate;
    const now = performance.now();
    if (expected !== undefined && sameSpeed(rate, expected)) {
      expected = undefined;
    } else {
      expected = undefined;
      if (now - lastInput < userWindow) {
        if (settings.remember) writeRemembered(clampSpeed(rate));
      } else if (now < settleUntil && applied?.video === video && reasserts++ < maxReasserts) {
        // YouTube restored its own speed while the video was starting. Put ours back.
        setRate(video, applied.target);
      }
    }
    refreshPressed();
  }

  function detach() {
    attachment?.controller.abort();
    attachment?.stopObserving?.();
    attachment = undefined;
    presets.remove();
  }

  return {
    /** Returns false when the video or controls are not ready so the caller can retry. */
    attach(player: HTMLElement, video: HTMLVideoElement, id: string) {
      if (video.readyState < HTMLMediaElement.HAVE_METADATA) return false;
      if (settings.showPresets && !player.querySelector('.ytp-right-controls')) return false;

      if (attachment?.player !== player || attachment.video !== video) {
        detach();
        const controller = new AbortController();
        attachment = { player, video, controller };
        video.addEventListener('ratechange', () => onRateChange(video), { signal: controller.signal });
        attachment.stopObserving = observeControls(player, place);
        renderPresets();
      }
      place();

      if (applied?.video !== video || applied.id !== id) {
        const rate = target();
        applied = { video, id, target: rate, original: video.playbackRate };
        reasserts = 0;
        setRate(video, rate);
      }
      return true;
    },
    detach,
    update(next: PlaybackSpeedSettings) {
      const presetsChanged = next.presets !== settings.presets;
      settings = next;
      if (presetsChanged) renderPresets();
      place();
      if (attachment && applied?.video === attachment.video) {
        const rate = target();
        if (!sameSpeed(rate, applied.target)) {
          applied.target = rate;
          reasserts = 0;
          setRate(attachment.video, rate);
        }
      }
    },
    dispose() {
      // Hand the speed back only if nobody changed it since we set it.
      if (applied?.video.isConnected && sameSpeed(applied.video.playbackRate, applied.target)) {
        applied.video.playbackRate = applied.original;
      }
      applied = undefined;
      detach();
      lifetime.abort();
      removeStyles();
    },
  };
}
