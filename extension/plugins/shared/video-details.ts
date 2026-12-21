import type { PluginContext, PluginSettings } from '@/plugin-engine';
import { formatTranscript, parseKeywords, parseWatchHtml, transcriptFilename, type TranscriptSegment } from './video-details-text';
import styles from './video-details.css?inline';

const maxTags = 25;
const transcriptPanel = 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]';

function watchId() {
  return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
}

/** Video ids that the page's head metadata claims to describe. YouTube leaves these stale after in-page navigation. */
function metaVideoIds() {
  const ids = new Set<string>();
  for (const meta of document.querySelectorAll('meta[itemprop="videoId"], meta[itemprop="identifier"]')) {
    const value = meta.getAttribute('content');
    if (value) ids.add(value);
  }
  for (const link of document.querySelectorAll('link[rel="canonical"], meta[property="og:url"]')) {
    try {
      const id = new URL(link.getAttribute('href') ?? link.getAttribute('content') ?? '', location.origin).searchParams.get('v');
      if (id) ids.add(id);
    } catch {
      // Ignore malformed URLs.
    }
  }
  return ids;
}

/** Returns tags only when the meta tags are proven to belong to the given video. */
function tagsFromMeta(id: string) {
  const ids = metaVideoIds();
  if (ids.size !== 1 || !ids.has(id)) return null;
  return parseKeywords(document.querySelector('meta[name="keywords"]')?.getAttribute('content'));
}

function wait<T>(find: () => T | null | undefined | false, timeout: number, cancelled: () => boolean) {
  return new Promise<T | null>((resolve) => {
    const started = Date.now();
    const check = () => {
      const found = find();
      if (found) resolve(found);
      else if (cancelled() || Date.now() - started > timeout) resolve(null);
      else setTimeout(check, 100);
    };
    check();
  });
}

function readSegments(): TranscriptSegment[] {
  return [...document.querySelectorAll('ytd-transcript-segment-renderer')].map((segment) => ({
    time: segment.querySelector('.segment-timestamp')?.textContent?.trim() ?? '',
    text: segment.querySelector('.segment-text')?.textContent ?? '',
  })).filter(({ text }) => text.trim());
}

