import * as vscode from 'vscode';
import { openCompare } from '../commands/compare';
import { settingsFor } from '../config';
import type { ImageCompareManager } from '../imageCompare/panel';
import type { PendingIndex, PendingItem } from '../pendingIndex';
import type { ReviewController } from '../review/session';

/** How long to wait for a test run to finish writing files before saying anything. */
export const NEW_RECEIVED_DEBOUNCE_MS = 1000;

/**
 * Tells the user when a test run writes new received files, once per burst of files, as the
 * `approved.onNewReceived` setting says: a notification, opening the compare, or nothing.
 */
export class NewReceivedNotifier implements vscode.Disposable {
  private readonly collected = new Map<string, PendingItem>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly firedEmitter = new vscode.EventEmitter<readonly PendingItem[]>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Fires with the new files each time the user is told about a burst. For tests. */
  readonly onDidAnnounce = this.firedEmitter.event;

  constructor(
    private readonly pending: PendingIndex,
    private readonly review: ReviewController,
    private readonly images: ImageCompareManager,
  ) {
    this.disposables.push(
      pending.onDidChange(({ added, quiet }) => {
        if (quiet || added.length === 0) {
          return;
        }
        for (const item of added) {
          this.collected.set(item.pair.received.toString(), item);
        }
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          void this.announce();
        }, NEW_RECEIVED_DEBOUNCE_MS);
      }),
    );
  }

  private async announce(): Promise<void> {
    this.timer = undefined;
    // Only files that are still waiting: a quick approve can beat the notification.
    const fresh = [...this.collected.values()].filter((item) =>
      this.pending.itemFor(item.pair.received),
    );
    this.collected.clear();
    const [first] = fresh;
    if (!first || this.review.reviewing) {
      return;
    }
    const mode = settingsFor().onNewReceived;
    if (mode === 'none') {
      return;
    }
    this.firedEmitter.fire(fresh);
    if (mode === 'openDiff') {
      await openCompare(first.pair, this.images);
      return;
    }
    const message =
      fresh.length === 1
        ? `New received file: ${first.pair.label}`
        : `${String(fresh.length)} new received files`;
    const choice = await vscode.window.showInformationMessage(message, 'Review', 'Dismiss');
    if (choice === 'Review') {
      await vscode.commands.executeCommand('approved.review');
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.firedEmitter.dispose();
  }
}
