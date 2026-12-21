// SPDX-License-Identifier: GPL-3.0-only
// Calm Thumbnails: tone down bright, busy thumbnails in feeds, search and the watch page sidebar.
// Hovering a video card brings back full color.

const thumbnails = ':is(ytd-thumbnail, ytd-playlist-thumbnail, yt-thumbnail-view-model)';
const cards = `:is(
  ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer,
  ytd-playlist-video-renderer, ytd-playlist-renderer, ytd-reel-item-renderer,
  yt-lockup-view-model, ytm-shorts-lockup-view-model
)`;

export default {
  id: 'calm-thumbnails',
  name: 'Calm Thumbnails',
  description: 'Desaturate and dim video thumbnails so feeds feel calmer. Hover a video to see it in full color.',
  version: '1.0.0',
  authors: ['YouTube Reimagined'],
  apiVersion: 1,
  options: {
    saturation: {
      type: 'range',
      label: 'Color saturation',
      tooltip: '0 shows thumbnails in grayscale. 100 keeps their original colors.',
      default: 30,
      min: 0,
      max: 100,
      step: 5,
      integer: true,
    },
    brightness: {
      type: 'range',
      label: 'Brightness',
      default: 90,
      min: 50,
      max: 100,
      step: 5,
      integer: true,
    },
    restoreOnHover: {
      type: 'boolean',
      label: 'Show full color on hover',
      default: true,
    },
  },

  activate({ settings, onCleanup }) {
    const style = document.createElement('style');
    (document.head ?? document.documentElement).append(style);
    onCleanup(() => style.remove());

    function apply({ saturation, brightness, restoreOnHover }) {
      const hover = restoreOnHover ? `\n${cards}:hover ${thumbnails} { filter: none; }` : '';
      style.textContent = `${thumbnails} {
  filter: saturate(${saturation}%) brightness(${brightness}%);
  transition: filter 0.2s ease;
}${hover}`;
    }

    apply(settings);
    return { onSettingsChange: apply };
  },
};
