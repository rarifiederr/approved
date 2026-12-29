import * as vscode from 'vscode';
import { resolvePair, sameUri, type UriPair } from './pairs';

/** Scheme of the empty, read-only document shown on the left when there is no approved file yet. */
export const MISSING_APPROVED_SCHEME = 'approved-missing';

/** Context key that is `true` while the active editor is a diff opened by Compare with Approved. */
export const APPROVAL_DIFF_CONTEXT_KEY = 'approved.activeEditorIsApprovalDiff';

/**
 * The approval pair shown by a text diff tab, or `undefined` when the tab is anything else.
 *
 * A diff is an approval diff when its right side is a received file and its left side is that
 * file's approved file, or the empty stand-in for a missing one. A git diff of a received file has a
 * `git:` URI on the left, so it does not count.
 */
export function approvalPairOfTab(tab: vscode.Tab | undefined): UriPair | undefined {
  if (!(tab?.input instanceof vscode.TabInputTextDiff)) {
    return undefined;
  }
  const { original, modified } = tab.input;
  const result = resolvePair(modified);
  if (result?.side !== 'received') {
    return undefined;
  }
  const missing = result.pair.approved.with({ scheme: MISSING_APPROVED_SCHEME });
  return sameUri(original, result.pair.approved) || sameUri(original, missing)
    ? result.pair
    : undefined;
}

/** The approval pair of the active text diff, if it is one. */
export function activeApprovalDiff(): UriPair | undefined {
  return approvalPairOfTab(vscode.window.tabGroups.activeTabGroup.activeTab);
}

/** Closes every text diff tab that shows this pair. */
export async function closeDiffTabs(pair: UriPair): Promise<void> {
  const tabs = vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter((tab) => {
      const shown = approvalPairOfTab(tab);
      return shown !== undefined && sameUri(shown.received, pair.received);
    });
  if (tabs.length > 0) {
    await vscode.window.tabGroups.close(tabs);
  }
}

/** Serves the empty left side of a diff for a test that has no approved file yet. */
export class MissingApprovedProvider implements vscode.TextDocumentContentProvider {
  provideTextDocumentContent(): string {
    return '';
  }
}

/** Keeps {@link APPROVAL_DIFF_CONTEXT_KEY} in step with the active editor. */
export class ApprovalDiffContext implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private value: boolean | undefined;

  constructor() {
    const update = (): void => {
      this.update();
    };
    this.disposables.push(
      vscode.window.tabGroups.onDidChangeTabs(update),
      vscode.window.tabGroups.onDidChangeTabGroups(update),
      vscode.window.onDidChangeActiveTextEditor(update),
    );
    this.update();
  }

  private update(): void {
    const value = activeApprovalDiff() !== undefined;
    if (value !== this.value) {
      this.value = value;
      void vscode.commands.executeCommand('setContext', APPROVAL_DIFF_CONTEXT_KEY, value);
    }
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
  }
}
