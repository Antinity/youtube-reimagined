import { browser } from 'wxt/browser';
import { discoverPlugins } from '@/plugin-engine';
import { installedKey, type InstalledPluginInfo } from '@/plugin-engine/installed';
import { isPluginId } from '@/plugin-engine/schema';
import { defaultThemeId, discoverThemes } from '@/theme-engine';
import { installedThemes, installedThemesKey } from '@/theme-engine/installed';
import { validatePreview } from '@/theme-engine/preview';
import { inspectModuleImport, type ModuleImport } from './module-import';

const repository = 'Antinity/youtube-reimagined';
const communityBaseUrl = `https://raw.githubusercontent.com/${repository}/main/community/`;
export const communityRepositoryUrl = `https://github.com/${repository}/tree/main/community`;
export const sharingGuideUrl = `https://github.com/${repository}/blob/main/docs/sharing.md`;
export const reportModuleUrl = `https://github.com/${repository}/issues/new?template=community-report.yml`;

const catalogCacheKey = 'community:catalog';
const catalogTtl = 60 * 60 * 1000;
const requestTimeout = 10_000;
const maxCatalogBytes = 1_000_000;
const maxModuleBytes = 512 * 1024;
const maxPreviewBytes = 1_000_000;

export type CommunityKind = 'plugin' | 'theme';

export interface CommunityModule {
  kind: CommunityKind;
  id: string;
  name: string;
  description: string;
  version: string;
  authors: string[];
  path: string;
  sha256: string;
  size: number;
  preview?: string;
  homepage?: string;
  license?: string;
}

export interface CommunityCatalog {
  modules: CommunityModule[];
  fetchedAt: number;
  /** True when the catalog was served from cache after a failed refresh. */
  stale: boolean;
}

export type CommunityInstallState =
  | { status: 'available' }
  | { status: 'installed'; version: string }
  /** `version` is the installed version, which is older than the catalog version. */
  | { status: 'update'; version: string }
  | { status: 'blocked'; reason: string };

interface CachedCatalog {
  modules: CommunityModule[];
  fetchedAt: number;
}

export function communityKey(module: Pick<CommunityModule, 'kind' | 'id'>): string {
  return `${module.kind}:${module.id}`;
}

// ---------------------------------------------------------------------------
// Validation

const assetPath = /^(plugins|themes)\/([^/]+)\/(plugin\.js|theme\.css|preview\.(?:png|jpe?g|webp))$/;
const versionPattern = /^\d{1,9}\.\d{1,9}\.\d{1,9}(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function text(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= maxLength ? trimmed : undefined;
}

function isAssetPath(path: string, kind: CommunityKind, id: string, file: 'module' | 'preview'): boolean {
  const match = assetPath.exec(path);
  if (!match || match[1] !== `${kind}s` || match[2] !== id) return false;
  const name = match[3]!;
  return file === 'preview' ? name.startsWith('preview.') : name === (kind === 'plugin' ? 'plugin.js' : 'theme.css');
}

function validateModule(value: unknown): CommunityModule | undefined {
  if (!isRecord(value)) return undefined;
  const { kind, id, sha256, size } = value;
  if ((kind !== 'plugin' && kind !== 'theme') || !isPluginId(id) || id.length > 100) return undefined;
  const name = text(value.name, 80);
  const description = text(value.description, 500);
  const version = text(value.version, 64);
  if (!name || !description || !version || !versionPattern.test(version)) return undefined;
  if (!Array.isArray(value.authors) || value.authors.length > 20) return undefined;
  const authors = value.authors.map((author) => text(author, 80));
  if (!authors.every((author): author is string => author !== undefined)) return undefined;
  if (typeof value.path !== 'string' || !isAssetPath(value.path, kind, id, 'module')) return undefined;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return undefined;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || size > maxModuleBytes) return undefined;

  const module: CommunityModule = { kind, id, name, description, version, authors, path: value.path, sha256, size };
  if (value.preview !== undefined) {
    if (typeof value.preview !== 'string' || !isAssetPath(value.preview, kind, id, 'preview')) return undefined;
    module.preview = value.preview;
  }
  if (value.homepage !== undefined) {
    const homepage = text(value.homepage, 2000);
    try {
      if (!homepage || new URL(homepage).protocol !== 'https:') return undefined;
    } catch {
      return undefined;
    }
    module.homepage = homepage;
  }
  if (value.license !== undefined) {
    const license = text(value.license, 100);
    if (!license) return undefined;
    module.license = license;
  }
  return module;
}

/** Validates an index.json payload. Invalid entries are skipped; only a malformed top level throws. */
export function validateCommunityCatalog(value: unknown): CommunityModule[] {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.modules)) {
    throw new Error('Expected a community catalog with schemaVersion 1 and a modules array.');
  }
  const seen = new Set<string>();
  const modules: CommunityModule[] = [];
  for (const entry of value.modules) {
    const module = validateModule(entry);
    if (!module || seen.has(communityKey(module))) continue;
    seen.add(communityKey(module));
    modules.push(module);
  }
  return modules;
}

