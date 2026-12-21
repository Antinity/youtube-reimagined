// @ts-check

import { mountThumbnailFrames } from './shared/thumbnail-frames';

/**
 * @param {import('../plugin-engine').PluginSettings} values
 * @returns {import('./shared/thumbnail-frames').ThumbnailMode}
 */
function thumbnailMode(values) {
  return values.mode === 'start' || values.mode === 'end' || values.mode === 'blur' ? values.mode : 'middle';
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'thumbnail-frames',
  name: 'Thumbnail Frames',
  description: 'Replace clickbait thumbnails with a frame from the video itself, or blur thumbnails until you hover.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    mode: { type: 'select', label: 'Thumbnails', default: 'middle', choices: {
      start: 'Frame from near the start',
      middle: 'Frame from the middle',
      end: 'Frame from near the end',
      blur: 'Blur until I hover',
    }, tooltip: 'Frames are the stills YouTube generates automatically for every video. Shorts and live streams keep their thumbnails.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const thumbnails = mountThumbnailFrames(thumbnailMode(settings));
    onCleanup(thumbnails.dispose);
    return { onSettingsChange: (next) => thumbnails.update(thumbnailMode(next)) };
  },
};

export default plugin;
