// @ts-check

import { mountDeclutter } from './shared/declutter';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'declutter',
  name: 'Declutter',
  description: 'Hide end cards, the channel watermark, upsells, info panels, AI sections, and thumbnail hover previews.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    player: {
      type: 'group', label: 'Player', options: {
        endCards: { type: 'boolean', label: 'Hide end-screen cards over the video', default: true },
        endScreenWall: { type: 'boolean', label: 'Hide end-of-video suggestions', default: false },
        watermark: { type: 'boolean', label: 'Hide the channel watermark', default: true },
      },
    },
    page: {
      type: 'group', label: 'Pages', options: {
        infoPanels: { type: 'boolean', label: 'Hide information panels', default: false,
          tooltip: 'Hides context and clarification boxes shown above or below videos and search results.' },
        aiSummaries: { type: 'boolean', label: 'Hide AI summaries and "Ask" sections', default: false,
          tooltip: 'Matches the elements YouTube currently uses for these features, so some variants may remain.' },
        upsells: { type: 'boolean', label: 'Hide Premium and YouTube TV upsells', default: true },
        signInPrompts: { type: 'boolean', label: 'Dismiss sign-in prompts when signed out', default: false },
        hoverPreviews: { type: 'boolean', label: 'Disable thumbnail hover previews', default: false },
      },
    },
  },
  activate({ settings, onCleanup }) {
    const declutter = mountDeclutter(settings, onCleanup);
    return {
      onNavigate: declutter.navigate,
      onSettingsChange: declutter.update,
    };
  },
};

export default plugin;