// ---------------------------------------------------------------------------
// Network

export function communityAssetUrl(path: string): string {
  const match = assetPath.exec(path);
  if (!match || !isPluginId(match[2])) throw new Error(`Invalid community path "${path}".`);
  return communityBaseUrl + path;
}

export function communitySourceUrl(module: CommunityModule): string {
  communityAssetUrl(module.path);
  return `https://github.com/${repository}/blob/main/community/${module.path}`;
}

class TooLargeError extends Error {}

async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new TooLargeError();
  }
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new TooLargeError();
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new TooLargeError();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function download(url: string, maxBytes: number): Promise<Uint8Array> {
  const response = await fetch(url, {
    credentials: 'omit',
    cache: 'no-cache',
    signal: AbortSignal.timeout(requestTimeout),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`HTTP ${response.status}`);
  }
  return readCapped(response, maxBytes);
}

// ---------------------------------------------------------------------------
// Catalog

let pendingFetch: Promise<CachedCatalog> | undefined;

async function readCachedCatalog(): Promise<CachedCatalog | undefined> {
  try {
    const cached = (await browser.storage.local.get(catalogCacheKey))[catalogCacheKey];
    if (!isRecord(cached) || typeof cached.fetchedAt !== 'number' || !Number.isFinite(cached.fetchedAt)) return undefined;
    return { modules: validateCommunityCatalog({ schemaVersion: 1, modules: cached.modules }), fetchedAt: cached.fetchedAt };
  } catch {
    return undefined;
  }
}

