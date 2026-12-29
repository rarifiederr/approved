import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { ImageComparePanel } from '../../src/imageCompare/panel';
import type { DiffStats } from '../../src/imageCompare/protocol';
import {
  activeApi,
  activeTab,
  closeAllEditors,
  removeScratch,
  resetScratch,
  sample,
  scratch,
  waitFor,
} from './helpers';

async function openImageCompare(received: vscode.Uri): Promise<ImageComparePanel> {
  const api = await activeApi();
  await vscode.commands.executeCommand('approved.compare', received);
  return waitFor('the image compare view', () => api.images.panelFor(received));
}

function waitForStats(
  panel: ImageComparePanel,
  matches: (stats: DiffStats) => boolean = () => true,
): Promise<DiffStats> {
  return waitFor(
    'the measured difference',
    () => {
      assert.equal(panel.lastError, undefined, 'the image view reported an error');
      return panel.stats && matches(panel.stats) ? panel.stats : undefined;
    },
    15000,
  );
}

describe('Image compare view', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await closeAllEditors();
    await removeScratch();
  });

  it('opens screenshots in the image view instead of the text diff', async () => {
    const received = sample('screenshots/LoginPage.renders.received.png');
    await openImageCompare(received);
    const tab = await waitFor('the image view tab', () =>
      activeTab()?.input instanceof vscode.TabInputWebview ? activeTab() : undefined,
    );
    assert.ok((tab.input as vscode.TabInputWebview).viewType.endsWith('approved.imageCompare'));
    assert.equal(tab.label, 'LoginPage.renders.png (approved ↔ received)');
  });

  it('counts the pixels that differ between two screenshots', async () => {
    const panel = await openImageCompare(sample('screenshots/LoginPage.renders.received.png'));
    const stats = await waitForStats(panel);
    assert.deepEqual(
      {
        size: [
          stats.approvedWidth,
          stats.approvedHeight,
          stats.receivedWidth,
          stats.receivedHeight,
        ],
        overlap: stats.overlap,
        changed: stats.changed,
        outside: stats.outside,
        identical: stats.identical,
      },
      { size: [160, 100, 160, 100], overlap: 16000, changed: 120, outside: 0, identical: false },
    );
  });

  it('flags screenshots whose sizes differ', async () => {
    const panel = await openImageCompare(sample('screenshots/Dashboard.loads.received.png'));
    const stats = await waitForStats(panel);
    assert.deepEqual(
      [stats.approvedWidth, stats.approvedHeight, stats.receivedWidth, stats.receivedHeight],
      [480, 300, 480, 324],
    );
    assert.equal(stats.changed, 6186);
    assert.equal(stats.outside, 480 * 24);
  });

  it('reports no differences for identical images', async () => {
    const bytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.approved.png'),
    );
    await vscode.workspace.fs.writeFile(scratch('Same.shot.approved.png'), bytes);
    await vscode.workspace.fs.writeFile(scratch('Same.shot.received.png'), bytes);
    const panel = await openImageCompare(scratch('Same.shot.received.png'));
    const stats = await waitForStats(panel);
    assert.equal(stats.identical, true);
    assert.equal(stats.changed, 0);
  });

  it('reloads when a test run rewrites the received file', async () => {
    const approvedBytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.approved.png'),
    );
    const receivedBytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.received.png'),
    );
    await vscode.workspace.fs.writeFile(scratch('Rerun.shot.approved.png'), approvedBytes);
    await vscode.workspace.fs.writeFile(scratch('Rerun.shot.received.png'), receivedBytes);
    const panel = await openImageCompare(scratch('Rerun.shot.received.png'));
    await waitForStats(panel, (s) => s.changed === 120);

    await vscode.workspace.fs.writeFile(scratch('Rerun.shot.received.png'), approvedBytes);
    const stats = await waitForStats(panel, (s) => s.identical);
    assert.equal(stats.changed, 0);
  });

  it('switches between the four modes and remembers the last one', async () => {
    const api = await activeApi();
    const received = sample('screenshots/LoginPage.renders.received.png');
    const panel = await openImageCompare(received);
    await waitForStats(panel);
    for (const mode of ['difference', 'swipe', 'onion-skin', 'side-by-side'] as const) {
      await panel.setMode(mode);
      await waitFor(`the ${mode} mode`, () => panel.renderedMode === mode);
      await waitFor(`${mode} to be remembered`, () => api.images.mode === mode);
    }
    await panel.setMode('swipe');
    await waitFor('swipe to be remembered', () => api.images.mode === 'swipe');
    await closeAllEditors();

    const reopened = await openImageCompare(received);
    await waitFor('the remembered mode', () => reopened.renderedMode === 'swipe');
    await reopened.setMode('side-by-side');
    await waitFor('side by side', () => api.images.mode === 'side-by-side');
  });

  it('opens just the received image when there is no approved file yet', async () => {
    const bytes = await vscode.workspace.fs.readFile(
      sample('screenshots/LoginPage.renders.received.png'),
    );
    await vscode.workspace.fs.writeFile(scratch('Brand.new.received.png'), bytes);
    const panel = await openImageCompare(scratch('Brand.new.received.png'));
    await waitFor('the view to draw', () => panel.renderedMode === 'side-by-side');
    assert.equal(panel.stats, undefined);
  });
});
