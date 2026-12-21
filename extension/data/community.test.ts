import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { discoverPlugins } from '@/plugin-engine';
import { installedKey } from '@/plugin-engine/installed';
import { defaultThemeId } from '@/theme-engine';
import { installedThemesKey } from '@/theme-engine/installed';
import {
  communityAssetUrl, communityKey, communitySourceUrl, compareVersions, computeCommunityInstallStates,
  loadCommunityCatalog, prepareCommunityInstall, validateCommunityCatalog, watchCommunityInstallStates,
  type CommunityInstallState, type CommunityModule,
} from './community';

const base = 'https://raw.githubusercontent.com/Antinity/youtube-reimagined/main/community/';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const pluginSource = (id = 'channel-focus', version = '1.0.0') => `export default {
  id: '${id}', name: 'Channel Focus', description: 'Focus on channels', version: '${version}', authors: ['Ada'],
  activate() {},
};`;
const themeSource = (id = 'night-sky', version = '1.0.0') =>
  `/* ==Theme== {"id":"${id}","name":"Night Sky","description":"Dark","version":"${version}","authors":["Ada"]} ==/Theme== */
html { color: red; }`;

function entry(overrides: Record<string, unknown> = {}): CommunityModule {
  const source = pluginSource();
  return {
    kind: 'plugin', id: 'channel-focus', name: 'Channel Focus', description: 'Focus on channels', version: '1.0.0',
    authors: ['Ada'], path: 'plugins/channel-focus/plugin.js', sha256: sha(source), size: Buffer.byteLength(source),
    ...overrides,
  } as CommunityModule;
}

function themeEntry(source = themeSource(), overrides: Partial<CommunityModule> = {}): CommunityModule {
  return {
    kind: 'theme', id: 'night-sky', name: 'Night Sky', description: 'Dark', version: '1.0.0', authors: ['Ada'],
    path: 'themes/night-sky/theme.css', sha256: sha(source), size: Buffer.byteLength(source), ...overrides,
  };
}

function stubFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.credentials).toBe('omit');
    const route = routes[url.replace(base, '')];
    if (!route) throw new TypeError('Failed to fetch');
    return route();
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const json = (value: unknown) => () => new Response(JSON.stringify(value));

