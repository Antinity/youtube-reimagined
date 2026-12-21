// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountVolumeBooster } from './shared/volume-booster';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'volume-booster',
  name: 'Volume Booster',
  description: 'Boost quiet videos beyond 100% volume and optionally even out loud peaks.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    boost: {
      type: 'range', label: 'Boost (%)', default: 100, min: 100, max: 400,
      tooltip: 'At 100% the audio is left untouched. Very high boosts can distort quiet recordings.',
    },
    normalize: {
      type: 'boolean', label: 'Normalize loudness', default: false,
      tooltip: 'Compress loud peaks so volume stays more even and boosted audio clips less.',
    },
  },
  activate({ settings, onCleanup }) {
    const booster = mountVolumeBooster(onCleanup, settings);
    const refresh = watchVideoPlayer(onCleanup, ({ video }) => {
      booster.attach(video);
      return true;
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        booster.update(next);
        refresh();
      },
    };
  },
};

export default plugin;
