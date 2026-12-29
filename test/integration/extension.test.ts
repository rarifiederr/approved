import * as assert from 'node:assert/strict';
import * as vscode from 'vscode';
import type { ApprovedApi } from '../../src/extension';

const EXTENSION_ID = 'rarifiederr.approved';

async function activeApi(): Promise<ApprovedApi> {
  const extension = vscode.extensions.getExtension<ApprovedApi>(EXTENSION_ID);
  assert.ok(extension, `${EXTENSION_ID} is not installed in the test instance`);
  return extension.activate();
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

function relative(uri: vscode.Uri): string {
  return vscode.workspace.asRelativePath(uri, false);
}

describe('Approved extension', () => {
  it('activates by itself in a workspace with approval files', async () => {
    const extension = vscode.extensions.getExtension<ApprovedApi>(EXTENSION_ID);
    assert.ok(extension);
    // activationEvents fire on workspaceContains, so give VS Code a moment to get there.
    for (let i = 0; i < 50 && !extension.isActive; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(extension.isActive, 'the extension did not activate on its own');
  });

  it('pairs every received file in the sample workspace', async () => {
    const api = await activeApi();
    const received = await vscode.workspace.findFiles('**/*.received.*', '**/.scratch/**');
    assert.deepEqual(received.map(relative).sort(), [
      'new-test/NewFeature.works.received.txt',
      'screenshots/Dashboard.loads.received.png',
      'screenshots/LoginPage.renders.received.png',
      'text/Calculator.adds.received.txt',
      'text/Report.render.received.html',
    ]);

    const missingApproved: string[] = [];
    for (const uri of received) {
      const result = api.classify(uri.fsPath);
      assert.ok(result, relative(uri));
      assert.equal(result.side, 'received', relative(uri));
      const approved = vscode.Uri.file(result.pair.approved);
      if (!(await exists(approved))) {
        missingApproved.push(relative(uri));
      }
    }
    // A brand new test has no approved file yet; every other received file has one.
    assert.deepEqual(missingApproved, ['new-test/NewFeature.works.received.txt']);
  });

  it('finds the received file for an approved screenshot', async () => {
    const api = await activeApi();
    const [approved] = await vscode.workspace.findFiles('**/LoginPage.renders.approved.png');
    assert.ok(approved);
    const received = api.counterpartOf(approved.fsPath);
    assert.ok(received);
    assert.ok(await exists(vscode.Uri.file(received)));
  });
});