beforeEach(() => {
  fakeBrowser.reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('validateCommunityCatalog', () => {
  it('accepts valid entries and ignores unknown fields', () => {
    const modules = validateCommunityCatalog({
      schemaVersion: 1,
      modules: [
        { ...entry(), extra: true, homepage: 'https://example.com', license: 'MIT', preview: 'plugins/channel-focus/preview.webp' },
        themeEntry(),
      ],
    });
    expect(modules).toHaveLength(2);
    expect(modules[0]).toEqual({ ...entry(), homepage: 'https://example.com', license: 'MIT', preview: 'plugins/channel-focus/preview.webp' });
    expect(modules[0]).not.toHaveProperty('extra');
  });

  it.each([
    ['unknown kind', { kind: 'script' }],
    ['bad id', { id: 'Bad_Id', path: 'plugins/Bad_Id/plugin.js' }],
    ['empty name', { name: '  ' }],
    ['long name', { name: 'x'.repeat(81) }],
    ['long description', { description: 'x'.repeat(501) }],
    ['bad version', { version: '1.0' }],
    ['too many authors', { authors: Array(21).fill('Ada') }],
    ['non-string author', { authors: [1] }],
    ['path of another id', { path: 'plugins/other/plugin.js' }],
    ['path of another kind', { path: 'themes/channel-focus/theme.css' }],
    ['traversal path', { path: 'plugins/channel-focus/../x/plugin.js' }],
    ['bad preview', { preview: 'plugins/channel-focus/preview.gif' }],
    ['bad hash', { sha256: 'ABC' }],
    ['zero size', { size: 0 }],
    ['oversized', { size: 512 * 1024 + 1 }],
    ['fractional size', { size: 1.5 }],
    ['http homepage', { homepage: 'http://example.com' }],
    ['invalid homepage', { homepage: 'not a url' }],
    ['empty license', { license: '' }],
  ])('skips an entry with %s', (_label, overrides) => {
    expect(validateCommunityCatalog({ schemaVersion: 1, modules: [entry(overrides), themeEntry()] }))
      .toEqual([themeEntry()]);
  });

  it('keeps the first of duplicate kind and id pairs', () => {
    const modules = validateCommunityCatalog({
      schemaVersion: 1,
      modules: [entry({ name: 'First' }), entry({ name: 'Second' }), themeEntry(themeSource('channel-focus'), {
        id: 'channel-focus', path: 'themes/channel-focus/theme.css',
      })],
    });
    expect(modules.map((module) => [communityKey(module), module.name])).toEqual([
      ['plugin:channel-focus', 'First'], ['theme:channel-focus', 'Night Sky'],
    ]);
  });

  it.each([
    ['null', null],
    ['array', []],
    ['wrong schema', { schemaVersion: 2, modules: [] }],
    ['missing modules', { schemaVersion: 1 }],
  ])('rejects a %s top level', (_label, value) => {
    expect(() => validateCommunityCatalog(value)).toThrow();
  });
});

describe('URLs', () => {
  it('builds raw and source URLs for validated paths', () => {
    expect(communityAssetUrl('plugins/channel-focus/plugin.js')).toBe(`${base}plugins/channel-focus/plugin.js`);
    expect(communitySourceUrl(entry())).toBe('https://github.com/Antinity/youtube-reimagined/blob/main/community/plugins/channel-focus/plugin.js');
    expect(() => communityAssetUrl('../secret')).toThrow();
    expect(() => communityAssetUrl('https://evil.example/x.js')).toThrow();
  });
});

describe('loadCommunityCatalog', () => {
  const index = { schemaVersion: 1, modules: [entry(), { bogus: true }] };

  it('fetches, validates, caches, and dedupes concurrent requests', async () => {
    const fetch = stubFetch({ 'index.json': json(index) });
    const [first, second] = await Promise.all([loadCommunityCatalog(), loadCommunityCatalog()]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
    expect(first.modules).toEqual([entry()]);
    expect(first.stale).toBe(false);
    const cached = (await fakeBrowser.storage.local.get('community:catalog'))['community:catalog'];
    expect(cached).toMatchObject({ modules: [entry()], fetchedAt: first.fetchedAt });
  });

  it('serves the cache within the TTL and refetches after it or on refresh', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetch = stubFetch({ 'index.json': json(index) });
    await loadCommunityCatalog();
    await loadCommunityCatalog();
    expect(fetch).toHaveBeenCalledTimes(1);
    await loadCommunityCatalog({ refresh: true });
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    await loadCommunityCatalog();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('falls back to a stale cache when the refresh fails', async () => {
    stubFetch({ 'index.json': json(index) });
    const fresh = await loadCommunityCatalog();
    stubFetch({ 'index.json': () => new Response('nope', { status: 500 }) });
    const stale = await loadCommunityCatalog({ refresh: true });
    expect(stale).toEqual({ ...fresh, stale: true });
    stubFetch({ 'index.json': () => new Response('{not json') });
    expect((await loadCommunityCatalog({ refresh: true })).stale).toBe(true);
  });

  it('throws a readable error without a cache', async () => {
    stubFetch({});
    await expect(loadCommunityCatalog()).rejects.toThrow('Could not load the community catalog. Check your connection and try again.');
    stubFetch({ 'index.json': json({ schemaVersion: 2, modules: [] }) });
    await expect(loadCommunityCatalog()).rejects.toThrow(/could not be read/);
    expect(await fakeBrowser.storage.local.get('community:catalog')).toEqual({});
  });

  it('rejects oversized responses', async () => {
    stubFetch({ 'index.json': () => new Response('x'.repeat(1_000_001)) });
    await expect(loadCommunityCatalog()).rejects.toThrow(/too large/);
  });
});

describe('prepareCommunityInstall', () => {
  it('downloads, verifies, and inspects a plugin', async () => {
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(pluginSource()) });
    const result = await prepareCommunityInstall(entry());
    expect(result.errors).toEqual([]);
    expect(result.modules).toHaveLength(1);
    const [module] = result.modules;
    expect(module?.kind === 'plugin' && module.plugin.metadata).toMatchObject({ id: 'channel-focus', version: '1.0.0' });
    expect(module?.replaces).toBeUndefined();
  });

  it('reports an update of an installed plugin', async () => {
    await fakeBrowser.storage.local.set({
      [installedKey('channel-focus')]: { name: 'x.js', metadata: { id: 'channel-focus', version: '0.9.0' }, revision: 'r1' },
    });
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(pluginSource()) });
    const result = await prepareCommunityInstall(entry());
    expect(result.modules[0]?.replaces).toEqual({ revision: 'r1', version: '0.9.0' });
  });

  it('rejects content that does not match the catalog hash or size', async () => {
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(pluginSource().replace('Ada', 'Bob')) });
    await expect(prepareCommunityInstall(entry())).rejects.toThrow('The downloaded file did not match the catalog. Try again later.');
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(`${pluginSource()}\n`) });
    await expect(prepareCommunityInstall(entry())).rejects.toThrow(/did not match the catalog/);
  });

  it('reports a readable error when the download fails', async () => {
    stubFetch({});
    await expect(prepareCommunityInstall(entry())).rejects.toThrow(/Could not download Channel Focus/);
  });

  it('adds errors when the file disagrees with the catalog entry', async () => {
    const source = pluginSource('other-plugin', '2.0.0');
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(source) });
    const result = await prepareCommunityInstall(entry({ sha256: sha(source), size: Buffer.byteLength(source) }));
    expect(result.errors).toEqual([
      'The file\'s ID "other-plugin" does not match the catalog ID "channel-focus".',
      'The file\'s version 2.0.0 does not match the catalog version 1.0.0.',
    ]);
  });

  it('reports validation errors when the file is not a valid module of the catalog kind', async () => {
    const source = themeSource('channel-focus');
    stubFetch({ 'plugins/channel-focus/plugin.js': () => new Response(source) });
    const result = await prepareCommunityInstall(entry({ sha256: sha(source), size: Buffer.byteLength(source) }));
    expect(result.modules).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });

  it('installs a theme without its preview when the preview is invalid', async () => {
    const source = themeSource();
    const fetch = stubFetch({
      'themes/night-sky/theme.css': () => new Response(source),
      'themes/night-sky/preview.png': () => new Response('not an image'),
    });
    const result = await prepareCommunityInstall(themeEntry(source, { preview: 'themes/night-sky/preview.png' }));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(result.errors).toEqual([]);
    const [module] = result.modules;
    expect(module?.kind === 'theme' && module.theme.metadata.id).toBe('night-sky');
    expect(module?.kind === 'theme' && module.theme.preview).toBeUndefined();
  });
});

