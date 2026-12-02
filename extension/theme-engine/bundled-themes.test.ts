import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateThemeCss } from './import';
import { readMetadataJs } from './metadata';

const root = join(__dirname, '..', 'themes');
const folders = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name);

describe.each(folders)('bundled theme %s', (folder) => {
  const read = (file: string) => readFileSync(join(root, folder, file), 'utf8');

  it('has valid metadata matching its folder', () => {
    expect(readMetadataJs(read('metadata.js')).id).toBe(folder);
  });

  it('passes CSS validation', () => {
    expect(() => validateThemeCss(read('theme.css'))).not.toThrow();
  });
});
