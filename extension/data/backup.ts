import { browser } from 'wxt/browser';
import { discoverPlugins } from '@/plugin-engine';
import { isInstalledKey, type InstalledPlugin } from '@/plugin-engine/installed';
import { enabledKey, readPluginSettings } from '@/plugin-engine/storage';
import { discoverThemes } from '@/theme-engine';
import { installedThemes } from '@/theme-engine/installed';
import type { Theme } from '@/theme-engine/schema';
import { readThemeSettings } from '@/theme-engine/settings';
import { selectedThemeId } from '@/theme-engine/storage';
import { readBookmarks, storagePrefix as bookmarksPrefix, type Bookmark } from '@/plugins/shared/timeline-bookmarks-store';
import { pauseModsKey, readAppearance, type Appearance } from './preferences';

type PluginFiles = Pick<InstalledPlugin, 'name' | 'source' | 'metadata'>;

export interface Backup {
  version: 1;
  preferences: { selectedTheme: string | null; appearance?: Appearance; pauseMods?: boolean };
  plugins: {
    id: string;
    enabled: boolean;
    settings: ReturnType<typeof readPluginSettings>;
    module?: PluginFiles;
    retained?: PluginFiles;
  }[];
  themes: {
    id: string;
    settings: ReturnType<typeof readThemeSettings>;
    module?: Theme;
    retained?: Theme;
  }[];
  /** Timeline Bookmarks keyed by video ID. Absent in older backups. */
  bookmarks?: Record<string, Bookmark[]>;
}

function bookmarksOf(values: Record<string, unknown>): Record<string, Bookmark[]> {
  return Object.fromEntries(Object.entries(values).flatMap(([key, value]) => {
    if (!key.startsWith(bookmarksPrefix)) return [];
    const items = readBookmarks(value);
    return items.length ? [[key.slice(bookmarksPrefix.length), items] as const] : [];
  }));
}

export async function createBackup(): Promise<Backup> {
  const [values, plugins] = await Promise.all([browser.storage.local.get(null), discoverPlugins()]);
  const themes = discoverThemes();
  const userPlugins = Object.entries(values).filter(([key, value]) => isInstalledKey(key) && value)
    .map(([, value]) => value as InstalledPlugin);
  const userThemes = installedThemes(values);
  const pluginFiles = ({ name, source, metadata }: InstalledPlugin): PluginFiles => ({ name, source, metadata });
  const pluginEntry = (metadata: InstalledPlugin['metadata']) => ({
    id: metadata.id, enabled: values[enabledKey(metadata.id)] === true, settings: readPluginSettings(metadata, values),
  });
  const themeEntry = (theme: Theme) => ({ id: theme.metadata.id, settings: readThemeSettings(theme, values) });
  const bookmarks = bookmarksOf(values);
  return {
    version: 1,
    preferences: { selectedTheme: selectedThemeId(values), appearance: readAppearance(values), pauseMods: values[pauseModsKey] === true },
    plugins: [...plugins.map((plugin) => {
      const saved = userPlugins.find(({ metadata }) => metadata.id === plugin.id);
      return { ...pluginEntry(plugin), ...(saved ? { retained: pluginFiles(saved) } : {}) };
    }), ...userPlugins.filter(({ metadata }) => !plugins.some(({ id }) => id === metadata.id))
      .map((plugin) => ({ ...pluginEntry(plugin.metadata), module: pluginFiles(plugin) }))],
    themes: [...themes.map((theme) => {
      const saved = userThemes.find(({ metadata }) => metadata.id === theme.metadata.id);
      if (!saved) return themeEntry(theme);
      const { revision: _revision, ...retained } = saved;
      return { ...themeEntry(theme), retained };
    }), ...userThemes.filter(({ metadata }) => !themes.some((theme) => theme.metadata.id === metadata.id))
      .map(({ revision: _revision, ...theme }) => ({ ...themeEntry(theme), module: theme }))],
    ...(Object.keys(bookmarks).length ? { bookmarks } : {}),
  };
}

export function downloadFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
