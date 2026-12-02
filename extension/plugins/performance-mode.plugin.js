// @ts-check

import { clearPerformanceFlags, performanceModeKey, serializePerformanceFlags } from './shared/performance-mode';

/** @param {{ fps30?: unknown, h264?: unknown }} settings */
function writeFlags(settings) {
  const flags = { fps30: settings.fps30 === true, h264: settings.h264 === true };
  try {
    if (flags.fps30 || flags.h264) localStorage.setItem(performanceModeKey, serializePerformanceFlags(flags));
    else clearPerformanceFlags();
  } catch {
    // Storage can be unavailable in restricted frames.
  }
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'performance-mode',
  name: 'Performance Mode',
  description: 'Reduce CPU and battery use by limiting the video formats YouTube can choose.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    fps30: {
      type: 'boolean', label: 'Limit to 30 fps', default: true,
      tooltip: 'Hides 48 and 60 fps formats. Changes apply after reloading the YouTube tab.',
    },
    h264: {
      type: 'boolean', label: 'Prefer H.264 (avoid VP9 and AV1)', default: true,
      tooltip: 'Uses the codec most devices decode in hardware. YouTube offers 1440p and higher only in VP9 or AV1, so those resolutions disappear. Changes apply after reloading the YouTube tab.',
    },
  },
  activate({ settings, onCleanup }) {
    writeFlags(settings);
    onCleanup(clearPerformanceFlags);
    return { onSettingsChange: writeFlags };
  },
};

export default plugin;
