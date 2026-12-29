import * as vscode from 'vscode';
import type { PendingIndex } from '../pendingIndex';
import type { ReviewController } from '../review/session';

/**
 * The status bar item: `$(beaker) 3 received`, hidden when nothing waits. During a review it shows
 * the position instead: `Reviewing 3 of 12`. Clicking it starts or resumes the review.
 */
export class ReceivedStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly disposables: { dispose(): unknown }[] = [];

  constructor(
    private readonly pending: PendingIndex,
    private readonly review: ReviewController,
  ) {
    this.item = vscode.window.createStatusBarItem(
      'approved.received',
      vscode.StatusBarAlignment.Left,
      50,
    );
    this.item.name = 'Approved: received files';
    this.item.command = 'approved.review';
    this.disposables.push(
      this.item,
      pending.onDidChange(() => {
        this.update();
      }),
      review.onDidChange(() => {
        this.update();
      }),
    );
    this.update();
  }

  /** What the item shows, or `undefined` while it is hidden. For tests. */
  get text(): string | undefined {
    return this.visible ? this.item.text : undefined;
  }

  private visible = false;

  private update(): void {
    const state = this.review.state;
    if (state) {
      this.item.text = `$(beaker) Reviewing ${String(state.position)} of ${String(state.total)}`;
      this.item.tooltip = new vscode.MarkdownString(
        'Reviewing received files. Approve (`Alt+A`), reject (`Alt+R`) or skip (`Alt+S`) each one.\n\n' +
          'Click to show the current file again. Run **Approved: Stop Review** to stop.',
      );
      this.show();
      return;
    }
    const count = this.pending.items.length;
    if (count === 0) {
      this.item.hide();
      this.visible = false;
      return;
    }
    this.item.text = `$(beaker) ${String(count)} received`;
    this.item.tooltip =
      count === 1
        ? '1 received file waiting for review. Click to review it.'
        : `${String(count)} received files waiting for review. Click to review them one by one.`;
    this.show();
  }

  private show(): void {
    this.item.show();
    this.visible = true;
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }
}
