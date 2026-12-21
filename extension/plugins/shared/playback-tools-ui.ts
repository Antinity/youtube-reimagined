import styles from './playback-tools-ui.css?inline';

const svgNamespace = 'http://www.w3.org/2000/svg';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// YouTube enforces Trusted Types, so icons are built with DOM calls instead of innerHTML.
export function svgIcon(path: string, viewBox = '0 0 24 24') {
  const svg = document.createElementNS(svgNamespace, 'svg');
  const shape = document.createElementNS(svgNamespace, 'path');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  shape.setAttribute('d', path);
  svg.append(shape);
  return { svg, shape };
}

/** Adds the shared button and toast styles. Returns a function that removes them. */
export function installStyles(extra = '') {
  const style = element('style', undefined, styles + extra);
  (document.head ?? document.documentElement).append(style);
  return () => style.remove();
}

/** A round player-controls button with either an SVG icon or short text. */
export function createControlButton(label: string, content: { icon: string } | { text: string }) {
  const node = element('button', 'yr-pt-button');
  node.type = 'button';
  node.title = label;
  node.setAttribute('aria-label', label);
  if ('icon' in content) node.append(svgIcon(content.icon).svg);
  else node.textContent = content.text;
  return node;
}

/**
 * Puts a node in the right controls, before the settings button. It only checks the parent, never the exact
 * position, so several plugins can add buttons without endlessly moving each other.
 */
export function placeInControls(player: HTMLElement, node: HTMLElement) {
  const controls = player.querySelector('.ytp-right-controls');
  if (!controls) return false;
  if (node.parentElement !== controls) {
    const anchor = controls.querySelector('.ytp-settings-button');
    if (anchor) anchor.before(node);
    else controls.prepend(node);
  }
  return true;
}

export function isAdShowing(player: HTMLElement) {
  return player.matches('.ad-showing, .ad-interrupting');
}

export function isEditable(target: EventTarget | undefined | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

/** Clicks and keys inside our own UI must not pause, fullscreen, or trigger YouTube shortcuts. */
export function isolateEvents(surface: HTMLElement, types = ['click', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'keypress']) {
  for (const type of types) surface.addEventListener(type, (event) => event.stopPropagation());
}

export function createToast() {
  const node = element('div', 'yr-pt-toast');
  node.setAttribute('role', 'status');
  let timer = 0;
  function hide() {
    window.clearTimeout(timer);
    delete node.dataset.visible;
  }
  return {
    node,
    show(message: string, duration = 2200) {
      node.textContent = message;
      node.dataset.visible = 'true';
      window.clearTimeout(timer);
      timer = window.setTimeout(hide, duration);
    },
    hide,
    place(player: HTMLElement) {
      if (node.parentElement !== player) player.append(node);
    },
    dispose() {
      hide();
      node.remove();
    },
  };
}

/** Re-runs `onChange` when YouTube or another plugin rebuilds the player toolbar. */
export function observeControls(player: HTMLElement, onChange: () => void) {
  const chrome = player.querySelector('.ytp-chrome-bottom');
  if (!chrome || !player.querySelector('.ytp-right-controls')) return undefined;
  let frame = 0;
  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; onChange(); });
  });
  observer.observe(chrome, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
