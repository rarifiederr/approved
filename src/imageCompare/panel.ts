import * as vscode from 'vscode';
import { exists, fileName, sameUri, type UriPair } from '../pairs';
import { imageMimeType } from './imageTypes';
import {
  DEFAULT_IMAGE_COMPARE_MODE,
  isImageCompareMode,
  type DiffStats,
  type FromWebview,
  type ImageCompareMode,
  type ImageFile,
  type ToWebview,
} from './protocol';

export const IMAGE_COMPARE_VIEW_TYPE = 'approved.imageCompare';
const MODE_STATE_KEY = 'approved.imageCompare.mode';

/** What the view's Approve and Reject buttons do. */
export interface ImageCompareActions {
  approve(pair: UriPair): Thenable<unknown>;
  reject(pair: UriPair): Thenable<unknown>;
}

/** Opens image compare panels, one per pair, and keeps track of them. */
export class ImageCompareManager implements vscode.Disposable {
  private readonly panels = new Map<string, ImageComparePanel>();
  private activePanel: ImageComparePanel | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly workspaceState: vscode.Memento,
    private readonly actions: ImageCompareActions,
    private readonly log: vscode.LogOutputChannel,
  ) {}

  /** Opens the view for `pair`, or brings its open view to the front. */
  show(pair: UriPair): ImageComparePanel {
    const key = pair.received.toString();
    const existing = this.panels.get(key);
    if (existing) {
      existing.reveal();
      return existing;
    }
    const panel = new ImageComparePanel(pair, this.extensionUri, this, this.log);
    this.panels.set(key, panel);
    this.activePanel = panel;
    panel.onDidDispose(() => {
      this.panels.delete(key);
      if (this.activePanel === panel) {
        this.activePanel = undefined;
      }
    });
    panel.onDidBecomeActive(() => {
      this.activePanel = panel;
    });
    return panel;
  }

  /** The open view for the pair that holds `received`, if any. */
  panelFor(received: vscode.Uri): ImageComparePanel | undefined {
    return this.panels.get(received.toString());
  }

  /** The pair of the image compare view that has focus, if one does. */
  activePair(): UriPair | undefined {
    return this.activePanel?.active ? this.activePanel.pair : undefined;
  }

  /** Closes the view for `pair`, if it is open. */
  close(pair: UriPair): void {
    this.panelFor(pair.received)?.dispose();
  }

  get mode(): ImageCompareMode {
    const saved = this.workspaceState.get<unknown>(MODE_STATE_KEY);
    return isImageCompareMode(saved) ? saved : DEFAULT_IMAGE_COMPARE_MODE;
  }

  rememberMode(mode: ImageCompareMode): Thenable<void> {
    return this.workspaceState.update(MODE_STATE_KEY, mode);
  }

  approve(pair: UriPair): Thenable<unknown> {
    return this.actions.approve(pair);
  }

  reject(pair: UriPair): Thenable<unknown> {
    return this.actions.reject(pair);
  }

  dispose(): void {
    for (const panel of [...this.panels.values()]) {
      panel.dispose();
    }
  }
}

/** One image compare view: a webview panel showing the approved and received images of a pair. */
export class ImageComparePanel implements vscode.Disposable {
  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly disposeEmitter = new vscode.EventEmitter<void>();
  private readonly activeEmitter = new vscode.EventEmitter<void>();
  private readonly statsEmitter = new vscode.EventEmitter<DiffStats>();
  private readonly renderedEmitter = new vscode.EventEmitter<ImageCompareMode>();
  private reloadTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  readonly onDidDispose = this.disposeEmitter.event;
  readonly onDidBecomeActive = this.activeEmitter.event;
  /** Fires each time the webview measures the difference. */
  readonly onDidMeasure = this.statsEmitter.event;
  /** Fires when the webview has drawn a mode. */
  readonly onDidRender = this.renderedEmitter.event;
  /** The last difference the webview measured. */
  stats: DiffStats | undefined;
  /** The mode the webview last drew. */
  renderedMode: ImageCompareMode | undefined;
  /** The last error the webview reported, if any. */
  lastError: string | undefined;

