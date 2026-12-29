import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import {
  activeApi,
  closeAllEditors,
  createFiles,
  exists,
  readText,
  removeScratch,
  resetScratch,
  resetSettings,
  scratch,
  setSetting,
  waitFor,
} from './helpers';

describe('Settings', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await resetSettings();
    await closeAllEditors();
    await removeScratch();
  });

  it('approveAction "copy" keeps the received file', async () => {
    await setSetting('approveAction', 'copy');
    await createFiles({ 'Copy.me.approved.txt': 'old', 'Copy.me.received.txt': 'new' });
    await vscode.commands.executeCommand('approved.approve', scratch('Copy.me.received.txt'));
    assert.equal(await readText(scratch('Copy.me.approved.txt')), 'new');
    assert.equal(await readText(scratch('Copy.me.received.txt')), 'new');
  });

  it('exclude leaves matching folders out of the list', async () => {
    const api = await activeApi();
    await setSetting('exclude', ['**/.scratch/skip/**']);
    await createFiles({ 'skip/A.test.received.txt': 'a', 'keep/B.test.received.txt': 'b' });
    await waitFor('the kept file', () => api.pending.itemFor(scratch('keep/B.test.received.txt')));
    await api.pending.settled();
    assert.equal(api.pending.itemFor(scratch('skip/A.test.received.txt')), undefined);
  });

  it('fileTokens pairs files named with other words', async () => {
    const api = await activeApi();
    await setSetting('fileTokens', { received: 'actual', approved: 'expected' });
    await createFiles({ 'Custom.case.expected.txt': 'old', 'Custom.case.actual.txt': 'new' });
    const received = scratch('Custom.case.actual.txt');
    await waitFor('the custom-named file', () => api.pending.itemFor(received));
    const pair = api.resolvePair(received)?.pair;
    assert.ok(pair?.approved.path.endsWith('/Custom.case.expected.txt'));

    await vscode.commands.executeCommand('approved.approve', received);
    assert.equal(await readText(scratch('Custom.case.expected.txt')), 'new');
    assert.equal(await exists(received), false);
  });

  it('imageExtensions decides which files open as images', async () => {
    const api = await activeApi();
    const png = scratch('Pic.shot.received.png');
    assert.equal(api.resolvePair(png)?.pair.isImage, true);
    await setSetting('imageExtensions', ['jpg']);
    await waitFor('the new setting', () => api.resolvePair(png)?.pair.isImage === false);
  });
});
