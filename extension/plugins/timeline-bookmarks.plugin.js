// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountBookmarkBadges } from './shared/timeline-bookmark-badges';
import { mountTimelineBookmarks } from './shared/timeline-bookmarks';
import { createBookmarkStore } from './shared/timeline-bookmarks-store';

const retentionDays = { never: 0, day: 1, week: 7, month: 30, quarter: 90, year: 365 };
const pruneInterval = 6 * 60 * 60 * 1000;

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

/** @param {import('../plugin-engine').PluginSettings} values */
function badgeSettings(values) {
  return { enabled: values.showCardBadges === true, accent: String(values.accent) };
}

/** @param {import('../plugin-engine').PluginSettings} values */
function retentionOf(values) {
  return Object.hasOwn(retentionDays, String(values.retention)) ? retentionDays[/** @type {keyof typeof retentionDays} */ (values.retention)] : 0;
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'timeline-bookmarks',
  name: 'Timeline Bookmarks',
  description: 'Save notes at exact moments in a video, see them on the timeline, and jump back from a list in the player.',
  version: '1.1.0',
  authors: ['Dreamrela'],
  options: {
    shortcut: { type: 'shortcut', label: 'Add bookmark shortcut', default: 'B',
      tooltip: 'Click the field, then press the keys you want, for example Ctrl+Alt+B. Press Backspace to turn the shortcut off.' },
    showMarkers: { type: 'boolean', label: 'Show markers on the timeline', default: true },
    showCardBadges: { type: 'boolean', label: 'Show a bookmark icon on videos that have bookmarks', default: true,
      tooltip: 'Adds a small bookmark under the three-dot menu on video cards in feeds, search, and recommendations.' },
    accent: { type: 'color', label: 'Accent color', default: '#ffc83d' },
    promptForNote: { type: 'boolean', label: 'Open the list after adding a bookmark', default: false,
      tooltip: 'Opens the bookmark list with the new note field focused, so you can name the moment right away.' },
    leadIn: { type: 'range', label: 'Start before bookmark (seconds)', default: 0, min: 0, max: 10, integer: true,
      tooltip: 'Jump to this many seconds before a bookmark to catch the lead-up.' },
    retention: { type: 'select', label: 'Delete bookmarks automatically', default: 'never', choices: {
      never: 'Never (keep until I delete them)',
      day: 'After 1 day',
      week: 'After 1 week',
      month: 'After 1 month',
      quarter: 'After 3 months',
      year: 'After 1 year',
    }, tooltip: 'Counted from when each bookmark was created. You can always delete bookmarks yourself from the list in the player.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    let days = retentionOf(settings);
    let lastPrune = 0;
    const prune = () => {
      lastPrune = Date.now();
      void store.prune(days);
    };

    const store = createBookmarkStore();
    const bookmarks = mountTimelineBookmarks(bookmarkSettings(settings), store);
    const badges = mountBookmarkBadges(store, badgeSettings(settings));
    prune();
    onCleanup(() => {
      badges.dispose();
      bookmarks.dispose();
      store.dispose();
    });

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
        if (Date.now() - lastPrune > pruneInterval) prune();
        refresh();
      },
      onSettingsChange(next) {
        bookmarks.update(bookmarkSettings(next));
        badges.update(badgeSettings(next));
        const nextDays = retentionOf(next);
        if (nextDays !== days) {
          days = nextDays;
          prune();
        }
      },
    };
  },
};

export default plugin;
