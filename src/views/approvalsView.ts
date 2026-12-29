import * as vscode from 'vscode';
import { fileName, parentOf, type UriPair } from '../pairs';
import type { PendingIndex, PendingItem } from '../pendingIndex';

export const APPROVALS_VIEW_ID = 'approved.approvals';

/** A workspace folder, shown at the top level of a multi-root workspace. */
export interface WorkspaceNode {
  readonly kind: 'workspace';
  readonly id: string;
  readonly uri: vscode.Uri;
  readonly folder: vscode.WorkspaceFolder;
  readonly children: readonly ApprovalsNode[];
}

/** A folder that holds received files, by its path relative to the workspace folder. */
export interface FolderNode {
  readonly kind: 'folder';
  readonly id: string;
  readonly uri: vscode.Uri;
  readonly label: string;
  readonly count: number;
  readonly parent: WorkspaceNode | undefined;
  readonly children: readonly FileNode[];
}

/** One received file. */
export interface FileNode {
  readonly kind: 'file';
  readonly id: string;
  /** The received file. Commands run from the view get it through this property. */
  readonly uri: vscode.Uri;
  readonly item: PendingItem;
  readonly parent: WorkspaceNode | FolderNode | undefined;
}

export type ApprovalsNode = WorkspaceNode | FolderNode | FileNode;

/**
 * The Approvals view in the Explorer: every pending received file, grouped by workspace folder (in a
 * multi-root workspace) and then by the folder it is in.
 */
export class ApprovalsView implements vscode.TreeDataProvider<ApprovalsNode>, vscode.Disposable {
  private readonly changeEmitter = new vscode.EventEmitter<undefined>();
  private readonly disposables: vscode.Disposable[] = [];
  private roots: ApprovalsNode[] = [];
  private byReceived = new Map<string, FileNode>();
  readonly treeView: vscode.TreeView<ApprovalsNode>;

  readonly onDidChangeTreeData = this.changeEmitter.event;

  constructor(private readonly index: PendingIndex) {
    this.treeView = vscode.window.createTreeView(APPROVALS_VIEW_ID, {
      treeDataProvider: this,
      canSelectMany: true,
      showCollapseAll: true,
    });
    this.disposables.push(
      this.treeView,
      index.onDidChange(() => {
        this.refresh();
      }),
    );
    this.refresh();
  }

  /** The nodes at the top of the tree, for tests. */
  get topLevel(): readonly ApprovalsNode[] {
    return this.roots;
  }

  /** The node for a received file, if it is listed. */
  nodeFor(received: vscode.Uri): FileNode | undefined {
    return this.byReceived.get(received.toString());
  }

  /** Selects the file's row, if the view is open, so the review's position is easy to see. */
  async reveal(pair: UriPair): Promise<void> {
    const node = this.nodeFor(pair.received);
    if (node && this.treeView.visible) {
      try {
        await this.treeView.reveal(node, { select: true, focus: false });
      } catch {
        // The tree changed under us; the next refresh shows the right state.
      }
    }
  }

  refresh(): void {
    this.roots = buildTree(this.index.items);
    this.byReceived = new Map();
    const visit = (nodes: readonly ApprovalsNode[]): void => {
      for (const node of nodes) {
        if (node.kind === 'file') {
          this.byReceived.set(node.uri.toString(), node);
        } else {
          visit(node.children);
        }
      }
    };
    visit(this.roots);
    const count = this.index.items.length;
    this.treeView.badge =
      count > 0
        ? {
            value: count,
            tooltip:
              count === 1
                ? '1 received file to review'
                : `${String(count)} received files to review`,
          }
        : undefined;
    this.changeEmitter.fire(undefined);
  }

  getChildren(node?: ApprovalsNode): ApprovalsNode[] {
    if (!node) {
      return this.roots;
    }
    return node.kind === 'file' ? [] : [...node.children];
  }

  getParent(node: ApprovalsNode): ApprovalsNode | undefined {
    return node.kind === 'workspace' ? undefined : node.parent;
  }

  getTreeItem(node: ApprovalsNode): vscode.TreeItem {
    switch (node.kind) {
      case 'workspace': {
        const item = new vscode.TreeItem(
          node.folder.name,
          vscode.TreeItemCollapsibleState.Expanded,
        );
        item.id = node.id;
        item.iconPath = new vscode.ThemeIcon('root-folder');
        item.contextValue = 'approved.folder';
        item.tooltip = node.uri.fsPath;
        return item;
      }
      case 'folder': {
        const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.Expanded);
        item.id = node.id;
        item.iconPath = vscode.ThemeIcon.Folder;
        item.description = String(node.count);
        item.contextValue = 'approved.folder';
        item.tooltip = node.uri.fsPath;
        return item;
      }
      case 'file':
        return fileItem(node);
    }
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.changeEmitter.dispose();
  }
}

