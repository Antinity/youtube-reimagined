// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountTimelineBookmarks } from './shared/timeline-bookmarks';

/** @param {import('../plugin-engine').PluginSettings} values */
function bookmarkSettings(values) {
  return {
    shortcut: String(values.shortcut),
    showMarkers: values.showMarkers === true,
    accent: String(values.accent),
    promptForNote: values.promptForNote === true,
    leadIn: Number(values.leadIn),
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'timeline-bookmarks',
  name: 'Timeline Bookmarks',
  description: 'Save notes at exact moments in a video, see them on the timeline, and jump back from a list in the player.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    shortcut: { type: 'string', label: 'Add bookmark shortcut', default: 'b',
      tooltip: 'A single key pressed while watching. Avoid keys YouTube already uses, such as K, J, L, F, M, C, or T. Leave empty to turn the shortcut off.' },
    showMarkers: { type: 'boolean', label: 'Show markers on the timeline', default: true },
    accent: { type: 'color', label: 'Accent color', default: '#ffc83d' },
    promptForNote: { type: 'boolean', label: 'Open the list after adding a bookmark', default: false,
      tooltip: 'Opens the bookmark list with the new note field focused, so you can name the moment right away.' },
    leadIn: { type: 'range', label: 'Start before bookmark (seconds)', default: 0, min: 0, max: 10, integer: true,
      tooltip: 'Jump to this many seconds before a bookmark to catch the lead-up.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const bookmarks = mountTimelineBookmarks(bookmarkSettings(settings));
    onCleanup(() => bookmarks.dispose());

    const refresh = watchVideoPlayer(onCleanup, ({ player, video, id, mode }) => {
      if (location.pathname !== '/watch' || (mode !== 'video' && mode !== 'playlist')) {
        bookmarks.detach();
        return true;
      }
      return bookmarks.attach(player, video, id);
    });

    return {
      onNavigate(url) {
        if (url.pathname !== '/watch') bookmarks.detach();
        refresh();
      },
      onSettingsChange(next) {
        bookmarks.update(bookmarkSettings(next));
      },
    };
  },
};

export default plugin;
