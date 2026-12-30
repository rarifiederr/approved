import * as vscode from 'vscode';
import { onDidChangeSettings, settingsFor, type ApprovedSettings } from './config';
import {
  APPROVAL_TESTS_TEMP_DIR,
  FAILED_COMPARISON_LOG,
  parseFailedComparisonLog,
  projectRootOfLog,
} from './failedLog';
import { matchesAny } from './glob';
import {
  classifyUri,
  exists,
  inFolderCase,
  pairOf,
  type PairSource,
  type UriClassification,
  type UriPair,
} from './pairs';

/**
 * Context key listing the approved files that have a received file next to them, as URI strings.
 * Menus use it as `resource in approved.approvedFilesWithReceived` to offer Compare with Received
 * only when there is something to compare.
 */
export const APPROVED_WITH_RECEIVED_CONTEXT_KEY = 'approved.approvedFilesWithReceived';
/**
 * Context key listing the pending received files, as URI strings. Menus use it next to the
 * `.received.` file-name check, so files named with custom tokens or listed only in the failed
 * comparison log get the menu too.
 */
export const RECEIVED_FILES_CONTEXT_KEY = 'approved.receivedFiles';

const LOG_GLOB = `**/${APPROVAL_TESTS_TEMP_DIR}/${FAILED_COMPARISON_LOG}`;

/** A received file waiting for a decision. */
export interface PendingItem {
  readonly pair: UriPair;
  /** The workspace folder it is in. */
  readonly folder: vscode.WorkspaceFolder | undefined;
  /** Whether the approved file exists yet. A brand new test has none. */
  readonly hasApproved: boolean;
  /** Whether the pair came from Approval Tests' failed comparison log rather than the file name. */
  readonly fromLog: boolean;
}

export interface PendingChange {
  /** Received files that were not in the list before. */
  readonly added: readonly PendingItem[];
  /**
   * True for changes nobody needs to hear about: the first scan, and rescans after the settings or
   * the workspace folders change.
   */
  readonly quiet: boolean;
}

interface LoggedEntry {
  readonly pair: UriPair;
  exists: boolean;
}

/** Keeps track of the received files in the workspace, and of the failed comparison logs. */
export class PendingIndex implements vscode.Disposable, PairSource {
  /** Received files found by name, by URI string. */
  private readonly found = new Map<string, vscode.Uri>();
  /** Pairs from the failed comparison logs, by received URI string. */
  private readonly logged = new Map<string, LoggedEntry>();
  /** The log files and the received URI strings each one listed. */
  private readonly logs = new Map<string, { uri: vscode.Uri; received: string[] }>();
  private readonly disposables: vscode.Disposable[] = [];
  private folderWatchers: vscode.Disposable[] = [];
  private readonly changeEmitter = new vscode.EventEmitter<PendingChange>();
  private readonly logEmitter = new vscode.EventEmitter<vscode.Uri>();
  private readonly foreignLogEmitter = new vscode.EventEmitter<vscode.Uri>();
  /** Logs already reported through {@link onDidFindForeignLog}, by URI string. */
  private readonly foreignLogs = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private snapshot: PendingItem[] = [];
  private byReceived = new Map<string, PendingItem>();
  private byApproved = new Map<string, PendingItem>();
  private published = new Set<string>();
  private quietNext: boolean | undefined;
  private generation = 0;
  private publishing = false;
  private disposed = false;

  /** Fires after the list of received files changes. */
  readonly onDidChange = this.changeEmitter.event;
  /** Fires when a failed comparison log is found or rewritten. */
  readonly onDidReadLog = this.logEmitter.event;
  /**
   * Fires once per log when none of the paths in it are inside this window's workspace folders, as
   * when the tests ran on the host and VS Code is attached to a container, or the other way round.
   * Pairing then falls back to file names.
   */
  readonly onDidFindForeignLog = this.foreignLogEmitter.event;
  /** Resolves once the first scan of the workspace is done. */
  readonly ready: Promise<void>;

