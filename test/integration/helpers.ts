import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { ApprovedApi } from '../../src/extension';

export const EXTENSION_ID = 'rarifiederr.approved';

export async function activeApi(): Promise<ApprovedApi> {
  const extension = vscode.extensions.getExtension<ApprovedApi>(EXTENSION_ID);
  assert.ok(extension, `${EXTENSION_ID} is not installed in the test instance`);
  return extension.activate();
}

export function workspaceRoot(): vscode.Uri {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'the tests need the sample workspace open');
  return folder.uri;
}

/** A file of the sample workspace, by its path relative to the workspace folder. */
export function sample(relativePath: string): vscode.Uri {
  return vscode.Uri.joinPath(workspaceRoot(), ...relativePath.split('/'));
}

/** Throwaway folder for tests that approve or reject files. Git ignores it. */
export function scratch(name = ''): vscode.Uri {
  const root = vscode.Uri.joinPath(workspaceRoot(), '.scratch');
  return name ? vscode.Uri.joinPath(root, name) : root;
}

export async function resetScratch(): Promise<void> {
  await removeScratch();
  await vscode.workspace.fs.createDirectory(scratch());
}

export async function removeScratch(): Promise<void> {
  try {
    await vscode.workspace.fs.delete(scratch(), { recursive: true, useTrash: false });
  } catch {
    // It was not there.
  }
}

export async function writeFile(uri: vscode.Uri, content: string | Uint8Array): Promise<void> {
  await vscode.workspace.fs.writeFile(
    uri,
    typeof content === 'string' ? new TextEncoder().encode(content) : content,
  );
}

export async function readText(uri: vscode.Uri): Promise<string> {
  return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
}

export async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

/** Polls `check` until it returns something truthy, or fails after `timeoutMs`. */
export async function waitFor<T>(
  description: string,
  check: () => T | Promise<T>,
  timeoutMs = 10000,
): Promise<NonNullable<T>> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) {
      return value;
    }
    if (Date.now() > end) {
      assert.fail(`Timed out waiting for ${description}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export function activeTab(): vscode.Tab | undefined {
  return vscode.window.tabGroups.activeTabGroup.activeTab;
}

/** Waits for the active tab to be a text diff and returns its input. */
export function waitForDiffTab(): Promise<vscode.TabInputTextDiff> {
  return waitFor('a diff editor', () => {
    const input = activeTab()?.input;
    return input instanceof vscode.TabInputTextDiff ? input : undefined;
  });
}

export async function closeAllEditors(): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}

export function allTabs(): vscode.Tab[] {
  return vscode.window.tabGroups.all.flatMap((group) => group.tabs);
}
