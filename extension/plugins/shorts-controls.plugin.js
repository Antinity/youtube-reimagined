// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountShortsControls } from './shared/shorts-controls';

/** @param {import('../plugin-engine').PluginSettings} values */
function controlSettings(values) {
  /** @type {import('./shared/shorts-controls').EndAction} */
  const onEnd = values.onEnd === 'pause' || values.onEnd === 'next' ? values.onEnd : 'loop';
  return { bar: values.alwaysShowBar === true, color: String(values.barColor), onEnd };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'shorts-controls',
  name: 'Shorts Controls',
  description: 'Show a seekable progress bar on Shorts and choose what happens when a Short ends.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    alwaysShowBar: { type: 'boolean', label: 'Always show the progress bar', default: true,
      tooltip: 'Draws a progress bar along the bottom of the Short that you can click or drag to seek.' },
    barColor: { type: 'color', label: 'Progress bar color', default: '#ff0000' },
    onEnd: { type: 'select', label: 'When a Short ends', default: 'pause', choices: {
      loop: 'Loop (YouTube default)',
      pause: 'Pause at the end',
      next: 'Go to the next Short',
    } },
  },
  activate({ settings, onCleanup }) {
    const controls = mountShortsControls(controlSettings(settings));
    onCleanup(() => controls.dispose());

    const refresh = watchVideoPlayer(onCleanup, ({ player, video }) => {
      if (!location.pathname.startsWith('/shorts/')) {
        controls.detach();
        return true;
      }
      controls.attach(player, video);
      return true;
    });

    return {
      onNavigate(url) {
        if (!url.pathname.startsWith('/shorts/')) controls.detach();
        refresh();
      },
      onSettingsChange: (next) => controls.update(controlSettings(next)),
    };
  },
};

export default plugin;
