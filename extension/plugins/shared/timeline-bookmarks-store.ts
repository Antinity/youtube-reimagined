import { browser } from 'wxt/browser';

export interface Bookmark {
  id: string;
  time: number;
  note: string;
  created: number;
}

export type BookmarkStore = ReturnType<typeof createBookmarkStore>;

// Kept outside the `plugin:` prefix so resetting preferences never deletes saved bookmarks.
export const storagePrefix = 'timeline-bookmarks:';
const dayMilliseconds = 86_400_000;
export const maxBookmarks = 200;
export const maxNoteLength = 120;
export const videoIdPattern = /^[\w-]{11}$/;

export const storageKey = (videoId: string) => `${storagePrefix}${videoId}`;
export const byTime = (a: Bookmark, b: Bookmark) => a.time - b.time || a.created - b.created;

export function readBookmarks(value: unknown): Bookmark[] {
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

/**
 * One place for everything stored. Each video has its own key, and an in-memory count per video lets
 * feeds show a badge without reading every bookmark. The index is rebuilt from storage on startup.
 */
export function createBookmarkStore() {
  const counts = new Map<string, number>();
  const listeners = new Set<(videoId: string, items: readonly Bookmark[]) => void>();
  let writes: Promise<unknown> = Promise.resolve();
  let disposed = false;
  const storageChanges = browser.storage.local.onChanged;
  // After an extension reload, storage calls fail in old tabs; only report errors while the context is live.
  const report = (message: string) => (error: unknown) => {
    if (browser.runtime?.id) console.error(message, error);
  };

  const indexed = browser.storage.local.get(null).then((all) => {
    for (const [key, value] of Object.entries(all)) {
      if (!key.startsWith(storagePrefix)) continue;
      const count = readBookmarks(value).length;
      if (count) counts.set(key.slice(storagePrefix.length), count);
    }
  }).catch(report('Could not index timeline bookmarks'));

  const onChanged: Parameters<typeof storageChanges.addListener>[0] = (changes) => {
    for (const [key, change] of Object.entries(changes)) {
      if (!key.startsWith(storagePrefix)) continue;
      const videoId = key.slice(storagePrefix.length);
      const items = readBookmarks(change.newValue);
      if (items.length) counts.set(videoId, items.length);
      else counts.delete(videoId);
      for (const listener of listeners) listener(videoId, items);
    }
  };
  storageChanges.addListener(onChanged);

  function enqueue(task: () => Promise<unknown>) {
    writes = writes.then(task).catch(report('Could not save timeline bookmarks'));
    return writes;
  }

  return {
    /** Resolves once the per-video counts are ready. */
    ready: () => indexed,
    count: (videoId: string) => counts.get(videoId) ?? 0,
    get size() { return counts.size; },

    async load(videoId: string) {
      const values = await browser.storage.local.get(storageKey(videoId));
      return readBookmarks(values[storageKey(videoId)]);
    },

    save(videoId: string, items: readonly Bookmark[]) {
      const key = storageKey(videoId);
      const snapshot = items.map((item) => ({ ...item }));
      if (snapshot.length) counts.set(videoId, snapshot.length);
      else counts.delete(videoId);
      return enqueue(() => (snapshot.length ? browser.storage.local.set({ [key]: snapshot }) : browser.storage.local.remove(key)));
    },

    /** Calls back whenever any video's bookmarks change, including from other tabs. */
    watch(listener: (videoId: string, items: readonly Bookmark[]) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Deletes bookmarks created more than `days` days ago. Bookmarks with no creation time are kept. */
    async prune(days: number) {
      if (!(days > 0)) return;
      await indexed;
      return enqueue(async () => {
        const keys = [...counts.keys()].map(storageKey);
        if (!keys.length) return;
        const cutoff = Date.now() - days * dayMilliseconds;
        const updates: Record<string, Bookmark[]> = {};
        const removals: string[] = [];
        for (const [key, value] of Object.entries(await browser.storage.local.get(keys))) {
          const items = readBookmarks(value);
          const kept = items.filter(({ created }) => !created || created >= cutoff);
          if (kept.length === items.length) continue;
          if (kept.length) updates[key] = kept;
          else removals.push(key);
        }
        if (Object.keys(updates).length) await browser.storage.local.set(updates);
        if (removals.length) await browser.storage.local.remove(removals);
      });
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      // The browser discards storage listeners when it invalidates the extension context.
      if (!browser.runtime?.id) return;
      try {
        storageChanges.removeListener(onChanged);
      } catch (error) {
        if (browser.runtime?.id) throw error;
      }
    },
  };
}
