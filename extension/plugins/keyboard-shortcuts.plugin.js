// @ts-check

import { watchPlayerShortcuts } from './shared/keyboard-shortcuts';

const tip = 'Click the field, then press the keys you want. Press Backspace to turn the shortcut off.';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'keyboard-shortcuts',
  name: 'Keyboard Shortcuts',
  description: 'Press Ctrl+K to focus YouTube search, plus optional shortcuts for speed, theater mode, captions, frame stepping, and seeking.',
  version: '1.1.0',
  authors: ['Antinity'],
  options: {
    speed: {
      type: 'group',
      label: 'Playback speed',
      options: {
        speedUp: { type: 'shortcut', label: 'Speed up', default: '', tooltip: tip },
        speedDown: { type: 'shortcut', label: 'Slow down', default: '', tooltip: tip },
        resetSpeed: { type: 'shortcut', label: 'Reset speed to 1×', default: '', tooltip: tip },
        speedStep: { type: 'number', label: 'Speed change per press', default: 0.25, min: 0.25, max: 4, step: 0.25,
          tooltip: 'Speed is kept between 0.25× and 4×.' },
      },
    },
    seeking: {
      type: 'group',
      label: 'Seeking',
      options: {
        seekForward: { type: 'shortcut', label: 'Seek forward', default: '', tooltip: tip },
        seekBack: { type: 'shortcut', label: 'Seek back', default: '', tooltip: tip },
        seekSeconds: { type: 'range', label: 'Seek amount (seconds)', default: 10, min: 1, max: 120, step: 1, integer: true },
        frameForward: { type: 'shortcut', label: 'Next frame (while paused)', default: '', tooltip: tip },
        frameBack: { type: 'shortcut', label: 'Previous frame (while paused)', default: '', tooltip: tip },
      },
    },
    player: {
      type: 'group',
      label: 'Player',
      options: {
        theater: { type: 'shortcut', label: 'Toggle theater mode', default: '', tooltip: tip },
        captions: { type: 'shortcut', label: 'Toggle captions', default: '', tooltip: tip },
        focusPlayer: { type: 'shortcut', label: 'Focus the player', default: '', tooltip: tip },
      },
    },
  },
  activate({ settings, onCleanup }) {
    const current = { current: settings };
    watchPlayerShortcuts(current, onCleanup);

    const controller = new AbortController();
    const inputs = 'ytd-masthead :is(input[name="search_query"], input.ytSearchboxComponentInput), #masthead-container input#search, ytm-search-box input, ytm-search-header input';
    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || !event.ctrlKey || event.altKey || event.metaKey
        || event.shiftKey || event.key.toLowerCase() !== 'k') return;

      const search = Array.from(document.querySelectorAll(inputs)).find((input) => input.getClientRects().length);
      if (!(search instanceof HTMLInputElement)) return;
      event.preventDefault();
      event.stopPropagation();
      search.focus();
      search.select();
    }, { capture: true, signal: controller.signal });
    onCleanup(() => controller.abort());
    return { onSettingsChange(next) { current.current = next; } };
  },
};

export default plugin;