async function fetchCatalog(): Promise<CachedCatalog> {
  let bytes: Uint8Array;
  try {
    bytes = await download(`${communityBaseUrl}index.json`, maxCatalogBytes);
  } catch (cause) {
    throw new Error(cause instanceof TooLargeError
      ? 'The community catalog is too large to load. Try again later.'
      : 'Could not load the community catalog. Check your connection and try again.', { cause });
  }
  let modules: CommunityModule[];
  try {
    modules = validateCommunityCatalog(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  } catch (cause) {
    throw new Error('The community catalog could not be read. Try again later.', { cause });
  }
  const catalog: CachedCatalog = { modules, fetchedAt: Date.now() };
  try {
    await browser.storage.local.set({ [catalogCacheKey]: catalog });
  } catch {
    // A failed cache write should not hide a freshly loaded catalog.
  }
  return catalog;
}

export async function loadCommunityCatalog(options: { refresh?: boolean } = {}): Promise<CommunityCatalog> {
  const cached = await readCachedCatalog();
  const now = Date.now();
  if (!options.refresh && cached && cached.fetchedAt <= now && now - cached.fetchedAt < catalogTtl) {
    return { ...cached, stale: false };
  }
  pendingFetch ??= fetchCatalog().finally(() => { pendingFetch = undefined; });
  try {
    return { ...await pendingFetch, stale: false };
  } catch (cause) {
    if (cached) return { ...cached, stale: true };
    throw cause;
  }
}

// ---------------------------------------------------------------------------
// Versions

function parseVersion(value: string) {
  let core = value.trim().replace(/^v/i, '');
  const build = core.indexOf('+');
  if (build >= 0) core = core.slice(0, build);
  const dash = core.indexOf('-');
  const prerelease = dash >= 0 ? core.slice(dash + 1).split('.') : [];
  if (dash >= 0) core = core.slice(0, dash);
  const parts = core.split('.').map((part) => /^\d+$/.test(part) ? Number(part) : 0);
  return { parts: [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0], prerelease };
}

/** Compares `major.minor.patch[-prerelease]` versions. Returns a negative, zero, or positive number. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let index = 0; index < 3; index++) {
    const difference = left.parts[index]! - right.parts[index]!;
    if (difference) return Math.sign(difference);
  }
  if (!left.prerelease.length || !right.prerelease.length) {
    return Math.sign(right.prerelease.length - left.prerelease.length);
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index++) {
    const x = left.prerelease[index];
    const y = right.prerelease[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) return Math.sign(Number(x) - Number(y));
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Install states

export interface BundledModuleIds {
  plugins: ReadonlySet<string>;
  themes: ReadonlySet<string>;
}

export function computeCommunityInstallStates(
  modules: readonly CommunityModule[],
  values: Readonly<Record<string, unknown>>,
  bundled: BundledModuleIds,
): Map<string, CommunityInstallState> {
  const themes = new Map(installedThemes(values).map((theme) => [theme.metadata.id, theme.metadata.version]));
  const states = new Map<string, CommunityInstallState>();
  for (const module of modules) {
    const installed = module.kind === 'plugin'
      ? (values[installedKey(module.id)] as InstalledPluginInfo | null | undefined)?.metadata.version
      : themes.get(module.id);
    let state: CommunityInstallState;
    if ((module.kind === 'plugin' ? bundled.plugins : bundled.themes).has(module.id)) {
      state = { status: 'blocked', reason: `"${module.id}" belongs to a bundled ${module.kind}.` };
    } else if (installed === undefined) {
      state = { status: 'available' };
    } else if (compareVersions(installed, module.version) < 0) {
      state = { status: 'update', version: installed };
    } else {
      state = { status: 'installed', version: installed };
    }
    states.set(communityKey(module), state);
  }
  return states;
}

async function bundledModuleIds(): Promise<BundledModuleIds> {
  const plugins = await discoverPlugins();
  return {
    plugins: new Set(plugins.map(({ id }) => id)),
    themes: new Set([defaultThemeId, ...discoverThemes().map(({ metadata }) => metadata.id)]),
  };
}

export function watchCommunityInstallStates(
  modules: readonly CommunityModule[],
  onChange: (states: ReadonlyMap<string, CommunityInstallState>) => void,
  onError: (cause: unknown) => void,
): () => void {
  const keys = [installedThemesKey, ...modules.filter(({ kind }) => kind === 'plugin').map(({ id }) => installedKey(id))];
  const watched = new Set(keys);
  let request = 0;
  let bundled: Promise<BundledModuleIds> | undefined;
  function refresh() {
    const current = ++request;
    bundled ??= bundledModuleIds().catch((cause: unknown) => {
      bundled = undefined;
      throw cause;
    });
    void Promise.all([browser.storage.local.get(keys), bundled]).then(([values, ids]) => {
      if (request === current) onChange(computeCommunityInstallStates(modules, values, ids));
    }).catch((cause) => {
      if (request === current) onError(cause);
    });
  }
  const listener: Parameters<typeof browser.storage.local.onChanged.addListener>[0] = (changes) => {
    if (Object.keys(changes).some((key) => watched.has(key))) refresh();
  };
  browser.storage.local.onChanged.addListener(listener);
  refresh();
  return () => {
    request++;
    browser.storage.local.onChanged.removeListener(listener);
  };
}

// ---------------------------------------------------------------------------
// Install preparation

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

async function downloadPreview(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const mime = extension === 'jpg' ? 'jpeg' : extension;
  const bytes = await download(communityAssetUrl(path), maxPreviewBytes);
  return validatePreview(name, `data:image/${mime};base64,${base64(bytes)}`);
}

const mismatchMessage = 'The downloaded file did not match the catalog. Try again later.';

/**
 * Downloads and verifies a catalog module, then validates it like a local import. Pass the result to
 * `installModuleImport` after the user confirms.
 */
export async function prepareCommunityInstall(module: CommunityModule): Promise<ModuleImport> {
  const entry = validateModule(module);
  if (!entry) throw new Error('This catalog entry is invalid.');
  const preview = entry.kind === 'theme' && entry.preview
    ? downloadPreview(entry.preview).catch(() => undefined)
    : Promise.resolve(undefined);

  let bytes: Uint8Array;
  try {
    bytes = await download(communityAssetUrl(entry.path), entry.size);
  } catch (cause) {
    if (cause instanceof TooLargeError) throw new Error(mismatchMessage, { cause });
    throw new Error(`Could not download ${entry.name}. Check your connection and try again.`, { cause });
  }
  if (bytes.byteLength !== entry.size) throw new Error(mismatchMessage);
  const digest = hex(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  if (digest !== entry.sha256) throw new Error(mismatchMessage);

  let source: string;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (cause) {
    throw new Error(`${entry.name} is not valid UTF-8 text.`, { cause });
  }
  const filename = entry.kind === 'plugin' ? `${entry.id}.js` : 'theme.css';
  const file = new File([source], filename, { type: entry.kind === 'plugin' ? 'text/javascript' : 'text/css' });
  const result = await inspectModuleImport(file);
  const errors = [...result.errors];

  const [candidate, ...extra] = result.modules;
  if (extra.length) errors.push('Expected exactly one module in the downloaded file.');
  let modules = result.modules;
  if (candidate) {
    const metadata = candidate.kind === 'plugin' ? candidate.plugin.metadata : candidate.theme.metadata;
    if (candidate.kind !== entry.kind) errors.push(`Expected a ${entry.kind}, but the file contains a ${candidate.kind}.`);
    if (metadata.id !== entry.id) errors.push(`The file's ID "${metadata.id}" does not match the catalog ID "${entry.id}".`);
    if (metadata.version !== entry.version) {
      errors.push(`The file's version ${metadata.version} does not match the catalog version ${entry.version}.`);
    }
    if (candidate.kind === 'theme') {
      const image = await preview;
      if (image) modules = [{ ...candidate, theme: { ...candidate.theme, preview: image } }, ...extra];
    }
  }
  return { modules, errors };
}
