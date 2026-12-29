import * as assert from 'node:assert/strict';
import { globToRegExp, matchesAny } from '../../src/glob';

describe('glob', () => {
  const matches = (glob: string, path: string): boolean => globToRegExp(glob).test(path);

  it('matches the default excludes at any depth, including the top', () => {
    for (const glob of ['**/node_modules/**', '**/bin/**', '**/.git/**']) {
      const dir = glob.split('/')[1] ?? '';
      assert.ok(matches(glob, `${dir}/x.received.txt`), glob);
      assert.ok(matches(glob, `a/b/${dir}/c/x.received.txt`), glob);
      assert.ok(matches(glob, dir), glob);
      assert.equal(matches(glob, `a/${dir}x/x.received.txt`), false, glob);
    }
  });

  it('keeps * and ? within one folder', () => {
    assert.ok(matches('src/*.txt', 'src/a.txt'));
    assert.equal(matches('src/*.txt', 'src/a/b.txt'), false);
    assert.ok(matches('a?c', 'abc'));
    assert.equal(matches('a?c', 'a/c'), false);
  });

  it('treats ** inside a segment as any characters', () => {
    assert.ok(matches('a**b', 'a/x/b'));
    assert.ok(matches('src/**', 'src/a/b'));
    assert.ok(matches('**', 'anything/at/all'));
    assert.ok(matches('**/*.png', 'a.png'));
  });

  it('supports alternatives and character classes', () => {
    assert.ok(matches('**/{bin,obj}/**', 'x/obj/y'));
    assert.equal(matches('**/{bin,obj}/**', 'x/lib/y'), false);
    assert.ok(matches('file[0-9].txt', 'file7.txt'));
    assert.ok(matches('file[!0-9].txt', 'fileA.txt'));
    assert.equal(matches('file[!0-9].txt', 'file1.txt'), false);
    assert.ok(matches('a[]b', 'a[]b'), 'an unclosed class is literal');
    assert.ok(matches('{a,b', 'b'), 'an unclosed brace still closes');
    assert.ok(matches('x}y', 'x}y'));
    assert.ok(matches('a,b', 'a,b'));
  });

  it('escapes regular expression characters', () => {
    assert.ok(matches('a.b+(c)|$^', 'a.b+(c)|$^'));
    assert.equal(matches('a.b', 'axb'), false);
    assert.ok(matches('[\\]x', '\\x'));
  });

  it('checks a path against a list, with either separator', () => {
    assert.ok(matchesAny('a\\node_modules\\b', ['**/bin/**', '**/node_modules/**']));
    assert.equal(matchesAny('src/a.txt', []), false);
  });

  it('caches compiled patterns', () => {
    assert.equal(globToRegExp('**/cache/**'), globToRegExp('**/cache/**'));
  });
});
