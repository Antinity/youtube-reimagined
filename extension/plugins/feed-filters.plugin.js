// @ts-check

import { mountFeedFilters } from './shared/feed-filters';

/** @param {import('../plugin-engine').PluginSettings} values */
function filterSettings(values) {
  return {
    channels: String(values.blockedChannels),
    keywords: String(values.blockedKeywords),
    menu: values.hideChannelMenu === true,
    showList: values.showHiddenChannels === true,
    live: values.hideLive === true,
    upcoming: values.hideUpcoming === true,
    mixes: values.hideMixes === true,
    playlists: values.hidePlaylists === true,
    members: values.hideMembers === true,
    watched: values.hideWatched === true,
    watchedAt: Number(values.watchedAt),
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'feed-filters',
  name: 'Feed Filters',
  description: 'Hide videos by channel, title keyword, or type on Home, Subscriptions, search, and watch-page recommendations.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    rules: {
      type: 'group',
      label: 'Channels and keywords',
      options: {
        blockedChannels: { type: 'string', label: 'Blocked channels', default: '',
          tooltip: 'Channel names or @handles, separated by commas. Matching ignores case and must be exact. Channels added from the video menu are kept separately and also hidden.' },
        blockedKeywords: { type: 'string', label: 'Blocked title keywords', default: '',
          tooltip: 'Words or phrases separated by commas. Whole words only, ignoring case. Wrap a simple pattern in slashes, such as /part \d+/, to use a regular expression (it cannot contain commas).' },
        hideChannelMenu: { type: 'boolean', label: 'Add "Hide channel" to video menus', default: true,
          tooltip: 'Adds an item to a video\u2019s three-dot menu that hides that channel everywhere. Not available on m.youtube.com.' },
        showHiddenChannels: { type: 'boolean', label: 'Show the hidden channels list', default: true,
          tooltip: 'Shows a small "Hidden channels" button in the corner of feeds once you have hidden a channel from a menu, so you can unhide it.' },
      },
    },
    types: {
      type: 'group',
      label: 'Hide by video type',
      options: {
        hideLive: { type: 'boolean', label: 'Live now', default: false, tooltip: 'Detection uses YouTube\u2019s English labels.' },
        hideUpcoming: { type: 'boolean', label: 'Upcoming and premieres', default: false },
        hideMixes: { type: 'boolean', label: 'Mixes', default: false },
        hidePlaylists: { type: 'boolean', label: 'Playlists', default: false },
        hideMembers: { type: 'boolean', label: 'Members-only videos', default: false },
        hideWatched: { type: 'boolean', label: 'Watched videos', default: false,
          tooltip: 'Uses the red progress bar on the thumbnail.' },
        watchedAt: { type: 'range', label: 'Watched at least (%)', default: 90, min: 5, max: 100, step: 5, integer: true },
      },
    },
  },
  activate({ settings, onCleanup }) {
    const filters = mountFeedFilters(filterSettings(settings));
    onCleanup(() => filters.dispose());
    return {
      onNavigate: () => filters.navigate(),
      onSettingsChange: (next) => filters.update(filterSettings(next)),
    };
  },
};

export default plugin;
