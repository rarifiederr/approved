import * as vscode from 'vscode';
import { activeApprovalDiff } from '../compareTabs';
import { resolvePair, sameUri, type UriPair } from '../pairs';

/** Finds the image compare view that has focus, so commands run without an Explorer selection. */
export type ActiveImagePair = () => UriPair | undefined;

/**
 * The files a command should act on.
 *
 * - From the Explorer, VS Code passes the clicked file and the whole selection: `(uri, uris)`.
 * - From an editor tab or title button, it passes the editor's file. For a diff that is the right
 *   side, the received file.
 * - From the Approvals view, it passes the clicked item and the selection, which carry a `uri`.
 * - From the Command Palette or a keybinding there is no argument, so use the active approval diff,
 *   the active image compare view, or the file in the active editor, in that order.
 */
export function targetUris(
  arg: unknown,
  args: unknown,
  activeImage: ActiveImagePair,
): vscode.Uri[] {
  if (Array.isArray(args) && args.length > 0) {
    const uris = args.map(uriOf);
    if (uris.every((uri) => uri !== undefined)) {
      return uris;
    }
  }
  const uri = uriOf(arg);
  if (uri) {
    return [uri];
  }
  const pair = activeApprovalDiff() ?? activeImage();
  if (pair) {
    return [pair.received];
  }
  const editor = vscode.window.activeTextEditor;
  return editor ? [editor.document.uri] : [];
}

export interface Targets {
  /** One entry per distinct pair, in selection order. */
  readonly pairs: UriPair[];
  /** Files that are neither received nor approved files, or that cannot be changed. */
  readonly ignored: vscode.Uri[];
}

/** Turns the target files into pairs. Selecting both files of a pair counts once. */
export function targetPairs(uris: readonly vscode.Uri[]): Targets {
  const pairs: UriPair[] = [];
  const ignored: vscode.Uri[] = [];
  for (const uri of uris) {
    const result = resolvePair(uri);
    // Leave read-only views alone, such as a received file shown from git history.
    if (!result || vscode.workspace.fs.isWritableFileSystem(uri.scheme) === false) {
      ignored.push(uri);
    } else if (!pairs.some((p) => sameUri(p.received, result.pair.received))) {
      pairs.push(result.pair);
    }
  }
  return { pairs, ignored };
}

/** A command argument as a URI: a URI itself, or an Approvals view item, which carries one. */
export function uriOf(arg: unknown): vscode.Uri | undefined {
  if (arg instanceof vscode.Uri) {
    return arg;
  }
  if (typeof arg === 'object' && arg !== null && 'uri' in arg && arg.uri instanceof vscode.Uri) {
    return arg.uri;
  }
  return undefined;
}
