import * as assert from 'node:assert/strict';
import { classify, counterpartOf, DEFAULT_TOKENS, type Side } from '../../src/naming';

interface PairCase {
  readonly title: string;
  readonly path: string;
  readonly side: Side;
  readonly received: string;
  readonly approved: string;
  readonly dir: string;
  readonly base: string;
  readonly ext: string;
}

/** File names as the Approval Tests ports write them, plus edge cases. */
const pairCases: readonly PairCase[] = [
  {
    title: 'Java text file',
    path: '/repo/src/test/java/com/acme/ClassName.methodName.received.txt',
    dir: '/repo/src/test/java/com/acme/',
    side: 'received',
    received: '/repo/src/test/java/com/acme/ClassName.methodName.received.txt',
    approved: '/repo/src/test/java/com/acme/ClassName.methodName.approved.txt',
    base: 'ClassName.methodName',
    ext: '.txt',
  },
  {
    title: 'Java name with OS and machine parts',
    path: '/repo/ClassName.methodName.Mac_OS_X.machine.approved.txt',
    dir: '/repo/',
    side: 'approved',
    received: '/repo/ClassName.methodName.Mac_OS_X.machine.received.txt',
    approved: '/repo/ClassName.methodName.Mac_OS_X.machine.approved.txt',
    base: 'ClassName.methodName.Mac_OS_X.machine',
    ext: '.txt',
  },
  {
    title: '.NET file',
    path: '/repo/Tests/SampleTest.TestList.received.txt',
    dir: '/repo/Tests/',
    side: 'received',
    received: '/repo/Tests/SampleTest.TestList.received.txt',
    approved: '/repo/Tests/SampleTest.TestList.approved.txt',
    base: 'SampleTest.TestList',
    ext: '.txt',
  },
  {
    title: 'Python file in an approved_files folder',
    path: '/repo/tests/approved_files/test_file.test_name.approved.txt',
    dir: '/repo/tests/approved_files/',
    side: 'approved',
    received: '/repo/tests/approved_files/test_file.test_name.received.txt',
    approved: '/repo/tests/approved_files/test_file.test_name.approved.txt',
    base: 'test_file.test_name',
    ext: '.txt',
  },
  {
    title: 'Go JSON file in testdata',
    path: '/repo/pkg/testdata/file_test.TestName.received.json',
    dir: '/repo/pkg/testdata/',
    side: 'received',
    received: '/repo/pkg/testdata/file_test.TestName.received.json',
    approved: '/repo/pkg/testdata/file_test.TestName.approved.json',
    base: 'file_test.TestName',
    ext: '.json',
  },
  {
    title: 'screenshot',
    path: '/repo/ClassName.methodName.received.png',
    dir: '/repo/',
    side: 'received',
    received: '/repo/ClassName.methodName.received.png',
    approved: '/repo/ClassName.methodName.approved.png',
    base: 'ClassName.methodName',
    ext: '.png',
  },
  {
    title: 'multi-part extension',
    path: '/repo/Report.render.received.html.txt',
    dir: '/repo/',
    side: 'received',
    received: '/repo/Report.render.received.html.txt',
    approved: '/repo/Report.render.approved.html.txt',
    base: 'Report.render',
    ext: '.html.txt',
  },
  {
    title: 'parameterized name',
    path: '/repo/Calc.adds.ForInputs.1.2.received.txt',
    dir: '/repo/',
    side: 'received',
    received: '/repo/Calc.adds.ForInputs.1.2.received.txt',
    approved: '/repo/Calc.adds.ForInputs.1.2.approved.txt',
    base: 'Calc.adds.ForInputs.1.2',
    ext: '.txt',
  },
  {
    title: 'parameterized name with brackets and spaces',
    path: '/repo/test_calc.test_add[1 + 2].approved.txt',
    dir: '/repo/',
    side: 'approved',
    received: '/repo/test_calc.test_add[1 + 2].received.txt',
    approved: '/repo/test_calc.test_add[1 + 2].approved.txt',
    base: 'test_calc.test_add[1 + 2]',
    ext: '.txt',
  },
  {
    title: 'no extension after the token',
    path: '/repo/Foo.bar.received',
    dir: '/repo/',
    side: 'received',
    received: '/repo/Foo.bar.received',
    approved: '/repo/Foo.bar.approved',
    base: 'Foo.bar',
    ext: '',
  },
  {
    title: 'Windows path',
    path: 'C:\\repo\\Tests\\SampleTest.TestList.received.txt',
    dir: 'C:\\repo\\Tests\\',
    side: 'received',
    received: 'C:\\repo\\Tests\\SampleTest.TestList.received.txt',
    approved: 'C:\\repo\\Tests\\SampleTest.TestList.approved.txt',
    base: 'SampleTest.TestList',
    ext: '.txt',
  },
  {
    title: 'Windows path with forward slashes mixed in',
    path: 'C:\\repo/Tests\\Foo.approved.png',
    dir: 'C:\\repo/Tests\\',
    side: 'approved',
    received: 'C:\\repo/Tests\\Foo.received.png',
    approved: 'C:\\repo/Tests\\Foo.approved.png',
    base: 'Foo',
    ext: '.png',
  },
  {
    title: 'token-like folder names are ignored',
    path: '/repo/x.received.y/a.approved.z/Foo.received.txt',
    dir: '/repo/x.received.y/a.approved.z/',
    side: 'received',
    received: '/repo/x.received.y/a.approved.z/Foo.received.txt',
    approved: '/repo/x.received.y/a.approved.z/Foo.approved.txt',
    base: 'Foo',
    ext: '.txt',
  },
  {
    title: 'the last token in the name wins',
    path: '/repo/Foo.received.approved.txt',
    dir: '/repo/',
    side: 'approved',
    received: '/repo/Foo.received.received.txt',
    approved: '/repo/Foo.received.approved.txt',
    base: 'Foo.received',
    ext: '.txt',
  },
  {
    title: 'bare file name with no folder',
    path: 'Foo.approved.txt',
    dir: '',
    side: 'approved',
    received: 'Foo.received.txt',
    approved: 'Foo.approved.txt',
    base: 'Foo',
    ext: '.txt',
  },
];

