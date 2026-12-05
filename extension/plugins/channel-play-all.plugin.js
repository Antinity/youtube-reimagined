// @ts-check

import { mountChannelPlayAll } from './shared/channel-play-all';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'channel-play-all',
  name: 'Channel Play All',
  description: 'Add a Play all button to a channel’s Videos, Shorts, and Live tabs that opens its uploads as a playlist.',
  version: '1.0.0',
  authors: ['Antinity'],
  activate({ onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const playAll = mountChannelPlayAll();
    onCleanup(playAll.dispose);
    return { onNavigate: playAll.navigate };
  },
};

export default plugin;