  constructor() {
    this.disposables.push(
      // File operations made through the API, such as Approve, arrive here at once, while the
      // watcher can lag behind on some systems.
      vscode.workspace.onDidCreateFiles(({ files }) => {
        files.forEach((uri) => {
          this.add(uri);
          if (isLog(uri)) {
            void this.readLog(uri, true);
          }
        });
        this.schedule(false);
      }),
      vscode.workspace.onDidDeleteFiles(({ files }) => {
        files.forEach((uri) => {
          this.remove(uri);
          this.dropLog(uri);
        });
        this.schedule(false);
      }),
      vscode.workspace.onDidRenameFiles(({ files }) => {
        for (const { oldUri, newUri } of files) {
          this.remove(oldUri);
          this.add(newUri);
        }
        this.schedule(false);
      }),
      // Catch up on anything the watcher missed while VS Code was in the background.
      vscode.window.onDidChangeWindowState(({ focused }) => {
        if (focused) {
          void this.rescan({ quiet: false });
        }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void this.rescan({ quiet: true, reset: true });
      }),
      onDidChangeSettings((changed) => {
        if (changed.some((name) => ['exclude', 'fileTokens', 'imageExtensions'].includes(name))) {
          void this.rescan({ quiet: true, reset: true });
        }
      }),
    );
    this.ready = this.rescan({ quiet: true, reset: true });
  }

  /** The received files, in no particular order. */
  get files(): vscode.Uri[] {
    return this.snapshot.map((item) => item.pair.received);
  }

  /** The received files waiting for a decision, sorted by folder and name. */
  get items(): readonly PendingItem[] {
    return this.snapshot;
  }

  /** The failed comparison logs found in the workspace. */
  get logFiles(): vscode.Uri[] {
    return [...this.logs.values()].map((log) => log.uri);
  }

  /** The pending item for a received or approved file, if there is one. */
  itemFor(uri: vscode.Uri): PendingItem | undefined {
    const key = uri.toString();
    return this.byReceived.get(key) ?? this.byApproved.get(key);
  }

  /** Pairs listed in a failed comparison log win over pairs worked out from file names. */
  pairOf(uri: vscode.Uri): UriClassification | undefined {
    const key = uri.toString();
    const received = this.byReceived.get(key);
    if (received?.fromLog) {
      return { side: 'received', pair: received.pair };
    }
    const approved = this.byApproved.get(key);
    if (approved?.fromLog) {
      return { side: 'approved', pair: approved.pair };
    }
    const logged = this.logged.get(key);
    return logged?.exists ? { side: 'received', pair: logged.pair } : undefined;
  }

