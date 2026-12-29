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
  description: string | (() => string),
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
      assert.fail(
        `Timed out waiting for ${typeof description === 'string' ? description : description()}`,
      );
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

/** Sets an `approved.*` setting in the sample workspace's settings, for one test. */
export async function setSetting(name: string, value: unknown): Promise<void> {
  await vscode.workspace
    .getConfiguration('approved')
    .update(name, value, vscode.ConfigurationTarget.Workspace);
  await waitFor(
    `approved.${name} to change`,
    () =>
      JSON.stringify(vscode.workspace.getConfiguration('approved').get(name)) ===
      JSON.stringify(value),
  );
}

/** Puts every `approved.*` setting the tests change back to its default. */
export async function resetSettings(): Promise<void> {
  const config = vscode.workspace.getConfiguration('approved');
  for (const name of [
    'exclude',
    'approveAction',
    'confirmBulk',
    'confirmSingle',
    'fileTokens',
    'imageExtensions',
    'onNewReceived',
  ]) {
    if (config.inspect(name)?.workspaceValue !== undefined) {
      await config.update(name, undefined, vscode.ConfigurationTarget.Workspace);
    }
  }
}

/** Creates files through a workspace edit, which the extension hears about at once. */
export async function createFiles(files: Record<string, string | Uint8Array>): Promise<void> {
  const edit = new vscode.WorkspaceEdit();
  for (const [path, content] of Object.entries(files)) {
    edit.createFile(scratch(path), {
      overwrite: true,
      contents: typeof content === 'string' ? new TextEncoder().encode(content) : content,
    });
  }
  assert.ok(await vscode.workspace.applyEdit(edit), 'could not create the test files');
}

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The name at the end of a URI's path. */
export function nameOf(uri: vscode.Uri): string {
  return uri.path.slice(uri.path.lastIndexOf('/') + 1);
}

/** Some systems have no trash, such as a dev container's mounted folder. */
export async function trashWorks(): Promise<boolean> {
  await resetScratch();
  const probe = scratch('trash-probe.txt');
  await writeFile(probe, 'probe');
  try {
    await vscode.workspace.fs.delete(probe, { useTrash: true });
    return true;
  } catch {
    return false;
  }
}
