import * as vscode from 'vscode';
import { classify, counterpartOf } from './naming';

/** What the extension exports to other extensions and to its own integration tests. */
export interface ApprovedApi {
  readonly classify: typeof classify;
  readonly counterpartOf: typeof counterpartOf;
}

export function activate(context: vscode.ExtensionContext): ApprovedApi {
  const output = vscode.window.createOutputChannel('Approved', { log: true });
  context.subscriptions.push(output);
  const { version } = context.extension.packageJSON as { version: string };
  output.info(`Approved ${version} activated.`);

  return { classify, counterpartOf };
}

export function deactivate(): void {
  // Nothing to clean up: everything is disposed through context.subscriptions.
}
