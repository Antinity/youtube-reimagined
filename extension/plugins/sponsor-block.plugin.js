// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountSponsorBlock } from './shared/sponsor-block';
import { categoryIds } from './shared/sponsor-block-api';

const segmentChoices = {
  auto: 'Skip automatically',
  manual: 'Show a skip button',
  show: 'Only show on the timeline',
  off: 'Ignore',
};
const highlightChoices = {
  auto: 'Jump to it when the video starts',
  manual: 'Show a jump button',
  show: 'Only show on the timeline',
  off: 'Ignore',
};
const labelChoices = { show: 'Show', off: 'Ignore' };

/** @param {import('../plugin-engine').PluginSettings} values */
function sponsorBlockSettings(values) {
  return {
    modes: /** @type {Record<import('./shared/sponsor-block-api').Category, import('./shared/sponsor-block').CategoryMode>} */ (
      Object.fromEntries(categoryIds.map((id) => [id, String(values[id])]))),
    minDuration: Number(values.minDuration),
    showNotice: values.showNotice === true,
    noticeSeconds: Number(values.noticeSeconds),
    showMarkers: values.showMarkers === true,
    skipShortcut: String(values.skipShortcut),
    showUpcoming: values.showUpcoming === true,
    showTimeWithoutSkips: values.showTimeWithoutSkips === true,
    segmentShortcut: String(values.segmentShortcut),
    showSubmitButton: values.showSubmitButton === true,
    countSkips: values.countSkips === true,
    accent: String(values.accent),
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'sponsor-block',
  name: 'SponsorBlock',
  description: 'Skip sponsors, intros, reminders to subscribe, and other parts of videos, using times the community marked. '
    + 'You can vote on segments and submit your own. Uses SponsorBlock data from https://sponsor.ajay.app/ (CC BY-NC-SA 4.0).',
  version: '1.0.0',
  authors: ['mukulx'],
  badgeNew: true,
  options: {
    segments: {
      type: 'group',
      label: 'What to do with each segment',
      options: {
        sponsor: { type: 'select', label: 'Sponsor', default: 'auto', choices: segmentChoices,
          tooltip: 'Paid promotions, paid referrals, and direct advertisements.' },
        selfpromo: { type: 'select', label: 'Self-promotion', default: 'manual', choices: segmentChoices,
          tooltip: 'Unpaid promotion such as merchandise, donations, or a shout-out to a friend.' },
        interaction: { type: 'select', label: 'Interaction reminder', default: 'manual', choices: segmentChoices,
          tooltip: 'Short reminders to like, subscribe, or follow in the middle of the content.' },
        intro: { type: 'select', label: 'Intro', default: 'show', choices: segmentChoices,
          tooltip: 'Intro animations, pauses, or intermissions with no real content.' },
        outro: { type: 'select', label: 'Outro', default: 'show', choices: segmentChoices,
          tooltip: 'End cards and credits.' },
        preview: { type: 'select', label: 'Preview or recap', default: 'show', choices: segmentChoices,
          tooltip: 'Clips showing what is coming up or what already happened.' },
        hook: { type: 'select', label: 'Hook or greeting', default: 'show', choices: segmentChoices,
          tooltip: 'Narrated teasers and greetings at the start that add nothing to the content.' },
        filler: { type: 'select', label: 'Filler tangent', default: 'off', choices: segmentChoices,
          tooltip: 'Tangents and jokes that are not needed to follow the video. Very aggressive, so it is off by default.' },
        music_offtopic: { type: 'select', label: 'Non-music section', default: 'manual', choices: segmentChoices,
          tooltip: 'Parts of music videos without music.' },
        poi_highlight: { type: 'select', label: 'Highlight', default: 'manual', choices: highlightChoices,
          tooltip: 'The part of the video most people are looking for.' },
        exclusive_access: { type: 'select', label: 'Exclusive access label', default: 'show', choices: labelChoices,
          tooltip: 'Shows a label on videos made with free or subsidised access to a product or service.' },
        chapter: { type: 'select', label: 'Community chapters', default: 'off', choices: labelChoices,
          tooltip: 'Shows chapter names next to the time and chapter breaks on the timeline.' },
      },
    },
    skipping: {
      type: 'group',
      label: 'Skipping',
      options: {
        showNotice: { type: 'boolean', label: 'Show a notice after skipping', default: true,
          tooltip: 'Lets you unskip, or vote on whether the segment was right.' },
        noticeSeconds: { type: 'range', label: 'Notice duration (seconds)', default: 5, min: 2, max: 15, integer: true },
        showUpcoming: { type: 'boolean', label: 'Warn before skipping', default: true,
          tooltip: 'Counts down for 3 seconds before an automatic skip, with a button to watch the segment instead.' },
        showTimeWithoutSkips: { type: 'boolean', label: 'Show video length without skipped segments', default: true,
          tooltip: 'Adds the shorter length in brackets after the video length, for example 12:00 (9:30).' },
        minDuration: { type: 'range', label: 'Ignore segments shorter than (seconds)', default: 0, min: 0, max: 20, step: 0.5 },
        skipShortcut: { type: 'shortcut', label: 'Skip button shortcut', default: 'Enter',
          tooltip: 'Presses the skip or jump button while it is showing.' },
        showMarkers: { type: 'boolean', label: 'Show segments on the timeline', default: true },
        accent: { type: 'color', label: 'Accent color', default: '#00d400' },
      },
    },
    contributing: {
      type: 'group',
      label: 'Contributing',
      options: {
        showSubmitButton: { type: 'boolean', label: 'Show the button for adding segments', default: true,
          tooltip: 'Adds a record button to the player. Mark where a segment starts and ends, then submit it from the SponsorBlock panel.' },
        segmentShortcut: { type: 'shortcut', label: 'Mark segment start or end shortcut', default: ';' },
        countSkips: { type: 'boolean', label: 'Count my skips', default: true,
          tooltip: 'Tells SponsorBlock when a segment was skipped, which shows submitters how many people they helped. Only the segment ID is sent.' },
      },
    },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const sponsorBlock = mountSponsorBlock(sponsorBlockSettings(settings));
    onCleanup(() => sponsorBlock.dispose());

    const refresh = watchVideoPlayer(onCleanup, ({ player, video, id, mode }) => {
      if (location.pathname !== '/watch' || (mode !== 'video' && mode !== 'playlist')) {
        sponsorBlock.detach();
        return true;
      }
      return sponsorBlock.attach(player, video, id);
    });

    return {
      onNavigate(url) {
        if (url.pathname !== '/watch') sponsorBlock.detach();
        refresh();
      },
      onSettingsChange(next) {
        sponsorBlock.update(sponsorBlockSettings(next));
      },
    };
  },
};

export default plugin;
