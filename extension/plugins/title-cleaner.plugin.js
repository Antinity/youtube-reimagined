// @ts-check

import { cleanTitle } from './shared/title-cleaner';

const original = 'data-yr-title-original';
const cleaned = 'data-yr-title-cleaned';
// Only leaf title elements are matched, so the transform touches a single text node and never the markup.
const titles = [
  'a#video-title', 'yt-formatted-string#video-title', 'h1.ytd-watch-metadata yt-formatted-string',
  'h1.ytd-watch-metadata', 'a.yt-lockup-metadata-view-model__title span', '.yt-lockup-metadata-view-model__title span',
  '.ytLockupMetadataViewModelTitle span', 'h3.ytd-compact-video-renderer #video-title', 'span#video-title',
].join(', ');

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'title-cleaner',
  name: 'Title Cleaner',
  description: 'Fix ALL-CAPS video titles and strip excess punctuation and emoji from titles.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    fixCaps: { type: 'boolean', label: 'Fix ALL-CAPS titles', default: true,
      tooltip: 'Converts mostly-uppercase titles to sentence case. Short acronyms such as AI, USA, and GTA stay uppercase.' },
    cleanPunctuation: { type: 'boolean', label: 'Remove excess punctuation and emoji', default: true,
      tooltip: 'Collapses repeated !!! and ???, and removes emoji.' },
  },
  activate({ settings, onCleanup }) {
    let frame = 0;
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    document.addEventListener('yt-navigate-finish', schedule);
    onCleanup(() => {
      observer.disconnect();
      document.removeEventListener('yt-navigate-finish', schedule);
      cancelAnimationFrame(frame);
      restoreAll();
    });

    function schedule() {
      if (!frame) frame = requestAnimationFrame(scan);
    }

    function scan() {
      frame = 0;
      for (const element of document.querySelectorAll(titles)) apply(element);
      // Elements that no longer match (for example after YouTube reuses a node) must not stay modified.
      for (const element of document.querySelectorAll(`[${original}]`)) if (!element.matches(titles)) restore(element);
    }

    /** @param {Element} element @returns {Text | null} */
    function textNode(element) {
      const node = element.childNodes.length === 1 ? element.firstChild : null;
      return node instanceof Text ? node : null;
    }

    /** @param {Element} element */
    function apply(element) {
      const node = textNode(element);
      if (!node) return;
      const current = node.data;
      const stored = element.getAttribute(original);
      // If the text is not what we wrote, YouTube has set a new title, so treat it as the new original.
      const source = stored !== null && current === element.getAttribute(cleaned) ? stored : current;
      const next = cleanTitle(source, {
        fixCaps: Boolean(settings.fixCaps), cleanPunctuation: Boolean(settings.cleanPunctuation),
      });
      if (next === source) {
        element.removeAttribute(original);
        element.removeAttribute(cleaned);
      } else {
        element.setAttribute(original, source);
        element.setAttribute(cleaned, next);
      }
      if (node.data !== next) node.data = next;
    }

    /** @param {Element} element */
    function restore(element) {
      const node = textNode(element);
      const stored = element.getAttribute(original);
      if (node && stored !== null && node.data === element.getAttribute(cleaned)) node.data = stored;
      element.removeAttribute(original);
      element.removeAttribute(cleaned);
    }

    function restoreAll() {
      for (const element of document.querySelectorAll(`[${original}]`)) restore(element);
    }

    scan();
    return {
      onNavigate: schedule,
      onSettingsChange(next) {
        settings = next;
        schedule();
      },
    };
  },
};

export default plugin;
