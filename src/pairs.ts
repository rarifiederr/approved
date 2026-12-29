import * as vscode from 'vscode';
import { settingsFor } from './config';
import { isImagePath } from './imageCompare/imageTypes';
import { classify, DEFAULT_TOKENS, type Side, type Tokens } from './naming';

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
 * Pairs `uri` with its counterpart by file name alone, or returns `undefined` when it is not an
 * approval file. Works on the URI path, so it keeps the scheme and authority of remote and virtual
 * workspaces. Most code should call {@link resolvePair}, which also honors the settings and the
 * pairs Approval Tests logged.
 */
export function classifyUri(
  uri: vscode.Uri,
  tokens: Tokens = DEFAULT_TOKENS,
  imageExtensions?: readonly string[],
): UriClassification | undefined {
  const result = classify(uri.path, { tokens });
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
      isImage: isImagePath(pair.received, imageExtensions),
    },
  };
}

/** Somewhere that knows exact pairs, such as Approval Tests' `.failed_comparison.log`. */
export interface PairSource {
  /** The pair `uri` belongs to, on either side, or `undefined` if this source does not know it. */
  pairOf(uri: vscode.Uri): UriClassification | undefined;
}

const sources: PairSource[] = [];

/** Lets {@link resolvePair} ask `source` before falling back to file names. */
export function registerPairSource(source: PairSource): vscode.Disposable {
  sources.push(source);
  return new vscode.Disposable(() => {
    const index = sources.indexOf(source);
    if (index !== -1) {
      sources.splice(index, 1);
    }
  });
}

/**
 * The pair `uri` belongs to: an exact pair from a registered source if one knows it, otherwise the
 * file-name match with the `approved.fileTokens` and `approved.imageExtensions` settings.
 */
export function resolvePair(uri: vscode.Uri): UriClassification | undefined {
  for (const source of sources) {
    const known = source.pairOf(uri);
    if (known) {
      return known;
    }
  }
  const settings = settingsFor(uri);
  return classifyUri(uri, settings.fileTokens, settings.imageExtensions);
}

/** Builds a pair from two known paths, such as a line of the failed comparison log. */
export function pairOf(received: vscode.Uri, approved: vscode.Uri): UriPair {
  const settings = settingsFor(received);
  const byName = classify(received.path, { tokens: settings.fileTokens });
  return {
    received,
    approved,
    label:
      byName?.side === 'received' ? `${byName.pair.base}${byName.pair.ext}` : fileName(received),
    isImage: isImagePath(received.path, settings.imageExtensions),
  };
}

/** The file name at the end of a URI. */
export function fileName(uri: vscode.Uri): string {
  return uri.path.slice(uri.path.lastIndexOf('/') + 1);
}

/** The folder a URI is in, as a URI. */
export function parentOf(uri: vscode.Uri): vscode.Uri {
  return uri.with({ path: uri.path.slice(0, uri.path.lastIndexOf('/')) || '/' });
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

/** Whether `uri` is `folder` or inside it. */
export function isInside(uri: vscode.Uri, folder: vscode.Uri): boolean {
  // toString() spells drive letters the same way however the paths were written.
  const target = uri.toString();
  const base = folder.toString().replace(/\/$/, '');
  return target === base || target.startsWith(`${base}/`);
}

/**
 * Spells `uri` the way the workspace folder does when it is inside it, so paths from logs and from
 * VS Code compare equal as strings on Windows, where drive letters can differ in case.
 */
export function inFolderCase(uri: vscode.Uri): vscode.Uri {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (!folder) {
    return uri;
  }
  const base = folder.uri.path.replace(/\/$/, '');
  return uri.path.slice(0, base.length).toLowerCase() === base.toLowerCase()
    ? uri.with({ path: base + uri.path.slice(base.length) })
    : uri;
}
