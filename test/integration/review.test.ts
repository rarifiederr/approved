import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { ReviewSummary } from '../../src/review/session';
import {
  activeApi,
  closeAllEditors,
  createFiles,
  exists,
  nameOf,
  readText,
  removeScratch,
  resetScratch,
  scratch,
  trashWorks,
  waitFor,
  waitForDiffTab,
} from './helpers';

/** Waits for the diff of `name` to be the active editor. */
async function waitForDiffOf(name: string): Promise<void> {
  let shown = 'no diff';
  await waitFor(
    () => `the diff of ${name} (showing ${shown})`,
    async () => {
      const input = await waitForDiffTab();
      shown = nameOf(input.modified);
      return shown === name;
    },
  );
}

describe('Review mode', () => {
  let canTrash = true;

  before(async () => {
    canTrash = await trashWorks();
  });
  beforeEach(async () => {
    await resetScratch();
    await createFiles({
      'review/A.step.approved.txt': 'a old',
      'review/A.step.received.txt': 'a new',
      'review/B.step.approved.txt': 'b old',
      'review/B.step.received.txt': 'b new',
      'review/C.step.approved.txt': 'c old',
      'review/C.step.received.txt': 'c new',
    });
    const api = await activeApi();
    await waitFor('the review files', () =>
      api.pending.itemFor(scratch('review/C.step.received.txt')),
    );
  });
  afterEach(async () => {
    const api = await activeApi();
    api.review.stop();
    await closeAllEditors();
    await removeScratch();
  });

  it('walks three pairs with approve, skip and reject', async () => {
    const api = await activeApi();
    const ended = new Promise<ReviewSummary>((resolve) => {
      const listener = api.review.onDidEnd((summary) => {
        listener.dispose();
        resolve(summary);
      });
    });

    await vscode.commands.executeCommand('approved.review', scratch('review'));
    await waitForDiffOf('A.step.received.txt');
    assert.equal(api.statusBar.text, '$(beaker) Reviewing 1 of 3');

    await vscode.commands.executeCommand('approved.approve');
    await waitForDiffOf('B.step.received.txt');
    assert.equal(api.statusBar.text, '$(beaker) Reviewing 2 of 3');

    await vscode.commands.executeCommand('approved.skip');
    await waitForDiffOf('C.step.received.txt');
    assert.equal(api.statusBar.text, '$(beaker) Reviewing 3 of 3');

    // Without a trash, Reject would ask in a modal dialog, so approve the last one instead.
    await vscode.commands.executeCommand(canTrash ? 'approved.reject' : 'approved.approve');
    const summary = await ended;

    assert.deepEqual(summary, {
      approved: canTrash ? 1 : 2,
      rejected: canTrash ? 1 : 0,
      skipped: 1,
      finished: true,
    });
    assert.equal(api.review.reviewing, false);
    assert.equal(await readText(scratch('review/A.step.approved.txt')), 'a new');
    assert.equal(await exists(scratch('review/A.step.received.txt')), false);
    assert.equal(await readText(scratch('review/B.step.received.txt')), 'b new');
    assert.equal(await readText(scratch('review/B.step.approved.txt')), 'b old');
    assert.equal(await exists(scratch('review/C.step.received.txt')), false);
    assert.equal(
      await readText(scratch('review/C.step.approved.txt')),
      canTrash ? 'c old' : 'c new',
    );
  });

  it('moves freely with Next and Previous', async () => {
    const api = await activeApi();
    await vscode.commands.executeCommand('approved.review', scratch('review'));
    await waitForDiffOf('A.step.received.txt');
    await vscode.commands.executeCommand('approved.next');
    await waitForDiffOf('B.step.received.txt');
    await vscode.commands.executeCommand('approved.previous');
    await waitForDiffOf('A.step.received.txt');
    assert.equal(api.review.state?.position, 1);

    api.review.stop();
    assert.equal(api.review.reviewing, false);
    assert.equal(await readText(scratch('review/A.step.received.txt')), 'a new');
  });

  it('starts at the file picked in the Approvals view', async () => {
    const api = await activeApi();
    const node = await waitFor('the node', () =>
      api.view.nodeFor(scratch('review/B.step.received.txt')),
    );
    await vscode.commands.executeCommand('approved.review', node);
    await waitForDiffOf('B.step.received.txt');
  });
});
