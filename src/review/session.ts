import * as vscode from 'vscode';
import { openCompare } from '../commands/compare';
import { onDidDecide, type DecisionEvent } from '../commands/decide';
import { activeApprovalDiff, closeDiffTabs } from '../compareTabs';
import type { ImageCompareManager } from '../imageCompare/panel';
import { exists, isInside, sameUri, type UriPair } from '../pairs';
import type { PendingIndex } from '../pendingIndex';

/** Context key that is `true` while a review is under way. */
export const REVIEWING_CONTEXT_KEY = 'approved.reviewing';

type Outcome = 'approved' | 'rejected' | 'skipped';

export interface ReviewState {
  /** 1-based position of the pair on screen. */
  readonly position: number;
  readonly total: number;
  readonly current: UriPair | undefined;
}

export interface ReviewSummary {
  readonly approved: number;
  readonly rejected: number;
  readonly skipped: number;
  /** Whether the review went through every file, rather than being stopped. */
  readonly finished: boolean;
}

export interface ReviewHooks {
  /** Called whenever the review moves to another pair, so the view can follow. */
  onDidMove?(pair: UriPair): void;
}

/**
 * Review mode: steps through the pending pairs one at a time, like a code review. Approving or
 * rejecting the pair on screen, by any button or key, moves on to the next one; Skip moves on and
 * leaves it as it is.
 */
export class ReviewController implements vscode.Disposable {
  private queue: UriPair[] = [];
  private index = -1;
  private readonly outcomes = new Map<string, Outcome>();
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  private readonly endEmitter = new vscode.EventEmitter<ReviewSummary>();
  private readonly disposables: vscode.Disposable[] = [];
  private active = false;

  /** Fires when the review starts, moves or ends. */
  readonly onDidChange = this.changeEmitter.event;
  /** Fires with the totals when the review ends. */
  readonly onDidEnd = this.endEmitter.event;

  constructor(
    private readonly pending: PendingIndex,
    private readonly images: ImageCompareManager,
    private readonly hooks: ReviewHooks = {},
  ) {
    this.disposables.push(
      onDidDecide((event) => {
        void this.onDecided(event);
      }),
    );
  }

  get reviewing(): boolean {
    return this.active;
  }

  get state(): ReviewState | undefined {
    if (!this.active) {
      return undefined;
    }
    return { position: this.index + 1, total: this.queue.length, current: this.queue[this.index] };
  }

  /**
   * Starts a review of the pending files, or shows the current pair again if one is under way.
   * With `scope`, reviews only the files inside that folder; with `from`, starts at that pair.
   */
  async start(options: { scope?: vscode.Uri; from?: UriPair } = {}): Promise<void> {
    const { scope, from } = options;
    if (this.active && !from && !scope) {
      const current = this.queue[this.index];
      if (current) {
        await this.show(current);
        return;
      }
    }
    await this.pending.settled();
    const queue = this.pending.items
      .map((item) => item.pair)
      .filter((pair) => !scope || isInside(pair.received, scope));
    if (queue.length === 0) {
      const where = scope ? ` in ${vscode.workspace.asRelativePath(scope)}` : '';
      void vscode.window.showInformationMessage(
        `No received files to review${where}. Run your tests.`,
      );
      return;
    }
    if (this.active) {
      const current = this.queue[this.index];
      if (current) {
        await this.closeViews(current);
      }
    }
    this.queue = queue;
    this.outcomes.clear();
    this.setActive(true);
    const startAt = from ? queue.findIndex((pair) => sameUri(pair.received, from.received)) : 0;
    await this.moveForward(Math.max(startAt, 0));
  }

  /** Leaves the pair on screen as it is and moves on. */
  async skip(): Promise<void> {
    const current = this.queue[this.index];
    if (!this.active || !current) {
      return;
    }
    this.outcomes.set(current.received.toString(), 'skipped');
    await this.closeViews(current);
    await this.moveForward(this.index + 1);
  }

  /** Moves to the next pending file, starting a review if none is under way. */
  async next(): Promise<void> {
    if (!this.active) {
      await this.startNear(1);
      return;
    }
    const current = this.queue[this.index];
    if (current) {
      await this.closeViews(current);
    }
    await this.moveForward(this.index + 1);
  }

