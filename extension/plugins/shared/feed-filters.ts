import { browser } from 'wxt/browser';
import styles from './feed-filters.css?inline';
import {
  buildChannelMatcher, buildKeywordMatcher, channelFromHref, mergeChannels, parseWidthPercent,
  withChannel, withoutChannel,
} from './feed-filters-match';

export interface FeedFilterSettings {
  channels: string;
  keywords: string;
  menu: boolean;
  showList: boolean;
  live: boolean;
  upcoming: boolean;
  mixes: boolean;
  playlists: boolean;
  members: boolean;
  watched: boolean;
  watchedAt: number;
}

// Kept outside the `plugin:` prefix so the popup's reset never deletes channels hidden from the video menu.
export const hiddenChannelsKey = 'feed-filters:hiddenChannels';
const hiddenAttribute = 'data-yr-ff-hidden';

// Every card layout YouTube serves: classic renderers, the lockup view model, and mobile web.
const videoCards = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytm-video-with-context-renderer, ytm-compact-video-renderer, ytm-rich-item-renderer';
const listCards = 'ytd-playlist-renderer, ytd-grid-playlist-renderer, ytd-compact-playlist-renderer, ytd-radio-renderer, ytd-compact-radio-renderer, ytm-playlist-renderer, ytm-compact-playlist-renderer, ytm-radio-renderer, ytm-compact-radio-renderer';
const cardSelector = `:is(${videoCards}, ${listCards})`;
const menuButtonSelector = 'ytd-menu-renderer, [class*="menu-button" i], [class*="menubutton" i], [aria-label="Action menu"]';
const menuListSelector = [
  'ytd-menu-popup-renderer tp-yt-paper-listbox#items',
  'ytd-menu-popup-renderer #items',
  'tp-yt-iron-dropdown yt-list-view-model',
  'yt-contextual-sheet-layout yt-list-view-model',
  'yt-sheet-view-model yt-list-view-model',
].join(', ');
const feedPaths = new Set(['/', '/results', '/watch', '/feed/subscriptions']);
const svgNamespace = 'http://www.w3.org/2000/svg';
const blockPath = 'M12 2a10 10 0 100 20 10 10 0 000-20zM4 12a8 8 0 018-8c1.85 0 3.55.63 4.9 1.69L5.69 16.9A7.9 7.9 0 014 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1A7.9 7.9 0 0120 12a8 8 0 01-8 8z';

const wantsLive = /^live$/i;
const wantsUpcoming = /^(?:upcoming|premieres?(?:\s|$)|scheduled for)/i;
const wantsMembers = /^members only$/i;
const watchingNow = /\b[\d.,]+\s*[KMB]?\s+watching\b/i;
const waitingNow = /\b(?:scheduled for|premieres?\b.*\d|waiting)\b/i;

export function feedPage(pathname: string) {
  return feedPaths.has(pathname) || pathname.startsWith('/hashtag/');
}

interface CardInfo {
  title: string;
  identifiers: string[];
  /** What the video menu stores: the handle when known, otherwise the channel name. */
  menuEntry: string | undefined;
  menuLabel: string | undefined;
}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function cardInfo(card: Element): CardInfo {
  const title = card.querySelector('#video-title, a#video-title-link, .yt-lockup-metadata-view-model__title, h3 a, h3')?.getAttribute('title')
    || text(card.querySelector('#video-title, a#video-title-link, .yt-lockup-metadata-view-model__title, h3, [class*="media-item-headline" i]'))
    || card.querySelector('a[href*="/watch?"]')?.getAttribute('title')
    || '';

  const names = new Set<string>();
  const ids = new Set<string>();
  let handle: string | undefined;
  for (const link of card.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const id = channelFromHref(link.getAttribute('href') ?? '');
    if (!id) continue;
    if (id.startsWith('@')) handle ??= id;
    ids.add(id);
    const label = text(link);
    if (label) names.add(label);
  }
  const channelName = text(card.querySelector('ytd-channel-name, #channel-name, .ytd-channel-name'));
  if (channelName) names.add(channelName.replace(/\s*•.*$/, ''));
  // The lockup layout shows the channel as the first metadata row, often without a link.
  const row = text(card.querySelector('.yt-content-metadata-view-model__metadata-text, [class*="byline" i]'));
  if (row && !/^[\d.,]+\s*[KMB]?\s+(?:views?|watching)/i.test(row)) names.add(row);

  const primaryName = [...names][0];
  return {
    title,
    identifiers: [...names, ...ids],
    menuEntry: handle ?? primaryName,
    menuLabel: primaryName ?? handle,
  };
}

