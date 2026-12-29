/**
 * A small glob matcher for the `approved.exclude` setting, so file watcher events can be filtered
 * the same way the workspace scan is. Pure string logic with no `vscode` import.
 *
 * Supports `**` (any number of folders, including none), `*` and `?` (within one path segment),
 * `{a,b}` alternatives (not nested) and `[abc]` / `[!abc]` character classes. Patterns are matched
 * against a path relative to the workspace folder, with `/` separators.
 */

const cache = new Map<string, RegExp>();

/** Turns a glob into an anchored regular expression. */
export function globToRegExp(glob: string): RegExp {
  const cached = cache.get(glob);
  if (cached) {
    return cached;
  }
  const regExp = new RegExp(`^${translate(glob)}$`, 's');
  cache.set(glob, regExp);
  return regExp;
}

/** Whether `path` matches any of `globs`. Backslashes in `path` count as separators. */
export function matchesAny(path: string, globs: readonly string[]): boolean {
  const normalized = path.replace(/\\/g, '/');
  return globs.some((glob) => globToRegExp(glob).test(normalized));
}

function translate(glob: string): string {
  let out = '';
  let inBraces = false;
  for (let i = 0; i < glob.length; i++) {
    const c = glob.charAt(i);
    if (c === '*') {
      if (glob.charAt(i + 1) === '*') {
        const atStart = i === 0 || glob.charAt(i - 1) === '/';
        const next = glob.charAt(i + 2);
        if (atStart && next === '/') {
          // `**/`: any folders, or none.
          out += '(?:.*/)?';
          i += 2;
        } else if (atStart && next === '') {
          // A trailing `/**` matches the folder's contents, and `**` alone matches everything.
          out = out.endsWith('/') ? `${out.slice(0, -1)}(?:/.*)?` : `${out}.*`;
          i += 1;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (c === '?') {
      out += '[^/]';
    } else if (c === '[') {
      const end = glob.indexOf(']', i + 2);
      if (end === -1) {
        out += '\\[';
      } else {
        let body = glob.slice(i + 1, end);
        const negate = body.startsWith('!');
        if (negate) {
          body = body.slice(1);
        }
        out += `[${negate ? '^' : ''}${body.replace(/[\\\]^]/g, '\\$&')}]`;
        i = end;
      }
    } else if (c === '{' && !inBraces) {
      inBraces = true;
      out += '(?:';
    } else if (c === '}' && inBraces) {
      inBraces = false;
      out += ')';
    } else if (c === ',' && inBraces) {
      out += '|';
    } else {
      out += c.replace(/[\\^$.+()|{}[\]]/g, '\\$&');
    }
  }
  return inBraces ? `${out})` : out;
}
