// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountLoopRepeat } from './shared/loop-repeat';

/** @param {import('../plugin-engine').PluginSettings} values */
function loopSettings(values) {
  return {
    loopAll: values.loopAll === true,
    showRange: values.showRange === true,
    loopShortcut: String(values.loopShortcut),
    pointAShortcut: String(values.pointAShortcut),
    pointBShortcut: String(values.pointBShortcut),
    clearShortcut: String(values.clearShortcut),
  };
}

const shortcutTip = 'Click the field, then press the keys you want, for example Ctrl+Alt+L. Press Backspace to turn the shortcut off.';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'loop-repeat',
  name: 'Loop & Repeat',
  description: 'Loop a whole video or repeat a section between two points, with the section shown on the progress bar.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    loopAll: { type: 'boolean', label: 'Loop every video by default', default: false,
      tooltip: 'New videos start looped. You can turn the loop off per video with the player button.' },
    showRange: { type: 'boolean', label: 'Show the repeated section on the progress bar', default: true },
    loopShortcut: { type: 'shortcut', label: 'Toggle loop shortcut', default: '', tooltip: shortcutTip },
    pointAShortcut: { type: 'shortcut', label: 'Set start (A) shortcut', default: '', tooltip: shortcutTip },
    pointBShortcut: { type: 'shortcut', label: 'Set end (B) shortcut', default: '', tooltip: shortcutTip },
    clearShortcut: { type: 'shortcut', label: 'Clear A-B shortcut', default: '', tooltip: shortcutTip },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const loop = mountLoopRepeat(loopSettings(settings));
    onCleanup(loop.dispose);

    const refresh = watchVideoPlayer(onCleanup, ({ player, video, id }) => {
      if (location.pathname.startsWith('/shorts/')) {
        loop.detach();
        return true;
      }
      return loop.attach(player, video, id);
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        loop.update(loopSettings(next));
      },
    };
  },
};

export default plugin;
