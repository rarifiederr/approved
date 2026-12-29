import * as vscode from 'vscode';
import { APPROVAL_TESTS_TEMP_DIR, gitignoreCovers } from './failedLog';
import { exists, parentOf } from './pairs';

const DONT_ASK_KEY = 'approved.gitignoreHint.dontAsk';
const ADD = 'Add to .gitignore';
const DONT_ASK = "Don't Ask Again";

/**
 * When Approval Tests' temp folder shows up in a git project whose `.gitignore` does not mention it,
 * offers to add it, once per project and session.
 */
export class GitignoreHint {
  private readonly asked = new Set<string>();

  constructor(private readonly workspaceState: vscode.Memento) {}

  /** Checks the project that holds this failed comparison log. */
  async check(logUri: vscode.Uri): Promise<void> {
    const root = parentOf(parentOf(logUri));
    const key = root.toString();
    if (this.asked.has(key) || this.workspaceState.get<boolean>(DONT_ASK_KEY)) {
      return;
    }
    this.asked.add(key);
    const target = await this.gitignoreToChange(root);
    if (!target) {
      return;
    }
    const choice = await vscode.window.showInformationMessage(
      `Approval Tests keeps temporary files in ${APPROVAL_TESTS_TEMP_DIR}/. Add it to .gitignore?`,
      ADD,
      DONT_ASK,
    );
    if (choice === ADD) {
      await appendToGitignore(target);
    } else if (choice === DONT_ASK) {
      await this.workspaceState.update(DONT_ASK_KEY, true);
    }
  }

  /**
   * The `.gitignore` to add the line to, or `undefined` when the project is not in git or a
   * `.gitignore` there already covers the folder.
   */
  async gitignoreToChange(root: vscode.Uri): Promise<vscode.Uri | undefined> {
    const folder = vscode.workspace.getWorkspaceFolder(root)?.uri;
    const candidates = folder && folder.toString() !== root.toString() ? [root, folder] : [root];
    let inGit = false;
    let existing: vscode.Uri | undefined;
    for (const dir of candidates) {
      if (await exists(vscode.Uri.joinPath(dir, '.git'))) {
        inGit = true;
      }
      const gitignore = vscode.Uri.joinPath(dir, '.gitignore');
      if (await exists(gitignore)) {
        const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(gitignore));
        if (gitignoreCovers(text)) {
          return undefined;
        }
        existing ??= gitignore;
        inGit = true;
      }
    }
    if (!inGit) {
      return undefined;
    }
    return existing ?? vscode.Uri.joinPath(root, '.gitignore');
  }
}

/** Adds `.approval_tests_temp/` on a line of its own at the end of a `.gitignore`. */
export async function appendToGitignore(gitignore: vscode.Uri): Promise<void> {
  let text = '';
  if (await exists(gitignore)) {
    text = new TextDecoder().decode(await vscode.workspace.fs.readFile(gitignore));
  }
  const separator = text === '' || text.endsWith('\n') ? '' : '\n';
  await vscode.workspace.fs.writeFile(
    gitignore,
    new TextEncoder().encode(`${text}${separator}${APPROVAL_TESTS_TEMP_DIR}/\n`),
  );
}
