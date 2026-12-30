import * as vscode from 'vscode';
import { settingsFor } from '../config';
import { closeDiffTabs } from '../compareTabs';
import type { ImageCompareManager } from '../imageCompare/panel';
import { exists, fileName, parentOf, sameUri, type UriPair } from '../pairs';
import { targetPairs, targetUris } from './targets';

/** How long the status bar message after an approval or a rejection stays up. */
const STATUS_MESSAGE_MS = 5000;
/** How many file names a confirmation lists before "and N more". */
const CONFIRM_LIST_LENGTH = 10;

export type Decision = 'approve' | 'reject';

export interface DecisionResult {
  readonly done: UriPair[];
  readonly skipped: UriPair[];
  readonly failed: UriPair[];
  /** True when the user said no to the confirmation, so nothing was changed. */
  readonly cancelled?: boolean;
}

export interface DecisionEvent {
  readonly decision: Decision;
  readonly done: readonly UriPair[];
}

const decidedEmitter = new vscode.EventEmitter<DecisionEvent>();
/** Fires after pairs are approved or rejected, from any command, button or key. */
export const onDidDecide = decidedEmitter.event;

export interface DecideOptions {
  /**
   * Which confirmation setting applies: `single` for one file (`approved.confirmSingle`), `bulk`
   * for Approve All and Reject All (`approved.confirmBulk`), or `none`.
   */
  readonly confirm?: 'single' | 'bulk' | 'none';
  /** Report the outcome in a notification as well as the status bar. */
  readonly notify?: boolean;
}

/** Runs Approve or Reject on what the command was invoked on. */
export async function decideTargets(
  decision: Decision,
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
  return decide(decision, pairs, images, { confirm: pairs.length === 1 ? 'single' : 'none' });
}

/** Approves or rejects each pair and reports the outcome. */
export async function decide(
  decision: Decision,
  pairs: readonly UriPair[],
  images: ImageCompareManager,
  options: DecideOptions = {},
): Promise<DecisionResult> {
  const present: UriPair[] = [];
  const skipped: UriPair[] = [];
  for (const pair of pairs) {
    ((await exists(pair.received)) ? present : skipped).push(pair);
  }
  if (present.length > 0 && !(await confirm(decision, present, options.confirm ?? 'none'))) {
    return { done: [], skipped, failed: [], cancelled: true };
  }

  const { done, failed } =
    decision === 'approve'
      ? await approvePairs(present, images)
      : await rejectPairs(present, images);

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
    if (options.notify) {
      void vscode.window.showInformationMessage(
        `${decision === 'approve' ? 'Approved' : 'Rejected'} ${countText(done.length)}.`,
      );
    }
    decidedEmitter.fire({ decision, done });
  }
  return { done, skipped, failed };
}

async function confirm(
  decision: Decision,
  pairs: readonly UriPair[],
  kind: 'single' | 'bulk' | 'none',
): Promise<boolean> {
  const [first] = pairs;
  if (kind === 'none' || !first) {
    return true;
  }
  const settings = settingsFor(first.received);
  if (kind === 'single' ? !settings.confirmSingle : !settings.confirmBulk) {
    return true;
  }
  const verb = decision === 'approve' ? 'Approve' : 'Reject';
  const shown = pairs.slice(0, CONFIRM_LIST_LENGTH).map((p) => fileName(p.received));
  const more = pairs.length - shown.length;
  const detail =
    shown.join('\n') +
    (more > 0 ? `\nand ${String(more)} more` : '') +
    (decision === 'approve'
      ? settings.approveAction === 'copy'
        ? '\n\nEach received file is copied over its approved file.'
        : '\n\nEach received file replaces its approved file.'
      : '\n\nThe received files go to the trash.');
  const message =
    pairs.length === 1
      ? `${verb} ${fileName(first.received)}?`
      : `${verb} ${countText(pairs.length)}?`;
  const choice = await vscode.window.showWarningMessage(message, { modal: true, detail }, verb);
  return choice === verb;
}

function countText(count: number): string {
  return count === 1 ? '1 file' : `${String(count)} files`;
}

