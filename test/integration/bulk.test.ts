import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { DecisionResult } from '../../src/commands/decide';
import {
  activeApi,
  closeAllEditors,
  createFiles,
  exists,
  readText,
  removeScratch,
  resetScratch,
  resetSettings,
  sample,
  scratch,
  setSetting,
  trashWorks,
  waitFor,
} from './helpers';

async function bytes(relativePath: string): Promise<Uint8Array> {
  return vscode.workspace.fs.readFile(sample(relativePath));
}

describe('Approve All and Reject All', () => {
  beforeEach(async () => {
    await resetScratch();
    await setSetting('confirmBulk', false);
  });
  afterEach(async () => {
    await resetSettings();
    await closeAllEditors();
    await removeScratch();
  });

  it('approves a folder of mixed text and image files in one go', async () => {
    const api = await activeApi();
    const approvedPng = await bytes('screenshots/LoginPage.renders.approved.png');
    const receivedPng = await bytes('screenshots/LoginPage.renders.received.png');
    await createFiles({
      'mixed/Text.case.approved.txt': 'old',
      'mixed/Text.case.received.txt': 'new',
      'mixed/Shot.case.approved.png': approvedPng,
      'mixed/Shot.case.received.png': receivedPng,
      'mixed/Brand.new.received.json': '{}',
      'other/Elsewhere.case.received.txt': 'leave me',
    });
    await waitFor('the files', () => api.pending.itemFor(scratch('mixed/Brand.new.received.json')));

    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approveAll',
      scratch('mixed'),
    );
    assert.equal(result.done.length, 3);
    assert.deepEqual(result.failed, []);
    assert.equal(await readText(scratch('mixed/Text.case.approved.txt')), 'new');
    assert.deepEqual(
      new Uint8Array(await vscode.workspace.fs.readFile(scratch('mixed/Shot.case.approved.png'))),
      new Uint8Array(receivedPng),
    );
    assert.equal(await readText(scratch('mixed/Brand.new.approved.json')), '{}');
    for (const name of [
      'Text.case.received.txt',
      'Shot.case.received.png',
      'Brand.new.received.json',
    ]) {
      assert.equal(await exists(scratch(`mixed/${name}`)), false, name);
    }
    assert.equal(await exists(scratch('other/Elsewhere.case.received.txt')), true);
  });

  it('rejects every file in a folder and keeps the approved files', async function () {
    if (!(await trashWorks())) {
      // Reject then asks in a modal dialog whether to delete permanently, which tests cannot answer.
      this.skip();
    }
    const api = await activeApi();
    await createFiles({
      'rejects/A.case.approved.txt': 'keep',
      'rejects/A.case.received.txt': 'drop',
      'rejects/B.case.received.txt': 'drop',
    });
    await waitFor('the files', () => api.pending.itemFor(scratch('rejects/B.case.received.txt')));
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.rejectAll',
      scratch('rejects'),
    );
    assert.equal(result.done.length, 2);
    assert.equal(await readText(scratch('rejects/A.case.approved.txt')), 'keep');
    assert.equal(await exists(scratch('rejects/A.case.received.txt')), false);
    assert.equal(await exists(scratch('rejects/B.case.received.txt')), false);
  });

  it('says so when a folder has nothing to approve', async () => {
    await createFiles({ 'empty/Only.case.approved.txt': 'x' });
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approveAll',
      scratch('empty'),
    );
    assert.deepEqual(result.done, []);
  });
});