  constructor(
    readonly pair: UriPair,
    extensionUri: vscode.Uri,
    private readonly manager: ImageCompareManager,
    private readonly log: vscode.LogOutputChannel,
  ) {
    const scriptRoot = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
    const mediaRoot = vscode.Uri.joinPath(extensionUri, 'media');
    this.panel = vscode.window.createWebviewPanel(
      IMAGE_COMPARE_VIEW_TYPE,
      `${pair.label} (approved ↔ received)`,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        // The images arrive as bytes in messages, so the webview reads no files of the workspace.
        localResourceRoots: [scriptRoot, mediaRoot],
        retainContextWhenHidden: true,
      },
    );
    const webview = this.panel.webview;
    webview.html = imageCompareHtml({
      cspSource: webview.cspSource,
      nonce: createNonce(),
      scriptUri: webview
        .asWebviewUri(vscode.Uri.joinPath(scriptRoot, 'imageCompare.js'))
        .toString(),
      styleUri: webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'imageCompare.css')).toString(),
      title: this.panel.title,
    });

    this.disposables.push(
      webview.onDidReceiveMessage((message: FromWebview) => {
        this.onMessage(message);
      }),
      this.panel.onDidChangeViewState(({ webviewPanel }) => {
        if (webviewPanel.active) {
          this.activeEmitter.fire();
        }
      }),
      this.panel.onDidDispose(() => {
        this.dispose();
      }),
      ...this.watchFiles(),
    );
  }

  get active(): boolean {
    return !this.disposed && this.panel.active;
  }

  reveal(): void {
    this.panel.reveal();
  }

  /** Switches the view to `mode`, as the toolbar does. */
  async setMode(mode: ImageCompareMode): Promise<void> {
    await this.post({ type: 'setMode', mode });
  }

  /** Reads both files again and sends them to the webview. */
  async reload(): Promise<void> {
    const [approved, received] = await Promise.all([
      readImage(this.pair.approved),
      readImage(this.pair.received),
    ]);
    await this.post({ type: 'load', mode: this.manager.mode, approved, received });
  }

  private onMessage(message: FromWebview): void {
    switch (message.type) {
      case 'ready':
        void this.reload();
        break;
      case 'mode':
        if (isImageCompareMode(message.mode)) {
          void this.manager.rememberMode(message.mode);
        }
        break;
      case 'approve':
        void this.manager.approve(this.pair);
        break;
      case 'reject':
        void this.manager.reject(this.pair);
        break;
      case 'stats':
        this.stats = message.stats;
        this.statsEmitter.fire(message.stats);
        break;
      case 'rendered':
        this.renderedMode = message.mode;
        this.renderedEmitter.fire(message.mode);
        break;
      case 'error':
        this.lastError = message.message;
        this.log.error(`Image compare for ${this.pair.label}: ${message.message}`);
        break;
    }
  }

  private async post(message: ToWebview): Promise<void> {
    if (!this.disposed) {
      await this.panel.webview.postMessage(message);
    }
  }

  /** Reloads the view when a test run rewrites either file. */
  private watchFiles(): vscode.Disposable[] {
    const dir = this.pair.received.with({
      path: this.pair.received.path.slice(0, this.pair.received.path.lastIndexOf('/')),
    });
    const names = [fileName(this.pair.approved), fileName(this.pair.received)];
    const pattern = new vscode.RelativePattern(dir, `{${names.map(escapeGlob).join(',')}}`);
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    const schedule = (uri: vscode.Uri): void => {
      if (!sameUri(uri, this.pair.approved) && !sameUri(uri, this.pair.received)) {
        return;
      }
      clearTimeout(this.reloadTimer);
      this.reloadTimer = setTimeout(() => {
        void this.reload();
      }, 150);
    };
    return [
      watcher,
      watcher.onDidChange(schedule),
      watcher.onDidCreate(schedule),
      watcher.onDidDelete(schedule),
    ];
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    clearTimeout(this.reloadTimer);
    this.panel.dispose();
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.disposeEmitter.fire();
    this.disposeEmitter.dispose();
    this.activeEmitter.dispose();
    this.statsEmitter.dispose();
    this.renderedEmitter.dispose();
  }
}

