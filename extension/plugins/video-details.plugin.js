// @ts-check

import { mountVideoDetails } from './shared/video-details';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'video-details',
  name: 'Video Details',
  description: 'Expand descriptions automatically, show video tags under the title, and download transcripts.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    autoExpand: { type: 'boolean', label: 'Expand the description automatically', default: true },
    showTags: { type: 'boolean', label: 'Show video tags', default: false,
      tooltip: 'Shows the creator\'s tags as search chips under the title.' },
    downloadTranscript: { type: 'boolean', label: 'Download transcript', default: true,
      tooltip: 'Adds a button to the description that saves the transcript as a text file.' },
    transcriptFormat: {
      type: 'select', label: 'Transcript format', default: 'timestamps',
      choices: { timestamps: 'With timestamps', plain: 'Plain text' },
    },
  },
  activate({ settings, onCleanup }) {
    const details = mountVideoDetails(settings, onCleanup);
    return {
      onNavigate: details.navigate,
      onSettingsChange: details.update,
    };
  },
};

export default plugin;
