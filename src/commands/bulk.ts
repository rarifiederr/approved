import * as vscode from 'vscode';
import type { ImageCompareManager } from '../imageCompare/panel';
import { isInside } from '../pairs';
import type { PendingIndex } from '../pendingIndex';
import { decide, type Decision, type DecisionResult } from './decide';
import { uriOf } from './targets';

/**
 * Approve All / Reject All: every pending received file, or those inside one folder when run from a
 * folder in the Explorer or the Approvals view.
 */
export async function decideAll(
  decision: Decision,
  pending: PendingIndex,
  images: ImageCompareManager,
  arg?: unknown,
): Promise<DecisionResult> {
  await pending.settled();
  const scope = uriOf(arg);
  const pairs = pending.items
    .filter((item) => !scope || isInside(item.pair.received, scope))
    .map((item) => item.pair);
  if (pairs.length === 0) {
    const where = scope ? ` in ${vscode.workspace.asRelativePath(scope)}` : '';
    void vscode.window.showInformationMessage(`No received files to ${decision}${where}.`);
    return { done: [], skipped: [], failed: [] };
  }
  return decide(decision, pairs, images, { confirm: 'bulk', notify: true });
}