  /** Moves to the previous pending file, starting a review if none is under way. */
  async previous(): Promise<void> {
    if (!this.active) {
      await this.startNear(-1);
      return;
    }
    for (let i = this.index - 1; i >= 0; i--) {
      const pair = this.queue[i];
      if (pair && (await this.isOpen(pair))) {
        const current = this.queue[this.index];
        if (current) {
          await this.closeViews(current);
        }
        await this.moveTo(i);
        return;
      }
    }
    void vscode.window.showInformationMessage('This is the first received file in the review.');
  }

  /** Ends the review early. */
  stop(): void {
    if (this.active) {
      this.end(false);
    }
  }

  /** Starts a review next to the pair on screen, for Next and Previous outside a review. */
  private async startNear(step: 1 | -1): Promise<void> {
    await this.pending.settled();
    const queue = this.pending.items.map((item) => item.pair);
    if (queue.length === 0) {
      void vscode.window.showInformationMessage('No received files to review. Run your tests.');
      return;
    }
    const onScreen = activeApprovalDiff() ?? this.images.activePair();
    const here = onScreen
      ? queue.findIndex((pair) => sameUri(pair.received, onScreen.received))
      : -1;
    let startAt: number;
    if (here === -1) {
      startAt = step === 1 ? 0 : queue.length - 1;
    } else {
      startAt = (here + step + queue.length) % queue.length;
    }
    if (onScreen && here !== -1) {
      await this.closeViews(onScreen);
    }
    this.queue = queue;
    this.outcomes.clear();
    this.setActive(true);
    await this.moveForward(startAt);
  }

  private async onDecided(event: DecisionEvent): Promise<void> {
    if (!this.active) {
      return;
    }
    let currentDecided = false;
    for (const pair of event.done) {
      const key = pair.received.toString();
      if (!this.queue.some((p) => p.received.toString() === key)) {
        continue;
      }
      this.outcomes.set(key, event.decision === 'approve' ? 'approved' : 'rejected');
      const current = this.queue[this.index];
      if (current && sameUri(current.received, pair.received)) {
        currentDecided = true;
      }
    }
    if (currentDecided) {
      await this.moveForward(this.index + 1);
    } else {
      this.changeEmitter.fire();
    }
  }

  /** Opens the first pair from `from` on that still needs a decision and was not skipped. */
  private async moveForward(from: number): Promise<void> {
    for (let i = from; i < this.queue.length; i++) {
      const pair = this.queue[i];
      if (pair && !this.outcomes.has(pair.received.toString()) && (await exists(pair.received))) {
        await this.moveTo(i);
        return;
      }
    }
    this.end(true);
  }

  private async moveTo(i: number): Promise<void> {
    const pair = this.queue[i];
    if (!pair) {
      return;
    }
    this.index = i;
    this.changeEmitter.fire();
    await this.show(pair);
    this.hooks.onDidMove?.(pair);
  }

  /** Whether a pair can still be decided: not approved or rejected, and still on disk. */
  private async isOpen(pair: UriPair): Promise<boolean> {
    const outcome = this.outcomes.get(pair.received.toString());
    return outcome !== 'approved' && outcome !== 'rejected' && (await exists(pair.received));
  }

  private async show(pair: UriPair): Promise<void> {
    await openCompare(pair, this.images);
  }

  private async closeViews(pair: UriPair): Promise<void> {
    this.images.close(pair);
    await closeDiffTabs(pair);
  }

  private end(finished: boolean): void {
    const counts = { approved: 0, rejected: 0, skipped: 0 };
    for (const pair of this.queue) {
      const outcome = this.outcomes.get(pair.received.toString());
      if (outcome === 'approved' || outcome === 'rejected') {
        counts[outcome]++;
      } else {
        counts.skipped++;
      }
    }
    this.queue = [];
    this.index = -1;
    this.outcomes.clear();
    this.setActive(false);
    const summary: ReviewSummary = { ...counts, finished };
    void vscode.window.showInformationMessage(
      `${finished ? 'Review finished' : 'Review stopped'}: approved ${String(counts.approved)}, rejected ${String(counts.rejected)}, ${finished ? 'skipped' : 'left'} ${String(counts.skipped)}.`,
    );
    this.endEmitter.fire(summary);
  }

  private setActive(active: boolean): void {
    this.active = active;
    void vscode.commands.executeCommand('setContext', REVIEWING_CONTEXT_KEY, active);
    this.changeEmitter.fire();
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.changeEmitter.dispose();
    this.endEmitter.dispose();
  }
}