/** Paths that are not received or approved files. */
const nonMatches: readonly string[] = [
  '/repo/approved.txt',
  '/repo/received.txt',
  '/repo/.received.txt',
  '/repo/my.approvedness.txt',
  '/repo/my.unapproved.txt',
  '/repo/Foo.receivedtxt',
  '/repo/x.received.y/notes.txt',
  '/repo/x.received.y/',
  'C:\\repo\\x.approved.y\\notes.txt',
  '/repo/Foo.Received.txt',
  '/repo/Foo.APPROVED.txt',
  '/repo/Foo.txt',
  '',
];

describe('naming: classify', () => {
  for (const c of pairCases) {
    it(`pairs a ${c.title}`, () => {
      const result = classify(c.path);
      assert.deepEqual(result, {
        side: c.side,
        pair: {
          received: c.received,
          approved: c.approved,
          dir: c.dir,
          base: c.base,
          ext: c.ext,
        },
      });
    });
  }

  for (const path of nonMatches) {
    it(`does not match ${JSON.stringify(path)}`, () => {
      assert.equal(classify(path), undefined);
    });
  }

  it('returns the folder with its trailing separator', () => {
    assert.equal(classify('/a/b/Foo.received.txt')?.pair.dir, '/a/b/');
    assert.equal(classify('C:\\a\\Foo.received.txt')?.pair.dir, 'C:\\a\\');
    assert.equal(classify('Foo.received.txt')?.pair.dir, '');
  });

  describe('custom tokens', () => {
    const tokens = { received: 'actual', approved: 'expected' };

    it('uses them in place of received and approved', () => {
      assert.deepEqual(classify('/repo/Foo.actual.txt', { tokens })?.pair, {
        received: '/repo/Foo.actual.txt',
        approved: '/repo/Foo.expected.txt',
        dir: '/repo/',
        base: 'Foo',
        ext: '.txt',
      });
      assert.equal(classify('/repo/Foo.expected.txt', { tokens })?.side, 'approved');
    });

    it('no longer matches the default tokens', () => {
      assert.equal(classify('/repo/Foo.received.txt', { tokens }), undefined);
    });

    it('treats regular expression characters literally', () => {
      const odd = { received: 'got+', approved: 'want(1)' };
      assert.equal(counterpartOf('/r/Foo.got+.txt', { tokens: odd }), '/r/Foo.want(1).txt');
      assert.equal(classify('/r/Foo.gottt.txt', { tokens: odd }), undefined);
    });

    for (const bad of [
      { received: '', approved: 'approved' },
      { received: 'received', approved: '' },
      { received: 're.ceived', approved: 'approved' },
      { received: 'received', approved: 'app/roved' },
      { received: 'received', approved: 'app\\roved' },
    ]) {
      it(`rejects the invalid tokens ${JSON.stringify(bad)}`, () => {
        assert.throws(() => classify('/repo/Foo.received.txt', { tokens: bad }), /Invalid/);
      });
    }

    it('rejects tokens that are the same', () => {
      assert.throws(
        () => classify('/r/Foo.same.txt', { tokens: { received: 'same', approved: 'SAME' } }),
        /must differ/,
      );
    });
  });

  describe('case-insensitive matching', () => {
    it('matches tokens in any case and keeps the given path as is', () => {
      assert.deepEqual(classify('/repo/Foo.Received.txt', { caseSensitive: false }), {
        side: 'received',
        pair: {
          received: '/repo/Foo.Received.txt',
          approved: '/repo/Foo.approved.txt',
          dir: '/repo/',
          base: 'Foo',
          ext: '.txt',
        },
      });
      assert.equal(classify('/repo/Foo.APPROVED.png', { caseSensitive: false })?.side, 'approved');
    });

    it('still matches lowercase tokens', () => {
      assert.equal(classify('/repo/Foo.received.txt', { caseSensitive: false })?.side, 'received');
    });
  });

  it('exposes the default tokens', () => {
    assert.deepEqual(DEFAULT_TOKENS, { received: 'received', approved: 'approved' });
    assert.ok(Object.isFrozen(DEFAULT_TOKENS));
  });
});

describe('naming: counterpartOf', () => {
  it('returns the approved file for a received file', () => {
    assert.equal(counterpartOf('/r/Foo.received.png'), '/r/Foo.approved.png');
  });

  it('returns the received file for an approved file', () => {
    assert.equal(counterpartOf('/r/Foo.approved.png'), '/r/Foo.received.png');
  });

  it('returns undefined for other files', () => {
    assert.equal(counterpartOf('/r/Foo.png'), undefined);
  });

  it('passes options through', () => {
    assert.equal(
      counterpartOf('/r/Foo.Received.png', { caseSensitive: false }),
      '/r/Foo.approved.png',
    );
  });
});
