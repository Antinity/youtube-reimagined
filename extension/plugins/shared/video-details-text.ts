export interface TranscriptSegment {
  time: string;
  text: string;
}

/** Splits a keywords meta value into unique, non-empty tags. */
export function parseKeywords(content: string | null | undefined) {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of (content ?? '').split(',')) {
    const tag = raw.trim().replace(/\s+/g, ' ');
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/** Reads the keywords and video id from a watch page's HTML, so tags can be fetched for the current video. */
export function parseWatchHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    id: doc.querySelector('meta[itemprop="identifier"], meta[itemprop="videoId"]')?.getAttribute('content') ?? null,
    keywords: parseKeywords(doc.querySelector('meta[name="keywords"]')?.getAttribute('content')),
  };
}

/** Turns transcript segments into plain text, one line per segment. */
export function formatTranscript(segments: TranscriptSegment[], timestamps: boolean) {
  return segments
    .flatMap(({ time, text }) => {
      const line = text.replace(/\s+/g, ' ').trim();
      if (!line) return [];
      return [timestamps && time ? `[${time.trim()}] ${line}` : line];
    })
    .join('\n');
}

/** Builds a safe .txt file name from a video title. */
export function transcriptFilename(title: string | null | undefined) {
  const cleaned = (title ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|[. ]+$/g, '')
    .slice(0, 120)
    .trim();
  return `${cleaned || 'transcript'} - transcript.txt`;
}