function badgeTexts(card: Element) {
  const nodes = card.querySelectorAll('.yt-badge-shape__text, .badge-shape-wiz__text, ytd-badge-supported-renderer, ytd-thumbnail-overlay-time-status-renderer, ytm-thumbnail-overlay-time-status-renderer, .badge-style-type-live-now, .ytmThumbnailOverlayTimeStatusRendererText, [class*="thumbnail-badge" i], [class*="live-badge" i]');
  return [...nodes].map((node) => text(node));
}

function overlayStyle(card: Element) {
  return card.querySelector('[overlay-style]')?.getAttribute('overlay-style')?.toUpperCase();
}

function isLive(card: Element) {
  return overlayStyle(card) === 'LIVE'
    || Boolean(card.querySelector('.badge-style-type-live-now, [aria-label="LIVE"]'))
    || badgeTexts(card).some((label) => wantsLive.test(label))
    || watchingNow.test(text(card.querySelector('#metadata-line, .yt-content-metadata-view-model__metadata-row, [class*="metadata" i]')));
}

function isUpcoming(card: Element) {
  return overlayStyle(card) === 'UPCOMING'
    || badgeTexts(card).some((label) => wantsUpcoming.test(label))
    || waitingNow.test(text(card.querySelector('#metadata-line, .yt-content-metadata-view-model__metadata-row')));
}

function isMembers(card: Element) {
  return Boolean(card.querySelector('.badge-style-type-members-only, [aria-label="Members only"]'))
    || badgeTexts(card).some((label) => wantsMembers.test(label))
    || [...card.querySelectorAll('.yt-badge-shape__text, ytd-badge-supported-renderer')].some((node) => wantsMembers.test(text(node)));
}

function listParam(card: Element) {
  for (const link of card.querySelectorAll<HTMLAnchorElement>('a[href*="list="]')) {
    try {
      const list = new URL(link.href, location.origin).searchParams.get('list');
      if (list) return list;
    } catch {
      // Ignore malformed links.
    }
  }
  return undefined;
}

function isMix(card: Element) {
  return /^yt[dm]-(?:compact-)?radio-renderer$/i.test(card.localName)
    || listParam(card)?.startsWith('RD') === true
    || /^mix\b/i.test(cardInfo(card).title);
}

function isPlaylist(card: Element) {
  if (isMix(card)) return false;
  return /playlist-renderer$/i.test(card.localName)
    || card.matches('[class*="content-type-playlist" i], [class*="lockup-view-model--playlist" i]')
    || Boolean(card.querySelector('[class*="content-type-playlist" i], yt-collection-thumbnail-view-model, a[href^="/playlist?list="]'))
    || Boolean(listParam(card) && !card.querySelector('a[href*="/watch?v="]'));
}

function watchedPercent(card: Element) {
  let best = 0;
  const bars = card.querySelectorAll<HTMLElement>('ytd-thumbnail-overlay-resume-playback-renderer #progress, yt-thumbnail-overlay-progress-bar-view-model [style*="width"], [class*="ProgressBar" i][style*="width"], [class*="progress-bar" i] [style*="width"], ytm-thumbnail-overlay-resume-playback-renderer [style*="width"]');
  for (const bar of bars) best = Math.max(best, parseWidthPercent(bar.getAttribute('style')) ?? 0);
  return best;
}

