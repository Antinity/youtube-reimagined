import { browser } from 'wxt/browser';

/*
 * Client for the public SponsorBlock API (https://wiki.sponsor.ajay.app/w/API_Docs).
 * SponsorBlock data is licensed under CC BY-NC-SA 4.0: https://sponsor.ajay.app/
 */

export type ActionType = 'skip' | 'mute' | 'full' | 'poi' | 'chapter';

interface CategoryInfo {
  label: string;
  /** Default colour, from the SponsorBlock extension. Themes can override it with `--sb-category-<id>`. */
  color: string;
  /** Action types the server accepts for this category, the first being the usual one. */
  actions: readonly ActionType[];
}

export const categories = {
  sponsor: { label: 'Sponsor', color: '#00d400', actions: ['skip', 'mute', 'full'] },
  selfpromo: { label: 'Self-promotion', color: '#ffff00', actions: ['skip', 'mute', 'full'] },
  exclusive_access: { label: 'Exclusive access', color: '#008a5c', actions: ['full'] },
  interaction: { label: 'Interaction reminder', color: '#cc00ff', actions: ['skip', 'mute'] },
  intro: { label: 'Intro', color: '#00ffff', actions: ['skip', 'mute'] },
  outro: { label: 'Outro', color: '#0202ed', actions: ['skip', 'mute'] },
  preview: { label: 'Preview or recap', color: '#008fd6', actions: ['skip', 'mute'] },
  hook: { label: 'Hook or greeting', color: '#395699', actions: ['skip', 'mute'] },
  filler: { label: 'Filler tangent', color: '#7300ff', actions: ['skip', 'mute'] },
  music_offtopic: { label: 'Non-music section', color: '#ff9900', actions: ['skip'] },
  poi_highlight: { label: 'Highlight', color: '#ff1684', actions: ['poi'] },
  chapter: { label: 'Chapter', color: '#ffd983', actions: ['chapter'] },
} as const satisfies Record<string, CategoryInfo>;

export type Category = keyof typeof categories;
export const categoryIds = Object.keys(categories) as Category[];
const actionTypes: readonly ActionType[] = ['skip', 'mute', 'full', 'poi', 'chapter'];

export const actionLabels: Readonly<Record<ActionType, string>> = {
  skip: 'Skip', mute: 'Mute', full: 'Whole video', poi: 'Highlight', chapter: 'Chapter',
};

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && Object.hasOwn(categories, value);
}

export function categoryColor(category: Category) {
  return `var(--sb-category-${category}, ${categories[category].color})`;
}

export interface Segment {
  uuid: string;
  category: Category;
  actionType: ActionType;
  start: number;
  end: number;
  votes: number;
  locked: boolean;
  description: string;
}

export interface DraftSegment {
  category: Category;
  actionType: ActionType;
  start: number;
  end: number;
  description: string;
}

export class SponsorBlockError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

export const defaultServer = 'https://sponsor.ajay.app';
export const guidelinesUrl = 'https://wiki.sponsor.ajay.app/w/Guidelines';
const hashPrefixLength = 5;
const userIdKey = 'sponsor-block:user-id';
const statsKey = 'sponsor-block:stats';
const maxMessageLength = 300;

/** Only HTTPS origins are accepted, so a typo can never send data to an unexpected path or over HTTP. */
export function serverOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.origin : defaultServer;
  } catch {
    return defaultServer;
  }
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readSegment(value: unknown): Segment | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { UUID, category, actionType, segment, votes, locked, description } = value as Record<string, unknown>;
  if (typeof UUID !== 'string' || !UUID || !isCategory(category)) return undefined;
  const action = typeof actionType === 'string' && actionTypes.includes(actionType as ActionType) ? actionType as ActionType : 'skip';
  if (!(categories[category].actions as readonly ActionType[]).includes(action)) return undefined;
  if (!Array.isArray(segment) || segment.length !== 2) return undefined;
  const [start, end] = segment;
  if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)
    || start < 0 || end < start) return undefined;
  return {
    uuid: UUID,
    category,
    actionType: action,
    start,
    end,
    votes: typeof votes === 'number' && Number.isFinite(votes) ? votes : 0,
    locked: locked === 1 || locked === true,
    description: typeof description === 'string' ? description.slice(0, 200) : '',
  };
}

async function failure(response: Response, fallback: string) {
  let detail = '';
  try {
    detail = (await response.text()).trim().slice(0, maxMessageLength);
  } catch { /* The status alone still explains the failure. */ }
  // Some errors return an HTML page; only show plain sentences from the server.
  if (detail.startsWith('<') || detail.startsWith('{')) detail = '';
  const messages: Record<number, string> = {
    409: 'This segment was already submitted.',
    429: 'Too many requests. Wait a moment and try again.',
  };
  return new SponsorBlockError(detail || messages[response.status] || `${fallback} (error ${response.status}).`, response.status);
}

async function request(url: URL, init: RequestInit, fallback: string) {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', ...init });
  } catch {
    throw new SponsorBlockError('Could not reach the SponsorBlock server.');
  }
  if (!response.ok) throw await failure(response, fallback);
  return response;
}

