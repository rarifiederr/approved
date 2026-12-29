import * as vscode from 'vscode';
import {
  normalizeSettings,
  SETTING_NAMES,
  SETTINGS_SECTION,
  type ApprovedSettings,
  type SettingName,
} from './values';

export * from './values';

let log: vscode.LogOutputChannel | undefined;
const reported = new Set<string>();
/** Settings by workspace folder, cleared whenever an `approved.*` setting changes. */
const cache = new Map<string, ApprovedSettings>();

/** Where invalid setting values are reported, once each. */
export function setSettingsLog(channel: vscode.LogOutputChannel | undefined): void {
  log = channel;
  reported.clear();
}

/**
 * The settings that apply to `scope`: a file, a workspace folder, or nothing for the window.
 * Most settings are resource-scoped, so folders of a multi-root workspace can differ.
 */
export function settingsFor(scope?: vscode.Uri | vscode.WorkspaceFolder): ApprovedSettings {
  // Resource-scoped settings can only differ between workspace folders, so cache by folder.
  const folder = scope instanceof vscode.Uri ? vscode.workspace.getWorkspaceFolder(scope) : scope;
  const key = folder?.uri.toString() ?? '';
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const config = vscode.workspace.getConfiguration(SETTINGS_SECTION, folder?.uri ?? scope);
  const raw: Partial<Record<SettingName, unknown>> = {};
  for (const name of SETTING_NAMES) {
    raw[name] = config.get<unknown>(name);
  }
  const { settings, problems } = normalizeSettings(raw);
  for (const problem of problems) {
    if (!reported.has(problem)) {
      reported.add(problem);
      log?.warn(problem);
    }
  }
  cache.set(key, settings);
  return settings;
}

/** Calls `listener` with the names of the `approved.*` settings that changed. */
export function onDidChangeSettings(
  listener: (changed: readonly SettingName[], event: vscode.ConfigurationChangeEvent) => void,
): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration(SETTINGS_SECTION)) {
      cache.clear();
    }
    const changed = SETTING_NAMES.filter((name) =>
      event.affectsConfiguration(`${SETTINGS_SECTION}.${name}`),
    );
    if (changed.length > 0) {
      reported.clear();
      listener(changed, event);
    }
  });
}

/** Keeps the settings cache fresh. Register once, on activation. */
export function watchSettings(): vscode.Disposable {
  const folders = vscode.workspace.onDidChangeWorkspaceFolders(() => {
    cache.clear();
  });
  const settings = onDidChangeSettings(() => {
    // onDidChangeSettings clears the cache itself.
  });
  return vscode.Disposable.from(
    folders,
    settings,
    new vscode.Disposable(() => {
      cache.clear();
    }),
  );
}