function createIcon() {
  const svg = document.createElementNS(svgNamespace, 'svg');
  const path = document.createElementNS(svgNamespace, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', blockPath);
  svg.append(path);
  return svg;
}

export function mountFeedFilters(initial: FeedFilterSettings) {
  let settings = initial;
  let saved: string[] = [];
  let matchChannel = (_identifiers: readonly string[]) => false;
  let matchKeyword = (_title: string) => false;
  let timer = 0;
  let pollTimer = 0;
  let menuCard: Element | undefined;
  let disposed = false;

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const ui = document.createElement('div');
  ui.className = 'yr-ff-ui';
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'yr-ff-pill';
  const panel = document.createElement('div');
  panel.className = 'yr-ff-panel';
  panel.hidden = true;
  ui.append(panel, pill);
  pill.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    renderPanel();
  });

  const live = () => !disposed && Boolean(browser.runtime?.id);

  function rebuildMatchers() {
    matchChannel = buildChannelMatcher(mergeChannels(settings.channels, saved));
    matchKeyword = buildKeywordMatcher(settings.keywords);
  }

  function reason(card: Element): string | undefined {
    const { title, identifiers } = cardInfo(card);
    if (identifiers.length && matchChannel(identifiers)) return 'channel';
    if (title && matchKeyword(title)) return 'keyword';
    if (settings.live && isLive(card)) return 'live';
    if (settings.upcoming && isUpcoming(card)) return 'upcoming';
    if (settings.members && isMembers(card)) return 'members';
    if (settings.mixes && isMix(card)) return 'mix';
    if (settings.playlists && isPlaylist(card)) return 'playlist';
    if (settings.watched && watchedPercent(card) >= settings.watchedAt) return 'watched';
    return undefined;
  }

  function mark(card: Element, why: string | undefined) {
    // A rich grid item wraps the lockup; hide the wrapper so no empty grid cell remains.
    const target = card.closest('ytd-rich-item-renderer, ytm-rich-item-renderer') ?? card;
    if (why) {
      if (target.getAttribute(hiddenAttribute) !== why) target.setAttribute(hiddenAttribute, why);
    } else if (target.hasAttribute(hiddenAttribute)) {
      target.removeAttribute(hiddenAttribute);
    }
  }

  function clearAll() {
    for (const node of document.querySelectorAll(`[${hiddenAttribute}]`)) node.removeAttribute(hiddenAttribute);
  }

  function scan() {
    timer = 0;
    if (disposed) return;
    renderUi();
    if (!feedPage(location.pathname)) return clearAll();
    for (const card of document.querySelectorAll(cardSelector)) {
      // Cards can nest (a rich item wraps a lockup), so only the innermost one is judged.
      if (!card.querySelector(cardSelector)) mark(card, reason(card));
    }
  }

  function schedule() {
    if (!timer && !disposed) timer = window.setTimeout(scan, 200);
  }

  function renderUi() {
    const show = settings.showList && saved.length > 0 && feedPage(location.pathname);
    if (!show) {
      ui.remove();
      return;
    }
    if (!ui.isConnected) document.body?.append(ui);
    pill.textContent = `Hidden channels: ${saved.length}`;
    if (!panel.hidden) renderPanel();
  }

  function renderPanel() {
    panel.replaceChildren();
    if (panel.hidden) return;
    const heading = document.createElement('div');
    heading.className = 'yr-ff-heading';
    heading.textContent = 'Channels hidden from the video menu';
    panel.append(heading);
    for (const entry of saved) {
      const row = document.createElement('div');
      row.className = 'yr-ff-row';
      const label = document.createElement('span');
      label.textContent = entry;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Unhide';
      button.addEventListener('click', () => void saveChannels(withoutChannel(saved, entry)));
      row.append(label, button);
      panel.append(row);
    }
    const note = document.createElement('div');
    note.className = 'yr-ff-note';
    note.textContent = 'Channels typed into the plugin settings are managed there.';
    panel.append(note);
  }

  async function saveChannels(next: string[]) {
    saved = next;
    rebuildMatchers();
    schedule();
    try {
      if (live()) await browser.storage.local.set({ [hiddenChannelsKey]: next });
    } catch (error) {
      if (live()) console.error('Could not save hidden channels', error);
    }
  }

  function readSaved(value: unknown) {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '') : [];
  }

  browser.storage.local.get(hiddenChannelsKey).then((all) => {
    if (disposed) return;
    saved = readSaved(all[hiddenChannelsKey]);
    rebuildMatchers();
    schedule();
  }).catch(() => undefined);

  const onStorage: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
    const change = changes[hiddenChannelsKey];
    if (!change) return;
    saved = readSaved(change.newValue);
    rebuildMatchers();
    schedule();
  };
  const storageChanges = browser.storage.local.onChanged;
  storageChanges.addListener(onStorage);

  // Video menu: remember which card's menu was opened, then add an item once the popup renders.
  function removeMenuItems() {
    for (const item of document.querySelectorAll('.yr-ff-menu-item')) item.remove();
  }

  function closeMenu(item: Element) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    const dropdown = item.closest<HTMLElement & { close?: () => void }>('tp-yt-iron-dropdown');
    dropdown?.close?.();
  }

  function injectMenuItem(card: Element) {
    const info = cardInfo(card);
    if (!info.menuEntry) return true;
    const list = [...document.querySelectorAll(menuListSelector)].find((node) => node.getClientRects().length > 0);
    if (!list) return false;
    if (list.querySelector('.yr-ff-menu-item')) return true;
    const entry = info.menuEntry;
    const item = document.createElement('div');
    item.className = 'yr-ff-menu-item';
    item.setAttribute('role', 'menuitem');
    item.tabIndex = 0;
    const label = document.createElement('span');
    label.textContent = `Hide channel: ${info.menuLabel ?? entry}`;
    item.append(createIcon(), label);
    const run = () => {
      closeMenu(item);
      item.remove();
      void saveChannels(withChannel(saved, entry));
    };
    item.addEventListener('click', (event) => {
      event.stopPropagation();
      run();
    });
    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      run();
    });
    list.append(item);
    return true;
  }

  function pollForMenu(card: Element, attempt = 0) {
    window.clearTimeout(pollTimer);
    if (disposed || attempt > 15) return;
    if (!injectMenuItem(card)) pollTimer = window.setTimeout(() => pollForMenu(card, attempt + 1), 80);
  }

  function onClick(event: MouseEvent) {
    if (!settings.menu || !feedPage(location.pathname) || !(event.target instanceof Element)) return;
    if (event.target.closest('.yr-ff-ui, .yr-ff-menu-item')) return;
    const card = event.target.closest(cardSelector);
    if (!card || !event.target.closest(menuButtonSelector)) return;
    menuCard = card;
    removeMenuItems();
    pollForMenu(menuCard);
  }
  document.addEventListener('click', onClick, true);

  const observer = new MutationObserver((mutations) => {
    if (mutations.some(({ addedNodes, target }) => addedNodes.length
      && !(target instanceof Element && target.closest('.yr-ff-ui, .yr-ff-menu-item')))) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('yt-navigate-finish', schedule);

  rebuildMatchers();
  schedule();

  return {
    update(next: FeedFilterSettings) {
      settings = next;
      rebuildMatchers();
      if (!settings.menu) removeMenuItems();
      schedule();
    },
    navigate() {
      panel.hidden = true;
      removeMenuItems();
      schedule();
    },
    dispose() {
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(pollTimer);
      observer.disconnect();
      document.removeEventListener('yt-navigate-finish', schedule);
      document.removeEventListener('click', onClick, true);
      try {
        storageChanges.removeListener(onStorage);
      } catch {
        // The browser discards storage listeners when it invalidates the extension context.
      }
      clearAll();
      removeMenuItems();
      ui.remove();
      style.remove();
    },
  };
}