  /** Waits for any change that is still being gathered to reach {@link items}. */
  async settled(): Promise<void> {
    while (this.timer !== undefined || this.publishing) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  /**
   * Scans the workspace again. A plain rescan only adds what the watchers missed: files that are
   * gone drop out when the list is published, so a file created while the scan runs is never lost.
   * With `reset`, after the settings or the folders change, it starts from nothing and watches the
   * folders afresh.
   */
  async rescan(options: { quiet?: boolean; reset?: boolean } = {}): Promise<void> {
    const { quiet = false, reset = false } = options;
    if (reset) {
      this.watchFolders();
    }
    const folders = vscode.workspace.workspaceFolders ?? [];
    const results = await Promise.all(
      folders.map(async (folder) => {
        const settings = settingsFor(folder);
        const exclude = excludeGlob(settings);
        const [received, logs] = await Promise.all([
          vscode.workspace.findFiles(
            new vscode.RelativePattern(folder, receivedGlob(settings)),
            exclude,
          ),
          vscode.workspace.findFiles(new vscode.RelativePattern(folder, LOG_GLOB), exclude),
        ]);
        return { received, logs };
      }),
    );
    if (this.disposed) {
      return;
    }
    if (reset) {
      this.found.clear();
      this.logged.clear();
      this.logs.clear();
    }
    for (const { received } of results) {
      for (const uri of received) {
        this.add(uri);
      }
    }
    await Promise.all(results.flatMap(({ logs }) => logs.map((uri) => this.readLog(uri, false))));
    this.schedule(quiet, 0);
    await this.settled();
  }

  /** Watches each workspace folder for received files and logs, with its own settings. */
  private watchFolders(): void {
    for (const disposable of this.folderWatchers) {
      disposable.dispose();
    }
    this.folderWatchers = [];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const settings = settingsFor(folder);
      const received = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(folder, receivedGlob(settings)),
      );
      const logs = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(folder, LOG_GLOB),
      );
      this.folderWatchers.push(
        received,
        logs,
        received.onDidCreate((uri) => {
          this.add(uri);
          this.schedule(false);
        }),
        received.onDidDelete((uri) => void this.removeIfGone(uri)),
        logs.onDidCreate((uri) => void this.readLog(uri, true)),
        logs.onDidChange((uri) => void this.readLog(uri, true)),
        logs.onDidDelete(async (uri) => {
          if (!(await exists(uri)) && !this.disposed) {
            this.dropLog(uri);
            this.schedule(false);
          }
        }),
      );
    }
  }

  private add(uri: vscode.Uri): void {
    const key = uri.toString();
    const logged = this.logged.get(key);
    if (logged) {
      logged.exists = true;
    }
    if (this.isExcluded(uri)) {
      return;
    }
    const settings = settingsFor(uri);
    if (classifyUri(uri, settings.fileTokens)?.side === 'received') {
      this.found.set(key, uri);
    }
  }

  private remove(uri: vscode.Uri): void {
    const key = uri.toString();
    this.found.delete(key);
    const logged = this.logged.get(key);
    if (logged) {
      logged.exists = false;
    }
  }

  /**
   * Watcher events can arrive late, after a test run has written the file again, so check that a
   * deleted file is really gone before dropping it.
   */
  private async removeIfGone(uri: vscode.Uri): Promise<void> {
    if (!(await exists(uri)) && !this.disposed) {
      this.remove(uri);
      this.schedule(false);
    }
  }

  private isExcluded(uri: vscode.Uri): boolean {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!folder) {
      return true;
    }
    const relative = uri.path.slice(folder.uri.path.replace(/\/$/, '').length + 1);
    return matchesAny(relative, settingsFor(folder).exclude);
  }

  private async readLog(uri: vscode.Uri, announce: boolean): Promise<void> {
    let text: string;
    try {
      text = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
    } catch {
      this.dropLog(uri);
      this.schedule(false);
      return;
    }
    const root = projectRootOfLog(uri.path);
    const entries = parseFailedComparisonLog(text, root).map((line) => {
      return {
        received: inFolderCase(uri.with({ path: line.received })),
        approved: inFolderCase(uri.with({ path: line.approved })),
      };
    });
    const present = await Promise.all(entries.map((entry) => exists(entry.received)));
    if (this.disposed) {
      return;
    }
    const foreign =
      entries.length > 0 &&
      entries.every((entry) => !vscode.workspace.getWorkspaceFolder(entry.received));
    if (foreign && !this.foreignLogs.has(uri.toString())) {
      this.foreignLogs.add(uri.toString());
      this.foreignLogEmitter.fire(uri);
    }
    this.dropLog(uri);
    const keys: string[] = [];
    entries.forEach((entry, i) => {
      const key = entry.received.toString();
      keys.push(key);
      this.logged.set(key, {
        pair: pairOf(entry.received, entry.approved),
        exists: present[i] === true,
      });
    });
    this.logs.set(uri.toString(), { uri, received: keys });
    this.logEmitter.fire(uri);
    if (announce) {
      this.schedule(false);
    }
  }

  private dropLog(uri: vscode.Uri): void {
    const log = this.logs.get(uri.toString());
    if (!log) {
      return;
    }
    this.logs.delete(uri.toString());
    for (const key of log.received) {
      this.logged.delete(key);
    }
  }

  private schedule(quiet: boolean, delay = 100): void {
    this.quietNext = quiet && (this.quietNext ?? true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.publish();
    }, delay);
  }

  private async publish(): Promise<void> {
    const generation = ++this.generation;
    const quiet = this.quietNext ?? false;
    this.quietNext = undefined;
    this.publishing = true;
    try {
      const pairs = new Map<string, { pair: UriPair; fromLog: boolean }>();
      for (const [key, uri] of this.found) {
        const logged = this.logged.get(key);
        if (logged) {
          pairs.set(key, { pair: logged.pair, fromLog: true });
        } else {
          const settings = settingsFor(uri);
          const result = classifyUri(uri, settings.fileTokens, settings.imageExtensions);
          if (result) {
            pairs.set(key, { pair: result.pair, fromLog: false });
          }
        }
      }
      for (const [key, logged] of this.logged) {
        if (logged.exists && !pairs.has(key) && !this.isExcluded(logged.pair.received)) {
          pairs.set(key, { pair: logged.pair, fromLog: true });
        }
      }
      const checked = await Promise.all(
        [...pairs.entries()].map(async ([key, { pair, fromLog }]) => {
          // A watcher can miss files deleted along with their folder, so look before listing.
          const [present, hasApproved] = await Promise.all([
            exists(pair.received),
            exists(pair.approved),
          ]);
          return {
            key,
            present,
            item: {
              pair,
              fromLog,
              hasApproved,
              folder: vscode.workspace.getWorkspaceFolder(pair.received),
            },
          };
        }),
      );
      if (generation !== this.generation || this.disposed) {
        return;
      }
      const items: PendingItem[] = [];
      for (const { key, present, item } of checked) {
        if (present) {
          items.push(item);
        } else {
          this.found.delete(key);
          const logged = this.logged.get(key);
          if (logged) {
            logged.exists = false;
          }
        }
      }
      items.sort(compareItems);
      this.snapshot = items;
      this.byReceived = new Map(items.map((item) => [item.pair.received.toString(), item]));
      this.byApproved = new Map(items.map((item) => [item.pair.approved.toString(), item]));
      const added = items.filter((item) => !this.published.has(item.pair.received.toString()));
      this.published = new Set(this.byReceived.keys());

      void vscode.commands.executeCommand('setContext', APPROVED_WITH_RECEIVED_CONTEXT_KEY, [
        ...this.byApproved.keys(),
      ]);
      void vscode.commands.executeCommand('setContext', RECEIVED_FILES_CONTEXT_KEY, [
        ...this.byReceived.keys(),
      ]);
      this.changeEmitter.fire({ added, quiet });
    } finally {
      if (generation === this.generation) {
        this.publishing = false;
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const disposable of [...this.disposables, ...this.folderWatchers]) {
      disposable.dispose();
    }
    this.changeEmitter.dispose();
    this.logEmitter.dispose();
    this.foreignLogEmitter.dispose();
  }
}

function isLog(uri: vscode.Uri): boolean {
  return uri.path.endsWith(`/${APPROVAL_TESTS_TEMP_DIR}/${FAILED_COMPARISON_LOG}`);
}

/** `**\/*.received*`: wide enough for files with nothing after the token; the name check filters. */
function receivedGlob(settings: ApprovedSettings): string {
  return `**/*.${settings.fileTokens.received}*`;
}

/**
 * The exclude globs as one pattern for `findFiles`. Globs with braces of their own cannot be
 * nested in another pair, so those are left out here and filtered afterwards.
 */
function excludeGlob(settings: ApprovedSettings): string | null {
  const simple = settings.exclude.filter((glob) => !/[{}]/.test(glob));
  if (simple.length === 0) {
    return null;
  }
  return simple.length === 1 ? (simple[0] ?? null) : `{${simple.join(',')}}`;
}

function compareItems(a: PendingItem, b: PendingItem): number {
  const folderA = a.folder?.index ?? Number.MAX_SAFE_INTEGER;
  const folderB = b.folder?.index ?? Number.MAX_SAFE_INTEGER;
  if (folderA !== folderB) {
    return folderA - folderB;
  }
  return a.pair.received.path.localeCompare(b.pair.received.path, undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}
