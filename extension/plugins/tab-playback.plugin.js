// @ts-check

import { mountTabPlayback } from './shared/tab-playback';

/**
 * @param {import('../plugin-engine').PluginSettings} values
 * @returns {import('./shared/tab-playback').TabPlaybackSettings}
 */
function tabSettings(values) {
  return {
    pauseOthers: values.pauseOthers === true,
    pauseHidden: values.pauseHidden === true,
    resumeVisible: values.resumeVisible === true,
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'tab-playback',
  name: 'Tab Playback',
  description: 'Play one YouTube video at a time across tabs, and optionally pause videos while their tab is in the background.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    pauseOthers: { type: 'boolean', label: 'Pause other YouTube tabs when a video starts', default: true,
      tooltip: 'Starting a video, Short, or miniplayer pauses the ones playing in your other YouTube tabs. Feed previews and channel trailers are ignored.' },
    pauseHidden: { type: 'boolean', label: 'Pause when I switch away from the tab', default: false,
      tooltip: 'Pauses when the tab is hidden or the window is minimized. Videos in a picture-in-picture window keep playing. Firefox’s own picture-in-picture window cannot be detected, so turn this off if you use it.' },
    resumeVisible: { type: 'boolean', label: 'Resume when I come back', default: true,
      tooltip: 'Only resumes videos this plugin paused when you switched away.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const playback = mountTabPlayback(tabSettings(settings));
    onCleanup(playback.dispose);
    return {
      onSettingsChange: (next) => playback.update(tabSettings(next)),
    };
  },
};

export default plugin;
