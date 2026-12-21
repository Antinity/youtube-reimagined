import { describe, expect, it, vi } from 'vitest';
import { discoverPlugins } from './index';

const files = Object.keys(import.meta.glob('../plugins/*.js'));

describe('bundled plugins', () => {
  it('all load with valid metadata and unique IDs', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const plugins = await discoverPlugins();
    expect(errors.mock.calls).toEqual([]);
    errors.mockRestore();
    expect(plugins).toHaveLength(files.length);
  });
});
