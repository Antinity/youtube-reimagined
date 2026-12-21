import styles from './thumbnail-frames.css?inline';

export type ThumbnailMode = 'start' | 'middle' | 'end' | 'blur';

const frameFiles: Record<Exclude<ThumbnailMode, 'blur'>, string> = { start: 'hq1.jpg', middle: 'hq2.jpg', end: 'hq3.jpg' };

// Uploader-chosen thumbnails (including A/B test variants). Live, Shorts, and frame images are left alone.
const customThumbnail = /^https:\/\/i\.ytimg\.com\/vi(?:_webp)?\/([\w-]{11})\/(?:hq720(?:_custom_\d+)?|hqdefault(?:_custom_\d+)?|mqdefault|sddefault|maxresdefault|default)\.(?:jpg|webp)(?:\?|$)/;

/** The automatic video-frame image for a custom thumbnail URL, or undefined when the URL is not one. */
export function frameUrl(src: string, mode: Exclude<ThumbnailMode, 'blur'>) {
  const id = customThumbnail.exec(src)?.[1];
  return id ? `https://i.ytimg.com/vi/${id}/${frameFiles[mode]}` : undefined;
}

const originalAttribute = 'data-yr-tf-original';
// The player, its end screen, and Shorts are not feed thumbnails.
const skipSelector = '.html5-video-player, ytd-reel-video-renderer, ytd-shorts, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2';

export function mountThumbnailFrames(initial: ThumbnailMode) {
  let mode = initial;
  let frame = 0;
  const pending = new Set<HTMLImageElement>();
  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? document.documentElement).append(style);

  function swap(img: HTMLImageElement) {
    if (mode === 'blur' || img.closest(skipSelector)) return;
    const src = img.getAttribute('src');
    const next = src && frameUrl(src, mode);
    if (!next) return;
    img.setAttribute(originalAttribute, src);
    img.setAttribute('src', next);
  }

  function restore(img: Element) {
    const original = img.getAttribute(originalAttribute);
    img.removeAttribute(originalAttribute);
    if (original && img.getAttribute('src') !== original) img.setAttribute('src', original);
  }

  function flush() {
    frame = 0;
    for (const img of pending) swap(img);
    pending.clear();
  }

  function queue(img: HTMLImageElement) {
    pending.add(img);
    if (!frame) frame = requestAnimationFrame(flush);
  }

  // Thumbnails load lazily and YouTube reuses image elements while scrolling, so watch every src change.
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        if (mutation.target instanceof HTMLImageElement) queue(mutation.target);
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLImageElement) queue(node);
        else if (node instanceof Element) for (const img of node.querySelectorAll('img')) queue(img);
      }
    }
  });

  function apply() {
    document.documentElement.toggleAttribute('data-yr-tf-blur', mode === 'blur');
    for (const img of document.querySelectorAll(`img[${originalAttribute}]`)) restore(img);
    if (mode === 'blur') return;
    for (const img of document.querySelectorAll('img')) queue(img);
  }

  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  apply();

  return {
    update(next: ThumbnailMode) {
      if (next === mode) return;
      mode = next;
      apply();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      pending.clear();
      document.documentElement.removeAttribute('data-yr-tf-blur');
      for (const img of document.querySelectorAll(`img[${originalAttribute}]`)) restore(img);
      style.remove();
    },
  };
}
