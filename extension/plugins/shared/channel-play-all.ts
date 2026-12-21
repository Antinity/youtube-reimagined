import styles from './channel-play-all.css?inline';
import { svgIcon } from './playback-tools-ui';

export type ChannelTab = 'videos' | 'shorts' | 'streams';
export type ChannelSort = 'latest' | 'popular' | 'oldest';

const channelIdPattern = /^UC([\w-]{22})$/;
const tabPattern = /^\/(?:@[^/]+|channel\/(UC[\w-]{22})|c\/[^/]+|user\/[^/]+)\/(videos|shorts|streams)\/?$/;

/** Reads the channel tab from a path, plus the channel ID when the path contains it. */
export function parseChannelTab(pathname: string): { tab: ChannelTab; channelId?: string } | undefined {
  const match = tabPattern.exec(pathname);
  if (!match) return undefined;
  return { tab: match[2] as ChannelTab, channelId: match[1] };
}

// YouTube keeps an auto-generated playlist for each upload tab, named after the channel ID.
const prefixes: Record<ChannelTab, Partial<Record<ChannelSort, string>>> = {
  videos: { latest: 'UULF', popular: 'UULP' },
  shorts: { latest: 'UUSH', popular: 'UUPS' },
  streams: { latest: 'UULV', popular: 'UUPV' },
};

/** The uploads playlist for a channel tab and sort order. There is none for oldest first. */
export function uploadsPlaylist(channelId: string, tab: ChannelTab, sort: ChannelSort) {
  const id = channelIdPattern.exec(channelId)?.[1];
  const prefix = prefixes[tab][sort];
  return id && prefix ? `${prefix}${id}` : undefined;
}

const sorts: ChannelSort[] = ['latest', 'popular', 'oldest'];

/** The sort chips are always Latest, Popular, Oldest; their labels are translated, so use the position. */
function currentSort(grid: Element): ChannelSort {
  const chips = [...grid.querySelectorAll('#header chip-shape button, #header yt-chip-cloud-chip-renderer')];
  const selected = chips.findIndex((chip) => chip.getAttribute('aria-selected') === 'true' || chip.hasAttribute('selected'));
  return (chips.length === 3 && sorts[selected]) || 'latest';
}

function requestChannelId() {
  let id: string | undefined;
  const receive = (event: Event) => {
    if (event instanceof CustomEvent && typeof event.detail === 'string') id = event.detail;
  };
  document.addEventListener('yr:page-response', receive, { once: true });
  document.dispatchEvent(new CustomEvent('yr:page-request', { detail: 'channel-id' }));
  document.removeEventListener('yr:page-response', receive);
  return id;
}

const playIcon = 'M8 5v14l11-7z';

export function mountChannelPlayAll() {
  let frame = 0;
  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const link = document.createElement('a');
  link.className = 'yr-cpa-button';
  link.append(svgIcon(playIcon).svg, document.createTextNode('Play all'));
  link.title = 'Open this tab’s uploads as a playlist you can play in order or shuffle';

  const observer = new MutationObserver(schedule);

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function update() {
    frame = 0;
    const page = parseChannelTab(location.pathname);
    const grid = page && document.querySelector('ytd-browse[page-subtype="channels"]:not([hidden]) ytd-rich-grid-renderer');
    const channelId = page && grid ? page.channelId ?? requestChannelId() : undefined;
    const playlist = page && grid && channelId ? uploadsPlaylist(channelId, page.tab, currentSort(grid)) : undefined;
    const header = grid?.querySelector('#header');
    // Wait until the grid has videos, so an empty tab never shows the button.
    if (!playlist || !header || !grid?.querySelector('ytd-rich-item-renderer')) {
      link.remove();
      return;
    }
    const href = `/playlist?list=${playlist}`;
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    // Lead the sort chip row, so the button stays in view when the chips scroll.
    const row = header.querySelector('chip-bar-view-model [class*="ScrollContainer"], yt-chip-cloud-renderer #chips');
    link.classList.toggle('yr-cpa-alone', !row);
    if (row) {
      if (row.firstElementChild !== link) row.prepend(link);
    } else if (link.parentElement !== header) {
      header.append(link);
    }
  }

  function watch() {
    observer.disconnect();
    if (!parseChannelTab(location.pathname)) {
      link.remove();
      return;
    }
    observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected', 'selected', 'hidden'],
    });
    schedule();
  }

  watch();

  return {
    navigate: watch,
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      link.remove();
      style.remove();
    },
  };
}
