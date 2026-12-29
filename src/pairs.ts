import * as vscode from 'vscode';
import { classify, type Side } from './naming';
import { isImagePath } from './imageCompare/imageTypes';

/** A received file and its approved file, as URIs with the same scheme and authority. */
export interface UriPair {
  readonly received: vscode.Uri;
  readonly approved: vscode.Uri;
  /** The name without the token, for titles: `Calculator.adds.txt`. */
  readonly label: string;
  /** Whether the pair opens in the image compare view. */
  readonly isImage: boolean;
}

export interface UriClassification {
  /** Which side the given URI is. */
  readonly side: Side;
  readonly pair: UriPair;
}

/**
 * Pairs `uri` with its counterpart, or returns `undefined` when it is not an approval file.
 * Works on the URI path, so it keeps the scheme and authority of remote and virtual workspaces.
 */
export function classifyUri(uri: vscode.Uri): UriClassification | undefined {
  const result = classify(uri.path);
  if (!result) {
    return undefined;
  }
  const { pair } = result;
  return {
    side: result.side,
    pair: {
      received: uri.with({ path: pair.received }),
      approved: uri.with({ path: pair.approved }),
      label: `${pair.base}${pair.ext}`,
      isImage: isImagePath(pair.received),
    },
  };
}

/** The file name at the end of a URI. */
export function fileName(uri: vscode.Uri): string {
  return uri.path.slice(uri.path.lastIndexOf('/') + 1);
}

export async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

export function sameUri(a: vscode.Uri, b: vscode.Uri): boolean {
  return a.toString() === b.toString();
}
