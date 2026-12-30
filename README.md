# Approved

Review [Approval Tests](https://approvaltests.com/) results without leaving VS Code. When a test
fails, Approval Tests writes a `*.received.*` file next to the `*.approved.*` file. Approved lists
those files, compares each pair (a text diff, or an image compare for screenshots) and lets you
approve or reject it with one click or one key.

![Comparing and approving a text file and a screenshot](images/compare-approve.gif)

> Approved is a community extension that works with Approval Tests. It is not an official Approval
> Tests project.

## Features

- **Compare with Approved** from the Explorer, the editor tab or the Approvals view: approved on
  the left, received on the right. A brand new test is compared against an empty document.
- **Image compare** for screenshots: side by side, pixel difference, swipe and onion skin, with zoom
  and a tolerance slider.
- **Approve** moves the received file over the approved file. **Reject** sends the received file to
  the trash.
- **Approvals view** in the Explorer lists every received file waiting for a decision, and the
  status bar shows how many there are.
- **Review mode** steps through every pending pair: Approve, Reject or Skip moves straight on.
- Works with every Approval Tests port (Java, .NET, Python, Node, Go, C++, Swift and more), in
  multi-root workspaces, and over Remote SSH, WSL, Dev Containers and Codespaces.

![The image compare view in Difference mode](images/image-compare.png)

## Getting started

1. Install Approved.
2. Run your tests. Each failing test leaves a `.received.` file next to its `.approved.` file.
3. Click a file in the **Approvals** view, or right-click a received file and pick **Compare with
   Approved**.
4. Press **✓ Approve** (`Alt+A`) or **✗ Reject** (`Alt+R`) in the compare's title bar.

To go through a whole test run, press **▷ Review** at the top of the Approvals view.

![The Approvals view listing received files by folder](images/approvals-view.png)

## Commands and keys

| Command                           | Key     | What it does                                                              |
| --------------------------------- | ------- | ------------------------------------------------------------------------- |
| **Compare with Approved**         |         | Opens the diff or the image compare for a received file                   |
| **Compare with Received**         |         | The same, from an approved file that has a received file next to it       |
| **Approve**                       | `Alt+A` | Moves the received file over the approved file; works on several files    |
| **Reject (Discard Received)**     | `Alt+R` | Moves the received file to the trash and keeps the approved file          |
| **Review Received Files**         |         | Opens the first pending pair; each decision moves to the next             |
| **Skip**                          | `Alt+S` | Leaves the pair as it is and moves on, during a review                    |
| **Next / Previous Received File** |         | Moves through the pending files without deciding                          |
| **Approve All / Reject All**      |         | Every pending file, or one folder from the Explorer or the Approvals view |
| **Refresh**                       |         | Looks for received files again, if the file watcher missed some           |

The keys only work while an approval compare is in front, so they don't clash with other shortcuts.
Change them in **Keyboard Shortcuts** by searching for `approved.`.

In the image compare, `1` to `4` switch modes, and `+`, `-` and `0` zoom in, zoom out and fit.

## Settings

| Setting                    | Default                         | What it does                                                       |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| `approved.exclude`         | `node_modules`, `bin`, `obj`, … | Globs skipped when looking for received files                      |
| `approved.approveAction`   | `move`                          | `move` the received file over the approved one, or `copy` it       |
| `approved.confirmBulk`     | `true`                          | Ask before Approve All and Reject All                              |
| `approved.confirmSingle`   | `false`                         | Ask before approving or rejecting one file                         |
| `approved.fileTokens`      | `received` / `approved`         | The words that tell the two files apart                            |
| `approved.imageExtensions` | `png`, `jpg`, `svg`, …          | Files that open in the image compare                               |
| `approved.onNewReceived`   | `notify`                        | `notify`, `openDiff` (open the compare) or `none` after a test run |

## Using it with your Approval Tests port

Approval Tests calls a _reporter_ when a test fails. The smoothest setup with Approved is a quiet
reporter: it writes the received file and does nothing else, and Approved picks the file up, lists
it in the Approvals view and offers a review. The same setup suits CI, where nothing should open.

| Port   | Quiet reporter                                                     |
| ------ | ------------------------------------------------------------------ |
| Java   | `@UseReporter(QuietReporter.class)`                                |
| .NET   | `[UseReporter(typeof(QuietReporter))]`                             |
| Python | `verify(result, options=Options().with_reporter(ReportQuietly()))` |
| Others | See your port's reporter docs                                      |

A reporter that opens a diff tool still works alongside Approved: the received file shows up in the
Approvals view either way, and **Compare with Approved** gives you the Approve and Reject buttons.

Approval Tests for Java, Python, Go and Node also write
`.approval_tests_temp/.failed_comparison.log`. When it is there, Approved pairs files the way the
log says, which matters for custom namers, and offers to add the folder to `.gitignore`.

## Dev containers, WSL, SSH and Codespaces

Approved runs where your files are, next to your tests. To give everyone on a project the extension
inside its dev container, add it to `.devcontainer/devcontainer.json`:

```json
{
  "customizations": {
    "vscode": {
      "extensions": ["rarifiederr.approved"]
    }
  }
}
```

Things that work differently in a container:

- Docker Desktop bind mounts can be slow to report new files. Approved looks again when the window
  gets focus, and the **Refresh** button on the Approvals view looks right away.
- Many containers have no trash. **Reject** then asks before it deletes a received file for good.
- If your tests run on the host but VS Code is attached to the container (or the other way round),
  the paths in `.failed_comparison.log` don't match. Approved says so once and pairs files by name.
- **Approve** replaces the approved file with the received file, as Approval Tests' own approve
  scripts do, so the approved file takes the received file's owner and permissions. If your tests
  run as `root` in the container, run them as your own user to keep the files yours on the host.

## FAQ

**Which file names does it understand?**
Any name with `.received.` or `.approved.` in it, as every Approval Tests port writes them:

```text
ClassName.methodName.received.png   ↔   ClassName.methodName.approved.png
test_file.test_name.received.txt    ↔   test_file.test_name.approved.txt
Report.render.received.html.txt     ↔   Report.render.approved.html.txt
```

The last token in the name counts, and everything after it is kept as the extension. If your setup
uses other words, set `approved.fileTokens`.

**Does it run my tests?**
No. Run them the way you do now; Approved notices the received files they write.

**My test was renamed from `foo` to `Foo`. Which name does the approved file get?**
The received file's, `Foo`, even on Windows and macOS where the old file differs only in case, so
the test still passes on a case-sensitive machine.

**I approved the wrong file. How do I get the old one back?**
Approved files belong in source control, so restore it from there, for example with **Discard
Changes** in the Source Control view.

## Contributing

Bug reports and pull requests are welcome on [GitHub](https://github.com/rarifiederr/approved). See
[CONTRIBUTING.md](https://github.com/rarifiederr/approved/blob/master/CONTRIBUTING.md) to build and
test the extension.

## License

[GPL-3.0](LICENSE). The icon is based on the Approval Tests logo.
