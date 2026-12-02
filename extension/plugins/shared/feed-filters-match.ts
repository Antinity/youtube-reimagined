/** Pure helpers for Feed Filters: list parsing and channel, keyword, and progress matching. */

const maxPatternLength = 120;
const maxTitleLength = 400;

/** Splits a setting on commas and line breaks, trims entries, and drops blanks and repeats. */
export function splitList(text: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of text.split(/[,\n\r]+/)) {
    const entry = raw.trim();
    const key = entry.toLowerCase();
    if (!entry || seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}

/** Lowercases a channel name, `@handle`, or handle URL so entries compare equal regardless of formatting. */
export function channelKey(value: string): string {
  let text = value.trim();
  const fromUrl = /youtube\.com\/(@[^/?#\s]+|channel\/[^/?#\s]+)/i.exec(text)?.[1];
  if (fromUrl) text = fromUrl.replace(/^channel\//i, '');
  try {
    text = decodeURIComponent(text);
  } catch {
    // Keep the raw text when it is not valid percent-encoding.
  }
  return text.replace(/^@/, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Builds a predicate over the identifiers (name, handle, channel ID) found on a card. */
export function buildChannelMatcher(entries: readonly string[]): (identifiers: readonly string[]) => boolean {
  const keys = new Set(entries.map(channelKey).filter(Boolean));
  if (!keys.size) return () => false;
  return (identifiers) => identifiers.some((identifier) => {
    const key = channelKey(identifier);
    return key !== '' && keys.has(key);
  });
}

/** Adds a channel to a list unless an equivalent entry exists. Returns a new array. */
export function withChannel(entries: readonly string[], channel: string): string[] {
  const key = channelKey(channel);
  if (!key || entries.some((entry) => channelKey(entry) === key)) return [...entries];
  return [...entries, channel.trim()];
}

export function withoutChannel(entries: readonly string[], channel: string): string[] {
  const key = channelKey(channel);
  return entries.filter((entry) => channelKey(entry) !== key);
}

/** Merges the setting text with the list saved from the video menu. */
export function mergeChannels(settingText: string, saved: readonly string[]): string[] {
  return splitList([settingText, ...saved].join('\n'));
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Rejects patterns with a quantified group that itself contains a quantifier, the classic catastrophic-backtracking shape.
const unsafeRepeat = /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d)/;

/** Parses a `/pattern/` entry. Returns undefined when it is not a regex entry or is unsafe or invalid. */
export function parseRegexEntry(entry: string): RegExp | undefined {
  const match = /^\/(.+)\/([iu]*)$/.exec(entry);
  if (!match) return undefined;
  const [, source = '', flags = ''] = match;
  if (source.length > maxPatternLength || unsafeRepeat.test(source) || /\\[1-9k]/.test(source)) return undefined;
  try {
    return new RegExp(source, [...new Set(`i${flags}`)].join(''));
  } catch {
    return undefined;
  }
}

/** Builds a predicate matching titles against whole-word keywords and simple `/regex/` entries. */
export function buildKeywordMatcher(text: string): (title: string) => boolean {
  const patterns: RegExp[] = [];
  for (const entry of splitList(text)) {
    if (entry.startsWith('/') && entry.length > 2) {
      const regex = parseRegexEntry(entry);
      if (regex) patterns.push(regex);
      continue;
    }
    const words = entry.split(/\s+/).map(escapeRegExp).join('\\s+');
    patterns.push(new RegExp(`(?<![\\p{L}\\p{N}_])${words}(?![\\p{L}\\p{N}_])`, 'iu'));
  }
  if (!patterns.length) return () => false;
  return (title) => {
    const subject = title.slice(0, maxTitleLength);
    return patterns.some((pattern) => pattern.test(subject));
  };
}

/** Reads a percentage from an inline style value such as `width: 42%;` or `42%`. */
export function parseWidthPercent(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const match = /(?:width\s*:\s*)?(\d+(?:\.\d+)?)\s*%/i.exec(value);
  if (!match) return undefined;
  const percent = Number(match[1]);
  return Number.isFinite(percent) ? Math.min(100, percent) : undefined;
}

/** Pulls a stable handle or channel ID out of a channel link. */
export function channelFromHref(href: string): string | undefined {
  const match = /^(?:https?:\/\/[^/]+)?\/(?:(@[^/?#]+)|channel\/(UC[\w-]+))/.exec(href);
  const found = match?.[1] ?? match?.[2];
  if (!found) return undefined;
  try {
    return decodeURIComponent(found);
  } catch {
    return found;
  }
}
