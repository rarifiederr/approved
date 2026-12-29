import * as assert from 'node:assert/strict';
import { gitignoreCovers, parseFailedComparisonLog, projectRootOfLog } from '../../src/failedLog';

describe('failed comparison log', () => {
  it('resolves relative paths against the project root', () => {
    const text = 'text/A.received.txt -> text/A.approved.txt\nB.received.png -> B.approved.png\n';
    assert.deepEqual(parseFailedComparisonLog(text, '/repo'), [
      { received: '/repo/text/A.received.txt', approved: '/repo/text/A.approved.txt' },
      { received: '/repo/B.received.png', approved: '/repo/B.approved.png' },
    ]);
  });

  it('keeps absolute POSIX and Windows paths', () => {
    const text = [
      '/home/me/p/A.received.txt -> /home/me/p/A.approved.txt',
      'C:\\code\\p\\B.received.txt -> C:\\code\\p\\B.approved.txt',
      'd:/x/C.received.txt -> d:/x/C.approved.txt',
    ].join('\r\n');
    assert.deepEqual(parseFailedComparisonLog(text, '/ignored/'), [
      { received: '/home/me/p/A.received.txt', approved: '/home/me/p/A.approved.txt' },
      { received: '/c:/code/p/B.received.txt', approved: '/c:/code/p/B.approved.txt' },
      { received: '/d:/x/C.received.txt', approved: '/d:/x/C.approved.txt' },
    ]);
  });

  it('pairs names that a token swap would get wrong', () => {
    const [pair] = parseFailedComparisonLog(
      'Price.total.received.txt -> Price.total.en-US.approved.txt',
      '/repo',
    );
    assert.deepEqual(pair, {
      received: '/repo/Price.total.received.txt',
      approved: '/repo/Price.total.en-US.approved.txt',
    });
  });

  it('resolves . and .. segments but never climbs above a drive or the root', () => {
    assert.deepEqual(
      parseFailedComparisonLog('./a/../b/./R.received.txt -> ../../../A.approved.txt', '/repo/sub'),
      [{ received: '/repo/sub/b/R.received.txt', approved: '/A.approved.txt' }],
    );
    assert.deepEqual(
      parseFailedComparisonLog('C:\\..\\R.received.txt -> C:/a//b/A.approved.txt', '/x'),
      [{ received: '/c:/R.received.txt', approved: '/c:/a/b/A.approved.txt' }],
    );
  });

  it('skips blank and malformed lines and keeps the last line for a file', () => {
    const text = [
      '',
      'no arrow here',
      ' -> A.approved.txt',
      'A.received.txt -> ',
      'A.received.txt -> Old.approved.txt',
      'B.received.txt -> B.approved.txt',
      '  A.received.txt  ->  A.approved.txt  ',
    ].join('\n');
    assert.deepEqual(parseFailedComparisonLog(text, '/r'), [
      { received: '/r/B.received.txt', approved: '/r/B.approved.txt' },
      { received: '/r/A.received.txt', approved: '/r/A.approved.txt' },
    ]);
  });

  it('finds the project root above .approval_tests_temp', () => {
    assert.equal(projectRootOfLog('/repo/.approval_tests_temp/.failed_comparison.log'), '/repo');
  });

  it('knows when a .gitignore already covers the temp folder', () => {
    for (const line of [
      '.approval_tests_temp/',
      '.approval_tests_temp',
      '/.approval_tests_temp/',
      '**/.approval_tests_temp/',
      '.approval_tests_temp/**',
      '.approval_tests_temp/*',
      '  .approval_tests_temp/  ',
    ]) {
      assert.ok(gitignoreCovers(`node_modules/\n${line}\n`), line);
    }
    assert.equal(gitignoreCovers('node_modules/\nout/\n'), false);
    assert.equal(gitignoreCovers(''), false);
    assert.equal(gitignoreCovers('.approval_tests_temp/\r\n!.approval_tests_temp/\r\n'), false);
    assert.equal(gitignoreCovers('.approval_tests_temp.bak\n'), false);
  });
});
