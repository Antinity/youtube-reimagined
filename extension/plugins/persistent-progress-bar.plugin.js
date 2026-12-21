// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountPersistentProgress, readProgressSettings } from './shared/persistent-progress';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'persistent-progress-bar',
  name: 'Persistent Progress Bar',
  description: 'Keep a thin progress bar along the bottom of the player while YouTube hides its controls.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    height: { type: 'range', label: 'Height (px)', default: 3, min: 1, max: 8, integer: true },
    color: { type: 'color', label: 'Played color', default: '#ff0033' },
    buffered: { type: 'boolean', label: 'Show the buffered part', default: true },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const progress = mountPersistentProgress(readProgressSettings(settings));
    onCleanup(progress.dispose);

    const refresh = watchVideoPlayer(onCleanup, ({ player, video }) => {
      // Shorts have their own bar (see Shorts Controls) and never auto-hide the player controls.
      if (location.pathname.startsWith('/shorts/')) progress.detach();
      else progress.attach(player, video);
      return true;
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        progress.update(readProgressSettings(next));
        refresh();
      },
    };
  },
};

export default plugin;
