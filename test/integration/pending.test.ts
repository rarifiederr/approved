import * as assert from 'node:assert/strict';
import { activeApi, removeScratch, resetScratch, scratch, waitFor, writeFile } from './helpers';

describe('Pending received files', () => {
  beforeEach(resetScratch);
  afterEach(removeScratch);

  it('knows which received files are in the workspace and notices new ones', async () => {
    const api = await activeApi();
    await api.pending.ready;
    const has = (name: string): boolean =>
      api.pending.files.some((uri) => uri.path.endsWith(`/${name}`));
    assert.ok(has('Calculator.adds.received.txt'));

    await writeFile(scratch('Watched.file.received.txt'), 'x');
    await waitFor('the new received file', () => has('Watched.file.received.txt'));
  });
});
