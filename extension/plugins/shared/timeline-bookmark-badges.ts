import styles from './timeline-bookmark-badges.css?inline';
import { videoIdPattern, type BookmarkStore } from './timeline-bookmarks-store';

export interface BadgeSettings {
  enabled: boolean;
  accent: string;
}

// Every card layout YouTube serves: the classic renderers and the newer lockup view model.
const cardSelector = ':is(ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer, ytd-playlist-video-renderer, yt-lockup-view-model)';
// The three-dot menu: a menu renderer, or a lockup menu button (YouTube has renamed these classes several times).
const menuSelector = 'ytd-menu-renderer, [class*="menu-button" i], [class*="menubutton" i]';
const bookmarkPath = 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z';
const svgNamespace = 'http://www.w3.org/2000/svg';

function cardVideoId(card: Element) {
  const link = card.querySelector<HTMLAnchorElement>('a[href^="/watch?"], a[href*="youtube.com/watch?"]');
  if (!link) return undefined;
  try {
    const id = new URL(link.href, location.origin).searchParams.get('v');
    return id && videoIdPattern.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

function createBadge() {
  const badge = document.createElement('span');
  badge.className = 'yr-tb-card-badge';
  badge.setAttribute('role', 'img');
  const svg = document.createElementNS(svgNamespace, 'svg');
  const path = document.createElementNS(svgNamespace, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', bookmarkPath);
  svg.append(path);
  badge.append(svg);
  return badge;
}

export function mountBookmarkBadges(store: BookmarkStore, initial: BadgeSettings) {
  let settings = initial;
  let timer = 0;
  const badges = new Map<Element, HTMLElement>();
  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  function clear(card: Element) {
    badges.get(card)?.remove();
    badges.delete(card);
  }

  function sync(card: Element) {
    const id = cardVideoId(card);
    const count = id ? store.count(id) : 0;
    if (!count) return clear(card);

    let badge = badges.get(card);
    if (!badge?.isConnected) {
      const menu = [...card.querySelectorAll(menuSelector)].find((node) => node.getClientRects().length > 0);
      if (!menu) return;
      badge = createBadge();
      badges.set(card, badge);
      // Only force positioning when the menu is static, so layouts that already position it are untouched.
      if (getComputedStyle(menu).position === 'static') menu.setAttribute('data-yr-tb-anchor', '');
      menu.append(badge);
    }
    badge.style.setProperty('--yr-tb-accent', settings.accent);
    const label = count === 1 ? '1 bookmark' : `${count} bookmarks`;
    badge.title = label;
    badge.setAttribute('aria-label', label);
  }

  function scan() {
    timer = 0;
    for (const [card, badge] of badges) if (!card.isConnected || !badge.isConnected) clear(card);
    if (!settings.enabled || !store.size) {
      for (const card of [...badges.keys()]) clear(card);
      return;
    }
    for (const card of document.querySelectorAll(cardSelector)) {
      // Cards can nest (a rich item wraps a lockup), so only the innermost one gets the badge.
      if (!card.querySelector(cardSelector)) sync(card);
    }
  }

  function schedule() {
    if (!timer) timer = window.setTimeout(scan, 250);
  }

  const observer = new MutationObserver((mutations) => {
    if (mutations.some(({ addedNodes }) => addedNodes.length)) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  const unwatch = store.watch(schedule);
  document.addEventListener('yt-navigate-finish', schedule);
  void store.ready().then(schedule);

  return {
    update(next: BadgeSettings) {
      settings = next;
      schedule();
    },
    dispose() {
      window.clearTimeout(timer);
      observer.disconnect();
      unwatch();
      document.removeEventListener('yt-navigate-finish', schedule);
      for (const badge of badges.values()) badge.remove();
      badges.clear();
      for (const menu of document.querySelectorAll('[data-yr-tb-anchor]')) menu.removeAttribute('data-yr-tb-anchor');
      style.remove();
    },
  };
}
