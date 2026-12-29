import * as vscode from 'vscode';
import { MISSING_APPROVED_SCHEME } from '../compareTabs';
import type { ImageCompareManager } from '../imageCompare/panel';
import { classifyUri, exists, fileName, type UriPair } from '../pairs';
import { targetUris } from './targets';

/** Compare with Approved, and Compare with Received on an approved file. */
export async function compare(
  images: ImageCompareManager,
  arg?: unknown,
  args?: unknown,
): Promise<void> {
  const [uri] = targetUris(arg, args, () => images.activePair());
  if (!uri) {
    void vscode.window.showInformationMessage(
      'Open or select a received or approved file to compare it.',
    );
    return;
  }
  const result = classifyUri(uri);
  if (!result) {
    void vscode.window.showInformationMessage(
      `${fileName(uri)} is not a received or approved file.`,
    );
    return;
  }
  const { pair } = result;
  if (!(await exists(pair.received))) {
    void vscode.window.showInformationMessage(
      `${fileName(pair.approved)} has no received file to compare with.`,
    );
    return;
  }
  await openCompare(pair, images);
}

/** Opens the text diff or the image compare view for a pair whose received file exists. */
export async function openCompare(pair: UriPair, images: ImageCompareManager): Promise<void> {
  if (pair.isImage) {
    images.show(pair);
    return;
  }
  const hasApproved = await exists(pair.approved);
  // Approved on the left and received on the right, as the Approval Tests reporters lay them out.
  const left = hasApproved
    ? pair.approved
    : pair.approved.with({ scheme: MISSING_APPROVED_SCHEME });
  const title = hasApproved
    ? `${pair.label} (approved ↔ received)`
    : `${pair.label} (No approved file yet ↔ received)`;
  await vscode.commands.executeCommand('vscode.diff', left, pair.received, title);
}
