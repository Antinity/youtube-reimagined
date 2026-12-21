// Builds and checks community/index.json, the catalog that Discover reads.
//   node scripts/community-index.ts          write community/index.json
//   node scripts/community-index.ts --check  validate modules and fail if index.json is stale
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePluginImport } from '../plugin-engine/import.ts';
import { isPluginId } from '../plugin-engine/schema.ts';
import { validateThemeImport } from '../theme-engine/import.ts';
import { readMetadataJs } from '../theme-engine/metadata.ts';

type Kind = 'plugin' | 'theme';

interface CatalogModule {
  kind: Kind;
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

const extensionRoot = fileURLToPath(new URL('..', import.meta.url));
const communityRoot = join(extensionRoot, '..', 'community');
const indexPath = join(communityRoot, 'index.json');

const kinds: { kind: Kind; folder: string; file: string; maxBytes: number }[] = [
  { kind: 'plugin', folder: 'plugins', file: 'plugin.js', maxBytes: 512 * 1024 },
  { kind: 'theme', folder: 'themes', file: 'theme.css', maxBytes: 512 * 1024 },
];
const rootEntries = new Set(['.gitattributes', 'README.md', 'index.json', 'plugins', 'themes']);
// Discover downloads previews of up to 1,000,000 bytes, and themes keep them only when 4:3 and at most 4096 px per side.
const previewMaxBytes = 1_000_000;
const previewMaxSide = 4096;
const previewTypes: Record<string, { label: string; matches: (bytes: Uint8Array) => boolean; size: (bytes: Uint8Array) => Size | undefined }> = {
  png: { label: 'PNG', matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), size: pngSize },
  jpg: { label: 'JPEG', matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]), size: jpegSize },
  jpeg: { label: 'JPEG', matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]), size: jpegSize },
  webp: { label: 'WebP', matches: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b.subarray(8), [0x57, 0x45, 0x42, 0x50]), size: webpSize },
};
const versionPattern = /^\d+\.\d+\.\d+$/;
// Plugins and single-file themes without a license field declare one in a comment.
const spdxPattern = /SPDX-License-Identifier:[ \t]*([^\s*][^\r\n*]*?)[ \t]*(?:\*\/[ \t]*)?$/m;

const errors: string[] = [];
const display = (path: string) => relative(join(extensionRoot, '..'), path).replaceAll('\\', '/');
const report = (path: string, message: string) => errors.push(`${display(path)}: ${message}`);

interface Size { width: number; height: number }

function startsWith(bytes: Uint8Array, signature: number[]) {
  return signature.every((byte, index) => bytes[index] === byte);
}

function pngSize(b: Uint8Array): Size | undefined {
  if (b.length < 24 || String.fromCharCode(...b.subarray(12, 16)) !== 'IHDR') return undefined;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function jpegSize(b: Uint8Array): Size | undefined {
  let at = 2;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return undefined;
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const length = (b[at + 2]! << 8) | b[at + 3]!;
    // SOF0 to SOF15 carry the frame size. C4, C8 and CC are other segments.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (b[at + 5]! << 8) | b[at + 6]!, width: (b[at + 7]! << 8) | b[at + 8]! };
    }
    at += 2 + length;
  }
  return undefined;
}

function webpSize(b: Uint8Array): Size | undefined {
  if (b.length < 30) return undefined;
  const chunk = String.fromCharCode(...b.subarray(12, 16));
  if (chunk === 'VP8 ') return { width: ((b[27]! << 8) | b[26]!) & 0x3fff, height: ((b[29]! << 8) | b[28]!) & 0x3fff };
  if (chunk === 'VP8L') {
    const [b0, b1, b2, b3] = [b[21]!, b[22]!, b[23]!, b[24]!];
    return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
  }
  if (chunk === 'VP8X') {
    return { width: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), height: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) };
  }
  return undefined;
}

