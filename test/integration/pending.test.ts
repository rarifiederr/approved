import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import { activeApi, sample, waitFor, writeFile } from './helpers';

describe('Pending received files', () => {
  it('knows which received files are in the workspace and notices new ones', async () => {
    const api = await activeApi();
    await api.pending.ready;
    const has = (name: string): boolean =>
      api.pending.files.some((uri) => uri.path.endsWith(`/${name}`));
    assert.ok(has('Calculator.adds.received.txt'));

    // An existing folder: watchers on some systems miss files in a folder made a moment ago.
    const added = sample('new-test/Watched.file.received.txt');
    try {
      await writeFile(added, 'x');
      await waitFor('the new received file', () => has('Watched.file.received.txt'), 20000);
    } finally {
      await vscode.workspace.fs.delete(added, { useTrash: false });
    }
    await waitFor(
      'the deleted received file to go',
      () => !has('Watched.file.received.txt'),
      20000,
    );
  });
});