function statusMessage(decision: Decision, done: readonly UriPair[]): string {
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

interface Outcome {
  readonly done: UriPair[];
  readonly failed: UriPair[];
}

/**
 * Moves each received file over its approved file, as Approval Tests' own approve script does, or
 * copies it with `approved.approveAction` set to `copy`. All the changes go through one workspace
 * edit, so they can be undone together and other extensions see them.
 */
async function approvePairs(
  pairs: readonly UriPair[],
  images: ImageCompareManager,
): Promise<Outcome> {
  const ready: UriPair[] = [];
  const failed: UriPair[] = [];
  for (const pair of pairs) {
    // Approve what is on screen: unsaved edits to the received file are part of it.
    const dirty = vscode.workspace.textDocuments.find(
      (doc) => doc.isDirty && sameUri(doc.uri, pair.received),
    );
    if (dirty && !(await dirty.save())) {
      failed.push(pair);
      continue;
    }
    images.close(pair);
    await closeDiffTabs(pair);
    ready.push(pair);
  }
  if (ready.length === 0) {
    return { done: [], failed };
  }

  const caseFixed = new Set<UriPair>();
  for (const pair of ready) {
    if (await matchApprovedCase(pair)) {
      caseFixed.add(pair);
    }
  }
  const edit = new vscode.WorkspaceEdit();
  for (const pair of ready) {
    await addApproval(edit, pair, caseFixed.has(pair));
  }
  if (await vscode.workspace.applyEdit(edit)) {
    return { done: ready, failed };
  }

  // Something in the edit failed. Work out which, and try the rest one at a time.
  const done: UriPair[] = [];
  for (const pair of ready) {
    const moved = settingsFor(pair.received).approveAction === 'move';
    if (moved && !(await exists(pair.received)) && (await exists(pair.approved))) {
      done.push(pair);
      continue;
    }
    const single = new vscode.WorkspaceEdit();
    await addApproval(single, pair, caseFixed.has(pair));
    ((await vscode.workspace.applyEdit(single)) ? done : failed).push(pair);
  }
  return { done, failed };
}

/**
 * Adds one approval to `edit`. After {@link matchApprovedCase} renamed the approved file, a rename
 * in a workspace edit would bring back the old case, which VS Code remembers for the file, so the
 * contents are written over the approved file and the received file is deleted instead.
 */
async function addApproval(
  edit: vscode.WorkspaceEdit,
  pair: UriPair,
  caseFixed = false,
): Promise<void> {
  const copy = settingsFor(pair.received).approveAction === 'copy';
  if (copy || caseFixed) {
    const contents = await vscode.workspace.fs.readFile(pair.received);
    edit.createFile(pair.approved, { overwrite: true, contents });
    if (!copy) {
      edit.deleteFile(pair.received);
    }
  } else {
    edit.renameFile(pair.received, pair.approved, { overwrite: true });
  }
}

/**
 * On a case-insensitive file system (Windows, most Macs) the approved file can differ in case from
 * the received file, after a test was renamed from `foo` to `Foo`. Writing over it keeps the old
 * name, which a case-sensitive machine such as CI would not find, so rename it to the new case
 * first. A workspace edit can't do this: it treats the two names as one file.
 */
async function matchApprovedCase(pair: UriPair): Promise<boolean> {
  const variant = await caseVariant(pair.approved);
  if (!variant) {
    return false;
  }
  try {
    await vscode.workspace.fs.rename(variant, pair.approved, { overwrite: false });
    return true;
  } catch {
    // Approve anyway; the approved file keeps its old case.
    return false;
  }
}

/**
 * The file that `uri` names on a case-insensitive file system when its name differs only in case,
 * such as `foo.approved.txt` for `Foo.approved.txt`, or `undefined` when there is none.
 */
export async function caseVariant(uri: vscode.Uri): Promise<vscode.Uri | undefined> {
  if (!(await exists(uri))) {
    return undefined;
  }
  const name = fileName(uri);
  let entries: [string, vscode.FileType][];
  try {
    entries = await vscode.workspace.fs.readDirectory(parentOf(uri));
  } catch {
    return undefined;
  }
  if (entries.some(([entry]) => entry === name)) {
    return undefined;
  }
  const lower = name.toLowerCase();
  const match = entries.find(
    ([entry, type]) => entry.toLowerCase() === lower && type !== vscode.FileType.Directory,
  );
  return match ? vscode.Uri.joinPath(parentOf(uri), match[0]) : undefined;
}

/**
 * Moves each received file to the trash, so a mistake can be undone from there. A workspace edit
 * cannot use the trash, so the files are deleted one by one.
 */
async function rejectPairs(
  pairs: readonly UriPair[],
  images: ImageCompareManager,
): Promise<Outcome> {
  const done: UriPair[] = [];
  const noTrash: { pair: UriPair; error: unknown }[] = [];
  for (const pair of pairs) {
    images.close(pair);
    try {
      await vscode.workspace.fs.delete(pair.received, { useTrash: true });
      done.push(pair);
    } catch (error) {
      noTrash.push({ pair, error });
    }
  }
  const failed: UriPair[] = [];
  if (noTrash.length > 0) {
    if (await offerPermanentDelete(noTrash)) {
      for (const { pair } of noTrash) {
        try {
          await vscode.workspace.fs.delete(pair.received, { useTrash: false });
          done.push(pair);
        } catch {
          failed.push(pair);
        }
      }
    } else {
      failed.push(...noTrash.map(({ pair }) => pair));
    }
  }
  // Close the diffs after deleting: deleting first drops unsaved edits without a save prompt.
  for (const pair of done) {
    await closeDiffTabs(pair);
  }
  return { done, failed };
}

/** Some systems have no trash, such as some remote and container file systems. Asks once. */
async function offerPermanentDelete(
  failures: readonly { pair: UriPair; error: unknown }[],
): Promise<boolean> {
  const [first] = failures;
  if (!first) {
    return false;
  }
  const message =
    failures.length === 1
      ? `Could not move ${fileName(first.pair.received)} to the trash (${errorText(first.error)}). Delete it permanently instead?`
      : `Could not move ${String(failures.length)} received files to the trash (${errorText(first.error)}). Delete them permanently instead?`;
  const choice = await vscode.window.showWarningMessage(
    message,
    { modal: true },
    'Delete Permanently',
  );
  return choice === 'Delete Permanently';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
