// @ts-check

import { mountPlaylistDuration } from './shared/playlist-duration';

/**
 * @param {import('../plugin-engine').PluginSettings} values
 * @returns {import('./shared/playlist-duration').PlaylistDurationSettings}
 */
function durationSettings(values) {
  return { page: values.page !== false, panel: values.panel !== false, speed: values.speed !== false };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'playlist-duration',
  name: 'Playlist Duration',
  description: 'Show how long a playlist is, and how much of it is left while you watch.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    page: { type: 'boolean', label: 'Show the total length on playlist pages', default: true,
      tooltip: 'YouTube loads long playlists 100 videos at a time. Until you scroll further, the total covers the loaded videos and says how many.' },
    panel: { type: 'boolean', label: 'Show the time left beside the playlist on the watch page', default: true },
    speed: { type: 'boolean', label: 'Adjust the time left for playback speed', default: true },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const duration = mountPlaylistDuration(durationSettings(settings));
    onCleanup(duration.dispose);
    return {
      onNavigate: duration.navigate,
      onSettingsChange: (next) => duration.update(durationSettings(next)),
    };
  },
};

export default plugin;
