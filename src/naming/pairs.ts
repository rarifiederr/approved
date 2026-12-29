/**
 * Finds the counterpart of an Approval Tests file: the approved file for a received file,
 * and the received file for an approved file.
 *
 * Every Approval Tests port names the two files the same way, in the same folder, and the
 * names differ only by the `.received.` / `.approved.` token:
 *
 *     ClassName.methodName.received.png   <->   ClassName.methodName.approved.png
 *
 * This module is pure string logic with no `vscode` import, so it runs in plain unit tests.
 * Callers convert to and from `vscode.Uri` with `uri.fsPath` / `vscode.Uri.file()`.
 */

export type Side = 'received' | 'approved';

/** The words that mark each side of a pair. They default to `received` and `approved`. */
export interface Tokens {
  readonly received: string;
  readonly approved: string;
}

export const DEFAULT_TOKENS: Tokens = Object.freeze({ received: 'received', approved: 'approved' });

export interface ClassifyOptions {
  /** Tokens to look for. Defaults to {@link DEFAULT_TOKENS}. */
  readonly tokens?: Tokens;
  /** Match the tokens case-sensitively. Defaults to `true`. */
  readonly caseSensitive?: boolean;
}

export interface ApprovalPair {
  /** Full path of the received file. */
  readonly received: string;
  /** Full path of the approved file. */
  readonly approved: string;
  /** The folder both files are in, with its trailing separator, or `''` for a bare file name. */
  readonly dir: string;
  /** The file name before the token, for example `ClassName.methodName`. */
  readonly base: string;
  /** Everything after the token, with its leading dot (`.txt`, `.html.txt`), or `''` if none. */
  readonly ext: string;
}

export interface Classification {
  /** Which side the given path is. */
  readonly side: Side;
  readonly pair: ApprovalPair;
}

/**
 * Works out whether `path` is a received or an approved file and returns both paths of its pair,
 * or `undefined` if the file is neither.
 *
 * - Only the file name is looked at, never folder names.
 * - When the name holds several tokens, the last one counts.
 * - There must be a non-empty name before the token, so `approved.txt` is not a match.
 * - Everything after the token is kept as the extension, including multi-part extensions.
 * - The given path is returned unchanged for its own side. The other side is built with the
 *   configured token, so with `caseSensitive: false`, `Foo.Received.txt` pairs with
 *   `Foo.approved.txt`.
 * - Both `/` and `\` are treated as folder separators, so Windows paths work on any OS.
 *
 * @throws Error if the tokens are empty, the same, or contain a dot or a path separator.
 */
export function classify(path: string, options: ClassifyOptions = {}): Classification | undefined {
  const tokens = options.tokens ?? DEFAULT_TOKENS;
  validateTokens(tokens);
  const caseSensitive = options.caseSensitive ?? true;

  const { dir, name } = splitPath(path);
  const match = tokenPattern(tokens, caseSensitive).exec(name);
  if (!match) {
    return undefined;
  }
  // The pattern has three capturing groups; the third is optional.
  const [, base = '', token = '', ext = ''] = match;
  const side: Side = sameToken(token, tokens.received, caseSensitive) ? 'received' : 'approved';

  const pathFor = (s: Side): string => (s === side ? path : `${dir}${base}.${tokens[s]}${ext}`);
  return {
    side,
    pair: { received: pathFor('received'), approved: pathFor('approved'), dir, base, ext },
  };
}

/** Returns the path of the other file in the pair, or `undefined` if `path` is neither side. */
export function counterpartOf(path: string, options: ClassifyOptions = {}): string | undefined {
  const result = classify(path, options);
  if (!result) {
    return undefined;
  }
  return result.side === 'received' ? result.pair.approved : result.pair.received;
}

export function validateTokens(tokens: Tokens): void {
  for (const token of [tokens.received, tokens.approved]) {
    if (token === '' || /[./\\]/.test(token)) {
      throw new Error(
        `Invalid approval file token "${token}": it must be non-empty and contain no dots or slashes.`,
      );
    }
  }
  if (tokens.received.toLowerCase() === tokens.approved.toLowerCase()) {
    throw new Error(
      `The received and approved tokens must differ (both are "${tokens.received}").`,
    );
  }
}

function splitPath(path: string): { dir: string; name: string } {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
  return { dir: path.slice(0, cut), name: path.slice(cut) };
}

/**
 * `<base>.<token><ext>` where `ext` is empty or starts with a dot. The greedy base makes the
 * last token in the name win.
 */
function tokenPattern(tokens: Tokens, caseSensitive: boolean): RegExp {
  const alternatives = [tokens.received, tokens.approved].map(escapeRegExp).join('|');
  return new RegExp(`^(.+)\\.(${alternatives})(\\..*)?$`, caseSensitive ? 's' : 'is');
}

function sameToken(a: string, b: string, caseSensitive: boolean): boolean {
  return caseSensitive ? a === b : a.toLowerCase() === b.toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
}
