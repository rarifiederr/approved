import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { DecisionResult } from '../../src/commands/decide';
import {
  activeApi,
  allTabs,
  closeAllEditors,
  exists,
  readText,
  removeScratch,
  resetScratch,
  sample,
  scratch,
  waitFor,
  waitForDiffTab,
  writeFile,
} from './helpers';

function names(result: DecisionResult | undefined): {
  done: string[];
  skipped: string[];
  failed: string[];
} {
  assert.ok(result);
  const name = (list: DecisionResult['done']): string[] =>
    list.map((p) => p.received.path.slice(p.received.path.lastIndexOf('/') + 1));
  return { done: name(result.done), skipped: name(result.skipped), failed: name(result.failed) };
}

describe('Approve', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await closeAllEditors();
    await removeScratch();
  });

  it('moves the received file over the approved file', async () => {
    await writeFile(scratch('Foo.bar.approved.txt'), 'old\n');
    await writeFile(scratch('Foo.bar.received.txt'), 'new\n');
    const received = scratch('Foo.bar.received.txt');
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approve',
      received,
      [received],
    );
    assert.deepEqual(names(result), { done: ['Foo.bar.received.txt'], skipped: [], failed: [] });
    assert.equal(await readText(scratch('Foo.bar.approved.txt')), 'new\n');
    assert.equal(await exists(received), false);
  });

  it('creates the approved file for a brand new test', async () => {
    await writeFile(scratch('New.test.received.json'), '{"a":1}\n');
    await vscode.commands.executeCommand('approved.approve', scratch('New.test.received.json'));
    assert.equal(await readText(scratch('New.test.approved.json')), '{"a":1}\n');
    assert.equal(await exists(scratch('New.test.received.json')), false);
  });

  it('approves every file selected in the Explorer', async () => {
    const files = ['One.a', 'Two.b', 'Three.c'];
    for (const base of files) {
      await writeFile(scratch(`${base}.approved.txt`), 'old');
      await writeFile(scratch(`${base}.received.txt`), `new ${base}`);
    }
    const selection = files.map((base) => scratch(`${base}.received.txt`));
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approve',
      selection[0],
      selection,
    );
    assert.equal(names(result).done.length, 3);
    for (const base of files) {
      assert.equal(await readText(scratch(`${base}.approved.txt`)), `new ${base}`);
      assert.equal(await exists(scratch(`${base}.received.txt`)), false);
    }
  });

  it('approves the pair from an approved file too, and counts a pair once', async () => {
    await writeFile(scratch('Both.sides.approved.txt'), 'old');
    await writeFile(scratch('Both.sides.received.txt'), 'new');
    const selection = [scratch('Both.sides.approved.txt'), scratch('Both.sides.received.txt')];
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approve',
      selection[0],
      selection,
    );
    assert.deepEqual(names(result).done, ['Both.sides.received.txt']);
    assert.equal(await readText(scratch('Both.sides.approved.txt')), 'new');
  });

  it('does nothing when there is no received file', async () => {
    await writeFile(scratch('Done.already.approved.txt'), 'same');
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.approve',
      scratch('Done.already.received.txt'),
    );
    assert.deepEqual(names(result), {
      done: [],
      skipped: ['Done.already.received.txt'],
      failed: [],
    });
    assert.equal(await readText(scratch('Done.already.approved.txt')), 'same');
  });

  it('approves the open approval diff with no argument, as the button and Alt+A do, and closes it', async () => {
    const api = await activeApi();
    await writeFile(scratch('In.diff.approved.txt'), 'old');
    await writeFile(scratch('In.diff.received.txt'), 'new');
    await vscode.commands.executeCommand('approved.compare', scratch('In.diff.received.txt'));
    await waitForDiffTab();
    await waitFor('the approval diff context', () => api.isApprovalDiffActive());

    const result = await vscode.commands.executeCommand<DecisionResult>('approved.approve');
    assert.deepEqual(names(result).done, ['In.diff.received.txt']);
    assert.equal(await readText(scratch('In.diff.approved.txt')), 'new');
    assert.equal(
      allTabs().some((tab) => tab.input instanceof vscode.TabInputTextDiff),
      false,
      'the diff should be closed',
    );
  });

  it('approves the screenshot in the active image view and closes the view', async () => {
    const api = await activeApi();
    const approvedBytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.approved.png'),
    );
    const receivedBytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.received.png'),
    );
    const received = scratch('Shot.view.received.png');
    await vscode.workspace.fs.writeFile(scratch('Shot.view.approved.png'), approvedBytes);
    await vscode.workspace.fs.writeFile(received, receivedBytes);
    await vscode.commands.executeCommand('approved.compare', received);
    const panel = await waitFor('the image view', () => api.images.panelFor(received));
    await waitFor('the image view to be active', () => panel.active);

    const result = await vscode.commands.executeCommand<DecisionResult>('approved.approve');
    assert.deepEqual(names(result).done, ['Shot.view.received.png']);
    const approved = await vscode.workspace.fs.readFile(scratch('Shot.view.approved.png'));
    assert.deepEqual([...approved], [...receivedBytes]);
    assert.equal(api.images.panelFor(received), undefined);
  });
});

/** Some systems have no trash, such as a dev container's mounted folder. */
async function trashWorks(): Promise<boolean> {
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

describe('Reject', () => {
  before(async function () {
    if (!(await trashWorks())) {
      // Reject then asks in a modal dialog whether to delete permanently, which tests cannot answer.
      this.skip();
    }
  });
  beforeEach(resetScratch);
  afterEach(async () => {
    await closeAllEditors();
    await removeScratch();
  });

  it('discards the received file and keeps the approved file', async () => {
    await writeFile(scratch('Bad.output.approved.txt'), 'good');
    await writeFile(scratch('Bad.output.received.txt'), 'bad');
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.reject',
      scratch('Bad.output.received.txt'),
    );
    assert.deepEqual(names(result), { done: ['Bad.output.received.txt'], skipped: [], failed: [] });
    assert.equal(await exists(scratch('Bad.output.received.txt')), false);
    assert.equal(await readText(scratch('Bad.output.approved.txt')), 'good');
  });

  it('rejects every file selected in the Explorer', async () => {
    const selection = ['A.one', 'B.two'].map((base) => scratch(`${base}.received.txt`));
    for (const uri of selection) {
      await writeFile(uri, 'bad');
    }
    const result = await vscode.commands.executeCommand<DecisionResult>(
      'approved.reject',
      selection[0],
      selection,
    );
    assert.equal(names(result).done.length, 2);
    for (const uri of selection) {
      assert.equal(await exists(uri), false);
    }
  });

  it('rejects the open approval diff and closes it', async () => {
    const api = await activeApi();
    await writeFile(scratch('Diff.reject.approved.txt'), 'good');
    await writeFile(scratch('Diff.reject.received.txt'), 'bad');
    await vscode.commands.executeCommand('approved.compare', scratch('Diff.reject.received.txt'));
    await waitForDiffTab();
    await waitFor('the approval diff context', () => api.isApprovalDiffActive());

    await vscode.commands.executeCommand('approved.reject');
    assert.equal(await exists(scratch('Diff.reject.received.txt')), false);
    await waitFor('the diff to close', () =>
      allTabs().every((tab) => !(tab.input instanceof vscode.TabInputTextDiff)),
    );
  });
});
