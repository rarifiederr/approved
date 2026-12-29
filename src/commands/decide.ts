import * as vscode from 'vscode';
import { closeDiffTabs } from '../compareTabs';
import type { ImageCompareManager } from '../imageCompare/panel';
import { exists, fileName, sameUri, type UriPair } from '../pairs';
import { targetPairs, targetUris } from './targets';

/** How long the status bar message after an approval or a rejection stays up. */
const STATUS_MESSAGE_MS = 5000;

export interface DecisionResult {
  readonly done: UriPair[];
  readonly skipped: UriPair[];
  readonly failed: UriPair[];
}

/** Runs Approve or Reject on what the command was invoked on. */
export async function decideTargets(
  decision: 'approve' | 'reject',
  images: ImageCompareManager,
  arg?: unknown,
  args?: unknown,
): Promise<DecisionResult> {
  const uris = targetUris(arg, args, () => images.activePair());
  const { pairs, ignored } = targetPairs(uris);
  if (pairs.length === 0) {
    const name = ignored[0] ? fileName(ignored[0]) : undefined;
    void vscode.window.showInformationMessage(
      name
        ? `${name} is not a received or approved file.`
        : `Open or select a received file to ${decision} it.`,
    );
    return { done: [], skipped: [], failed: [] };
  }
  return decide(decision, pairs, images);
}

/** Approves or rejects each pair and reports the outcome. */
export async function decide(
  decision: 'approve' | 'reject',
  pairs: readonly UriPair[],
  images: ImageCompareManager,
): Promise<DecisionResult> {
  const done: UriPair[] = [];
  const skipped: UriPair[] = [];
  const failed: UriPair[] = [];
  for (const pair of pairs) {
    if (!(await exists(pair.received))) {
      skipped.push(pair);
      continue;
    }
    const ok =
      decision === 'approve' ? await approvePair(pair, images) : await rejectPair(pair, images);
    (ok ? done : failed).push(pair);
  }

  if (skipped.length > 0 && done.length === 0 && failed.length === 0) {
    const [first] = skipped;
    void vscode.window.showInformationMessage(
      skipped.length === 1 && first
        ? `Nothing to ${decision}: ${fileName(first.received)} does not exist.`
        : `Nothing to ${decision}: none of the ${String(skipped.length)} received files exist.`,
    );
  }
  if (failed.length > 0) {
    const names = failed.map((p) => fileName(p.received)).join(', ');
    void vscode.window.showErrorMessage(
      decision === 'approve'
        ? `Could not approve ${names}. The approved file may be read-only or locked.`
        : `Could not move ${names} to the trash.`,
    );
  }
  if (done.length > 0) {
    vscode.window.setStatusBarMessage(statusMessage(decision, done), STATUS_MESSAGE_MS);
  }
  return { done, skipped, failed };
}

function statusMessage(decision: 'approve' | 'reject', done: readonly UriPair[]): string {
  const [first] = done;
  if (done.length === 1 && first) {
    return decision === 'approve'
      ? `$(check) Approved ${fileName(first.approved)}`
      : `$(discard) Rejected ${fileName(first.received)}`;
  }
  return decision === 'approve'
    ? `$(check) Approved ${String(done.length)} files`
    : `$(discard) Rejected ${String(done.length)} files`;
}

/**
 * Moves the received file over the approved file, as Approval Tests' own approve script does.
 * The move goes through a workspace edit, so it can be undone and other extensions see it.
 */
async function approvePair(pair: UriPair, images: ImageCompareManager): Promise<boolean> {
  // Approve what is on screen: unsaved edits to the received file are part of it.
  const dirty = vscode.workspace.textDocuments.find(
    (doc) => doc.isDirty && sameUri(doc.uri, pair.received),
  );
  if (dirty && !(await dirty.save())) {
    return false;
  }
  images.close(pair);
  await closeDiffTabs(pair);
  const edit = new vscode.WorkspaceEdit();
  edit.renameFile(pair.received, pair.approved, { overwrite: true });
  return vscode.workspace.applyEdit(edit);
}

/** Moves the received file to the trash, so a mistake can be undone from there. */
async function rejectPair(pair: UriPair, images: ImageCompareManager): Promise<boolean> {
  images.close(pair);
  try {
    await vscode.workspace.fs.delete(pair.received, { useTrash: true });
  } catch (error) {
    if (!(await offerPermanentDelete(pair, error))) {
      return false;
    }
  }
  // Close the diff after deleting: deleting first drops unsaved edits without a save prompt.
  await closeDiffTabs(pair);
  return true;
}

/** Some systems have no trash, such as some remote and container file systems. */
async function offerPermanentDelete(pair: UriPair, error: unknown): Promise<boolean> {
  const choice = await vscode.window.showWarningMessage(
    `Could not move ${fileName(pair.received)} to the trash (${errorText(error)}). Delete it permanently instead?`,
    { modal: true },
    'Delete Permanently',
  );
  if (choice !== 'Delete Permanently') {
    return false;
  }
  try {
    await vscode.workspace.fs.delete(pair.received, { useTrash: false });
    return true;
  } catch {
    return false;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
