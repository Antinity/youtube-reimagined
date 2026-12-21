import { shortcutFromEvent } from '@/plugin-engine/shortcut';
import styles from './loop-repeat.css?inline';
import {
  effectiveRange, formatTenths, roundTime, shouldWrap, withPointA, withPointB, type RepeatPoints,
} from './loop-repeat-core';
import {
  createControlButton, createToast, element, installStyles, isAdShowing, isEditable, isolateEvents, observeControls,
  placeInControls,
} from './playback-tools-ui';

export interface LoopRepeatSettings {
  loopAll: boolean;
  showRange: boolean;
  loopShortcut: string;
  pointAShortcut: string;
  pointBShortcut: string;
  clearShortcut: string;
}

interface Attachment {
  player: HTMLElement;
  video: HTMLVideoElement;
  id: string;
  controller: AbortController;
  stopObserving?: () => void;
  originalLoop: boolean;
  touchedLoop: boolean;
}

const repeatIcon = 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z';
const enforceInterval = 100;

export function mountLoopRepeat(initial: LoopRepeatSettings) {
  let settings = initial;
  let attachment: Attachment | undefined;
  let points: RepeatPoints = {};
  let timer = 0;
  let placeFrame = 0;
  let openController: AbortController | undefined;
  const lifetime = new AbortController();
  const removeStyles = installStyles(styles);
  const toast = createToast();

  const loopButton = createControlButton('Loop video', { icon: repeatIcon });
  loopButton.setAttribute('aria-pressed', 'false');
  const rangeButton = createControlButton('Repeat a section (A-B)', { text: 'A-B' });
  rangeButton.setAttribute('aria-haspopup', 'dialog');
  rangeButton.setAttribute('aria-expanded', 'false');
  rangeButton.setAttribute('aria-controls', 'yr-lr-panel');

  const range = element('div', 'yr-lr-range');
  range.hidden = true;

  const panel = element('div', 'yr-lr-panel');
  panel.id = 'yr-lr-panel';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Repeat a section');
  function pointRow(name: string) {
    const row = element('button', 'yr-lr-set');
    row.type = 'button';
    const label = element('span', 'yr-lr-set-label', name);
    const time = element('span', 'yr-lr-time');
    const key = element('kbd', 'yr-lr-key');
    row.append(label, time, key);
    return { row, time, key, label };
  }
  const startRow = pointRow('');
  const endRow = pointRow('');
  const clearButton = element('button', 'yr-lr-clear', 'Clear A-B');
  clearButton.type = 'button';
  const hint = element('p', 'yr-lr-hint', 'Play the video, then set the start (A) and end (B) of the part to repeat.');
  panel.append(element('h2', 'yr-lr-title', 'Repeat a section'), startRow.row, endRow.row, clearButton, hint);

  for (const surface of [panel, loopButton, rangeButton]) isolateEvents(surface);

  function duration() {
    const value = attachment?.video.duration;
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
  }

  function currentRange() {
    const total = duration();
    return total === undefined ? undefined : effectiveRange(points, total);
  }

  function applySettings() {
    const looping = Boolean(attachment?.video.loop);
    const loopKey = settings.loopShortcut;
    loopButton.title = loopKey ? `Loop video (${loopKey})` : 'Loop video';
    loopButton.setAttribute('aria-label', loopButton.title);
    loopButton.toggleAttribute('data-active', looping);
    loopButton.setAttribute('aria-pressed', String(looping));

    for (const [row, name, key] of [
      [startRow, 'Set start (A)', settings.pointAShortcut],
      [endRow, 'Set end (B)', settings.pointBShortcut],
    ] as const) {
      row.label.textContent = name;
      row.key.textContent = key;
      row.key.hidden = !key;
    }
    renderPoints();
  }

  function renderPoints() {
    const now = attachment?.video.currentTime ?? 0;
    for (const [row, point] of [[startRow, points.a], [endRow, points.b]] as const) {
      row.time.textContent = point === undefined ? `Use ${formatTenths(now)}` : formatTenths(point);
      row.row.toggleAttribute('data-set', point !== undefined);
    }
    const active = currentRange();
    clearButton.disabled = points.a === undefined && points.b === undefined;
    rangeButton.toggleAttribute('data-active', Boolean(active) || points.a !== undefined || points.b !== undefined);
    renderRange();
  }

  function renderRange() {
    const total = duration();
    const active = currentRange();
    const bar = attachment?.player.querySelector('.ytp-progress-bar');
    if (!bar || !total || !active || !settings.showRange) {
      range.hidden = true;
      range.remove();
      return;
    }
    if (range.parentElement !== bar) bar.append(range);
    range.hidden = false;
    range.style.insetInlineStart = `${(active.start / total) * 100}%`;
    range.style.inlineSize = `${((active.end - active.start) / total) * 100}%`;
    range.toggleAttribute('data-open-start', points.a === undefined);
    range.toggleAttribute('data-open-end', points.b === undefined);
  }

  function enforce() {
    if (!attachment) return;
    const { video, player } = attachment;
    const active = currentRange();
    if (!active || points.b === undefined || video.paused || video.seeking || isAdShowing(player)) return;
    if (shouldWrap(video.currentTime, active)) video.currentTime = active.start;
  }

  function syncTimer() {
    const needed = Boolean(attachment) && points.b !== undefined && currentRange() !== undefined;
    if (needed && !timer) timer = window.setInterval(enforce, enforceInterval);
    else if (!needed && timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  }

  function changePoints(next: RepeatPoints) {
    points = next;
    syncTimer();
    renderPoints();
  }

  function setLoop(on: boolean) {
    if (!attachment) return;
    attachment.video.loop = on;
    attachment.touchedLoop = true;
    applySettings();
  }

  function toggleLoop() {
    if (!attachment) return;
    const on = !attachment.video.loop;
    setLoop(on);
    toast.show(on ? 'Looping this video' : 'Loop off');
  }

  function usable() {
    if (!attachment) return false;
    if (isAdShowing(attachment.player)) {
      toast.show('Repeat is unavailable during ads');
      return false;
    }
    if (duration() === undefined) {
      toast.show('Repeat is unavailable for live streams');
      return false;
    }
    return true;
  }

  function setA() {
    if (!usable() || !attachment) return;
    const time = roundTime(attachment.video.currentTime);
    changePoints(withPointA(points, time));
    toast.show(`Repeat start set to ${formatTenths(time)}`);
  }

  function setB() {
    if (!usable() || !attachment) return;
    const time = roundTime(attachment.video.currentTime);
    const next = withPointB(points, time);
    if (!next) return toast.show('The end must be after the start');
    changePoints(next);
    toast.show(`Repeat end set to ${formatTenths(time)}`);
  }

  function clear() {
    if (points.a === undefined && points.b === undefined) return;
    changePoints({});
    toast.show('Repeat cleared');
  }

  function place() {
    placeFrame = 0;
    if (!attachment) return;
    const { player } = attachment;
    placeInControls(player, loopButton);
    placeInControls(player, rangeButton);
    if (panel.parentElement !== player) player.append(panel);
    toast.place(player);
    if (range.parentElement !== player.querySelector('.ytp-progress-bar')) renderRange();
  }

  function schedulePlace() {
    if (!placeFrame) placeFrame = requestAnimationFrame(place);
  }

  function openPanel() {
    if (!attachment || !panel.hidden) return;
    panel.hidden = false;
    rangeButton.setAttribute('aria-expanded', 'true');
    renderPoints();
    openController = new AbortController();
    document.addEventListener('pointerdown', (event) => {
      const path = event.composedPath();
      if (!path.includes(panel) && !path.includes(rangeButton)) closePanel();
    }, { capture: true, signal: openController.signal });
  }

  function closePanel(returnFocus = false) {
    if (panel.hidden) return;
    openController?.abort();
    panel.hidden = true;
    rangeButton.setAttribute('aria-expanded', 'false');
    if (returnFocus) rangeButton.focus();
  }

  loopButton.addEventListener('click', toggleLoop);
  rangeButton.addEventListener('click', () => {
    if (panel.hidden) openPanel();
    else closePanel();
  });
  startRow.row.addEventListener('click', setA);
  endRow.row.addEventListener('click', setB);
  clearButton.addEventListener('click', clear);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(true);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (!attachment || event.defaultPrevented || event.isComposing || event.repeat || isEditable(event.composedPath()[0])) return;
    const pressed = shortcutFromEvent(event);
    if (!pressed) return;
    const action = pressed === settings.loopShortcut ? toggleLoop
      : pressed === settings.pointAShortcut ? setA
        : pressed === settings.pointBShortcut ? setB
          : pressed === settings.clearShortcut ? clear : undefined;
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }, { capture: true, signal: lifetime.signal });

  function restoreLoop() {
    if (attachment?.touchedLoop) attachment.video.loop = attachment.originalLoop;
  }

  function detach() {
    closePanel();
    restoreLoop();
    attachment?.controller.abort();
    attachment?.stopObserving?.();
    attachment = undefined;
    window.cancelAnimationFrame(placeFrame);
    placeFrame = 0;
    points = {};
    syncTimer();
    toast.hide();
    for (const node of [loopButton, rangeButton, range, panel, toast.node]) node.remove();
  }

  return {
    /** Returns false when the player controls are not ready yet so the caller can retry. */
    attach(player: HTMLElement, video: HTMLVideoElement, id: string) {
      if (!player.querySelector('.ytp-chrome-bottom') || !player.querySelector('.ytp-right-controls')) return false;
      if (attachment?.player === player && attachment.video === video && attachment.id === id) {
        place();
        return true;
      }

      detach();
      const controller = new AbortController();
      attachment = { player, video, id, controller, originalLoop: video.loop, touchedLoop: false };
      const options = { signal: controller.signal };
      video.addEventListener('timeupdate', () => {
        if (!panel.hidden) renderPoints();
      }, options);
      video.addEventListener('durationchange', renderPoints, options);
      video.addEventListener('loadedmetadata', renderPoints, options);
      // Without B the section runs to the end of the video, so repeat when playback finishes.
      video.addEventListener('ended', () => {
        const active = currentRange();
        if (!active) return;
        video.currentTime = active.start;
        void video.play().catch(() => undefined);
      }, options);
      attachment.stopObserving = observeControls(player, schedulePlace);
      if (settings.loopAll) setLoop(true);
      place();
      applySettings();
      return true;
    },
    detach,
    update(next: LoopRepeatSettings) {
      settings = next;
      applySettings();
    },
    dispose() {
      detach();
      lifetime.abort();
      toast.dispose();
      removeStyles();
    },
  };
}