function bundledPluginIds() {
  const folder = join(extensionRoot, 'plugins');
  const ids = new Set<string>();
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.js'))) {
    // Bundled plugins may import shared helpers, so read the ID instead of running the import validator.
    const id = /^\s*id:\s*(['"])([a-z0-9-]+)\1/m.exec(readFileSync(join(folder, name), 'utf8'))?.[2];
    if (!id) throw new Error(`Could not read the ID of bundled plugin ${name}.`);
    ids.add(id);
  }
  return ids;
}

function bundledThemeIds() {
  const folder = join(extensionRoot, 'themes');
  const defaultId = /defaultThemeId\s*=\s*(['"])([a-z0-9-]+)\1/.exec(readFileSync(join(extensionRoot, 'theme-engine', 'index.ts'), 'utf8'))?.[2];
  if (!defaultId) throw new Error('Could not read defaultThemeId from theme-engine/index.ts.');
  const ids = new Set([defaultId]);
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory() && existsSync(join(path, 'metadata.js'))) {
      ids.add(readMetadataJs(readFileSync(join(path, 'metadata.js'), 'utf8')).id);
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      ids.add(validateThemeImport(entry.name, readFileSync(path, 'utf8')).metadata.id);
    }
  }
  return ids;
}

function decode(path: string, bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    report(path, 'Expected UTF-8 text.');
    return undefined;
  }
}

function readModule(kind: (typeof kinds)[number], folder: string, reserved: Set<string>): CatalogModule | undefined {
  const id = folder.slice(folder.lastIndexOf('/') + 1);
  const directory = join(communityRoot, folder);
  const entries = readdirSync(directory, { withFileTypes: true });
  const previews = entries.filter((entry) => /^preview\.[^.]+$/.test(entry.name));
  for (const entry of entries) {
    if (entry.name === kind.file && entry.isFile()) continue;
    if (previews.includes(entry) && entry.isFile()) continue;
    report(join(directory, entry.name), `Unexpected ${entry.isDirectory() ? 'folder' : 'file'}. A ${kind.kind} folder holds only ${kind.file} and an optional preview.png, .jpg, .jpeg or .webp.`);
  }
  if (!isPluginId(id)) report(directory, 'Folder names must be module IDs: lowercase letters and digits separated by single hyphens.');

  const filePath = join(directory, kind.file);
  if (!existsSync(filePath)) {
    report(directory, `Missing ${kind.file}.`);
    return undefined;
  }
  const bytes = readFileSync(filePath);
  if (bytes.length > kind.maxBytes) report(filePath, `File is ${bytes.length} bytes. The limit is ${kind.maxBytes} bytes (512 KB).`);
  const source = decode(filePath, bytes);
  if (source === undefined) return undefined;

  let metadata: { id: string; name: string; description: string; version: string; authors: readonly string[]; homepage?: string; license?: string };
  try {
    metadata = kind.kind === 'plugin' ? validatePluginImport(kind.file, source).metadata : validateThemeImport(kind.file, source).metadata;
  } catch (error) {
    report(filePath, error instanceof Error ? error.message : String(error));
    return undefined;
  }
  if (metadata.id !== id) report(filePath, `Metadata id "${metadata.id}" must match its folder name "${id}".`);
  if (reserved.has(metadata.id)) report(filePath, `ID "${metadata.id}" is already used by a bundled ${kind.kind}. Choose another ID.`);
  if (!versionPattern.test(metadata.version)) report(filePath, `Version "${metadata.version}" must use MAJOR.MINOR.PATCH, for example 1.0.0.`);
  if (!metadata.authors.some((author) => author.trim())) report(filePath, 'List at least one author.');
  if (metadata.homepage !== undefined && !metadata.homepage.startsWith('https://')) report(filePath, 'homepage must be an https:// URL.');
  const spdx = spdxPattern.exec(source)?.[1];
  if (metadata.license && spdx && metadata.license !== spdx) report(filePath, `license "${metadata.license}" differs from SPDX-License-Identifier "${spdx}".`);
  const license = metadata.license ?? spdx;
  if (!license) report(filePath, 'Missing license. Add a comment such as SPDX-License-Identifier: MIT near the top of the file.');

  const module: CatalogModule = {
    kind: kind.kind,
    id: metadata.id,
    name: metadata.name,
    description: metadata.description,
    version: metadata.version,
    authors: [...metadata.authors],
    path: `${folder}/${kind.file}`,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
  };

  if (previews.length > 1) report(directory, 'Include at most one preview image.');
  const preview = previews[0];
  if (preview?.isFile()) {
    const previewPath = join(directory, preview.name);
    const extension = preview.name.slice('preview.'.length);
    const type = previewTypes[extension];
    const image = readFileSync(previewPath);
    if (!type) report(previewPath, 'Preview images must be .png, .jpg, .jpeg or .webp.');
    else if (!type.matches(image)) report(previewPath, `File contents are not a ${type.label} image. Check that the extension matches the format.`);
    else {
      const size = type.size(image);
      if (!size) report(previewPath, `Could not read the ${type.label} image size.`);
      else if (size.width * 3 !== size.height * 4 || size.width > previewMaxSide || size.height > previewMaxSide) {
        report(previewPath, `Preview is ${size.width}×${size.height}. Use a 4:3 image up to ${previewMaxSide} px per side, such as 800×600.`);
      }
    }
    if (image.length > previewMaxBytes) report(previewPath, `Preview is ${image.length} bytes. The limit is ${previewMaxBytes} bytes (1 MB).`);
    module.preview = `${folder}/${preview.name}`;
  }
  if (metadata.homepage?.startsWith('https://')) module.homepage = metadata.homepage;
  if (license) module.license = license;
  return module;
}

