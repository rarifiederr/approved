import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import {
  activeApi,
  closeAllEditors,
  createFiles,
  readText,
  removeScratch,
  resetScratch,
  resetSettings,
  scratch,
  setSetting,
  waitFor,
} from './helpers';

const LOG = '.approval_tests_temp/.failed_comparison.log';

/** Whether the scratch folder is on a case-insensitive file system, as on Windows and most Macs. */
async function caseInsensitive(): Promise<boolean> {
  await createFiles({ 'probe.case.txt': '' });
  try {
    await vscode.workspace.fs.stat(scratch('PROBE.CASE.TXT'));
    return true;
  } catch {
    return false;
  }
}

async function namesInScratch(): Promise<string[]> {
  return (await vscode.workspace.fs.readDirectory(scratch()))
    .map(([name]) => name)
    .filter((name) => name !== 'probe.case.txt')
    .sort();
}

describe('Manifest', () => {
  it('runs where the files are, and in untrusted and virtual workspaces', () => {
    const extension = vscode.extensions.getExtension('rarifiederr.approved');
    assert.ok(extension);
    const manifest = extension.packageJSON as {
      extensionKind?: string[];
      capabilities?: {
        untrustedWorkspaces?: { supported?: unknown };
        virtualWorkspaces?: { supported?: unknown };
      };
      icon?: string;
    };
    assert.deepEqual(manifest.extensionKind, ['workspace']);
    const capabilities = manifest.capabilities;
    assert.ok(capabilities);
    assert.equal(capabilities.untrustedWorkspaces?.supported, true);
    assert.equal(capabilities.virtualWorkspaces?.supported, true);
    assert.equal(manifest.icon, 'images/icon.png');
  });
});

describe('Case-insensitive file systems', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await resetSettings();
    await closeAllEditors();
    await removeScratch();
  });

  for (const action of ['move', 'copy'] as const) {
    it(`gives the approved file the received file's case (${action})`, async function () {
      if (!(await caseInsensitive())) {
        this.skip();
      }
      await setSetting('approveAction', action);
      await createFiles({ 'foo.renamed.approved.txt': 'old', 'Foo.renamed.received.txt': 'new' });
      await vscode.commands.executeCommand('approved.approve', scratch('Foo.renamed.received.txt'));
      const names = await namesInScratch();
      assert.ok(names.includes('Foo.renamed.approved.txt'), names.join(', '));
      assert.ok(!names.includes('foo.renamed.approved.txt'), names.join(', '));
      assert.equal(await readText(scratch('Foo.renamed.approved.txt')), 'new');
      assert.equal(names.includes('Foo.renamed.received.txt'), action === 'copy');
    });
  }

  it('leaves files that differ only in case alone on a case-sensitive file system', async function () {
    if (await caseInsensitive()) {
      this.skip();
    }
    await createFiles({ 'foo.other.approved.txt': 'theirs', 'Foo.other.received.txt': 'new' });
    await vscode.commands.executeCommand('approved.approve', scratch('Foo.other.received.txt'));
    assert.deepEqual(await namesInScratch(), ['Foo.other.approved.txt', 'foo.other.approved.txt']);
    assert.equal(await readText(scratch('foo.other.approved.txt')), 'theirs');
  });
});

describe('Failed comparison log written elsewhere', () => {
  beforeEach(resetScratch);
  afterEach(async () => {
    await closeAllEditors();
    await removeScratch();
  });

  it('says so once and pairs by file name', async () => {
    const api = await activeApi();
    const seen: string[] = [];
    const listener = api.pending.onDidFindForeignLog((uri) => seen.push(uri.toString()));
    try {
      await createFiles({
        'Host.test.approved.txt': 'old',
        'Host.test.received.txt': 'new',
        [LOG]: [
          '/Users/someone/project/Host.test.received.txt -> /Users/someone/project/Host.test.approved.txt',
          'C:\\work\\project\\Other.test.received.txt -> C:\\work\\project\\Other.test.approved.txt',
          '',
        ].join('\n'),
      });
      const log = scratch(LOG).toString();
      await waitFor('the foreign log notice', () => seen.includes(log));
      const item = await waitFor('the file-name pair', () =>
        api.pending.itemFor(scratch('Host.test.received.txt')),
      );
      assert.equal(item.fromLog, false);
      assert.ok(item.pair.approved.path.endsWith('/Host.test.approved.txt'));

      // Rewriting the log does not say it again.
      await createFiles({
        [LOG]: '/elsewhere/Host.test.received.txt -> /elsewhere/Host.test.approved.txt\n',
      });
      await api.pending.settled();
      assert.equal(seen.filter((uri) => uri === log).length, 1);
    } finally {
      listener.dispose();
    }
  });
});
