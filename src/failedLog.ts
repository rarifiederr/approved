/**
 * Reads the `.approval_tests_temp/.failed_comparison.log` that ApprovalTests for Java, Python, Go
 * and Node write. Each line is `received -> approved`; Approval Tests' own `approve_all.py` uses the
 * same file. Pure string logic with no `vscode` import.
 */

/** The folder Approval Tests writes its logs to, at the project root. */
export const APPROVAL_TESTS_TEMP_DIR = '.approval_tests_temp';
export const FAILED_COMPARISON_LOG = '.failed_comparison.log';

/** One logged failure, as URI-style paths: `/`-separated, starting with `/`. */
export interface LoggedPair {
  readonly received: string;
  readonly approved: string;
}

/**
 * Parses the log. Relative paths are resolved against `projectRoot`, the URI path of the folder
 * that holds `.approval_tests_temp`. Absolute POSIX and Windows paths are kept, with Windows paths
 * turned into URI paths (`C:\x` becomes `/c:/x`). Blank and malformed lines are skipped, and when a
 * received file is listed more than once the last line wins.
 */
export function parseFailedComparisonLog(text: string, projectRoot: string): LoggedPair[] {
  const byReceived = new Map<string, LoggedPair>();
  for (const line of text.split(/\r?\n/)) {
    const arrow = line.indexOf(' -> ');
    if (arrow === -1) {
      continue;
    }
    const received = line.slice(0, arrow).trim();
    const approved = line.slice(arrow + 4).trim();
    if (received === '' || approved === '') {
      continue;
    }
    const pair = {
      received: toUriPath(received, projectRoot),
      approved: toUriPath(approved, projectRoot),
    };
    byReceived.delete(pair.received);
    byReceived.set(pair.received, pair);
  }
  return [...byReceived.values()];
}

/** The project root for a log file's URI path: the folder above `.approval_tests_temp`. */
export function projectRootOfLog(logPath: string): string {
  const tempDir = logPath.slice(0, logPath.lastIndexOf('/'));
  return tempDir.slice(0, tempDir.lastIndexOf('/'));
}

function toUriPath(path: string, projectRoot: string): string {
  const slashed = path.replace(/\\/g, '/');
  if (/^[A-Za-z]:\//.test(slashed)) {
    return normalize(`/${slashed.charAt(0).toLowerCase()}:${slashed.slice(2)}`);
  }
  if (slashed.startsWith('/')) {
    return normalize(slashed);
  }
  return normalize(`${projectRoot.replace(/\/$/, '')}/${slashed}`);
}

/** Resolves `.` and `..` segments and collapses repeated slashes. */
function normalize(path: string): string {
  const out: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      // Never climb above a Windows drive.
      const last = out[out.length - 1];
      if (last !== undefined && !/^[a-z]:$/.test(last)) {
        out.pop();
      }
      continue;
    }
    out.push(segment);
  }
  return `/${out.join('/')}`;
}

/**
 * Whether a `.gitignore` already keeps `.approval_tests_temp/` out of git. Looks for a plain line
 * naming the folder, such as `.approval_tests_temp/`, `/.approval_tests_temp` or
 * `**\/.approval_tests_temp/`, that a later `!` line does not undo.
 */
export function gitignoreCovers(text: string): boolean {
  let covered = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const negated = line.startsWith('!');
    const pattern = (negated ? line.slice(1) : line)
      .replace(/^\/|^\*\*\//, '')
      .replace(/\/(\*\*?)?$/, '');
    if (pattern === APPROVAL_TESTS_TEMP_DIR) {
      covered = !negated;
    }
  }
  return covered;
}
