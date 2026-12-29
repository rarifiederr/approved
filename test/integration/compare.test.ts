import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import {
  activeApi,
  activeTab,
  allTabs,
  closeAllEditors,
  sample,
  waitFor,
  waitForDiffTab,
} from './helpers';

describe('Compare with Approved (text)', () => {
  afterEach(closeAllEditors);

  it('opens a diff with the approved file on the left and the received file on the right', async () => {
    const api = await activeApi();
    const received = sample('text/Calculator.adds.received.txt');
    await vscode.commands.executeCommand('approved.compare', received, [received]);

    const input = await waitForDiffTab();
    assert.equal(input.original.toString(), sample('text/Calculator.adds.approved.txt').toString());
    assert.equal(input.modified.toString(), received.toString());
    assert.equal(activeTab()?.label, 'Calculator.adds.txt (approved ↔ received)');
    await waitFor('the approval diff context', () => api.isApprovalDiffActive());
  });

  it('works from the editor of a received file, as from its tab', async () => {
    const received = sample('text/Report.render.received.html');
    await vscode.window.showTextDocument(received);
    // The editor tab menu passes the file; the Command Palette passes nothing. Both work.
    await vscode.commands.executeCommand('approved.compare');
    const input = await waitForDiffTab();
    assert.equal(input.modified.toString(), received.toString());
    assert.equal(input.original.toString(), sample('text/Report.render.approved.html').toString());
  });

  it('compares with the received file when run on an approved file', async () => {
    const approved = sample('text/Calculator.adds.approved.txt');
    await vscode.commands.executeCommand('approved.compareWithReceived', approved, [approved]);
    const input = await waitForDiffTab();
    assert.equal(input.original.toString(), approved.toString());
    assert.equal(input.modified.toString(), sample('text/Calculator.adds.received.txt').toString());
  });

  it('diffs against an empty read-only document when there is no approved file yet', async () => {
    const api = await activeApi();
    const received = sample('new-test/NewFeature.works.received.txt');
    await vscode.commands.executeCommand('approved.compare', received);
    const input = await waitForDiffTab();
    assert.equal(input.original.scheme, 'approved-missing');
    assert.equal(input.original.path, sample('new-test/NewFeature.works.approved.txt').path);
    assert.equal(activeTab()?.label, 'NewFeature.works.txt (No approved file yet ↔ received)');
    const left = await vscode.workspace.openTextDocument(input.original);
    assert.equal(left.getText(), '');
    await waitFor('the approval diff context', () => api.isApprovalDiffActive());
  });

  it('does nothing for an approved file with no received file', async () => {
    const approved = sample('text/Greeter.greets.approved.txt');
    await vscode.commands.executeCommand('approved.compare', approved);
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(
      allTabs().some((tab) => tab.input instanceof vscode.TabInputTextDiff),
      false,
    );
  });

  it('does not treat other diffs as approval diffs', async () => {
    const api = await activeApi();
    await vscode.commands.executeCommand(
      'vscode.diff',
      sample('text/Greeter.greets.approved.txt'),
      sample('text/Calculator.adds.received.txt'),
      'Some other diff',
    );
    const tab = await waitFor('the other diff', () =>
      activeTab()?.input instanceof vscode.TabInputTextDiff ? activeTab() : undefined,
    );
    assert.equal(api.approvalPairOfTab(tab), undefined);
    assert.equal(api.isApprovalDiffActive(), false);
  });
});