function videoTitle() {
  return document.querySelector('ytd-watch-metadata h1')?.textContent?.trim()
    || document.title.replace(/ - YouTube$/, '');
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function mountVideoDetails(initial: PluginSettings, onCleanup: PluginContext['onCleanup']) {
  let settings = initial;
  let active = true;
  let expandedFor: string | null = null;
  let frame = 0;
  const tagCache = new Map<string, string[]>();
  const fetching = new Set<string>();
  const fetchController = new AbortController();
  const tagList = document.createElement('div');
  tagList.className = 'yr-vd-tags';
  tagList.setAttribute('role', 'list');
  tagList.setAttribute('aria-label', 'Video tags');
  const transcriptButton = document.createElement('button');
  transcriptButton.type = 'button';
  transcriptButton.className = 'yr-vd-transcript';
  transcriptButton.textContent = 'Download transcript';
  let busy = false;

  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  const observer = new MutationObserver(() => schedule());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      update();
    });
  }

  function expander() {
    return document.querySelector<HTMLElement>('ytd-watch-metadata ytd-text-inline-expander');
  }

  function expand(): boolean {
    const element = expander();
    if (!element) return false;
    if (element.hasAttribute('is-expanded')) return true;
    const toggle = element.querySelector<HTMLElement>('#expand');
    if (!toggle) return false;
    toggle.click();
    return true;
  }

  async function loadTags(id: string) {
    if (fetching.has(id) || tagCache.has(id)) return;
    fetching.add(id);
    try {
      const response = await fetch(`/watch?v=${encodeURIComponent(id)}`, { credentials: 'same-origin', signal: fetchController.signal });
      const page = parseWatchHtml(await response.text());
      // Without a matching id the keywords could belong to another video, so show nothing.
      tagCache.set(id, page.id === id ? page.keywords : []);
    } catch {
      tagCache.set(id, []);
    } finally {
      fetching.delete(id);
      if (active) schedule();
    }
  }

  function renderTags(id: string) {
    const title = document.querySelector('ytd-watch-metadata #title');
    const tags = tagCache.get(id) ?? tagsFromMeta(id);
    if (!title || !tags) {
      if (!tags) void loadTags(id);
      tagList.remove();
      return;
    }
    if (tags.length && !tagCache.has(id)) tagCache.set(id, tags);
    const shown = tags.slice(0, maxTags);
    if (tagList.dataset.videoId !== id || tagList.childElementCount !== shown.length) {
      tagList.dataset.videoId = id;
      tagList.replaceChildren(...shown.map((tag) => {
        const link = document.createElement('a');
        link.className = 'yr-vd-tag';
        link.setAttribute('role', 'listitem');
        link.href = `/results?search_query=${encodeURIComponent(tag)}`;
        link.textContent = tag;
        return link;
      }));
    }
    tagList.hidden = shown.length === 0;
    if (title.nextElementSibling !== tagList) title.after(tagList);
  }

  function placeTranscriptButton() {
    const host = document.querySelector('ytd-watch-metadata #description-inner');
    if (!host) {
      transcriptButton.remove();
      return;
    }
    if (transcriptButton.parentElement !== host) host.append(transcriptButton);
  }

  function update() {
    const id = watchId();
    const flexy = document.querySelector('ytd-watch-flexy');
    // YouTube reuses the watch page, so wait until it has swapped in the new video before touching it.
    const ready = Boolean(id) && (!flexy?.hasAttribute('video-id') || flexy.getAttribute('video-id') === id);

    if (!id || !ready) {
      tagList.remove();
      transcriptButton.remove();
      return;
    }

    if (settings.autoExpand === true && expandedFor !== id && expand()) expandedFor = id;

    if (settings.showTags === true) renderTags(id);
    else tagList.remove();

    if (settings.downloadTranscript === true) placeTranscriptButton();
    else transcriptButton.remove();
  }

  async function downloadTranscript() {
    if (busy) return;
    busy = true;
    transcriptButton.disabled = true;
    const cancelled = () => !active;
    const collapsedBefore = !expander()?.hasAttribute('is-expanded');
    let opened = false;
    let expandedHere = false;
    try {
      let segments = readSegments();
      if (!segments.length) {
        const findOpener = () => document.querySelector<HTMLElement>(
          'ytd-video-description-transcript-section-renderer button, ytd-video-description-transcript-section-renderer ytd-button-renderer a');
        let opener = findOpener();
        if (!opener && collapsedBefore) {
          expandedHere = expand();
          opener = await wait(findOpener, 3000, cancelled);
        }
        if (!opener) return;
        opener.click();
        opened = true;
        await wait(() => readSegments().length > 0, 10_000, cancelled);
        segments = readSegments();
      }
      if (!segments.length) return;
      const timestamps = settings.transcriptFormat !== 'plain';
      download(transcriptFilename(videoTitle()), formatTranscript(segments, timestamps));
    } finally {
      if (opened) document.querySelector<HTMLElement>(`${transcriptPanel} #visibility-button button`)?.click();
      if (expandedHere) expander()?.querySelector<HTMLElement>('#collapse')?.click();
      busy = false;
      transcriptButton.disabled = false;
    }
  }

  transcriptButton.addEventListener('click', () => void downloadTranscript());

  onCleanup(() => {
    active = false;
    observer.disconnect();
    cancelAnimationFrame(frame);
    fetchController.abort();
    tagList.remove();
    transcriptButton.remove();
    style.remove();
  });

  update();
  return {
    navigate() {
      schedule();
    },
    update(next: PluginSettings) {
      settings = next;
      // Let a re-enabled option expand the current description again.
      if (next.autoExpand !== true) expandedFor = null;
      update();
    },
  };
}
