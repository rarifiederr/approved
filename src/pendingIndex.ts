import * as vscode from 'vscode';
import { classifyUri } from './pairs';

/**
 * Context key listing the approved files that have a received file next to them, as URI strings.
 * Menus use it as `resource in approved.approvedFilesWithReceived` to offer Compare with Received
 * only when there is something to compare.
 */
export const APPROVED_WITH_RECEIVED_CONTEXT_KEY = 'approved.approvedFilesWithReceived';

const RECEIVED_GLOB = '**/*.received.*';
const EXCLUDE_GLOB = '**/node_modules/**';

/** Keeps track of the received files in the workspace. */
export class PendingIndex implements vscode.Disposable {
  private readonly received = new Map<string, vscode.Uri>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Fires after the list of received files changes. */
  readonly onDidChange = this.changeEmitter.event;
  /** Resolves once the first scan of the workspace is done. */
  readonly ready: Promise<void>;

  constructor() {
    const watcher = vscode.workspace.createFileSystemWatcher(RECEIVED_GLOB);
    this.disposables.push(
      watcher,
      watcher.onDidCreate((uri) => {
        this.add(uri);
      }),
      watcher.onDidDelete((uri) => {
        this.remove(uri);
      }),
      // File operations made through the API, such as Approve, arrive here at once, while the
      // watcher can lag behind on some systems.
      vscode.workspace.onDidCreateFiles(({ files }) => {
        files.forEach((uri) => {
          this.add(uri);
        });
      }),
      vscode.workspace.onDidDeleteFiles(({ files }) => {
        files.forEach((uri) => {
          this.remove(uri);
        });
      }),
      vscode.workspace.onDidRenameFiles(({ files }) => {
        for (const { oldUri, newUri } of files) {
          this.remove(oldUri);
          this.add(newUri);
        }
      }),
      // Catch up on anything the watcher missed while VS Code was in the background.
      vscode.window.onDidChangeWindowState(({ focused }) => {
        if (focused) {
          void this.rescan();
        }
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void this.rescan();
      }),
    );
    this.ready = this.rescan();
  }

  /** The received files, in no particular order. */
  get files(): vscode.Uri[] {
    return [...this.received.values()];
  }

  private async rescan(): Promise<void> {
    const found = await vscode.workspace.findFiles(RECEIVED_GLOB, EXCLUDE_GLOB);
    this.received.clear();
    for (const uri of found) {
      this.add(uri, false);
    }
    this.publish();
  }

  private add(uri: vscode.Uri, schedule = true): void {
    if (classifyUri(uri)?.side !== 'received' || uri.path.includes('/node_modules/')) {
      return;
    }
    this.received.set(uri.toString(), uri);
    if (schedule) {
      this.schedule();
    }
  }

  private remove(uri: vscode.Uri): void {
    if (this.received.delete(uri.toString())) {
      this.schedule();
    }
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.publish();
    }, 100);
  }

  private publish(): void {
    const approved = this.files.flatMap((uri) => {
      const pair = classifyUri(uri)?.pair;
      return pair ? [pair.approved.toString()] : [];
    });
    void vscode.commands.executeCommand('setContext', APPROVED_WITH_RECEIVED_CONTEXT_KEY, approved);
    this.changeEmitter.fire();
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.changeEmitter.dispose();
  }
}
