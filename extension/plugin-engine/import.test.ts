import { describe, expect, it } from 'vitest';
import { validatePluginImport } from './import.ts';

const plugin = (options = '') => `export default {
  id: 'my-plugin', name: 'My Plugin', description: 'Does things', version: '1.0.0', authors: ['Ada'],
  ${options ? `options: ${options},` : ''}
  activate() {},
};`;

describe('validatePluginImport', () => {
  it('accepts a minimal plugin and returns its metadata', () => {
    const result = validatePluginImport('my-plugin.js', plugin());
    expect(result.name).toBe('my-plugin.js');
    expect(result.metadata).toEqual({ id: 'my-plugin', name: 'My Plugin', description: 'Does things', version: '1.0.0', authors: ['Ada'] });
    expect(result.factory).toContain('return __yrPlugin');
  });

  it('reads grouped options and const-resolved values', () => {
    const source = `const size = { type: 'number', label: 'Size', default: 3, min: 1, max: 5 };
${plugin(`{ ui: { type: 'group', label: 'UI', options: { size, on: { type: 'boolean', label: 'On', default: true } } } }`)}`;
    const { options } = validatePluginImport('p.js', source).metadata;
    expect(options).toMatchObject({ ui: { type: 'group', options: { size: { type: 'number', default: 3, min: 1, max: 5 }, on: { default: true } } } });
  });

  it.each([
    ['unknown option type', plugin(`{ a: { type: 'nope', label: 'A', default: 1 } }`), /type must be/],
    ['invalid shortcut default', plugin(`{ a: { type: 'shortcut', label: 'A', default: 'B+Ctrl' } }`), /default must be a shortcut/],
    ['missing default', plugin(`{ a: { type: 'boolean', label: 'A' } }`), /Missing "default"/],
    ['duplicate setting id', plugin(`{ g: { type: 'group', label: 'G', options: { a: { type: 'string', label: 'A', default: '' } } }, a: { type: 'string', label: 'A', default: '' } }`), /Duplicate setting ID/],
    ['invalid plugin id', plugin().replace('my-plugin', 'Bad_Id'), /Plugin\.id must use/],
    ['async activate', plugin().replace('activate()', 'async activate()'), /synchronous/],
    ['missing default export', 'const x = 1;', /Missing default export/],
    ['import statement', `import x from 'y';\n${plugin()}`, /Imports/],
    ['syntax error', 'export default {', /syntax error/],
  ])('rejects %s', (_label, source, message) => {
    expect(() => validatePluginImport('p.js', source)).toThrow(message);
  });
});
