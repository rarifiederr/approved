/**
 * Takes the screenshots for pull requests and the README: the Explorer menu, the text compare, each
 * image compare mode, the Approvals view, review mode and the new-file notification. Runs only with `npm run test:screenshots`, on Linux under Xvfb, and
 * needs `xdotool` and ImageMagick's `import`. CI uploads the pictures as an artifact.
 */
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as vscode from 'vscode';
import type { ImageCompareMode } from '../../src/imageCompare/protocol';
import {
  activeApi,
  closeAllEditors,
  createFiles,
  exists,
  removeScratch,
  resetScratch,
  sample,
  scratch,
  waitFor,
  waitForDiffTab,
} from '../integration/helpers';

const WIDTH = 1400;
/** The header of the Explorer's folder section, which collapses it to make room for Approvals. */
const FOLDERS_HEADER = { x: 140, y: 81 };
/** Where Dashboard.loads.received.png sits in the Explorer once revealed. */
const EXPLORER_ROW = { x: 200, y: 194 };
const HEIGHT = 860;
const OUT = process.env['SCREENSHOT_DIR'] ?? resolve(__dirname, '..', '..', '..', 'screenshots');

function run(command: string, args: string[]): string {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function pause(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

let windowId = '';

function capture(name: string): void {
  run('import', [
    '-window',
    'root',
    '-crop',
    `${String(WIDTH)}x${String(HEIGHT)}+0+0`,
    join(OUT, `${name}.png`),
  ]);
}

async function settle(): Promise<void> {
  // Park the pointer over the empty editor area so no hover tooltip shows.
  run('xdotool', ['mousemove', '1000', '300']);
  await vscode.commands.executeCommand('notifications.clearAll');
  await pause(1200);
}

describe('Screenshots', function () {
  this.timeout(120000);

  before(async () => {
    mkdirSync(OUT, { recursive: true });
    await activeApi();
    const ids = run('xdotool', ['search', '--onlyvisible', '--class', 'code']).split('\n');
    windowId = ids[ids.length - 1] ?? '';
    assert.ok(windowId, 'no VS Code window found');
    run('xdotool', ['windowmove', windowId, '0', '0']);
    run('xdotool', ['windowsize', windowId, String(WIDTH), String(HEIGHT)]);
    run('xdotool', ['windowfocus', '--sync', windowId]);
    await closeAllEditors();
    await vscode.commands.executeCommand('workbench.action.closePanel');
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
    await pause(1500);
  });

  it('Explorer context menu on a received file', async () => {
    const received = sample('screenshots/Dashboard.loads.received.png');
    await vscode.commands.executeCommand('revealInExplorer', received);
    await settle();
    // Right-click the selected row. With the side bar at its default width, revealing this file
    // puts it on the fifth row of the tree.
    run('xdotool', ['mousemove', String(EXPLORER_ROW.x), String(EXPLORER_ROW.y), 'click', '3']);
    await pause(1200);
    capture('context-menu');
    run('xdotool', ['key', 'Escape']);
    await pause(300);
  });

  it('text compare', async () => {
    await vscode.commands.executeCommand(
      'approved.compare',
      sample('text/Calculator.adds.received.txt'),
    );
    await waitForDiffTab();
    await settle();
    capture('text-compare');
    await closeAllEditors();
  });

  it('text compare with no approved file yet', async () => {
    await vscode.commands.executeCommand(
      'approved.compare',
      sample('new-test/NewFeature.works.received.txt'),
    );
    await waitForDiffTab();
    await settle();
    capture('text-compare-new-test');
    await closeAllEditors();
  });

  it('image compare modes', async () => {
    const api = await activeApi();
    const received = sample('screenshots/Dashboard.loads.received.png');
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    await vscode.commands.executeCommand('approved.compare', received);
    const panel = await waitFor('the image view', () => api.images.panelFor(received));
    await waitFor('the difference', () => panel.stats, 15000);
    const modes: ImageCompareMode[] = ['side-by-side', 'difference', 'swipe', 'onion-skin'];
    for (const mode of modes) {
      await panel.setMode(mode);
      await waitFor(`the ${mode} mode`, () => panel.renderedMode === mode);
      await settle();
      capture(`image-${mode}`);
    }
    await panel.setMode('side-by-side');
    await closeAllEditors();
    await vscode.commands.executeCommand('workbench.view.explorer');
  });

  it('Approvals view', async () => {
    const api = await activeApi();
    await api.pending.ready;
    await vscode.commands.executeCommand('workbench.view.explorer');
    await vscode.commands.executeCommand('workbench.files.action.collapseExplorerFolders');
    // Collapse the folder tree so the Approvals view gets the height of the side bar.
    run('xdotool', ['mousemove', String(FOLDERS_HEADER.x), String(FOLDERS_HEADER.y), 'click', '1']);
    await vscode.commands.executeCommand('approved.approvals.focus');
    await settle();
    capture('approvals-view');
  });

  it('review mode', async () => {
    const api = await activeApi();
    await vscode.commands.executeCommand('approved.review', sample('text'));
    await waitForDiffTab();
    await waitFor('the review', () => api.statusBar.text?.includes('Reviewing'));
    await settle();
    capture('review-mode');
    api.review.stop();
    await closeAllEditors();
  });

  it('compare and approve, frames for the README animation', async () => {
    const api = await activeApi();
    await resetScratch();
    const read = (path: string): Thenable<Uint8Array> => vscode.workspace.fs.readFile(sample(path));
    await createFiles({
      'Invoice.total.approved.txt': 'Subtotal: 40.00\nTax: 4.00\nTotal: 44.00\n',
      'Invoice.total.received.txt': 'Subtotal: 40.00\nTax: 3.20\nDiscount: -5.00\nTotal: 38.20\n',
      'Checkout.page.approved.png': await read('screenshots/Dashboard.loads.approved.png'),
      'Checkout.page.received.png': await read('screenshots/Dashboard.loads.received.png'),
    });
    const text = scratch('Invoice.total.received.txt');
    const image = scratch('Checkout.page.received.png');
    await waitFor('the demo files', () => api.pending.itemFor(text) && api.pending.itemFor(image));
    await vscode.commands.executeCommand('approved.approvals.focus');
    await settle();
    capture('gif-1-pending');

    await vscode.commands.executeCommand('approved.compare', text);
    await waitForDiffTab();
    await settle();
    capture('gif-2-text-compare');
    await vscode.commands.executeCommand('approved.approve');
    await waitFor('the approval', async () => !(await exists(text)));
    await pause(600);
    run('xdotool', ['mousemove', '1000', '300']);
    await pause(600);
    capture('gif-3-text-approved');

    await vscode.commands.executeCommand('approved.compare', image);
    const panel = await waitFor('the image view', () => api.images.panelFor(image));
    await waitFor('the difference', () => panel.stats, 15000);
    await panel.setMode('difference');
    await waitFor('the difference mode', () => panel.renderedMode === 'difference');
    await settle();
    capture('gif-4-image-compare');
    await vscode.commands.executeCommand('approved.approve');
    await waitFor('the approval', async () => !(await exists(image)));
    await pause(600);
    run('xdotool', ['mousemove', '1000', '300']);
    await pause(600);
    capture('gif-5-image-approved');

    await closeAllEditors();
    await removeScratch();
  });

  it('new received files notification', async () => {
    const api = await activeApi();
    await resetScratch();
    await pause(1500);
    await vscode.commands.executeCommand('notifications.clearAll');
    const announced = new Promise<void>((resolve) => {
      const listener = api.notifier.onDidAnnounce(() => {
        listener.dispose();
        resolve();
      });
    });
    await createFiles({
      'Orders.total.received.txt': '42',
      'Orders.tax.received.txt': '4.2',
      'Orders.list.received.json': '[]',
    });
    await announced;
    run('xdotool', ['mousemove', '1000', '300']);
    await pause(1200);
    capture('new-files-notification');
    await vscode.commands.executeCommand('notifications.clearAll');
    await removeScratch();
    run('xdotool', ['mousemove', String(FOLDERS_HEADER.x), String(FOLDERS_HEADER.y), 'click', '1']);
  });
});
