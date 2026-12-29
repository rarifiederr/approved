import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { activeApi, removeScratch, resetScratch, scratch, waitFor, writeFile } from './helpers';

describe('Pending received files', () => {
  beforeEach(resetScratch);
  afterEach(removeScratch);

  const has = (files: readonly vscode.Uri[], name: string): boolean =>
    files.some((uri) => uri.path.endsWith(`/${name}`));

  it('finds the received files in the workspace', async () => {
    const api = await activeApi();
    await api.pending.ready;
    assert.ok(has(api.pending.files, 'Calculator.adds.received.txt'));
    assert.ok(has(api.pending.files, 'LoginPage.renders.received.png'));
    assert.equal(has(api.pending.files, 'Calculator.adds.approved.txt'), false);
  });

  it('drops a received file as soon as it is approved', async () => {
    const api = await activeApi();
    await api.pending.ready;
    const received = scratch('Tracked.file.received.txt');
    const edit = new vscode.WorkspaceEdit();
    edit.createFile(received, { contents: new TextEncoder().encode('x') });
    await vscode.workspace.applyEdit(edit);
    await waitFor('the new received file', () =>
      has(api.pending.files, 'Tracked.file.received.txt'),
    );

    await vscode.commands.executeCommand('approved.approve', received);
    await waitFor(
      'the approved file to leave the list',
      () => !has(api.pending.files, 'Tracked.file.received.txt'),
    );
    await writeFile(scratch('unused.txt'), '');
  });
});
