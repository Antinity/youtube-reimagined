// @ts-check

import { mountWatchTime, readWatchSettings } from './shared/watch-time';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'watch-time',
  name: 'Watch Time',
  description: 'See how long you have watched YouTube today, and optionally set a daily limit or break reminders.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    badge: { type: 'boolean', label: 'Show today’s watch time in the top bar', default: true,
      tooltip: 'Counts time a video or Short is playing in any YouTube tab, including ads. Kept on this device for 14 days.' },
    limit: { type: 'number', label: 'Daily limit (minutes)', default: 0, min: 0, max: 1440, integer: true,
      tooltip: 'Pauses the video once today’s total passes this, and again every 15 minutes after you keep watching. 0 turns it off.' },
    breakEvery: { type: 'number', label: 'Break reminder every (minutes)', default: 0, min: 0, max: 600, integer: true,
      tooltip: 'Pauses the video after this much watching in a tab, so you can take a break. 0 turns it off.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const watchTime = mountWatchTime(readWatchSettings(settings));
    onCleanup(watchTime.dispose);
    return {
      onNavigate: watchTime.navigate,
      onSettingsChange: (next) => watchTime.update(readWatchSettings(next)),
    };
  },
};

export default plugin;