function buildIndex() {
  const modules: CatalogModule[] = [];
  for (const entry of readdirSync(communityRoot, { withFileTypes: true })) {
    if (!rootEntries.has(entry.name)) report(join(communityRoot, entry.name), 'Unexpected entry. Put plugins in community/plugins/<id>/ and themes in community/themes/<id>/.');
  }
  for (const kind of kinds) {
    const root = join(communityRoot, kind.folder);
    if (!existsSync(root)) continue;
    const reserved = kind.kind === 'plugin' ? bundledPluginIds() : bundledThemeIds();
    const ids = new Set<string>();
    for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      if (!entry.isDirectory()) {
        report(join(root, entry.name), `Unexpected file. Put each ${kind.kind} in its own folder: community/${kind.folder}/<id>/${kind.file}.`);
        continue;
      }
      const module = readModule(kind, `${kind.folder}/${entry.name}`, reserved);
      if (!module) continue;
      if (ids.has(module.id)) report(join(root, entry.name), `Duplicate ${kind.kind} ID "${module.id}".`);
      ids.add(module.id);
      modules.push(module);
    }
  }
  modules.sort((a, b) => (a.kind === b.kind ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.kind === 'plugin' ? -1 : 1));
  return `${JSON.stringify({ schemaVersion: 1, modules }, null, 2)}\n`;
}

function main() {
  const check = process.argv.includes('--check');
  if (!existsSync(communityRoot) || !statSync(communityRoot).isDirectory()) {
    console.error(`Missing ${display(communityRoot)}/.`);
    process.exit(1);
  }
  const index = buildIndex();
  if (errors.length) {
    console.error(`Community catalog has ${errors.length} problem${errors.length === 1 ? '' : 's'}:`);
    for (const error of errors) console.error(`  ${error}`);
    process.exit(1);
  }
  if (!check) {
    writeFileSync(indexPath, index);
    console.log(`Wrote ${display(indexPath)}.`);
    return;
  }
  const current = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : undefined;
  if (current !== index) {
    console.error(`${display(indexPath)} is ${current === undefined ? 'missing' : 'out of date'}. Run npm run community:index in extension/ and commit the result.`);
    if (current !== undefined) for (const change of describeChanges(current, index)) console.error(`  ${change}`);
    process.exit(1);
  }
  console.log(`${display(indexPath)} is up to date.`);
}

// Names the modules whose entries differ, so a hash mismatch points at the edited file.
function describeChanges(current: string, next: string) {
  let committed: { modules?: CatalogModule[] };
  try {
    committed = JSON.parse(current) as { modules?: CatalogModule[] };
  } catch {
    return ['The committed file is not valid JSON.'];
  }
  const key = (module: CatalogModule) => `${module.kind}:${module.id}`;
  const before = new Map((Array.isArray(committed.modules) ? committed.modules : []).map((module) => [key(module), module]));
  const after = new Map((JSON.parse(next) as { modules: CatalogModule[] }).modules.map((module) => [key(module), module]));
  const changes: string[] = [];
  for (const [id, module] of after) {
    const old = before.get(id);
    if (!old) {
      changes.push(`${module.path}: not listed yet.`);
      continue;
    }
    const fields = Object.keys({ ...old, ...module }).filter((field) =>
      JSON.stringify(old[field as keyof CatalogModule]) !== JSON.stringify(module[field as keyof CatalogModule]));
    if (fields.length) changes.push(`${module.path}: ${fields.join(', ')} changed.`);
  }
  for (const [id, module] of before) if (!after.has(id)) changes.push(`${module.path ?? id}: listed but no longer present.`);
  if (!changes.length) changes.push('Formatting or order differs.');
  return changes;
}

main();