/**
 * Looks up segments by the first characters of the video ID's SHA-256 hash, so the server
 * never learns which video is playing. The matching video is picked out locally.
 */
export async function fetchSegments(server: string, videoId: string, signal?: AbortSignal): Promise<Segment[]> {
  const prefix = (await sha256Hex(videoId)).slice(0, hashPrefixLength);
  const url = new URL(`/api/skipSegments/${prefix}`, server);
  url.searchParams.set('categories', JSON.stringify(categoryIds));
  url.searchParams.set('actionTypes', JSON.stringify(actionTypes));
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new SponsorBlockError('Could not reach the SponsorBlock server.');
  }
  if (response.status === 404) return [];
  if (!response.ok) throw await failure(response, 'Could not load segments');
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new SponsorBlockError('The SponsorBlock server sent an unexpected reply.');
  const match = body.find((entry) => entry && typeof entry === 'object' && (entry as { videoID?: unknown }).videoID === videoId);
  const segments = (match as { segments?: unknown } | undefined)?.segments;
  if (!Array.isArray(segments)) return [];
  return segments.flatMap((item) => readSegment(item) ?? []).sort((a, b) => a.start - b.start || a.end - b.end);
}

let userIdPromise: Promise<string> | undefined;

/**
 * A random private ID that SponsorBlock uses to group your votes and submissions. It stays on this
 * device, outside the `plugin:` prefix, so resetting preferences does not cost your reputation.
 */
export function getUserId() {
  return userIdPromise ??= (async () => {
    const stored = (await browser.storage.local.get(userIdKey))[userIdKey];
    if (typeof stored === 'string' && stored.length >= 32) return stored;
    const created = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
    await browser.storage.local.set({ [userIdKey]: created });
    // Another tab may have created one at the same moment; settle on whichever was stored.
    const settled = (await browser.storage.local.get(userIdKey))[userIdKey];
    return typeof settled === 'string' && settled.length >= 32 ? settled : created;
  })().catch((error) => {
    userIdPromise = undefined;
    throw error;
  });
}

function userAgent() {
  return `YouTube Reimagined/${browser.runtime.getManifest().version}`;
}

export async function submitSegments(server: string, videoId: string, videoDuration: number, drafts: readonly DraftSegment[]) {
  const response = await request(new URL('/api/skipSegments', server), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      videoID: videoId,
      userID: await getUserId(),
      userAgent: userAgent(),
      videoDuration,
      segments: drafts.map(({ category, actionType, start, end, description }) => ({
        segment: [start, end], category, actionType, description: actionType === 'chapter' ? description : '',
      })),
    }),
  }, 'Could not submit segments');
  const body: unknown = await response.json().catch(() => []);
  return Array.isArray(body) ? body.flatMap((item) => {
    const uuid = item && typeof item === 'object' ? (item as { UUID?: unknown }).UUID : undefined;
    return typeof uuid === 'string' ? [uuid] : [];
  }) : [];
}

/** 1 upvotes, 0 downvotes, and 20 removes your earlier vote. */
export type VoteType = 0 | 1 | 20;

export async function vote(server: string, uuid: string, type: VoteType) {
  const url = new URL('/api/voteOnSponsorTime', server);
  url.searchParams.set('UUID', uuid);
  url.searchParams.set('userID', await getUserId());
  url.searchParams.set('type', String(type));
  await request(url, { method: 'POST' }, 'Could not send your vote');
}

export async function voteCategory(server: string, uuid: string, category: Category) {
  const url = new URL('/api/voteOnSponsorTime', server);
  url.searchParams.set('UUID', uuid);
  url.searchParams.set('userID', await getUserId());
  url.searchParams.set('category', category);
  await request(url, { method: 'POST' }, 'Could not change the category');
}

/** Counts a skip toward the segment's view total, which credits whoever submitted it. */
export function reportViewed(server: string, uuid: string) {
  const url = new URL('/api/viewedVideoSponsorTime', server);
  url.searchParams.set('UUID', uuid);
  void request(url, { method: 'POST' }, 'Could not count the skip').catch(() => {});
}

export interface SkipStats {
  skips: number;
  seconds: number;
}

function readStats(value: unknown): SkipStats {
  const { skips, seconds } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    skips: typeof skips === 'number' && Number.isFinite(skips) && skips > 0 ? Math.floor(skips) : 0,
    seconds: typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
  };
}

let statsWrites: Promise<unknown> = Promise.resolve();

export async function loadStats() {
  return readStats((await browser.storage.local.get(statsKey))[statsKey]);
}

export function recordSkip(seconds: number) {
  statsWrites = statsWrites.then(async () => {
    const stats = await loadStats();
    await browser.storage.local.set({ [statsKey]: { skips: stats.skips + 1, seconds: stats.seconds + Math.max(0, seconds) } });
  }).catch((error) => {
    if (browser.runtime?.id) console.error('Could not save SponsorBlock stats', error);
  });
  return statsWrites;
}
