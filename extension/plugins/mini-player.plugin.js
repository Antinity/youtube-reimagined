// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountMiniPlayer } from './shared/mini-player';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'mini-player',
  name: 'Floating Mini Player',
  description: 'Keep the video in a small corner window while you scroll down to the comments.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    position: {
      type: 'select', label: 'Position', default: 'bottom-right',
      choices: { 'bottom-right': 'Bottom right', 'bottom-left': 'Bottom left', 'top-right': 'Top right', 'top-left': 'Top left' },
    },
    size: { type: 'range', label: 'Size (px wide)', default: 400, min: 240, max: 640, step: 10 },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;

    const mini = mountMiniPlayer(onCleanup, settings);
    const refresh = watchVideoPlayer(onCleanup, ({ player, mode }) => {
      if (mode === 'video' || mode === 'playlist') mini.attach(player);
      return true;
    });

    return {
      onNavigate(url) {
        mini.navigate(url);
        refresh();
      },
      onSettingsChange(next) {
        mini.update(next);
      },
    };
  },
};

export default plugin;
