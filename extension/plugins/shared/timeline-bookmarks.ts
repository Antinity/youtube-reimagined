import { browser } from 'wxt/browser';
import styles from './timeline-bookmarks.css?inline';

export interface TimelineBookmarkSettings {
  shortcut: string;
  showMarkers: boolean;
  accent: string;
  promptForNote: boolean;
  leadIn: number;
}

interface Bookmark {
  id: string;
  time: number;
  note: string;
  created: number;
}

interface Attachment {
  player: HTMLElement;
  video: HTMLVideoElement;
  id: string;
  controller: AbortController;
  observer: MutationObserver;
}

interface ToastAction {
  label: string;
  run(): void;
}

// Kept outside the `plugin:` prefix so resetting preferences never deletes saved bookmarks.
const storagePrefix = 'timeline-bookmarks:';
const maxBookmarks = 200;
const maxNoteLength = 120;
const svgNamespace = 'http://www.w3.org/2000/svg';
const icons = {
  outline: 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15-5-2.18L7 18V5h10v13z',
  filled: 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  remove: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className: string, label?: string) {
  const node = element('button', className);
  node.type = 'button';
  if (label) node.setAttribute('aria-label', label);
  return node;
}

// YouTube enforces Trusted Types, so icons are built with DOM calls instead of innerHTML.
function svgIcon(path: string, viewBox = '0 0 24 24') {
  const svg = document.createElementNS(svgNamespace, 'svg');
  const shape = document.createElementNS(svgNamespace, 'path');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  shape.setAttribute('d', path);
  svg.append(shape);
  return { svg, shape };
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

function normalizeShortcut(value: string) {
  const key = value.trim();
  return [...key].length === 1 ? key.toLowerCase() : '';
}

function isEditable(target: EventTarget | undefined | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

const storageKey = (videoId: string) => `${storagePrefix}${videoId}`;
const byTime = (a: Bookmark, b: Bookmark) => a.time - b.time || a.created - b.created;

function readBookmarks(value: unknown): Bookmark[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item): Bookmark[] => {
    if (!item || typeof item !== 'object') return [];
    const { id, time, note, created } = item as Record<string, unknown>;
    if (typeof id !== 'string' || seen.has(id) || typeof time !== 'number' || !Number.isFinite(time) || time < 0) return [];
    seen.add(id);
    return [{
      id,
      time: Math.floor(time),
      note: typeof note === 'string' ? note.slice(0, maxNoteLength) : '',
      created: typeof created === 'number' && Number.isFinite(created) ? created : 0,
    }];
  }).sort(byTime).slice(0, maxBookmarks);
}