function fileItem(node: FileNode): vscode.TreeItem {
  const { pair, hasApproved, fromLog } = node.item;
  const item = new vscode.TreeItem(fileName(pair.received), vscode.TreeItemCollapsibleState.None);
  item.id = node.id;
  item.resourceUri = pair.received;
  item.iconPath = new vscode.ThemeIcon(pair.isImage ? 'file-media' : 'file');
  if (!hasApproved) {
    item.description = 'new';
  }
  item.contextValue = 'approved.file';
  const tooltip = new vscode.MarkdownString();
  tooltip.appendMarkdown(`**${pair.label}**\n\n`);
  tooltip.appendText(`Received: ${vscode.workspace.asRelativePath(pair.received)}\n`);
  tooltip.appendText(
    hasApproved
      ? `Approved: ${vscode.workspace.asRelativePath(pair.approved)}`
      : `No approved file yet (${fileName(pair.approved)})`,
  );
  if (fromLog) {
    tooltip.appendText('\nPaired by the failed comparison log');
  }
  item.tooltip = tooltip;
  item.command = {
    command: 'approved.compare',
    title: 'Compare with Approved',
    arguments: [pair.received],
  };
  return item;
}

/** Groups the items into workspace, folder and file nodes. Exported for tests. */
export function buildTree(items: readonly PendingItem[]): ApprovalsNode[] {
  const multiRoot = (vscode.workspace.workspaceFolders?.length ?? 0) > 1;
  const byFolder = new Map<
    string,
    { folder: vscode.WorkspaceFolder | undefined; items: PendingItem[] }
  >();
  for (const item of items) {
    const key = item.folder?.uri.toString() ?? '';
    const group = byFolder.get(key) ?? { folder: item.folder, items: [] };
    group.items.push(item);
    byFolder.set(key, group);
  }

  const roots: ApprovalsNode[] = [];
  for (const { folder, items: folderItems } of byFolder.values()) {
    if (multiRoot && folder) {
      const children: ApprovalsNode[] = [];
      const node: WorkspaceNode = {
        kind: 'workspace',
        id: `workspace:${folder.uri.toString()}`,
        uri: folder.uri,
        folder,
        children,
      };
      children.push(...groupByDirectory(folderItems, folder, node));
      roots.push(node);
    } else {
      roots.push(...groupByDirectory(folderItems, folder, undefined));
    }
  }
  return roots;
}

function groupByDirectory(
  items: readonly PendingItem[],
  folder: vscode.WorkspaceFolder | undefined,
  parent: WorkspaceNode | undefined,
): ApprovalsNode[] {
  const dirs = new Map<string, PendingItem[]>();
  for (const item of items) {
    const dir = parentOf(item.pair.received);
    const key = dir.toString();
    const list = dirs.get(key) ?? [];
    list.push(item);
    dirs.set(key, list);
  }
  const folders: FolderNode[] = [];
  const loose: FileNode[] = [];
  for (const list of dirs.values()) {
    const [first] = list;
    if (!first) {
      continue;
    }
    const dir = parentOf(first.pair.received);
    const relative = folder ? relativeDir(dir, folder.uri) : vscode.workspace.asRelativePath(dir);
    if (relative === '') {
      loose.push(...list.map((item) => fileNode(item, parent)));
      continue;
    }
    const children: FileNode[] = [];
    const node: FolderNode = {
      kind: 'folder',
      id: `folder:${dir.toString()}`,
      uri: dir,
      label: relative,
      count: list.length,
      parent,
      children,
    };
    children.push(...list.map((item) => fileNode(item, node)));
    folders.push(node);
  }
  folders.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return [...folders, ...loose];
}

function fileNode(item: PendingItem, parent: WorkspaceNode | FolderNode | undefined): FileNode {
  return {
    kind: 'file',
    id: `file:${item.pair.received.toString()}`,
    uri: item.pair.received,
    item,
    parent,
  };
}

function relativeDir(dir: vscode.Uri, root: vscode.Uri): string {
  const base = root.path.replace(/\/$/, '');
  return dir.path === base ? '' : dir.path.slice(base.length + 1);
}
