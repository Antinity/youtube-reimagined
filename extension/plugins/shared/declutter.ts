import type { PluginContext, PluginSettings } from '@/plugin-engine';
import styles from './declutter.css?inline';

const flags: Record<string, string> = {
  endCards: 'data-yr-declutter-end-cards',
  endScreenWall: 'data-yr-declutter-end-wall',
  watermark: 'data-yr-declutter-watermark',
  infoPanels: 'data-yr-declutter-info-panels',
  aiSummaries: 'data-yr-declutter-ai',
  upsells: 'data-yr-declutter-upsells',
  signInPrompts: 'data-yr-declutter-signin',
  hoverPreviews: 'data-yr-declutter-no-preview',
};

const thumbnailSelector = 'ytd-thumbnail, yt-thumbnail-view-model, a#thumbnail, ytd-rich-grid-media, ytd-moving-thumbnail-renderer';
const hoverEvents = ['mouseover', 'mouseenter', 'pointerover', 'pointerenter', 'mousemove'];
const dismissSelector = '#dismiss-button, [aria-label="No thanks"], [aria-label="Not now"]';
const dialogSelector = 'yt-upsell-dialog-renderer, ytd-modal-with-title-and-button-renderer:has(a[href*="accounts.google.com"])';

function signedOut() {
  return !document.querySelector('ytd-masthead #avatar-btn')
    && Boolean(document.querySelector('ytd-masthead a[href*="accounts.google.com"]'));
}

export function mountDeclutter(initial: PluginSettings, onCleanup: PluginContext['onCleanup']) {
  let settings = initial;
  const root = document.documentElement;
  const style = document.createElement('style');
  style.textContent = styles;
  (document.head ?? root).append(style);

  // Stopping hover events in the capture phase keeps YouTube from starting a preview. Clicks are untouched.
  const blockHover = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(thumbnailSelector)) event.stopImmediatePropagation();
  };
  let hoverBlocked = false;
  let frame = 0;
  const observer = new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      dismissSignIn();
    });
  });

  function dismissSignIn() {
    if (settings.signInPrompts !== true || !signedOut()) return;
    for (const dialog of document.querySelectorAll(dialogSelector)) {
      const target = dialog.querySelector<HTMLElement>(dismissSelector);
      (target?.querySelector<HTMLElement>('button, a') ?? target)?.click();
    }
  }

  function apply() {
    for (const [key, attribute] of Object.entries(flags)) root.toggleAttribute(attribute, settings[key] === true);

    const wantHover = settings.hoverPreviews === true;
    if (wantHover !== hoverBlocked) {
      hoverBlocked = wantHover;
      for (const type of hoverEvents) {
        if (wantHover) document.addEventListener(type, blockHover, true);
        else document.removeEventListener(type, blockHover, true);
      }
    }

    if (settings.signInPrompts === true) {
      observer.observe(root, { childList: true, subtree: true });
      dismissSignIn();
    } else {
      observer.disconnect();
    }
  }

  onCleanup(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const type of hoverEvents) document.removeEventListener(type, blockHover, true);
    for (const attribute of Object.values(flags)) root.removeAttribute(attribute);
    style.remove();
  });

  apply();
  return {
    update(next: PluginSettings) {
      settings = next;
      apply();
    },
    navigate() {
      dismissSignIn();
    },
  };
}
