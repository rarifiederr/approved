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
  scratch,
  setSetting,
  waitFor,
} from './helpers';

const LOG = '.approval_tests_temp/.failed_comparison.log';

describe('Failed comparison log', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await resetSettings();
    await closeAllEditors();
    await removeScratch();
  });

  it('pairs files the way the log says, where the file names alone would not', async () => {
    const api = await activeApi();
    await createFiles({
      'Price.total.en-US.approved.txt': 'old',
      'Price.total.received.txt': 'new',
      [LOG]: [
        'Price.total.received.txt -> Price.total.en-US.approved.txt',
        'Gone.test.received.txt -> Gone.test.approved.txt',
        '',
      ].join('\n'),
    });
    const received = scratch('Price.total.received.txt');
    const item = await waitFor('the logged pair', () => {
      const found = api.pending.itemFor(received);
      return found?.fromLog ? found : undefined;
    });
    assert.ok(item.pair.approved.path.endsWith('/Price.total.en-US.approved.txt'));
    assert.equal(item.hasApproved, true);
    assert.ok(
      api.resolvePair(received)?.pair.approved.path.endsWith('/Price.total.en-US.approved.txt'),
    );
    assert.equal(api.pending.itemFor(scratch('Gone.test.received.txt')), undefined, 'stale entry');

    await setSetting('confirmBulk', false);
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approveAll',
      scratch(),
    );
    assert.equal(result.done.length, 1);
    assert.equal(await readText(scratch('Price.total.en-US.approved.txt')), 'new');
    assert.equal(await exists(scratch('Price.total.approved.txt')), false);
    assert.equal(await exists(received), false);
  });

  it('offers to add the temp folder to .gitignore only in a git project that lacks it', async () => {
    const api = await activeApi();
    const root = scratch('project');
    await createFiles({ 'project/README.md': 'x' });
    assert.equal(await api.gitignoreHint.gitignoreToChange(root), undefined, 'not in git');

    await vscode.workspace.fs.createDirectory(scratch('project/.git'));
    assert.equal(
      (await api.gitignoreHint.gitignoreToChange(root))?.toString(),
      scratch('project/.gitignore').toString(),
    );

    await createFiles({ 'project/.gitignore': 'node_modules/\n.approval_tests_temp/\n' });
    assert.equal(await api.gitignoreHint.gitignoreToChange(root), undefined, 'already ignored');
  });
});
