import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { downloadFile } from '@/data/backup';
import { storageKey, storagePrefix, readBookmarks } from '@/plugins/shared/timeline-bookmarks-store';
import { AppIcon } from './Icon';
import { Search } from './Shell';
import { useConfirm } from './Confirm';
import {
  bookmarkUrl, collectVideos, filterVideos, formatTime, thumbnailUrl, toJson, toMarkdown, videoUrl, type VideoBookmarks,
} from './bookmarks-data';

/** Every saved video's bookmarks, kept current as storage changes. Undefined until first read. */
export function useTimelineBookmarks(): { videos?: VideoBookmarks[]; error: string } {
  const [videos, setVideos] = useState<VideoBookmarks[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const read = () => browser.storage.local.get(null).then((all) => {
      if (cancelled) return;
      setError('');
      setVideos(collectVideos(all));
    }).catch((cause) => {
      if (!cancelled) setError(`Could not read bookmarks. ${String(cause)}`);
    });
    const onChanged = (changes: Record<string, unknown>) => {
      if (Object.keys(changes).some((key) => key.startsWith(storagePrefix))) void read();
    };
    void read();
    browser.storage.local.onChanged.addListener(onChanged);
    return () => {
      cancelled = true;
      browser.storage.local.onChanged.removeListener(onChanged);
    };
  }, []);

  return { videos, error };
}

export function BookmarksPage({ videos }: { videos: readonly VideoBookmarks[] }) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const confirm = useConfirm();
  const matches = filterVideos(videos, query);

  async function run(action: () => Promise<unknown> | void) {
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  const open = (videoId: string, time: number) => run(() => browser.tabs.create({ url: bookmarkUrl(videoId, time) }));

  // Read the latest value first so a bookmark saved from a video page in the meantime is not overwritten.
  const remove = (videoId: string, bookmarkId: string) => run(async () => {
    const key = storageKey(videoId);
    const kept = readBookmarks((await browser.storage.local.get(key))[key]).filter(({ id }) => id !== bookmarkId);
    await (kept.length ? browser.storage.local.set({ [key]: kept }) : browser.storage.local.remove(key));
  });

  const removeAll = (videoId: string) => run(async () => {
    if (!await confirm({ title: 'Delete all bookmarks for this video?',
      message: `Delete every timeline bookmark saved for ${videoId}. This cannot be undone.`,
      action: 'Delete bookmarks', destructive: true })) return;
    await browser.storage.local.remove(storageKey(videoId));
  });

  const exportAs = (kind: 'markdown' | 'json') => run(() => {
    if (kind === 'markdown') downloadFile(new Blob([toMarkdown(videos)], { type: 'text/markdown' }), 'timeline-bookmarks.md');
    else downloadFile(new Blob([toJson(videos)], { type: 'application/json' }), 'timeline-bookmarks.json');
  });

  return <section className="page bookmarks-page">
    <h1 className="visually-hidden">Bookmarks</h1>
    {error && <p className="notice error" role="alert">{error}</p>}
    {videos.length === 0 ? <p className="empty">No timeline bookmarks yet. Save one from a video to see it here.</p> : <>
      <Search label="Search bookmarks" value={query} setValue={setQuery} />
      <div className="transfer-actions">
        <button className="primary" onClick={() => { void exportAs('markdown'); }}>Export Markdown</button>
        <button className="primary" onClick={() => { void exportAs('json'); }}>Export JSON</button>
      </div>
      {matches.length === 0 && <p className="empty">No bookmarks match your search.</p>}
      <div className="cards">
        {matches.map(({ videoId, bookmarks }) => <article className="plugin-card bookmark-video" key={videoId}>
          <div className="bookmark-video-top">
            <img src={thumbnailUrl(videoId)} alt="" width={96} height={54} loading="lazy" />
            <div className="bookmark-video-copy">
              <h2><a href={videoUrl(videoId)} target="_blank" rel="noreferrer">{videoId}</a></h2>
              <p>{bookmarks.length} bookmark{bookmarks.length === 1 ? '' : 's'}</p>
            </div>
            <button className="icon-button" title={`Delete all bookmarks for ${videoId}`}
              aria-label={`Delete all bookmarks for ${videoId}`} onClick={() => { void removeAll(videoId); }}>
              <AppIcon name="trash" size={20} /></button>
          </div>
          <ul className="bookmark-list">
            {bookmarks.map(({ id, time, note }) => <li key={id}>
              <button className="bookmark-open" title="Open at this time"
                aria-label={`Open ${videoId} at ${formatTime(time)}${note ? `: ${note}` : ''}`}
                onClick={() => { void open(videoId, time); }}>
                <time className="bookmark-time">{formatTime(time)}</time>
                <span className={note ? 'bookmark-note' : 'bookmark-note untitled'}>{note || 'Untitled'}</span>
              </button>
              <button className="icon-button" title="Delete bookmark"
                aria-label={`Delete bookmark at ${formatTime(time)} on ${videoId}`}
                onClick={() => { void remove(videoId, id); }}><AppIcon name="close" size={18} /></button>
            </li>)}
          </ul>
        </article>)}
      </div>
    </>}
  </section>;
}
