import * as vscode from 'vscode';
import { decideAll } from './commands/bulk';
import { compare } from './commands/compare';
import { decide, decideTargets } from './commands/decide';
import { uriOf } from './commands/targets';
import {
  activeApprovalDiff,
  ApprovalDiffContext,
  approvalPairOfTab,
  MISSING_APPROVED_SCHEME,
  MissingApprovedProvider,
} from './compareTabs';
import { setSettingsLog, settingsFor, watchSettings } from './config';
import { GitignoreHint } from './gitignoreHint';
import { ImageCompareManager } from './imageCompare/panel';
import { classify, counterpartOf } from './naming';
import { registerPairSource, resolvePair } from './pairs';
import { PendingIndex } from './pendingIndex';
import { ReviewController } from './review/session';
import { ApprovalsView } from './views/approvalsView';
import { NewReceivedNotifier } from './views/newReceivedNotifier';
import { ReceivedStatusBar } from './views/statusBar';

/** What the extension exports to other extensions and to its own integration tests. */
export interface ApprovedApi {
  readonly classify: typeof classify;
  readonly counterpartOf: typeof counterpartOf;
  /** The pair a file belongs to, with the settings and the failed comparison log applied. */
  readonly resolvePair: typeof resolvePair;
  /** The settings that apply to a file or folder. */
  readonly settingsFor: typeof settingsFor;
  /** The open image compare views. */
  readonly images: ImageCompareManager;
  /** The received files in the workspace. */
  readonly pending: PendingIndex;
  /** The Approvals view. */
  readonly view: ApprovalsView;
  /** Review mode. */
  readonly review: ReviewController;
  /** The status bar item. */
  readonly statusBar: ReceivedStatusBar;
  /** The new received file notification. */
  readonly notifier: NewReceivedNotifier;
  /** The offer to add Approval Tests' temp folder to .gitignore. */
  readonly gitignoreHint: GitignoreHint;
  /** Whether a tab is a diff opened by Compare with Approved. */
  readonly approvalPairOfTab: typeof approvalPairOfTab;
  /** Whether the active editor is a diff opened by Compare with Approved. */
  isApprovalDiffActive(): boolean;
}

export function activate(context: vscode.ExtensionContext): ApprovedApi {
  const output = vscode.window.createOutputChannel('Approved', { log: true });
  context.subscriptions.push(output, watchSettings());
  setSettingsLog(output);
  const { version } = context.extension.packageJSON as { version: string };

  const images: ImageCompareManager = new ImageCompareManager(
    context.extensionUri,
    context.workspaceState,
    {
      approve: (pair) => decide('approve', [pair], images, { confirm: 'single' }),
      reject: (pair) => decide('reject', [pair], images, { confirm: 'single' }),
    },
    output,
  );
  const pending = new PendingIndex();
  const view = new ApprovalsView(pending);
  const review = new ReviewController(pending, images, {
    onDidMove: (pair) => void view.reveal(pair),
  });
  const statusBar = new ReceivedStatusBar(pending, review);
  const notifier = new NewReceivedNotifier(pending, review, images);
  const gitignoreHint = new GitignoreHint(context.workspaceState);

  const command = (
    id: string,
    run: (arg?: unknown, args?: unknown) => unknown,
  ): vscode.Disposable => vscode.commands.registerCommand(id, run);

  context.subscriptions.push(
    images,
    pending,
    registerPairSource(pending),
    view,
    review,
    statusBar,
    notifier,
    pending.onDidReadLog((uri) => void gitignoreHint.check(uri)),
    pending.onDidFindForeignLog((uri) => {
      const where = vscode.workspace.asRelativePath(uri, true);
      output.warn(`${where} lists paths outside this window; pairing by file name instead.`);
      void vscode.window.showInformationMessage(
        `The Approval Tests log ${where} lists paths outside this window, as happens when the tests run on another machine or in a container. Approved is pairing files by name instead.`,
      );
    }),
    new ApprovalDiffContext(),
    vscode.workspace.registerTextDocumentContentProvider(
      MISSING_APPROVED_SCHEME,
      new MissingApprovedProvider(),
    ),
    command('approved.compare', (arg, args) => compare(images, arg, args)),
    command('approved.compareWithReceived', (arg, args) => compare(images, arg, args)),
    command('approved.approve', (arg, args) => decideTargets('approve', images, arg, args)),
    command('approved.reject', (arg, args) => decideTargets('reject', images, arg, args)),
    command('approved.approveAll', (arg) => decideAll('approve', pending, images, arg)),
    command('approved.rejectAll', (arg) => decideAll('reject', pending, images, arg)),
    command('approved.review', (arg) => {
      // From a file in the Approvals view, start there; from a folder, review only that folder.
      const uri = uriOf(arg);
      const item = uri ? pending.itemFor(uri) : undefined;
      return review.start(item ? { from: item.pair } : uri ? { scope: uri } : {});
    }),
    command('approved.skip', () => review.skip()),
    command('approved.next', () => review.next()),
    command('approved.previous', () => review.previous()),
    command('approved.stopReview', () => {
      review.stop();
    }),
    command('approved.refresh', () => pending.rescan({ quiet: true, reset: true })),
  );

  void vscode.commands.executeCommand('setContext', 'approved.active', true);
  output.info(`Approved ${version} activated.`);
  return {
    classify,
    counterpartOf,
    resolvePair,
    settingsFor,
    images,
    pending,
    view,
    review,
    statusBar,
    notifier,
    gitignoreHint,
    approvalPairOfTab,
    isApprovalDiffActive: () => activeApprovalDiff() !== undefined,
  };
}

export function deactivate(): void {
  // Nothing to clean up: everything is disposed through context.subscriptions.
}
