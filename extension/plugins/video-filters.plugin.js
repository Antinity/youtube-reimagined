// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountVideoFilters } from './shared/video-filters';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'video-filters',
  name: 'Video Filters',
  description: 'Adjust brightness, contrast, saturation, and hue, rotate or mirror the picture, and dim the page around the player.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    color: {
      type: 'group',
      label: 'Color',
      options: {
        brightness: { type: 'range', label: 'Brightness (%)', default: 100, min: 0, max: 200 },
        contrast: { type: 'range', label: 'Contrast (%)', default: 100, min: 0, max: 200 },
        saturation: { type: 'range', label: 'Saturation (%)', default: 100, min: 0, max: 200 },
        hue: { type: 'range', label: 'Hue rotate (deg)', default: 0, min: -180, max: 180 },
      },
    },
    orientation: {
      type: 'group',
      label: 'Orientation',
      options: {
        rotate: {
          type: 'select', label: 'Rotate', default: '0',
          choices: { 0: 'None', 90: '90 degrees', 180: '180 degrees', 270: '270 degrees' },
          tooltip: 'Quarter turns shrink the picture so it fits inside the player.',
        },
        mirror: { type: 'boolean', label: 'Mirror', default: false },
      },
    },
    cinemaMode: {
      type: 'group',
      label: 'Cinema mode',
      options: {
        cinema: {
          type: 'boolean', label: 'Cinema mode', default: false,
          tooltip: 'Dim everything around the player while the video plays.',
        },
        dim: { type: 'range', label: 'Dim amount (%)', default: 70, min: 0, max: 100 },
        fadeWhenPaused: { type: 'boolean', label: 'Fade out when paused', default: true },
      },
    },
  },
  activate({ settings, onCleanup }) {
    const filters = mountVideoFilters(onCleanup, settings);
    const refresh = watchVideoPlayer(onCleanup, ({ player, video }) => {
      filters.attach(player, video);
      return true;
    });

    return {
      onNavigate(url) {
        filters.navigate(url);
        refresh();
      },
      onSettingsChange(next) {
        filters.update(next);
        refresh();
      },
    };
  },
};

export default plugin;
