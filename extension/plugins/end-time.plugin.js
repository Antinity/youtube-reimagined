// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountEndTime } from './shared/end-time';

/**
 * @param {import('../plugin-engine').PluginSettings} values
 * @returns {import('./shared/end-time').EndTimeSettings}
 */
function endSettings(values) {
  return { end: values.end !== false, remaining: values.remaining !== false };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'end-time',
  name: 'End Time',
  description: 'Show the clock time a video will finish next to the player’s time, adjusted for playback speed.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    end: { type: 'boolean', label: 'Show when the video ends', default: true,
      tooltip: 'For example “ends 10:42 PM”, using your system’s clock format.' },
    remaining: { type: 'boolean', label: 'Show the real time left when not at 1× speed', default: true,
      tooltip: 'YouTube’s own time left ignores playback speed. This shows how long the rest takes at the current speed.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const endTime = mountEndTime(endSettings(settings));
    onCleanup(endTime.dispose);

    const refresh = watchVideoPlayer(onCleanup, ({ player, video }) => {
      if (location.pathname.startsWith('/shorts/')) {
        endTime.detach();
        return true;
      }
      return endTime.attach(player, video);
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        endTime.update(endSettings(next));
        refresh();
      },
    };
  },
};

export default plugin;
