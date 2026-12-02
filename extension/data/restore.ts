import { browser } from 'wxt/browser';
import { installedKey, isInstalledKey, pluginErrorKey, pluginLock } from '@/plugin-engine/installed';
import { enabledKey, settingKey } from '@/plugin-engine/storage';
import { installedThemes, installedThemesKey, themeLock } from '@/theme-engine/installed';
import { selectedThemeKey } from '@/theme-engine/storage';
import { themeSettingsKey } from '@/theme-engine/settings';
import { themeApplicationErrorKey } from '@/theme-engine/diagnostics';
import type { ValidatedBackup } from './validate';
import { refreshUserScriptsMessage, userScriptAccess } from '@/plugin-engine/user-scripts';
import { byTime, maxBookmarks, readBookmarks, storageKey as bookmarkKey, storagePrefix as bookmarksPrefix } from '@/plugins/shared/timeline-bookmarks-store';
import { appearanceKey, pauseModsKey } from './preferences';

export type RestoreMode = 'merge' | 'replace';

export async function restoreBackup(backup: ValidatedBackup, mode: RestoreMode, enableImported: boolean): Promise<string | undefined> {
  await withModuleLocks(async () => {
    const previous = await browser.storage.local.get(null);
    await browser.storage.local.set(restoreChanges(previous, backup, mode, enableImported));
  });
  if (enableImported && backup.plugins.some(({ module, enabled }) => enabled && module)) {
    const unavailable = userScriptAccess();
    if (unavailable) return unavailable;
  }
  try {
    const result = await browser.runtime.sendMessage(refreshUserScriptsMessage) as { error?: string } | undefined;
    if (result?.error) return `Could not synchronize third-party plugins: ${result.error}`;
  } catch (cause) {
    return `Saved configuration. Could not confirm synchronization of user scripts: ${String(cause)}`;
  }
}

export async function withModuleLocks(action: () => Promise<void>): Promise<void> {
  await navigator.locks.request(pluginLock, () => navigator.locks.request(themeLock, action));
}

function restoreChanges(previous: Readonly<Record<string, unknown>>, backup: ValidatedBackup, mode: RestoreMode, enableImported: boolean) {
  const replace = mode === 'replace';
  const next: Record<string, unknown> = {
    [selectedThemeKey]: backup.preferences.selectedTheme,
    [themeApplicationErrorKey]: null,
  };
  const { appearance, pauseMods } = backup.preferences;
  if (replace || appearance !== undefined) next[appearanceKey] = appearance ?? 'system';
  if (replace || pauseMods !== undefined) next[pauseModsKey] = pauseMods ?? false;
  // Tombstones let Chrome publish replacement and deletion in a single storage transaction.
  if (replace) {
    for (const key of Object.keys(previous)) {
      if (isInstalledKey(key) || key.startsWith('plugin:') || key.startsWith('user-plugin-error:')) next[key] = null;
    }
  }
  for (const item of backup.plugins) {
    const source = backup.pluginSources.get(item.id);
    next[enabledKey(item.id)] = item.enabled && (!item.module || enableImported);
    if (source) {
      next[installedKey(item.id)] = { ...source, revision: crypto.randomUUID() };
      next[pluginErrorKey(item.id)] = null;
      for (const key of Object.keys(previous)) {
        if (item.module && key.startsWith(`plugin:${item.id}:setting:`)) next[key] = null;
      }
    }
    for (const [key, value] of Object.entries(item.settings)) next[settingKey(item.id, key)] = value;
  }

  if (backup.bookmarks) {
    if (replace) {
      for (const key of Object.keys(previous)) if (key.startsWith(bookmarksPrefix)) next[key] = null;
    }
    for (const [videoId, items] of Object.entries(backup.bookmarks)) {
      const merged = new Map(replace ? [] : readBookmarks(previous[bookmarkKey(videoId)]).map((item) => [item.id, item]));
      for (const item of items) merged.set(item.id, item);
      next[bookmarkKey(videoId)] = [...merged.values()].sort(byTime).slice(0, maxBookmarks);
    }
  }

  const themes = new Map((replace ? [] : installedThemes(previous)).map((theme) => [theme.metadata.id, theme]));
  const settings = replace ? {} : { ...(previous[themeSettingsKey] as Record<string, unknown> | undefined) };
  for (const item of backup.themes) {
    const module = item.module ?? item.retained;
    if (module) themes.set(item.id, { ...module, revision: crypto.randomUUID() });
    const existing = Object.hasOwn(settings, item.id) && !item.module ? settings[item.id] : undefined;
    settings[item.id] = { ...(existing as Record<string, unknown> | undefined), ...item.settings };
  }
  next[installedThemesKey] = [...themes.values()];
  next[themeSettingsKey] = settings;
  return next;
}
