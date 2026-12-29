/**
 * The extension's settings (`approved.*`): their defaults and how raw values from the settings
 * files are checked. Pure logic with no `vscode` import, so it runs in plain unit tests; the
 * accessor that reads VS Code's configuration is in `./index.ts`.
 */
import { DEFAULT_TOKENS, validateTokens, type Tokens } from '../naming';
import { IMAGE_EXTENSIONS } from '../imageCompare/imageTypes';

export type ApproveAction = 'move' | 'copy';
export type OnNewReceived = 'notify' | 'openDiff' | 'none';

export interface ApprovedSettings {
  /** Globs skipped when looking for received files, relative to the workspace folder. */
  readonly exclude: readonly string[];
  /** Whether Approve moves the received file over the approved one or copies it. */
  readonly approveAction: ApproveAction;
  /** Ask before Approve All and Reject All. */
  readonly confirmBulk: boolean;
  /** Ask before approving or rejecting a single file. */
  readonly confirmSingle: boolean;
  /** The words that tell received and approved files apart. */
  readonly fileTokens: Tokens;
  /** Extensions, lower-case and without dots, that open in the image compare view. */
  readonly imageExtensions: readonly string[];
  /** What happens when a test run writes new received files. */
  readonly onNewReceived: OnNewReceived;
}

export type SettingName = keyof ApprovedSettings;

export const SETTINGS_SECTION = 'approved';

export const DEFAULT_SETTINGS: ApprovedSettings = Object.freeze({
  exclude: Object.freeze([
    '**/node_modules/**',
    '**/bin/**',
    '**/obj/**',
    '**/build/**',
    '**/target/**',
    '**/.git/**',
  ]),
  approveAction: 'move',
  confirmBulk: true,
  confirmSingle: false,
  fileTokens: DEFAULT_TOKENS,
  imageExtensions: IMAGE_EXTENSIONS,
  onNewReceived: 'notify',
});

export const SETTING_NAMES = Object.freeze(Object.keys(DEFAULT_SETTINGS) as SettingName[]);

export interface NormalizedSettings {
  readonly settings: ApprovedSettings;
  /** One line per value that was ignored, for the log. */
  readonly problems: string[];
}

/**
 * Checks raw setting values and fills in defaults for any that are missing or invalid, so one bad
 * value never stops the extension from working.
 */
export function normalizeSettings(
  raw: Readonly<Partial<Record<SettingName, unknown>>>,
): NormalizedSettings {
  const problems: string[] = [];
  const invalid = (name: SettingName, why: string): void => {
    problems.push(`Ignoring approved.${name}: ${why}. Using the default.`);
  };

  const pick = <T>(name: SettingName, check: (value: unknown) => Checked<T>): T | undefined => {
    const value = raw[name];
    if (value === undefined) {
      return undefined;
    }
    const result = check(value);
    if ('problem' in result) {
      invalid(name, result.problem);
      return undefined;
    }
    return result.value;
  };

  const settings: ApprovedSettings = {
    exclude: pick('exclude', checkStringList) ?? DEFAULT_SETTINGS.exclude,
    approveAction:
      pick('approveAction', (v) => checkChoice(v, ['move', 'copy'] as const)) ??
      DEFAULT_SETTINGS.approveAction,
    confirmBulk: pick('confirmBulk', checkBoolean) ?? DEFAULT_SETTINGS.confirmBulk,
    confirmSingle: pick('confirmSingle', checkBoolean) ?? DEFAULT_SETTINGS.confirmSingle,
    fileTokens: pick('fileTokens', checkTokens) ?? DEFAULT_SETTINGS.fileTokens,
    imageExtensions: pick('imageExtensions', checkExtensions) ?? DEFAULT_SETTINGS.imageExtensions,
    onNewReceived:
      pick('onNewReceived', (v) => checkChoice(v, ['notify', 'openDiff', 'none'] as const)) ??
      DEFAULT_SETTINGS.onNewReceived,
  };
  return { settings, problems };
}

type Checked<T> = { readonly value: T } | { readonly problem: string };

function checkBoolean(value: unknown): Checked<boolean> {
  return typeof value === 'boolean' ? { value } : { problem: 'it must be true or false' };
}

function checkChoice<T extends string>(value: unknown, choices: readonly T[]): Checked<T> {
  return (choices as readonly unknown[]).includes(value)
    ? { value: value as T }
    : { problem: `it must be one of ${choices.map((c) => `"${c}"`).join(', ')}` };
}

function checkStringList(value: unknown): Checked<readonly string[]> {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    return { problem: 'it must be a list of strings' };
  }
  return { value: value.filter((v) => v.trim() !== '') };
}

const TOKENS_SHAPE = 'it must be an object with "received" and "approved" strings';

function checkTokens(value: unknown): Checked<Tokens> {
  if (typeof value !== 'object' || value === null) {
    return { problem: TOKENS_SHAPE };
  }
  const { received, approved } = value as Record<string, unknown>;
  if (typeof received !== 'string' || typeof approved !== 'string') {
    return { problem: TOKENS_SHAPE };
  }
  const tokens = { received, approved };
  try {
    validateTokens(tokens);
  } catch (error) {
    return { problem: (error as Error).message };
  }
  return { value: Object.freeze(tokens) };
}

function checkExtensions(value: unknown): Checked<readonly string[]> {
  const list = checkStringList(value);
  if ('problem' in list) {
    return list;
  }
  const extensions = list.value.map((ext) => ext.trim().replace(/^\./, '').toLowerCase());
  const bad = extensions.find((ext) => ext === '' || /[./\\]/.test(ext));
  return bad === undefined
    ? { value: [...new Set(extensions)] }
    : { problem: `"${bad}" is not a file extension` };
}
