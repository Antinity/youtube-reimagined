import { storagePrefix, readBookmarks, videoIdPattern, type Bookmark } from '@/plugins/shared/timeline-bookmarks-store';

export interface VideoBookmarks {
  videoId: string;
  bookmarks: Bookmark[];
  /** The newest `created` time among the video's bookmarks. Bookmarks do not store an edit time. */
  updated: number;
}

export const timelineBookmarksPluginId = 'timeline-bookmarks';

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

export const videoUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;
export const bookmarkUrl = (videoId: string, time: number) => `${videoUrl(videoId)}&t=${Math.floor(time)}s`;
export const thumbnailUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/** Groups raw storage values by video, ignoring unrelated keys, and puts the newest-updated video first. */
export function collectVideos(all: Readonly<Record<string, unknown>>): VideoBookmarks[] {
  const videos: VideoBookmarks[] = [];
  for (const [key, value] of Object.entries(all)) {
    if (!key.startsWith(storagePrefix)) continue;
    const videoId = key.slice(storagePrefix.length);
    if (!videoIdPattern.test(videoId)) continue;
    const bookmarks = readBookmarks(value);
    if (bookmarks.length) videos.push({ videoId, bookmarks, updated: Math.max(...bookmarks.map(({ created }) => created)) });
  }
  return videos.sort((a, b) => b.updated - a.updated || a.videoId.localeCompare(b.videoId));
}

/** Keeps bookmarks whose note matches, or every bookmark of a video whose ID matches. */
export function filterVideos(videos: readonly VideoBookmarks[], query: string): VideoBookmarks[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...videos];
  return videos.flatMap((video) => {
    if (video.videoId.toLowerCase().includes(needle)) return [video];
    const bookmarks = video.bookmarks.filter(({ note }) => note.toLowerCase().includes(needle));
    return bookmarks.length ? [{ ...video, bookmarks }] : [];
  });
}

export function toMarkdown(videos: readonly VideoBookmarks[]): string {
  const sections = videos.map(({ videoId, bookmarks }) => [
    `## ${videoUrl(videoId)}`,
    '',
    ...bookmarks.map(({ time, note }) => `- [${formatTime(time)}](${bookmarkUrl(videoId, time)})${note ? ` ${note}` : ''}`),
  ].join('\n'));
  return ['# Timeline bookmarks', ...sections].join('\n\n') + '\n';
}

export function toJson(videos: readonly VideoBookmarks[]): string {
  return JSON.stringify(Object.fromEntries(videos.map(({ videoId, bookmarks }) => [videoId, bookmarks])), null, 2);
}
