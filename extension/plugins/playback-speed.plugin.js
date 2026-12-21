// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountPlaybackSpeed } from './shared/playback-speed';

/** @param {import('../plugin-engine').PluginSettings} values */
function speedSettings(values) {
  return {
    speed: Number(values.speed),
    remember: values.remember === true,
    showPresets: values.showPresets === true,
    presets: String(values.presets),
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'playback-speed',
  name: 'Playback Speed',
  description: 'Start every video at your preferred speed, optionally remember your last choice, and add quick speed buttons to the player.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    speed: { type: 'range', label: 'Default speed', default: 1, min: 0.25, max: 4, step: 0.05,
      tooltip: 'Applied when a video opens. Speed changes you make afterward last for that video.' },
    remember: { type: 'boolean', label: 'Remember the last speed I chose', default: false,
      tooltip: 'New videos start at the speed you last picked in this tab. It is remembered only for this tab and forgotten when you close it, after which the default speed is used.' },
    showPresets: { type: 'boolean', label: 'Show speed buttons in the player', default: false },
    presets: { type: 'string', label: 'Speed buttons', default: '1, 1.25, 1.5, 2',
      tooltip: 'Speeds between 0.25 and 4 separated by commas. Up to 8 buttons are shown.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const speed = mountPlaybackSpeed(speedSettings(settings));
    onCleanup(speed.dispose);

    const refresh = watchVideoPlayer(onCleanup, ({ player, video, id }) => {
      if (location.pathname.startsWith('/shorts/')) {
        speed.detach();
        return true;
      }
      return speed.attach(player, video, id);
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        speed.update(speedSettings(next));
        refresh();
      },
    };
  },
};

export default plugin;
