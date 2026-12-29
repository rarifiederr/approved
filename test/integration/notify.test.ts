import * as assert from 'node:assert/strict';
import type { PendingItem } from '../../src/pendingIndex';
import { NEW_RECEIVED_DEBOUNCE_MS } from '../../src/views/newReceivedNotifier';
import {
  activeApi,
  createFiles,
  pause,
  removeScratch,
  resetScratch,
  scratch,
  waitFor,
} from './helpers';

describe('New received files', () => {
  beforeEach(async () => {
    await resetScratch();
    // Let anything earlier tests created be announced first.
    await pause(NEW_RECEIVED_DEBOUNCE_MS + 500);
  });
  afterEach(removeScratch);

  it('announces twenty files written at once with one notification', async () => {
    const api = await activeApi();
    const announced: (readonly PendingItem[])[] = [];
    const listener = api.notifier.onDidAnnounce((items) => announced.push(items));
    try {
      const files: Record<string, string> = {};
      for (let i = 1; i <= 20; i++) {
        files[`burst/Case${String(i)}.test.received.txt`] = String(i);
      }
      await createFiles(files);
      await waitFor('the notification', () => announced.length > 0, 10000);
      await pause(NEW_RECEIVED_DEBOUNCE_MS * 2);
      assert.equal(announced.length, 1);
      assert.equal(announced[0]?.length, 20);
    } finally {
      listener.dispose();
    }
  });

  it('counts the waiting files in the status bar', async () => {
    const api = await activeApi();
    await createFiles({ 'Count.me.received.txt': 'x' });
    await waitFor('the file', () => api.pending.itemFor(scratch('Count.me.received.txt')));
    await waitFor(
      'the status bar',
      () => api.statusBar.text === `$(beaker) ${String(api.pending.items.length)} received`,
    );
  });
});