async function readImage(uri: vscode.Uri): Promise<ImageFile | null> {
  if (!(await exists(uri))) {
    return null;
  }
  const bytes = await vscode.workspace.fs.readFile(uri);
  return {
    name: fileName(uri),
    mime: imageMimeType(uri.path) ?? 'application/octet-stream',
    size: bytes.byteLength,
    // Node's readFile can hand back a view into a shared buffer, which does not survive postMessage.
    base64: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64'),
  };
}

function escapeGlob(name: string): string {
  return name.replace(/[[\]{}*?,!]/g, '[$&]');
}

function createNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

interface HtmlParts {
  readonly cspSource: string;
  readonly nonce: string;
  readonly scriptUri: string;
  readonly styleUri: string;
  readonly title: string;
}

/** The webview's page. The script fills in the stage once the images arrive. */
export function imageCompareHtml(parts: HtmlParts): string {
  const csp = [
    "default-src 'none'",
    `img-src ${parts.cspSource} blob:`,
    `style-src ${parts.cspSource}`,
    `script-src 'nonce-${parts.nonce}'`,
  ].join('; ');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${parts.styleUri}">
  <title>${escapeHtml(parts.title)}</title>
</head>
<body>
  <header class="toolbar">
    <div class="modes" role="radiogroup" aria-label="Compare mode">
      <button type="button" role="radio" data-mode="side-by-side" title="Side by side (1)">Side by side</button>
      <button type="button" role="radio" data-mode="difference" title="Highlight the pixels that differ (2)">Difference</button>
      <button type="button" role="radio" data-mode="swipe" title="Drag a divider across the two images (3)">Swipe</button>
      <button type="button" role="radio" data-mode="onion-skin" title="Fade the received image over the approved one (4)">Onion skin</button>
    </div>
    <div class="group zoom" aria-label="Zoom">
      <button type="button" id="zoom-out" title="Zoom out (-)">−</button>
      <span id="zoom-label" class="zoom-label">100%</span>
      <button type="button" id="zoom-in" title="Zoom in (+)">+</button>
      <button type="button" id="zoom-fit" title="Fit to window (0)">Fit</button>
      <button type="button" id="zoom-actual" title="Actual size">1:1</button>
    </div>
    <label class="group slider" id="tolerance-control" title="Ignore differences up to this much in any color channel, for anti-aliasing noise">
      Tolerance <input type="range" id="tolerance" min="0" max="255" value="0"> <span id="tolerance-value">0</span>
    </label>
    <label class="group slider" id="opacity-control" title="How much of the received image shows">
      Received <input type="range" id="opacity" min="0" max="100" value="50"> <span id="opacity-value">50%</span>
    </label>
    <div class="actions">
      <button type="button" id="approve" class="primary" title="Approve: the received file becomes the approved file (Alt+A)">✓ Approve</button>
      <button type="button" id="reject" class="secondary" title="Reject: move the received file to the trash (Alt+R)">✗ Reject</button>
    </div>
  </header>
  <section class="info">
    <span id="approved-info" class="file-info"></span>
    <span id="received-info" class="file-info"></span>
    <span id="size-badge" class="badge warning" hidden>Dimensions differ</span>
    <span id="diff-summary" class="summary"></span>
  </section>
  <main id="stage" class="stage" tabindex="-1"><p class="message">Loading…</p></main>
  <script nonce="${parts.nonce}" src="${parts.scriptUri}"></script>
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => `&#${String(c.charCodeAt(0))};`);
}
