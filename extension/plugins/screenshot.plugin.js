// @ts-check

import { watchVideoPlayer } from './shared/player';
import { mountScreenshot } from './shared/screenshot';

/**
 * @param {import('../plugin-engine').PluginSettings} values
 * @returns {import('./shared/screenshot').ScreenshotSettings}
 */
function screenshotSettings(values) {
  return {
    action: values.action === 'clipboard' ? 'clipboard' : 'download',
    format: values.format === 'jpeg' ? 'jpeg' : 'png',
    shortcut: String(values.shortcut),
  };
}

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'screenshot',
  name: 'Screenshot',
  description: 'Capture the current video frame at full resolution and save it as an image or copy it to the clipboard.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    action: { type: 'select', label: 'After capturing', default: 'download', choices: {
      download: 'Download the image',
      clipboard: 'Copy to clipboard',
    }, tooltip: 'Copies are always PNG because browsers only accept PNG images on the clipboard.' },
    format: { type: 'select', label: 'Image format', default: 'png', choices: {
      png: 'PNG (lossless)',
      jpeg: 'JPEG (smaller files)',
    } },
    shortcut: { type: 'shortcut', label: 'Screenshot shortcut', default: '',
      tooltip: 'Click the field, then press the keys you want, for example Ctrl+Alt+S. Press Backspace to turn the shortcut off.' },
  },
  activate({ settings, onCleanup }) {
    if (location.hostname !== 'www.youtube.com') return;
    const screenshot = mountScreenshot(screenshotSettings(settings));
    onCleanup(screenshot.dispose);

    const refresh = watchVideoPlayer(onCleanup, ({ player, video }) => {
      if (location.pathname.startsWith('/shorts/')) {
        screenshot.detach();
        return true;
      }
      return screenshot.attach(player, video);
    });

    return {
      onNavigate: refresh,
      onSettingsChange(next) {
        screenshot.update(screenshotSettings(next));
      },
    };
  },
};

export default plugin;
