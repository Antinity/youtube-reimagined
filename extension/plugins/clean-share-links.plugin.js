// @ts-check

import { mountCleanShareLinks } from './shared/clean-share-links';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'clean-share-links',
  name: 'Clean Share Links',
  description: 'Remove the tracking code (si=) and other referral parameters from YouTube links you share or copy.',
  version: '1.0.0',
  authors: ['Antinity'],
  activate({ onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    onCleanup(mountCleanShareLinks());
  },
};

export default plugin;
