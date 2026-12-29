# Approved

A VS Code extension that makes accepting and rejecting [Approval Tests](https://approvaltests.com/)
results fast. When a test fails, Approval Tests writes a `*.received.*` file next to the
`*.approved.*` file. Approved lets you right-click the received file to compare it with the approved
file (a text diff, or an image compare for screenshots), then approve or reject it.

> **Status:** early development. Compare, Approve, Reject, the Approvals view, bulk actions and
> review mode work; the Marketplace release comes next. See the
> [roadmap](https://github.com/rarifiederr/approved/issues/1).

## Using it

Right-click a `*.received.*` file in the Explorer or on its editor tab:

| Command                       | What it does                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| **Compare with Approved**     | Opens a diff, approved on the left and received on the right. Screenshots open the image compare. |
| **Approve**                   | Moves the received file over the approved file. Works on a multi-file selection.                  |
| **Reject (Discard Received)** | Moves the received file to the trash and keeps the approved file.                                 |

On an approved file that has a received file next to it, **Compare with Received** opens the same
compare. A brand new test with no approved file yet is compared against an empty document.

While a compare is open, the **✓ Approve** and **✗ Reject** buttons in the editor title bar, or
`Alt+A` and `Alt+R`, decide it without going back to the Explorer. Those keys do nothing anywhere
else.

### Reviewing a test run

The **Approvals** view in the Explorer lists every received file waiting for a decision, grouped by
folder. Click a file to compare it, or use the buttons on its row. Files with no approved file yet
are marked "new". The status bar shows how many files are waiting.

| Command                           | What it does                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| **Review Received Files**         | Opens the first pending pair. Approve, Reject or Skip moves straight to the next one. |
| **Skip** (`Alt+S`)                | Leaves the pair as it is and moves on. Only during a review.                          |
| **Next / Previous Received File** | Moves through the pending files without deciding.                                     |
| **Approve All / Reject All**      | Every pending file, or one folder from the Explorer or the Approvals view.            |

A review ends with a summary of how many files were approved, rejected and skipped. When a test run
writes new received files, one notification offers to start a review.

Approval Tests for Java, Python, Go and Node also write
`.approval_tests_temp/.failed_comparison.log`. When it is there, Approved pairs files the way the
log says, which matters for custom namers, and offers to add the folder to `.gitignore`.

### Settings

| Setting                    | Default                         | What it does                                                       |
| -------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| `approved.exclude`         | `node_modules`, `bin`, `obj`, … | Globs skipped when looking for received files                      |
| `approved.approveAction`   | `move`                          | `move` the received file over the approved one, or `copy` it       |
| `approved.confirmBulk`     | `true`                          | Ask before Approve All and Reject All                              |
| `approved.confirmSingle`   | `false`                         | Ask before approving or rejecting one file                         |
| `approved.fileTokens`      | `received` / `approved`         | The words that tell the two files apart                            |
| `approved.imageExtensions` | `png`, `jpg`, `svg`, …          | Files that open in the image compare                               |
| `approved.onNewReceived`   | `notify`                        | `notify`, `openDiff` (open the compare) or `none` after a test run |

### Image compare

Screenshots (`.png`, `.jpg`, `.jpeg`, `.gif`, `.bmp`, `.webp`, `.svg`) open in a view with four
modes; the last one used is remembered.

| Mode         | Key | What it shows                                                                        |
| ------------ | --- | ------------------------------------------------------------------------------------ |
| Side by side | `1` | Both images with zoom and scrolling kept in step                                     |
| Difference   | `2` | Changed pixels in magenta over a faded approved image, with a count and a percentage |
| Swipe        | `3` | The images on top of each other with a divider to drag                               |
| Onion skin   | `4` | The received image faded over the approved one                                       |

`+`, `-` and `0` zoom in, zoom out and fit to the window. The header shows each image's size and
flags a change of dimensions; pixels outside the overlapping area show in amber. A tolerance slider
in Difference mode ignores small color changes such as anti-aliasing noise. The view reloads when
a test run rewrites either file.

## How files are paired

Every Approval Tests port writes the received and approved files in the same folder, with names that
differ only by the `.received.` / `.approved.` token:

```text
ClassName.methodName.received.png   ↔   ClassName.methodName.approved.png
test_file.test_name.received.txt    ↔   test_file.test_name.approved.txt
Report.render.received.html.txt     ↔   Report.render.approved.html.txt
```

Approved looks only at the file name, uses the last token in it, and keeps everything after the
token as the extension.

## Contributing

### In a dev container (recommended)

You need Docker and the
[Dev Containers](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-containers)
extension; nothing else has to be installed.

1. Clone the repo and open it in VS Code.
2. Run **Dev Containers: Reopen in Container**. The container installs the dependencies with
   `npm ci`.
3. Run `npm run build && npm test` in the terminal, or press **F5** (Run Extension) to open the
   `sample-workspace` folder with the extension loaded.

### In GitHub Codespaces

[Open the repo in Codespaces](https://codespaces.new/rarifiederr/approved). The same dev container
runs there with no changes.

### On your own machine

Install Node.js 24 or later, then:

```sh
npm ci
npm run build
npm test
```

On Linux without a display, the integration tests run under `xvfb-run` when it is installed.

### Scripts

| Script                     | What it does                                                    |
| -------------------------- | --------------------------------------------------------------- |
| `npm run build`            | Type-checks, compiles the tests and bundles `dist/extension.js` |
| `npm run watch`            | Rebuilds the bundle on every change (used by F5)                |
| `npm run lint`             | ESLint                                                          |
| `npm run format`           | Prettier                                                        |
| `npm test`                 | Builds, then runs the unit and integration tests                |
| `npm run test:unit`        | Unit tests with coverage (100% required for `src/naming`)       |
| `npm run test:integration` | Integration tests inside VS Code, against `sample-workspace`    |
| `npm run test:screenshots` | Screenshots of the commands into `screenshots/` (Linux, Xvfb)   |
| `npm run package`          | Packages a `.vsix`                                              |

### Layout

| Folder              | What goes there                                         |
| ------------------- | ------------------------------------------------------- |
| `src/naming/`       | Pure file-pair logic, with no `vscode` import           |
| `src/commands/`     | Compare, Approve and Reject commands                    |
| `src/views/`        | The Approvals view and the status bar item              |
| `src/imageCompare/` | The webview that compares screenshots                   |
| `media/`            | Styles for the image compare webview                    |
| `test/unit/`        | Mocha unit tests for pure modules                       |
| `test/integration/` | Tests that run inside VS Code with `@vscode/test-cli`   |
| `test/screenshots/` | Takes the screenshots used in pull requests             |
| `sample-workspace/` | Approval Tests style files for F5 and integration tests |

## License

[GPL-3.0](LICENSE)
