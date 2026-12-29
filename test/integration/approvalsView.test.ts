import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { ApprovalsNode, FolderNode } from '../../src/views/approvalsView';
import {
  activeApi,
  createFiles,
  pause,
  removeScratch,
  resetScratch,
  resetSettings,
  sample,
  scratch,
  setSetting,
  waitFor,
  writeFile,
} from './helpers';

function folderLabels(nodes: readonly ApprovalsNode[]): string[] {
  return nodes.flatMap((node) => (node.kind === 'folder' ? [node.label] : []));
}

describe('Approvals view', () => {
  beforeEach(resetScratch);
  afterEach(removeScratch);

  it('groups the sample received files by folder', async () => {
    const api = await activeApi();
    await api.pending.ready;
    await waitFor('the sample files', () =>
      api.view.nodeFor(sample('text/Calculator.adds.received.txt')),
    );
    const labels = folderLabels(api.view.topLevel);
    for (const folder of ['new-test', 'screenshots', 'text']) {
      assert.ok(labels.includes(folder), `${folder} in ${labels.join(', ')}`);
    }
    const text = api.view.topLevel.find(
      (node): node is FolderNode => node.kind === 'folder' && node.label === 'text',
    );
    assert.deepEqual(
      text?.children.map((child) => child.uri.path.slice(child.uri.path.lastIndexOf('/') + 1)),
      ['Calculator.adds.received.txt', 'Report.render.received.html'],
    );
  });

  it('marks a test with no approved file as new and shows images with an image icon', async () => {
    const api = await activeApi();
    await api.pending.ready;
    const fresh = await waitFor('the new test', () =>
      api.view.nodeFor(sample('new-test/NewFeature.works.received.txt')),
    );
    const freshItem = api.view.getTreeItem(fresh);
    assert.equal(freshItem.description, 'new');
    assert.equal(freshItem.command?.command, 'approved.compare');

    const image = await waitFor('the screenshot', () =>
      api.view.nodeFor(sample('screenshots/LoginPage.renders.received.png')),
    );
    const imageItem = api.view.getTreeItem(image);
    assert.equal((imageItem.iconPath as vscode.ThemeIcon).id, 'file-media');
    assert.equal(imageItem.description, undefined);
  });

  it('adds and removes files within a second', async () => {
    const api = await activeApi();
    await api.pending.ready;
    const received = scratch('Live.update.received.txt');
    let start = Date.now();
    await createFiles({ 'Live.update.received.txt': 'x' });
    await waitFor('the new file in the view', () => api.view.nodeFor(received), 1000);
    assert.ok(Date.now() - start <= 1000);

    start = Date.now();
    await vscode.commands.executeCommand('approved.approve', received);
    await waitFor('the file to leave the view', () => !api.view.nodeFor(received), 1000);
    assert.ok(Date.now() - start <= 1000);
  });

  it('picks up files a test run writes straight to disk', async () => {
    const api = await activeApi();
    await api.pending.ready;
    // Like a test run, write into a folder that already exists and is being watched.
    await createFiles({ 'disk/Existing.approved.txt': 'x' });
    await pause(1000);
    const received = scratch('disk/Disk.write.received.txt');
    await writeFile(received, 'x');
    await waitFor('the file in the view', () => api.view.nodeFor(received));
  });

  it('shows the count as a badge', async () => {
    const api = await activeApi();
    await api.pending.ready;
    await createFiles({ 'Badge.one.received.txt': '1', 'Badge.two.received.txt': '2' });
    await waitFor('both files', () => api.view.nodeFor(scratch('Badge.two.received.txt')));
    assert.equal(api.view.treeView.badge?.value, api.pending.items.length);
  });

  it('runs Approve on a file node and Approve All on a folder node', async () => {
    const api = await activeApi();
    await createFiles({
      'nodes/One.x.received.txt': '1',
      'nodes/Two.x.received.txt': '2',
      'Single.x.received.txt': 's',
    });
    const single = await waitFor('the single file', () =>
      api.view.nodeFor(scratch('Single.x.received.txt')),
    );
    await vscode.commands.executeCommand('approved.approve', single, [single]);
    await waitFor(
      'the single file to be approved',
      () => !api.pending.itemFor(scratch('Single.x.received.txt')),
    );

    const one = await waitFor('the folder', () =>
      api.view.nodeFor(scratch('nodes/One.x.received.txt')),
    );
    assert.ok(one.parent);
    await setSetting('confirmBulk', false);
    try {
      await vscode.commands.executeCommand('approved.approveAll', one.parent);
    } finally {
      await resetSettings();
    }
    await waitFor(
      'the folder to empty',
      () => !api.view.nodeFor(scratch('nodes/Two.x.received.txt')),
    );
  });
});