describe('compareVersions', () => {
  it.each([
    ['1.0.0', '1.0.0', 0],
    ['1.0.0', '1.0.1', -1],
    ['1.2.0', '1.10.0', -1],
    ['2.0.0', '1.99.99', 1],
    ['1.0.0-beta', '1.0.0', -1],
    ['1.0.0', '1.0.0-rc.1', 1],
    ['1.0.0-alpha', '1.0.0-beta', -1],
    ['1.0.0-rc.2', '1.0.0-rc.10', -1],
    ['1.0.0-rc', '1.0.0-rc.1', -1],
    ['1.0.0-1', '1.0.0-alpha', -1],
  ])('compares %s with %s', (a, b, expected) => {
    expect(Math.sign(compareVersions(a, b))).toBe(expected);
    expect(Math.sign(compareVersions(b, a))).toBe(-expected || 0);
  });
});

describe('install states', () => {
  const modules = [
    entry({ id: 'fresh', path: 'plugins/fresh/plugin.js' }),
    entry({ id: 'current', path: 'plugins/current/plugin.js', version: '1.2.0' }),
    entry({ id: 'old', path: 'plugins/old/plugin.js', version: '2.0.0' }),
    entry({ id: 'bundled', path: 'plugins/bundled/plugin.js' }),
    themeEntry(themeSource(), { version: '1.1.0' }),
    themeEntry(themeSource(), { id: defaultThemeId, path: `themes/${defaultThemeId}/theme.css` }),
  ];
  const plugin = (id: string, version: string) => ({ name: `${id}.js`, metadata: { id, version }, revision: 'r' });

  it('computes available, installed, update, and blocked states', () => {
    const states = computeCommunityInstallStates(modules, {
      [installedKey('current')]: plugin('current', '1.3.0'),
      [installedKey('old')]: plugin('old', '1.9.9'),
      [installedThemesKey]: [{ metadata: { id: 'night-sky', version: '1.0.0' }, css: '', revision: 'r' }],
    }, { plugins: new Set(['bundled']), themes: new Set([defaultThemeId]) });
    expect(Object.fromEntries(states)).toEqual({
      'plugin:fresh': { status: 'available' },
      'plugin:current': { status: 'installed', version: '1.3.0' },
      'plugin:old': { status: 'update', version: '1.9.9' },
      'plugin:bundled': { status: 'blocked', reason: '"bundled" belongs to a bundled plugin.' },
      'theme:night-sky': { status: 'update', version: '1.0.0' },
      [`theme:${defaultThemeId}`]: { status: 'blocked', reason: `"${defaultThemeId}" belongs to a bundled theme.` },
    });
  });

  it('watches storage and stops after unsubscribing', async () => {
    const [bundled] = await discoverPlugins();
    const watched = [...modules, entry({ id: bundled!.id, path: `plugins/${bundled!.id}/plugin.js` })];
    const updates: ReadonlyMap<string, CommunityInstallState>[] = [];
    const onError = vi.fn();
    const stop = watchCommunityInstallStates(watched, (states) => updates.push(states), onError);
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]!.get('plugin:fresh')).toEqual({ status: 'available' });
    expect(updates[0]!.get(`plugin:${bundled!.id}`)?.status).toBe('blocked');

    await fakeBrowser.storage.local.set({ unrelated: 1 });
    await fakeBrowser.storage.local.set({ [installedKey('fresh')]: plugin('fresh', '1.0.0') });
    await vi.waitFor(() => expect(updates).toHaveLength(2));
    expect(updates[1]!.get('plugin:fresh')).toEqual({ status: 'installed', version: '1.0.0' });

    await fakeBrowser.storage.local.set({ [installedThemesKey]: [{ metadata: { id: 'night-sky', version: '1.1.0' }, css: '', revision: 'r' }] });
    await vi.waitFor(() => expect(updates).toHaveLength(3));
    expect(updates[2]!.get('theme:night-sky')).toEqual({ status: 'installed', version: '1.1.0' });

    stop();
    await fakeBrowser.storage.local.set({ [installedKey('fresh')]: null });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(updates).toHaveLength(3);
    expect(onError).not.toHaveBeenCalled();
  });
});