export function mountTimelineBookmarks(initial: TimelineBookmarkSettings) {
  let settings = initial;
  let attachment: Attachment | undefined;
  let bookmarks: Bookmark[] = [];
  let removed: Bookmark[] = [];
  let ready = false;
  let dirty = false;
  let loadToken = 0;
  let writes: Promise<unknown> = Promise.resolve();
  let saveTimer = 0;
  let toastTimer = 0;
  let confirmTimer = 0;
  let placeFrame = 0;
  let openController: AbortController | undefined;
  const lifetime = new AbortController();

  const style = element('style', undefined, styles);

  const toggle = button('ytp-button yr-tb-button');
  const toggleIcon = svgIcon(icons.outline, '-6 -6 36 36');
  toggle.append(toggleIcon.svg);
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'yr-tb-panel');

  const markers = element('div', 'yr-tb-markers');

  const panel = element('div', 'yr-tb-panel');
  panel.id = 'yr-tb-panel';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Timeline bookmarks');
  const header = element('div', 'yr-tb-header');
  const count = element('span', 'yr-tb-count');
  const closeButton = button('yr-tb-icon-button', 'Close bookmarks');
  closeButton.append(svgIcon(icons.close).svg);
  header.append(element('h2', 'yr-tb-title', 'Bookmarks'), count, element('span', 'yr-tb-spacer'), closeButton);
  const addButton = button('yr-tb-add');
  const addLabel = element('span', 'yr-tb-add-label');
  const addKey = element('kbd', 'yr-tb-key');
  addButton.append(svgIcon(icons.add).svg, addLabel, addKey);
  const list = element('ul', 'yr-tb-list');
  const empty = element('p', 'yr-tb-empty');
  const footer = element('div', 'yr-tb-footer');
  const clearButton = button('yr-tb-clear', undefined);
  footer.append(clearButton);
  panel.append(header, addButton, list, empty, footer);

  const toast = element('div', 'yr-tb-toast');
  toast.setAttribute('role', 'status');
  const toastText = element('span');
  const toastAction = button('yr-tb-toast-action');
  toastAction.hidden = true;
  toast.append(toastText, toastAction);

  (document.head ?? document.documentElement).append(style);

  // Clicks, double-clicks, and keys inside our UI must not pause, fullscreen, or trigger YouTube shortcuts.
  for (const surface of [panel, toast]) {
    for (const type of ['click', 'dblclick', 'contextmenu', 'keyup', 'keypress']) {
      surface.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  function applySettings() {
    for (const node of [toggle, markers, panel, toast]) node.style.setProperty('--yr-tb-accent', settings.accent);
    const key = normalizeShortcut(settings.shortcut);
    addKey.textContent = key;
    addKey.hidden = !key;
    toggle.title = key ? `Bookmarks (${key.toUpperCase()})` : 'Bookmarks';
    toggle.setAttribute('aria-label', toggle.title);
    empty.textContent = key
      ? `No bookmarks yet. Press ${key.toUpperCase()} or use the button above to save this moment.`
      : 'No bookmarks yet. Use the button above to save this moment.';
  }

  function refreshAddLabel() {
    addLabel.textContent = `Add bookmark at ${formatTime(attachment?.video.currentTime ?? 0)}`;
  }

  function showToast(message: string, action?: ToastAction) {
    toastText.textContent = message;
    toastAction.hidden = !action;
    toastAction.onclick = action ? () => { hideToast(); action.run(); } : null;
    if (action) toastAction.textContent = action.label;
    toast.dataset.visible = 'true';
    toast.dataset.interactive = String(Boolean(action));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, action ? 5000 : 2200);
  }

  function hideToast() {
    window.clearTimeout(toastTimer);
    delete toast.dataset.visible;
    delete toast.dataset.interactive;
  }

  function save(videoId: string, items: readonly Bookmark[]) {
    const key = storageKey(videoId);
    const snapshot = items.map((item) => ({ ...item }));
    writes = writes
      .then(() => (snapshot.length ? browser.storage.local.set({ [key]: snapshot }) : browser.storage.local.remove(key)))
      .catch((error) => console.error('Could not save timeline bookmarks', error));
  }

  function flushSave() {
    window.clearTimeout(saveTimer);
    if (!dirty || !attachment) return;
    dirty = false;
    save(attachment.id, bookmarks);
  }

  function scheduleSave() {
    dirty = true;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(flushSave, 400);
  }

  async function load(id: string) {
    const token = ++loadToken;
    try {
      const values = await browser.storage.local.get(storageKey(id));
      if (token !== loadToken) return;
      bookmarks = readBookmarks(values[storageKey(id)]);
      ready = true;
    } catch (error) {
      if (token !== loadToken) return;
      console.error('Could not read timeline bookmarks', error);
      bookmarks = [];
    }
    render();
  }

  function commit(next: Bookmark[]) {
    if (!attachment) return;
    bookmarks = next.toSorted(byTime);
    window.clearTimeout(saveTimer);
    dirty = false;
    save(attachment.id, bookmarks);
    render();
  }

  function seek(time: number) {
    if (!attachment) return;
    attachment.video.currentTime = Math.max(0, time - Math.max(0, settings.leadIn));
  }

  function restoreRemoved() {
    if (!removed.length) return;
    const present = new Set(bookmarks.map(({ id }) => id));
    commit([...bookmarks, ...removed.filter(({ id }) => !present.has(id))]);
    removed = [];
  }

  function remove(id: string) {
    const item = bookmarks.find((bookmark) => bookmark.id === id);
    if (!item) return;
    removed = [item];
    commit(bookmarks.filter((bookmark) => bookmark !== item));
    showToast('Bookmark removed', { label: 'Undo', run: restoreRemoved });
  }

  function resetClearButton() {
    window.clearTimeout(confirmTimer);
    delete clearButton.dataset.confirming;
    clearButton.textContent = 'Clear all';
  }

  function rowFor(item: Bookmark) {
    const label = formatTime(item.time);
    const row = element('li', 'yr-tb-row');
    row.dataset.id = item.id;

    const time = button('yr-tb-time', `Jump to ${label}`);
    time.textContent = label;
    time.title = 'Jump to this moment';
    time.addEventListener('click', () => seek(item.time));

    const note = element('input', 'yr-tb-note');
    note.type = 'text';
    note.maxLength = maxNoteLength;
    note.placeholder = 'Add a note';
    note.value = item.note;
    note.autocomplete = 'off';
    note.setAttribute('aria-label', `Note for ${label}`);
    note.addEventListener('input', () => { item.note = note.value; scheduleSave(); });
    note.addEventListener('change', flushSave);
    note.addEventListener('blur', flushSave);
    note.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing) note.blur();
    });

    const del = button('yr-tb-icon-button yr-tb-delete', `Delete bookmark at ${label}`);
    del.title = 'Delete';
    del.append(svgIcon(icons.remove).svg);
    del.addEventListener('click', () => remove(item.id));

    row.append(time, note, del);
    return row;
  }

  function updateActive() {
    if (!attachment || panel.hidden) return;
    const now = attachment.video.currentTime + 0.5;
    const active = bookmarks.findLast((bookmark) => bookmark.time <= now)?.id;
    for (const row of list.children) {
      if (row instanceof HTMLElement && row.dataset.id === active) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
  }

  function renderMarkers() {
    const duration = attachment?.video.duration;
    const bar = attachment?.player.querySelector('.ytp-progress-bar');
    if (!bar || !settings.showMarkers || !duration || !Number.isFinite(duration)) {
      markers.remove();
      return;
    }
    if (markers.parentElement !== bar) bar.append(markers);
    markers.replaceChildren(...bookmarks.filter(({ time }) => time <= duration).map(({ time }) => {
      const marker = element('span', 'yr-tb-marker');
      marker.style.insetInlineStart = `${(time / duration) * 100}%`;
      return marker;
    }));
  }

  function render() {
    list.replaceChildren(...bookmarks.map(rowFor));
    count.hidden = bookmarks.length === 0;
    count.textContent = String(bookmarks.length);
    empty.hidden = bookmarks.length > 0;
    footer.hidden = bookmarks.length === 0;
    resetClearButton();
    toggleIcon.shape.setAttribute('d', bookmarks.length ? icons.filled : icons.outline);
    toggle.toggleAttribute('data-has-bookmarks', bookmarks.length > 0);
    renderMarkers();
    updateActive();
  }

  function place() {
    placeFrame = 0;
    if (!attachment) return;
    const { player } = attachment;
    const controls = player.querySelector('.ytp-right-controls');
    if (controls) {
      const anchor = controls.querySelector('.ytp-settings-button');
      if (anchor ? anchor.previousElementSibling !== toggle : toggle.parentElement !== controls) {
        if (anchor) anchor.before(toggle);
        else controls.prepend(toggle);
      }
    }
    if (panel.parentElement !== player) player.append(panel, toast);
    if (markers.parentElement !== player.querySelector('.ytp-progress-bar')) renderMarkers();
  }

  function schedulePlace() {
    if (!placeFrame) placeFrame = requestAnimationFrame(place);
  }

  function openPanel() {
    if (!attachment || !panel.hidden) return;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    refreshAddLabel();
    updateActive();
    openController = new AbortController();
    document.addEventListener('pointerdown', (event) => {
      const path = event.composedPath();
      if (!path.includes(panel) && !path.includes(toggle)) closePanel();
    }, { capture: true, signal: openController.signal });
  }

  function closePanel(returnFocus = false) {
    if (panel.hidden) return;
    flushSave();
    openController?.abort();
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggle.focus();
  }

  function add() {
    if (!attachment) return;
    const { player, video } = attachment;
    if (player.matches('.ad-showing, .ad-interrupting')) return showToast('Bookmarks are unavailable during ads');
    if (!Number.isFinite(video.duration)) return showToast('Bookmarks are unavailable for live streams');
    if (!ready) return showToast('Bookmarks are still loading');

    const time = Math.floor(video.currentTime);
    if (bookmarks.some((bookmark) => bookmark.time === time)) return showToast(`Already bookmarked at ${formatTime(time)}`);
    if (bookmarks.length >= maxBookmarks) return showToast(`Limit of ${maxBookmarks} bookmarks reached`);

    const item: Bookmark = { id: crypto.randomUUID(), time, note: '', created: Date.now() };
    commit([...bookmarks, item]);
    refreshAddLabel();
    if (settings.promptForNote) openPanel();
    else showToast(`Bookmarked ${formatTime(time)}`);
    const row = [...list.children].find((child) => child instanceof HTMLElement && child.dataset.id === item.id);
    row?.scrollIntoView({ block: 'nearest' });
    if (settings.promptForNote) row?.querySelector<HTMLInputElement>('.yr-tb-note')?.focus();
  }

  toggle.addEventListener('click', () => {
    if (panel.hidden) openPanel();
    else closePanel();
  });
  closeButton.addEventListener('click', () => closePanel(true));
  addButton.addEventListener('click', add);
  clearButton.addEventListener('click', () => {
    if (clearButton.dataset.confirming !== 'true') {
      clearButton.dataset.confirming = 'true';
      clearButton.textContent = 'Click again to clear all';
      confirmTimer = window.setTimeout(resetClearButton, 3000);
      return;
    }
    removed = bookmarks.slice();
    commit([]);
    showToast(`${removed.length} bookmarks removed`, { label: 'Undo', run: restoreRemoved });
  });
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(true);
    }
  });

  window.addEventListener('keydown', (event) => {
    const key = normalizeShortcut(settings.shortcut);
    if (!attachment || !key || event.defaultPrevented || event.isComposing || event.repeat
      || event.ctrlKey || event.altKey || event.metaKey || event.key.toLowerCase() !== key
      || isEditable(event.composedPath()[0])) return;
    event.preventDefault();
    event.stopPropagation();
    add();
  }, { capture: true, signal: lifetime.signal });

  const onStorageChange: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
    const change = attachment && changes[storageKey(attachment.id)];
    if (!change || dirty) return;
    const next = readBookmarks(change.newValue);
    if (JSON.stringify(next) === JSON.stringify(bookmarks)) return;
    bookmarks = next;
    render();
  };
  browser.storage.local.onChanged.addListener(onStorageChange);

  applySettings();

  function detach() {
    flushSave();
    closePanel();
    loadToken++;
    window.cancelAnimationFrame(placeFrame);
    placeFrame = 0;
    attachment?.controller.abort();
    attachment?.observer.disconnect();
    attachment = undefined;
    bookmarks = [];
    removed = [];
    ready = false;
    hideToast();
    for (const node of [toggle, markers, panel, toast]) node.remove();
  }

  return {
    /** Returns false when the player controls are not ready yet so the caller can retry. */
    attach(player: HTMLElement, video: HTMLVideoElement, id: string) {
      if (!/^[\w-]{11}$/.test(id)) {
        detach();
        return true;
      }
      const chrome = player.querySelector('.ytp-chrome-bottom');
      if (!chrome || !player.querySelector('.ytp-right-controls')) return false;
      if (attachment?.player === player && attachment.video === video && attachment.id === id) {
        place();
        return true;
      }

      detach();
      const controller = new AbortController();
      const observer = new MutationObserver(schedulePlace);
      attachment = { player, video, id, controller, observer };
      const options = { signal: controller.signal };
      video.addEventListener('timeupdate', () => {
        if (panel.hidden) return;
        refreshAddLabel();
        updateActive();
      }, options);
      video.addEventListener('seeked', updateActive, options);
      video.addEventListener('durationchange', renderMarkers, options);
      video.addEventListener('loadedmetadata', renderMarkers, options);
      // YouTube and other plugins can rebuild the toolbar, so re-insert our button when it disappears.
      observer.observe(chrome, { childList: true, subtree: true });
      place();
      render();
      void load(id);
      return true;
    },
    detach,
    update(next: TimelineBookmarkSettings) {
      settings = next;
      applySettings();
      refreshAddLabel();
      renderMarkers();
    },
    dispose() {
      detach();
      lifetime.abort();
      browser.storage.local.onChanged.removeListener(onStorageChange);
      window.clearTimeout(confirmTimer);
      style.remove();
    },
  };
}
