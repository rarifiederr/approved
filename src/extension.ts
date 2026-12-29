import * as vscode from 'vscode';
import { compare } from './commands/compare';
import { decide, decideTargets } from './commands/decide';
import {
  activeApprovalDiff,
  ApprovalDiffContext,
  approvalPairOfTab,
  MISSING_APPROVED_SCHEME,
  MissingApprovedProvider,
} from './compareTabs';
import { ImageCompareManager } from './imageCompare/panel';
import { classify, counterpartOf } from './naming';
import { PendingIndex } from './pendingIndex';

/** What the extension exports to other extensions and to its own integration tests. */
export interface ApprovedApi {
  readonly classify: typeof classify;
  readonly counterpartOf: typeof counterpartOf;
  /** The open image compare views. */
  readonly images: ImageCompareManager;
  /** The received files in the workspace. */
  readonly pending: PendingIndex;
  /** Whether a tab is a diff opened by Compare with Approved. */
  readonly approvalPairOfTab: typeof approvalPairOfTab;
  /** Whether the active editor is a diff opened by Compare with Approved. */
  isApprovalDiffActive(): boolean;
}

export function activate(context: vscode.ExtensionContext): ApprovedApi {
  const output = vscode.window.createOutputChannel('Approved', { log: true });
  context.subscriptions.push(output);
  const { version } = context.extension.packageJSON as { version: string };

  const images: ImageCompareManager = new ImageCompareManager(
    context.extensionUri,
    context.workspaceState,
    {
      approve: (pair) => decide('approve', [pair], images),
      reject: (pair) => decide('reject', [pair], images),
    },
    output,
  );
  const pending = new PendingIndex();

  context.subscriptions.push(
    images,
    pending,
    new ApprovalDiffContext(),
    vscode.workspace.registerTextDocumentContentProvider(
      MISSING_APPROVED_SCHEME,
      new MissingApprovedProvider(),
    ),
    vscode.commands.registerCommand('approved.compare', (arg?: unknown, args?: unknown) =>
      compare(images, arg, args),
    ),
    vscode.commands.registerCommand(
      'approved.compareWithReceived',
      (arg?: unknown, args?: unknown) => compare(images, arg, args),
    ),
    vscode.commands.registerCommand('approved.approve', (arg?: unknown, args?: unknown) =>
      decideTargets('approve', images, arg, args),
    ),
    vscode.commands.registerCommand('approved.reject', (arg?: unknown, args?: unknown) =>
      decideTargets('reject', images, arg, args),
    ),
  );

  output.info(`Approved ${version} activated.`);
  return {
    classify,
    counterpartOf,
    images,
    pending,
    approvalPairOfTab,
    isApprovalDiffActive: () => activeApprovalDiff() !== undefined,
  };
}

export function deactivate(): void {
  // Nothing to clean up: everything is disposed through context.subscriptions.
}
